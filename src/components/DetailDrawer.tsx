import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Bell,
  Briefcase,
  Check,
  CornerDownLeft,
  Eye,
  Flame,
  Home,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import type {
  CaptureItem,
  ItemKind,
  ItemLane,
  ItemPriority,
  ItemSpace,
  StepEntry,
} from '../types';
import {
  applyNaturalCommand,
  buildPresetRemindAt,
  formatRelativeTime,
  formatRemindLabel,
  parseSteps,
  serializeSteps,
  smartExtractFromItem,
  toDateTimeLocalValue,
} from '../utils/parser';
import { useImeGuard } from '../utils/ime';

interface DetailDrawerProps {
  item: CaptureItem;
  onAutoSave: (
    itemId: string,
    patch: Partial<Omit<CaptureItem, 'id' | 'ownerId' | 'createdAt'>>
  ) => Promise<void>;
  onDelete: (item: CaptureItem) => Promise<void>;
  onClose: () => void;
}

const LANE_OPTIONS: Array<{ value: ItemLane; label: string }> = [
  { value: 'now', label: '此刻做' },
  { value: 'todo', label: '待做' },
  { value: 'watch', label: '留意' },
  { value: 'done', label: '已完成' },
];

const QUICK_SOURCES = ['微信', '飞书', '钉钉', '电话', '当面', '邮件'];

