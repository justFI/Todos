import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Bell,
  Briefcase,
  ClipboardPaste,
  CornerDownLeft,
  Eye,
  Flame,
  Home,
  ListChecks,
  Mic,
  MicOff,
  Sparkles,
  Target,
  UserRound,
  X,
} from 'lucide-react';
import type { ItemKind, ItemLane, ItemPriority, ItemSpace } from '../types';
import {
  detectMultiItems,
  formatRemindLabel,
  parseQuickCapture,
  parseSteps,
} from '../utils/parser';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface CaptureSubmitPayload {
  title: string;
  note: string;
  lane: ItemLane;
  kind: ItemKind;
  space: ItemSpace;
  priority: ItemPriority;
  person: string;
  source: string;
  remindAt: string;
  steps: string;
}

interface CaptureBarProps {
  defaultSpace: ItemSpace;
  defaultLane?: ItemLane;
  inputId?: string;
  autoFocus?: boolean;
  submitting?: boolean;
  externalFocusTrigger?: number;
  onSubmit: (payload: CaptureSubmitPayload) => Promise<boolean>;
  onSubmitBatch?: (payloads: CaptureSubmitPayload[]) => Promise<boolean>;
}

export function CaptureBar({
  defaultSpace,
  defaultLane = 'todo',
  inputId = 'quick-capture-input',
  autoFocus = false,
  submitting = false,
  externalFocusTrigger = 0,
  onSubmit,
  onSubmitBatch,
}: CaptureBarProps) {
  const [text, setText] = useState('');
  const [overrideLane, setOverrideLane] = useState<ItemLane | null>(
    defaultLane === 'watch' ? 'watch' : null
  );
  const [overrideKind, setOverrideKind] = useState<ItemKind | null>(
    defaultLane === 'watch' ? 'info' : null
  );
  const [overrideSpace, setOverrideSpace] = useState<ItemSpace | null>(
    defaultSpace !== 'general' ? defaultSpace : null
  );
  const [overridePriority, setOverridePriority] = useState<ItemPriority | null>(null);
  const [dismissRemind, setDismissRemind] = useState(false);
  const [dismissPerson, setDismissPerson] = useState(false);
  const [recording, setRecording] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  useEffect(() => {
    setOverrideSpace(defaultSpace !== 'general' ? defaultSpace : null);
  }, [defaultSpace]);

  useEffect(() => {
    setOverrideLane(defaultLane === 'watch' ? 'watch' : null);
    setOverrideKind(defaultLane === 'watch' ? 'info' : null);
  }, [defaultLane]);

  useEffect(() => {
    if (autoFocus) {
      textareaRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    if (externalFocusTrigger > 0) {
      textareaRef.current?.focus();
    }
  }, [externalFocusTrigger]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(180, Math.max(34, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 180 ? 'auto' : 'hidden';
  }, [text]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const parsed = useMemo(() => {
    const res = parseQuickCapture(text, {
      lane: overrideLane ?? 'todo',
      kind: overrideKind ?? (overrideLane === 'watch' ? 'info' : 'action'),
      space: overrideSpace ?? 'general',
      priority: overridePriority ?? 'normal',
      manualLane: overrideLane !== null,
      manualSpace: overrideSpace !== null,
      manualPriority: overridePriority !== null,
    });
    return {
      ...res,
      remindAt: dismissRemind ? '' : res.remindAt,
      remindLabel: dismissRemind ? '' : res.remindLabel,
      person: dismissPerson ? '' : res.person,
    };
  }, [
    text,
    overrideLane,
    overrideKind,
    overrideSpace,
    overridePriority,
    dismissRemind,
    dismissPerson,
  ]);

  const multiItems = useMemo(() => {
    if (!onSubmitBatch) return [];
    return detectMultiItems(text, overrideSpace ?? 'general');
  }, [text, overrideSpace, onSubmitBatch]);

  const parsedStepCount = useMemo(() => parseSteps(parsed.steps).length, [parsed.steps]);

  function resetAll() {
    setText('');
    setOverridePriority(null);
    setDismissRemind(false);
    setDismissPerson(false);
    if (defaultLane !== 'watch') {
      setOverrideLane(null);
      setOverrideKind(null);
    }
    setOverrideSpace(defaultSpace !== 'general' ? defaultSpace : null);
    textareaRef.current?.focus();
  }

  function cycleLane() {
    if (parsed.lane === 'todo') {
      setOverrideLane('now');
      setOverrideKind('action');
    } else if (parsed.lane === 'now') {
      setOverrideLane('watch');
      setOverrideKind('info');
    } else if (parsed.lane === 'watch' && parsed.kind === 'info') {
      setOverrideLane('watch');
      setOverrideKind('waiting');
    } else {
      setOverrideLane('todo');
      setOverrideKind('action');
    }
  }

  function cycleSpace() {
    if (parsed.space === 'general') setOverrideSpace('work');
    else if (parsed.space === 'work') setOverrideSpace('life');
    else setOverrideSpace('general');
  }

  async function handlePaste() {
    try {
      const clipText = (await navigator.clipboard.readText()).trim();
      if (!clipText) return;
      setText((prev) => (prev ? `${prev}\n${clipText}` : clipText));
      setDismissRemind(false);
      setDismissPerson(false);
      textareaRef.current?.focus();
    } catch {
      textareaRef.current?.focus();
    }
  }

  function toggleVoice() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (recording && recognitionRef.current) {
      recognitionRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'zh-CN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setText((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setRecording(false);
      rec.onend = () => setRecording(false);
      recognitionRef.current = rec;
      setRecording(true);
      rec.start();
    } catch {
      setRecording(false);
    }
  }

  async function doSubmitSingle() {
    if (!text.trim() || submitting) return;
    const ok = await onSubmit({
      title: parsed.title,
      note: parsed.note,
      lane: parsed.lane,
      kind: parsed.kind,
      space: parsed.space,
      priority: parsed.priority,
      person: parsed.person,
      source: parsed.source,
      remindAt: parsed.remindAt,
      steps: parsed.steps,
    });
    if (ok) resetAll();
  }

  async function doSubmitMulti() {
    if (!onSubmitBatch || multiItems.length < 2 || submitting) return;
    const payloads: CaptureSubmitPayload[] = multiItems.map((m) => ({
      title: m.title,
      note: m.note,
      lane: m.lane,
      kind: m.kind,
      space: m.space,
      priority: m.priority,
      person: m.person,
      source: m.source,
      remindAt: m.remindAt,
      steps: m.steps,
    }));
    const ok = await onSubmitBatch(payloads);
    if (ok) resetAll();
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void doSubmitSingle();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void doSubmitSingle();
    }
  }

  const lanePillLabel =
    parsed.lane === 'now'
      ? '此刻做'
      : parsed.lane === 'watch'
      ? parsed.kind === 'waiting'
        ? '等回复'
        : '留意'
      : '待做';

  const hasTyped = text.trim().length > 0;

  return (
    <form className="capture-box" onSubmit={handleFormSubmit} aria-label="自由快记">
      <div className="capture-top-row" style={{ alignItems: 'flex-start' }}>
        <textarea
          id={inputId}
          ref={textareaRef}
          className="capture-input capture-textarea"
          rows={1}
          maxLength={2200}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (!e.target.value.trim()) {
              setDismissRemind(false);
              setDismissPerson(false);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder="随便写、说或粘贴整段聊天… 回车秒接住"
        />

        <div className="capture-submit-group">
          {hasTyped && (
            <button
              type="button"
              className="icon-btn"
              onClick={resetAll}
              aria-label="清空输入"
              title="清空"
            >
              <X size={16} />
            </button>
          )}
          <button
            id={`${inputId}-submit`}
            type="submit"
            className="btn-primary"
            disabled={!hasTyped || submitting}
          >
            <span>{submitting ? '接住中…' : '记下来'}</span>
            <CornerDownLeft size={14} />
          </button>
        </div>
      </div>

      {/* Live AI Smart Understanding Pills — clickable to adjust, zero form fields */}
      {hasTyped && (
        <div className="smart-strip" aria-live="polite">
          <span className="smart-strip-lead">
            <Sparkles size={12} /> 自动归类
          </span>

          <button
            type="button"
            className={`smart-tag ${
              parsed.lane === 'watch' ? 'amber' : 'pine'
            }`}
            onClick={cycleLane}
            title="点击切换放入位置"
          >
            {parsed.lane === 'now' ? <Target size={11} /> : null}
            {parsed.lane === 'watch' ? <Eye size={11} /> : null}
            {lanePillLabel}
          </button>

          {parsed.priority === 'urgent' ? (
            <button
              type="button"
              className="smart-tag urgent"
              onClick={() => setOverridePriority('normal')}
              title="点击取消紧急"
            >
              <Flame size={11} /> 急 ×
            </button>
          ) : null}

          {parsed.space !== 'general' ? (
            <button
              type="button"
              className={`smart-tag ${parsed.space === 'work' ? 'work' : 'life'}`}
              onClick={cycleSpace}
              title="点击切换工作/生活/通用"
            >
              {parsed.space === 'work' ? <Briefcase size={11} /> : <Home size={11} />}
              {parsed.space === 'work' ? '工作' : '生活'}
            </button>
          ) : null}

          {parsed.person ? (
            <button
              type="button"
              className="smart-tag"
              onClick={() => setDismissPerson(true)}
              title="点击移除相关人"
            >
              <UserRound size={11} /> @{parsed.person} ×
            </button>
          ) : null}

          {parsed.source ? (
            <span className="smart-tag">{parsed.source}</span>
          ) : null}

          {parsed.remindAt ? (
            <button
              type="button"
              className="smart-tag amber"
              onClick={() => setDismissRemind(true)}
              title="点击取消提醒时间"
            >
              <Bell size={11} /> {parsed.remindLabel || formatRemindLabel(parsed.remindAt)} ×
            </button>
          ) : null}

          {parsedStepCount > 0 ? (
            <span className="smart-tag pine">
              <ListChecks size={11} /> 自动拆出 {parsedStepCount} 步
            </span>
          ) : null}
        </div>
      )}

      {/* Multi-item brain dump auto-split suggestion */}
      {multiItems.length >= 2 && (
        <div className="split-suggest-card">
          <div className="split-suggest-head">
            <span className="split-suggest-title">
              <Sparkles size={13} /> 识别到 {multiItems.length} 件独立事项
            </span>
            <button
              id={`${inputId}-split-submit`}
              type="button"
              className="btn-primary"
              style={{ padding: '5px 11px', fontSize: 12.5 }}
              disabled={submitting}
              onClick={() => void doSubmitMulti()}
            >
              一键拆成 {multiItems.length} 条全接住
            </button>
          </div>
          <ul className="split-preview-list">
            {multiItems.slice(0, 4).map((m, i) => (
              <li key={`${m.title}-${i}`}>
                <span className={`split-badge ${m.lane === 'watch' ? 'amber' : 'pine'}`}>
                  {m.lane === 'now'
                    ? '此刻'
                    : m.lane === 'watch'
                    ? m.kind === 'waiting'
                      ? '等回复'
                      : '留意'
                    : '待做'}
                </span>
                <span className="split-item-text">{m.title}</span>
                {m.person && <span className="split-meta">@{m.person}</span>}
                {m.remindLabel && <span className="split-meta">{m.remindLabel}</span>}
              </li>
            ))}
            {multiItems.length > 4 && (
              <li style={{ color: 'var(--ink-muted)' }}>
                还有 {multiItems.length - 4} 条…
              </li>
            )}
          </ul>
        </div>
      )}

      {/* Minimal, calm utility bar */}
      <div className="capture-calm-bar">
        <div className="capture-chips">
          <button
            type="button"
            className={`chip ${parsed.lane === 'now' ? 'active-pine' : ''}`}
            onClick={() => {
              if (parsed.lane === 'now') {
                setOverrideLane('todo');
                setOverrideKind('action');
              } else {
                setOverrideLane('now');
                setOverrideKind('action');
              }
            }}
          >
            <Target size={12} /> 此刻做
          </button>
          <button
            type="button"
            className={`chip ${parsed.lane === 'watch' ? 'active-amber' : ''}`}
            onClick={() => {
              if (parsed.lane === 'watch') {
                setOverrideLane('todo');
                setOverrideKind('action');
              } else {
                setOverrideLane('watch');
                setOverrideKind('info');
              }
            }}
          >
            <Eye size={12} /> 留意/等回复
          </button>
          <button
            type="button"
            className={`chip ${parsed.priority === 'urgent' ? 'active-urgent' : ''}`}
            onClick={() =>
              setOverridePriority(parsed.priority === 'urgent' ? 'normal' : 'urgent')
            }
          >
            <Flame size={12} /> 急
          </button>
        </div>

        <div className="capture-right-inline">
          <button
            type="button"
            className="chip"
            onClick={() => void handlePaste()}
            title="粘贴整段聊天消息自动理解"
          >
            <ClipboardPaste size={12} /> 粘贴
          </button>
          {speechSupported && (
            <button
              type="button"
              className={`chip ${recording ? 'recording' : ''}`}
              onClick={toggleVoice}
              title={recording ? '停止语音听写' : '语音快记'}
            >
              {recording ? <MicOff size={12} /> : <Mic size={12} />}
              {recording ? '听写中…' : '语音'}
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
