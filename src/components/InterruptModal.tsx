import { useMemo, useState, type FormEvent } from 'react';
import { Sparkles, X, Zap } from 'lucide-react';
import type { CaptureItem, ItemSpace } from '../types';
import { parseQuickCapture } from '../utils/parser';
import { useImeGuard } from '../utils/ime';

interface InterruptModalProps {
  currentItem: CaptureItem;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (
    resumeNote: string,
    urgentDraft: {
      title: string;
      person: string;
      space: ItemSpace;
      note: string;
    }
  ) => Promise<void>;
}

export function InterruptModal({
  currentItem,
  submitting,
  onClose,
  onConfirm,
}: InterruptModalProps) {
  const [urgentRaw, setUrgentRaw] = useState('');
  const [resumeNote, setResumeNote] = useState(currentItem.resumeNote || '');
  const ime = useImeGuard();

  const parsedUrgent = useMemo(
    () =>
      parseQuickCapture(urgentRaw, {
        space: currentItem.space,
        priority: 'urgent',
        lane: 'now',
        manualLane: true,
        manualPriority: true,
      }),
    [urgentRaw, currentItem.space]
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (ime.isComposing() || !urgentRaw.trim() || submitting) return;
    await onConfirm(resumeNote.trim(), {
      title: parsedUrgent.title,
      person: parsedUrgent.person,
      space: parsedUrgent.space,
      note: parsedUrgent.note,
    });
  }

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="interrupt-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit}>
        <div className="modal-header">
          <div>
            <h2 id="interrupt-modal-title" className="modal-title">
              急事插队 · 2秒切过去
            </h2>
            <p className="modal-subtitle">
              正在做的「{currentItem.title.slice(0, 22)}」会自动挂起，忙完立刻提醒接回。
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <div className="field-group">
          <input
            id="interrupt-urgent-title"
            className="field-input"
            style={{ fontSize: 15.5, padding: '12px 14px' }}
            type="text"
            maxLength={200}
            required
            autoFocus
            value={urgentRaw}
            onCompositionStart={ime.onCompositionStart}
            onCompositionEnd={ime.onCompositionEnd}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && ime.isImeEvent(e)) {
                e.preventDefault();
              }
            }}
            onChange={(e) => setUrgentRaw(e.target.value)}
            placeholder="突然来什么急事？（直接写，如：张总急要测试账号，回车即切）"
          />
          {urgentRaw.trim() && (parsedUrgent.person || parsedUrgent.source) && (
            <div className="smart-strip" style={{ marginTop: 2 }}>
              <span className="smart-strip-lead">
                <Sparkles size={11} /> 已识别
              </span>
              {parsedUrgent.person && (
                <span className="smart-tag">@{parsedUrgent.person}</span>
              )}
              {parsedUrgent.source && (
                <span className="smart-tag">{parsedUrgent.source}</span>
              )}
            </div>
          )}
        </div>

        <div className="field-group">
          <input
            id="interrupt-resume-note"
            className="field-input"
            style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
            type="text"
            maxLength={300}
            value={resumeNote}
            onCompositionStart={ime.onCompositionStart}
            onCompositionEnd={ime.onCompositionEnd}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && ime.isImeEvent(e)) {
                e.preventDefault();
              }
            }}
            onChange={(e) => setResumeNote(e.target.value)}
            placeholder="选填：顺手记一句刚才停在哪里（比如：写到第3页数据）"
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="btn-secondary" onClick={onClose}>
            取消
          </button>
          <button
            id="interrupt-confirm-btn"
            type="submit"
            className="btn-primary"
            disabled={!urgentRaw.trim() || submitting}
          >
            <Zap size={14} />
            {submitting ? '切换中…' : '挂起当前并切过去'}
          </button>
        </div>
      </form>
    </div>
  );
}