export function DetailDrawer({
  item,
  onAutoSave,
  onDelete,
  onClose,
}: DetailDrawerProps) {
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note);
  const [resumeNote, setResumeNote] = useState(item.resumeNote);
  const [steps, setSteps] = useState<StepEntry[]>(() => parseSteps(item.steps));
  const [newStep, setNewStep] = useState('');

  const [commandText, setCommandText] = useState('');
  const [commandFeedback, setCommandFeedback] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<'saved' | 'saving'>('saved');

  // Lightweight inline micro-popovers (never shown as permanent form boxes)
  const [showRemindPicker, setShowRemindPicker] = useState(false);
  const [showPersonInput, setShowPersonInput] = useState(false);
  const [personDraft, setPersonDraft] = useState(item.person);
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [sourceDraft, setSourceDraft] = useState(item.source);

  // Independent IME guards so composing Chinese never fires auto-save or Enter submits
  const textIme = useImeGuard();
  const stepEditIme = useImeGuard();
  const newStepIme = useImeGuard();
  const personIme = useImeGuard();
  const sourceIme = useImeGuard();
  const commandIme = useImeGuard();

  const debounceRef = useRef<number | null>(null);
  const stepDebounceRef = useRef<number | null>(null);
  const dirtyTextRef = useRef(false);
  const dirtyStepsRef = useRef(false);
  const latestTextRef = useRef({ title: item.title, note: item.note, resumeNote: item.resumeNote });
  const latestStepsRef = useRef<StepEntry[]>(parseSteps(item.steps));

  const titleRef = useRef<HTMLTextAreaElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const newStepInputRef = useRef<HTMLInputElement>(null);

  // Keep refs fresh for clean flush on blur / close
  latestTextRef.current = { title, note, resumeNote };
  latestStepsRef.current = steps;

  // Only reset local editing buffers when opening a different item!
  // Never stomp active Chinese input when Firestore echoes our own save back.
  useEffect(() => {
    setTitle(item.title);
    setNote(item.note);
    setResumeNote(item.resumeNote);
    setSteps(parseSteps(item.steps));
    setPersonDraft(item.person);
    setSourceDraft(item.source);
    dirtyTextRef.current = false;
    dirtyStepsRef.current = false;
    setShowRemindPicker(false);
    setShowPersonInput(false);
    setShowSourcePicker(false);
  }, [item.id]);

  // Sync external updates only when remote steps actually differ and user isn't editing/composing
  useEffect(() => {
    if (
      !dirtyStepsRef.current &&
      !stepEditIme.isComposing() &&
      item.steps !== serializeSteps(latestStepsRef.current)
    ) {
      setSteps(parseSteps(item.steps));
    }
  }, [item.steps, stepEditIme]);

  // Auto-resize title & note smoothly
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [title]);

  useEffect(() => {
    const el = noteRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(120, el.scrollHeight)}px`;
  }, [note]);

  const commitPatch = useCallback(
    async (patch: Partial<Omit<CaptureItem, 'id' | 'ownerId' | 'createdAt'>>) => {
      setSyncState('saving');
      try {
        await onAutoSave(item.id, patch);
      } finally {
        setSyncState('saved');
      }
    },
    [item.id, onAutoSave]
  );

  const flushTextChanges = useCallback(() => {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (!dirtyTextRef.current || textIme.isComposing()) return;
    const { title: curTitle, note: curNote, resumeNote: curResume } = latestTextRef.current;
    const cleanTitle = curTitle.trim();
    if (!cleanTitle) return;
    dirtyTextRef.current = false;
    void commitPatch({
      title: cleanTitle,
      note: curNote.trim(),
      resumeNote: curResume.trim(),
    });
  }, [commitPatch, textIme]);

  const scheduleTextSave = useCallback(() => {
    dirtyTextRef.current = true;
    // Do NOT trigger debounced network saves mid-Pinyin composition!
    if (textIme.isComposing()) return;
    setSyncState('saving');
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      flushTextChanges();
    }, 750);
  }, [flushTextChanges, textIme]);

  const flushStepChanges = useCallback(() => {
    if (stepDebounceRef.current) {
      window.clearTimeout(stepDebounceRef.current);
      stepDebounceRef.current = null;
    }
    if (!dirtyStepsRef.current || stepEditIme.isComposing()) return;
    dirtyStepsRef.current = false;
    void commitPatch({ steps: serializeSteps(latestStepsRef.current) });
  }, [commitPatch, stepEditIme]);

  const scheduleStepSave = useCallback(() => {
    dirtyStepsRef.current = true;
    if (stepEditIme.isComposing()) return;
    setSyncState('saving');
    if (stepDebounceRef.current) {
      window.clearTimeout(stepDebounceRef.current);
    }
    stepDebounceRef.current = window.setTimeout(() => {
      flushStepChanges();
    }, 650);
  }, [flushStepChanges, stepEditIme]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      if (stepDebounceRef.current) window.clearTimeout(stepDebounceRef.current);
    };
  }, []);

  function handleSafeClose() {
    flushTextChanges();
    flushStepChanges();
    onClose();
  }

  // Detect whether prose has unextracted metadata/steps we can organize in 1 tap
  const extractSuggestion = useMemo(
    () =>
      smartExtractFromItem({
        ...item,
        title,
        note,
        steps: serializeSteps(steps),
      }),
    [item, title, note, steps]
  );

  async function handleLaneSwitch(nextLane: ItemLane) {
    const nowIso = new Date().toISOString();
    const isNowOrDone = nextLane === 'now' || nextLane === 'done';
    const nextInterrupted = isNowOrDone ? false : item.interrupted;
    const nextInterruptedAt = nextInterrupted ? item.interruptedAt || nowIso : '';
    const nextCompletedAt = nextLane === 'done' ? item.completedAt || nowIso : '';
    const nextKind: ItemKind =
      nextLane === 'watch' && item.kind === 'action' ? 'info' : item.kind;
    await commitPatch({
      lane: nextLane,
      kind: nextKind,
      completedAt: nextCompletedAt,
      interrupted: nextInterrupted,
      interruptedAt: nextInterruptedAt,
    });
  }

  async function toggleUrgent() {
    const next: ItemPriority = item.priority === 'urgent' ? 'normal' : 'urgent';
    await commitPatch({ priority: next });
  }

  async function cycleSpace() {
    const next: ItemSpace =
      item.space === 'general' ? 'work' : item.space === 'work' ? 'life' : 'general';
    await commitPatch({ space: next });
  }

  async function toggleWatchKind() {
    const next: ItemKind = item.kind === 'waiting' ? 'info' : 'waiting';
    await commitPatch({ kind: next });
  }

  async function setRemind(iso: string) {
    setShowRemindPicker(false);
    await commitPatch({ remindAt: iso });
  }

  async function commitPerson(val: string) {
    setShowPersonInput(false);
    await commitPatch({ person: val.trim() });
  }

  async function commitSource(val: string) {
    setShowSourcePicker(false);
    await commitPatch({ source: val.trim() });
  }

  async function toggleStepAt(index: number) {
    const next = steps.map((s, i) => (i === index ? { ...s, done: !s.done } : s));
    setSteps(next);
    latestStepsRef.current = next;
    dirtyStepsRef.current = false;
    await commitPatch({ steps: serializeSteps(next) });
  }

  function handleStepTextChange(index: number, nextText: string) {
    const next = steps.map((s, i) => (i === index ? { ...s, text: nextText } : s));
    setSteps(next);
    latestStepsRef.current = next;
    scheduleStepSave();
  }

  async function removeStepAt(index: number) {
    const next = steps.filter((_, i) => i !== index);
    setSteps(next);
    latestStepsRef.current = next;
    dirtyStepsRef.current = false;
    await commitPatch({ steps: serializeSteps(next) });
  }

  async function addNewStep() {
    const t = newStep.trim();
    if (!t) return;
    const next = [...steps, { id: `st-${Date.now()}-${Math.random()}`, text: t, done: false }];
    setSteps(next);
    latestStepsRef.current = next;
    setNewStep('');
    dirtyStepsRef.current = false;
    await commitPatch({ steps: serializeSteps(next) });
    newStepInputRef.current?.focus();
  }

  async function handleSmartExtract() {
    if (!extractSuggestion) return;
    flushTextChanges();
    flushStepChanges();
    if (extractSuggestion.patch.steps !== undefined) {
      const parsed = parseSteps(extractSuggestion.patch.steps);
      setSteps(parsed);
      latestStepsRef.current = parsed;
    }
    await commitPatch(extractSuggestion.patch);
    setCommandFeedback(`已自动整理：${extractSuggestion.summary.join(' · ')}`);
    window.setTimeout(() => setCommandFeedback(null), 3200);
  }

  async function handleCommandSubmit(e: FormEvent) {
    e.preventDefault();
    if (commandIme.isComposing() || !commandText.trim()) return;
    const result = applyNaturalCommand(
      { ...item, title, note, steps: serializeSteps(steps) },
      commandText
    );
    if (!result) return;
    setCommandText('');
    if (result.patch.note !== undefined) {
      setNote(result.patch.note);
      dirtyTextRef.current = false;
    }
    if (result.patch.steps !== undefined) {
      const parsed = parseSteps(result.patch.steps);
      setSteps(parsed);
      latestStepsRef.current = parsed;
      dirtyStepsRef.current = false;
    }
    await commitPatch(result.patch);
    setCommandFeedback(`已更新：${result.summary.join(' · ')}`);
    window.setTimeout(() => setCommandFeedback(null), 3200);
  }

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="自由事项画布"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleSafeClose();
      }}
    >
      <div className="drawer-panel fluid-canvas">
        {/* Top Slim Status & Sync Bar */}
        <div className="canvas-topbar">
          <div className="canvas-lane-pills" role="group" aria-label="快捷切换状态">
            {LANE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`canvas-lane-btn ${item.lane === opt.value ? 'active' : ''}`}
                onClick={() => void handleLaneSwitch(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="canvas-top-right">
            <span className="autosave-badge">
              {syncState === 'saving' ? '同步中…' : '已自动保存'}
            </span>
            <button
              type="button"
              className="icon-btn"
              style={{ color: 'var(--ink-muted)' }}
              onClick={() => void onDelete(item)}
              aria-label="删除此事项"
              title="删除（5秒内可撤回）"
            >
              <Trash2 size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={handleSafeClose}
              aria-label="关闭"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Freeform Paper Body */}
        <div className="canvas-body">
          {/* Borderless Hero Title — full Chinese IME composition support */}
          <textarea
            id="canvas-title-input"
            ref={titleRef}
            className="canvas-hero-title"
            rows={1}
            maxLength={200}
            value={title}
            onCompositionStart={textIme.onCompositionStart}
            onCompositionEnd={(e) => {
              textIme.onCompositionEnd(e);
              scheduleTextSave();
            }}
            onChange={(e) => {
              setTitle(e.target.value);
              scheduleTextSave();
            }}
            onBlur={flushTextChanges}
            placeholder="写下这件事…"
          />

          {/* Single Compact Interactive Tag Ribbon — zero dropdowns */}
          <div className="canvas-tag-ribbon">
            <button
              type="button"
              className={`chip ${item.priority === 'urgent' ? 'active-urgent' : ''}`}
              onClick={() => void toggleUrgent()}
            >
              <Flame size={12} />
              {item.priority === 'urgent' ? '急' : '标急'}
            </button>

            <button
              type="button"
              className={`chip ${
                item.space === 'work'
                  ? 'active-work'
                  : item.space === 'life'
                  ? 'active-life'
                  : ''
              }`}
              onClick={() => void cycleSpace()}
              title="点击切换工作/生活/通用"
            >
              {item.space === 'life' ? <Home size={12} /> : <Briefcase size={12} />}
              {item.space === 'work' ? '工作' : item.space === 'life' ? '生活' : '通用'}
            </button>

            {item.lane === 'watch' && (
              <button
                type="button"
                className="chip active-amber"
                onClick={() => void toggleWatchKind()}
                title="点击在「留意信息」和「等回复」间切换"
              >
                <Eye size={12} />
                {item.kind === 'waiting' ? '等回复' : '留意信息'}
              </button>
            )}

            {/* Reminder pill */}
            <button
              type="button"
              className={`chip ${item.remindAt ? 'active-amber' : ''}`}
              onClick={() => {
                setShowRemindPicker((v) => !v);
                setShowPersonInput(false);
                setShowSourcePicker(false);
              }}
            >
              <Bell size={12} />
              {item.remindAt ? formatRemindLabel(item.remindAt) : '+ 提醒'}
            </button>

            {/* Person pill */}
            {item.person && !showPersonInput ? (
              <button
                type="button"
                className="chip active-pine"
                onClick={() => {
                  setPersonDraft(item.person);
                  setShowPersonInput(true);
                  setShowRemindPicker(false);
                  setShowSourcePicker(false);
                }}
              >
                <UserRound size={12} /> @{item.person}
              </button>
            ) : (
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setShowPersonInput((v) => !v);
                  setShowRemindPicker(false);
                  setShowSourcePicker(false);
                }}
              >
                <UserRound size={12} /> + 人
              </button>
            )}

            {/* Source pill */}
            {item.source && !showSourcePicker ? (
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setSourceDraft(item.source);
                  setShowSourcePicker(true);
                  setShowRemindPicker(false);
                  setShowPersonInput(false);
                }}
              >
                <MessageSquare size={12} /> {item.source}
              </button>
            ) : (
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setShowSourcePicker((v) => !v);
                  setShowRemindPicker(false);
                  setShowPersonInput(false);
                }}
              >
                <MessageSquare size={12} /> + 来源
              </button>
            )}
          </div>

          {/* Inline Micro-Popovers */}
          {showRemindPicker && (
            <div className="inline-popover-strip">
              <button
                type="button"
                className="chip"
                onClick={() => void setRemind(buildPresetRemindAt('30m'))}
              >
                30分钟后
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => void setRemind(buildPresetRemindAt('2h'))}
              >
                2小时后
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => void setRemind(buildPresetRemindAt('tonight'))}
              >
                今晚 18:00
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => void setRemind(buildPresetRemindAt('tomorrow9'))}
              >
                明早 09:00
              </button>
              <input
                type="datetime-local"
                className="micro-date-input"
                value={toDateTimeLocalValue(item.remindAt)}
                onChange={(e) => {
                  if (e.target.value) {
                    void setRemind(new Date(e.target.value).toISOString());
                  }
                }}
              />
              {item.remindAt && (
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ fontSize: 12, padding: '3px 8px' }}
                  onClick={() => void setRemind('')}
                >
                  清除
                </button>
              )}
            </div>
          )}

          {showPersonInput && (
            <div className="inline-popover-strip">
              <input
                type="text"
                className="micro-inline-input"
                maxLength={60}
                autoFocus
                value={personDraft}
                onCompositionStart={personIme.onCompositionStart}
                onCompositionEnd={personIme.onCompositionEnd}
                onChange={(e) => setPersonDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !personIme.isImeEvent(e)) {
                    e.preventDefault();
                    void commitPerson(personDraft);
                  }
                }}
                placeholder="输入相关人名字"
              />
              <button
                type="button"
                className="btn-primary"
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => void commitPerson(personDraft)}
              >
                确定
              </button>
              {item.person && (
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ fontSize: 12, padding: '3px 8px' }}
                  onClick={() => void commitPerson('')}
                >
                  清除
                </button>
              )}
            </div>
          )}

          {showSourcePicker && (
            <div className="inline-popover-strip">
              {QUICK_SOURCES.map((src) => (
                <button
                  key={src}
                  type="button"
                  className={`chip ${item.source === src ? 'active-pine' : ''}`}
                  onClick={() => void commitSource(item.source === src ? '' : src)}
                >
                  {src}
                </button>
              ))}
              <input
                type="text"
                className="micro-inline-input"
                style={{ width: 110 }}
                maxLength={40}
                value={sourceDraft}
                onCompositionStart={sourceIme.onCompositionStart}
                onCompositionEnd={sourceIme.onCompositionEnd}
                onChange={(e) => setSourceDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !sourceIme.isImeEvent(e)) {
                    e.preventDefault();
                    void commitSource(sourceDraft);
                  }
                }}
                placeholder="自定义来源"
              />
              {sourceDraft.trim() && (
                <button
                  type="button"
                  className="btn-primary"
                  style={{ padding: '4px 9px', fontSize: 12 }}
                  onClick={() => void commitSource(sourceDraft)}
                >
                  确定
                </button>
              )}
            </div>
          )}

          {/* Interrupted Breadcrumb (only if relevant) */}
          {(item.interrupted || resumeNote) && (
            <div className="canvas-resume-box">
              <span className="meta-pill overdue">断点</span>
              <input
                type="text"
                className="canvas-resume-input"
                maxLength={300}
                value={resumeNote}
                onCompositionStart={textIme.onCompositionStart}
                onCompositionEnd={(e) => {
                  textIme.onCompositionEnd(e);
                  scheduleTextSave();
                }}
                onChange={(e) => {
                  setResumeNote(e.target.value);
                  scheduleTextSave();
                }}
                onBlur={flushTextChanges}
                placeholder="记一句停在哪里…"
              />
            </div>
          )}

          {/* Freeform Paper Notes Canvas */}
          <textarea
            id="canvas-note-input"
            ref={noteRef}
            className="canvas-freeform-note"
            maxLength={2000}
            value={note}
            onCompositionStart={textIme.onCompositionStart}
            onCompositionEnd={(e) => {
              textIme.onCompositionEnd(e);
              scheduleTextSave();
            }}
            onChange={(e) => {
              setNote(e.target.value);
              scheduleTextSave();
            }}
            onBlur={flushTextChanges}
            placeholder="这里像便签纸一样随便写或粘贴聊天原文、电话、要点、思考… 写完直接关掉，自动保存。"
          />

          {/* Smart 1-Tap Extract Suggestion */}
          {extractSuggestion && (
            <button
              id="canvas-smart-extract-btn"
              type="button"
              className="smart-extract-pill"
              onClick={() => void handleSmartExtract()}
            >
              <Sparkles size={13} />
              <span>
                发现可自动整理的内容：{extractSuggestion.summary.join(' · ')}（点此一键补全）
              </span>
            </button>
          )}

          {/* Directly Editable Inline Steps Checklist */}
          <div className="canvas-steps-block">
            {steps.length > 0 && (
              <div className="editable-steps-list" aria-label="可编辑子步骤列表">
                {steps.map((step, idx) => (
                  <div
                    key={step.id}
                    className={`editable-step-row ${step.done ? 'done' : ''}`}
                  >
                    <button
                      type="button"
                      className="editable-step-check"
                      onClick={() => void toggleStepAt(idx)}
                      aria-label={step.done ? `取消完成「${step.text}」` : `完成「${step.text}」`}
                      title={step.done ? '标记未完成' : '标记完成'}
                    >
                      <span className="step-box">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    </button>

                    <input
                      type="text"
                      className="editable-step-input"
                      maxLength={120}
                      value={step.text}
                      aria-label={`编辑第 ${idx + 1} 步`}
                      onCompositionStart={stepEditIme.onCompositionStart}
                      onCompositionEnd={(e) => {
                        stepEditIme.onCompositionEnd(e);
                        scheduleStepSave();
                      }}
                      onChange={(e) => handleStepTextChange(idx, e.target.value)}
                      onBlur={() => {
                        if (!step.text.trim()) {
                          void removeStepAt(idx);
                        } else {
                          flushStepChanges();
                        }
                      }}
                      onKeyDown={(e) => {
                        if (stepEditIme.isImeEvent(e)) return;
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          flushStepChanges();
                          newStepInputRef.current?.focus();
                        } else if (e.key === 'Backspace' && step.text === '') {
                          e.preventDefault();
                          void removeStepAt(idx);
                        }
                      }}
                    />

                    <button
                      type="button"
                      className="icon-btn editable-step-del"
                      onClick={() => void removeStepAt(idx)}
                      aria-label="删除步骤"
                      title="删除"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="canvas-add-step-row">
              <Plus size={14} color="var(--ink-muted)" style={{ flexShrink: 0 }} />
              <input
                id="canvas-add-step-input"
                ref={newStepInputRef}
                type="text"
                maxLength={120}
                value={newStep}
                onCompositionStart={newStepIme.onCompositionStart}
                onCompositionEnd={newStepIme.onCompositionEnd}
                onChange={(e) => setNewStep(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (newStepIme.isImeEvent(e)) return;
                    e.preventDefault();
                    void addNewStep();
                  }
                }}
                placeholder="拆一小步…（点已有步骤文字即可直接修改）"
              />
              {newStep.trim() && (
                <button
                  id="canvas-add-step-btn"
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => void addNewStep()}
                >
                  添加
                </button>
              )}
            </div>
          </div>

          <div className="canvas-meta-foot tabular">
            创建于 {formatRelativeTime(item.createdAt)} · 最近更新 {formatRelativeTime(item.updatedAt)}
          </div>
        </div>

        {/* Sticky Bottom One-Sentence AI Command Bar */}
        <form className="canvas-command-bar" onSubmit={handleCommandSubmit}>
          {commandFeedback && (
            <div className="command-feedback" role="status">
              <Sparkles size={12} /> {commandFeedback}
            </div>
          )}
          <div className="canvas-command-row">
            <Sparkles size={15} color="var(--pine)" style={{ flexShrink: 0 }} />
            <input
              id="canvas-ai-command"
              type="text"
              maxLength={200}
              value={commandText}
              onCompositionStart={commandIme.onCompositionStart}
              onCompositionEnd={commandIme.onCompositionEnd}
              onChange={(e) => setCommandText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && commandIme.isImeEvent(e)) {
                  e.preventDefault();
                }
              }}
              placeholder="一句话快改… 如「明早10点提醒 等王总回复 急」"
            />
            <button
              type="submit"
              className="btn-primary"
              style={{ padding: '6px 11px', fontSize: 12.5 }}
              disabled={!commandText.trim()}
            >
              执行 <CornerDownLeft size={13} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
