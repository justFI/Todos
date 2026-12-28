import { useEffect, useState, type FormEvent } from 'react';
import { Bell, Check, Plus, Trash2, X } from 'lucide-react';
import type {
  CaptureItem,
  ItemKind,
  ItemLane,
  ItemPriority,
  ItemSpace,
  StepEntry,
} from '../types';
import {
  buildPresetRemindAt,
  parseSteps,
  serializeSteps,
  toDateTimeLocalValue,
} from '../utils/parser';

interface DetailDrawerProps {
  item: CaptureItem;
  saving: boolean;
  onClose: () => void;
  onSave: (
    itemId: string,
    patch: {
      title: string;
      note: string;
      lane: ItemLane;
      kind: ItemKind;
      space: ItemSpace;
      priority: ItemPriority;
      person: string;
      source: string;
      resumeNote: string;
      remindAt: string;
      steps: string;
      completedAt: string;
      interrupted: boolean;
      interruptedAt: string;
    }
  ) => Promise<void>;
  onDelete: (item: CaptureItem) => Promise<void>;
}

const SOURCE_PRESETS = ['微信', '飞书', '钉钉', '电话', '当面', '邮件', '生活'];

export function DetailDrawer({
  item,
  saving,
  onClose,
  onSave,
  onDelete,
}: DetailDrawerProps) {
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note);
  const [lane, setLane] = useState<ItemLane>(item.lane);
  const [kind, setKind] = useState<ItemKind>(item.kind);
  const [space, setSpace] = useState<ItemSpace>(item.space);
  const [priority, setPriority] = useState<ItemPriority>(item.priority);
  const [person, setPerson] = useState(item.person);
  const [source, setSource] = useState(item.source);
  const [resumeNote, setResumeNote] = useState(item.resumeNote);
  const [remindLocal, setRemindLocal] = useState(toDateTimeLocalValue(item.remindAt));
  const [steps, setSteps] = useState<StepEntry[]>(() => parseSteps(item.steps));
  const [newStep, setNewStep] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setTitle(item.title);
    setNote(item.note);
    setLane(item.lane);
    setKind(item.kind);
    setSpace(item.space);
    setPriority(item.priority);
    setPerson(item.person);
    setSource(item.source);
    setResumeNote(item.resumeNote);
    setRemindLocal(toDateTimeLocalValue(item.remindAt));
    setSteps(parseSteps(item.steps));
    setConfirmDelete(false);
  }, [item]);

  function addStep() {
    const t = newStep.trim();
    if (!t) return;
    setSteps((prev) => [...prev, { id: `new-${Date.now()}`, text: t, done: false }]);
    setNewStep('');
  }

  function applyPreset(preset: '2h' | 'tonight' | 'tomorrow9') {
    setRemindLocal(toDateTimeLocalValue(buildPresetRemindAt(preset)));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || saving) return;
    const nowIso = new Date().toISOString();
    const remindAt = remindLocal ? new Date(remindLocal).toISOString() : '';
    const isNowOrDone = lane === 'now' || lane === 'done';
    const nextInterrupted = isNowOrDone ? false : item.interrupted;
    const nextInterruptedAt = nextInterrupted ? item.interruptedAt || nowIso : '';
    const nextCompletedAt = lane === 'done' ? item.completedAt || nowIso : '';
    await onSave(item.id, {
      title: title.trim(),
      note: note.trim(),
      lane,
      kind,
      space,
      priority,
      person: person.trim(),
      source: source.trim(),
      resumeNote: resumeNote.trim(),
      remindAt,
      steps: serializeSteps(steps),
      completedAt: nextCompletedAt,
      interrupted: nextInterrupted,
      interruptedAt: nextInterruptedAt,
    });
  }

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="drawer-panel" onSubmit={handleSubmit}>
        <div className="drawer-head">
          <h2 id="detail-drawer-title" className="modal-title" style={{ fontSize: 16 }}>
            事项详情
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="关闭详情"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <div className="field-group">
            <label className="field-label" htmlFor="drawer-title">
              事项内容
            </label>
            <input
              id="drawer-title"
              className="field-input"
              type="text"
              maxLength={200}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="drawer-lane">
                所在状态
              </label>
              <select
                id="drawer-lane"
                className="field-select"
                value={lane}
                onChange={(e) => setLane(e.target.value as ItemLane)}
              >
                <option value="now">此刻在做</option>
                <option value="todo">待做清单</option>
                <option value="watch">留意 / 等回复</option>
                <option value="done">已完成</option>
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="drawer-kind">
                性质
              </label>
              <select
                id="drawer-kind"
                className="field-select"
                value={kind}
                onChange={(e) => setKind(e.target.value as ItemKind)}
              >
                <option value="action">需要处理</option>
                <option value="info">留意信息</option>
                <option value="waiting">等人回复</option>
              </select>
            </div>
          </div>

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="drawer-space">
                归类
              </label>
              <select
                id="drawer-space"
                className="field-select"
                value={space}
                onChange={(e) => setSpace(e.target.value as ItemSpace)}
              >
                <option value="general">通用</option>
                <option value="work">工作</option>
                <option value="life">生活</option>
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="drawer-priority">
                轻重缓急
              </label>
              <select
                id="drawer-priority"
                className="field-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as ItemPriority)}
              >
                <option value="urgent">马上处理（急）</option>
                <option value="normal">正常</option>
                <option value="low">不急 / 稍后</option>
              </select>
            </div>
          </div>

          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="drawer-person">
                相关人（谁找我 / 等谁）
              </label>
              <input
                id="drawer-person"
                className="field-input"
                type="text"
                maxLength={60}
                value={person}
                onChange={(e) => setPerson(e.target.value)}
                placeholder="例如：张经理"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="drawer-source">
                信息来源
              </label>
              <input
                id="drawer-source"
                className="field-input"
                type="text"
                maxLength={40}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="例如：微信 / 飞书"
              />
            </div>
          </div>

          <div className="capture-chips" aria-label="快捷来源选择">
            {SOURCE_PRESETS.map((src) => (
              <button
                key={src}
                type="button"
                className={`chip ${source === src ? 'active-pine' : ''}`}
                onClick={() => setSource(source === src ? '' : src)}
              >
                {src}
              </button>
            ))}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="drawer-remind">
              <Bell size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
              回看 / 提醒时间
            </label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                id="drawer-remind"
                className="field-input"
                type="datetime-local"
                value={remindLocal}
                onChange={(e) => setRemindLocal(e.target.value)}
              />
              {remindLocal && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setRemindLocal('')}
                >
                  清除
                </button>
              )}
            </div>
            <div className="capture-chips" style={{ marginTop: 4 }}>
              <button type="button" className="chip" onClick={() => applyPreset('2h')}>
                2小时后
              </button>
              <button type="button" className="chip" onClick={() => applyPreset('tonight')}>
                今晚 18:00
              </button>
              <button type="button" className="chip" onClick={() => applyPreset('tomorrow9')}>
                明早 09:00
              </button>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="drawer-resume">
              中断断点备忘（停在哪里了）
            </label>
            <input
              id="drawer-resume"
              className="field-input"
              type="text"
              maxLength={300}
              value={resumeNote}
              onChange={(e) => setResumeNote(e.target.value)}
              placeholder="选填：记录当前做到哪一步，方便被打断后秒接上"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="drawer-note">
              详细备注 / 原始消息
            </label>
            <textarea
              id="drawer-note"
              className="field-textarea"
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="粘贴聊天原文、要点、电话号码或处理结果"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="drawer-new-step">
              拆解小步骤
            </label>
            {steps.length > 0 && (
              <div className="inline-steps">
                {steps.map((step, idx) => (
                  <div
                    key={step.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      className={`inline-step-btn ${step.done ? 'done' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() =>
                        setSteps((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, done: !s.done } : s))
                        )
                      }
                    >
                      <span className="step-box">
                        <Check size={10} strokeWidth={3} />
                      </span>
                      <span>{step.text}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="删除步骤"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                id="drawer-new-step"
                className="field-input"
                type="text"
                maxLength={120}
                value={newStep}
                onChange={(e) => setNewStep(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addStep();
                  }
                }}
                placeholder="添加一个小步骤，回车确认"
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={addStep}
                disabled={!newStep.trim()}
              >
                <Plus size={14} /> 添加
              </button>
            </div>
          </div>
        </div>

        <div className="drawer-foot">
          {!confirmDelete ? (
            <button
              type="button"
              className="btn-ghost"
              style={{ color: 'var(--terracotta)' }}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={14} /> 删除
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn-terracotta"
                onClick={() => void onDelete(item)}
              >
                确认删除
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setConfirmDelete(false)}
              >
                取消
              </button>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              关闭
            </button>
            <button
              id="drawer-save-btn"
              type="submit"
              className="btn-primary"
              disabled={!title.trim() || saving}
            >
              {saving ? '保存中…' : '保存修改'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
