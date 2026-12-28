import { useState, type FormEvent } from 'react';
import { X, Zap } from 'lucide-react';
import type { CaptureItem, ItemSpace } from '../types';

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
  const [resumeNote, setResumeNote] = useState(currentItem.resumeNote || '');
  const [urgentTitle, setUrgentTitle] = useState('');
  const [person, setPerson] = useState('');
  const [space, setSpace] = useState<ItemSpace>(currentItem.space);
  const [note, setNote] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!urgentTitle.trim() || submitting) return;
    await onConfirm(resumeNote.trim(), {
      title: urgentTitle.trim(),
      person: person.trim(),
      space,
      note: note.trim(),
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
              临时有急事插队
            </h2>
            <p className="modal-subtitle">
              我会把当前任务挂起并保留断点，等你忙完急事，第一时间提醒你回来接着做。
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

        <div
          style={{
            padding: '10px 13px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg-subtle)',
            fontSize: 13.5,
          }}
        >
          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 2 }}>
            将暂时挂起：
          </div>
          <div style={{ fontWeight: 600 }}>{currentItem.title}</div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="interrupt-resume-note">
            刚才停在哪里？（选填，5秒记一句防断片）
          </label>
          <input
            id="interrupt-resume-note"
            className="field-input"
            type="text"
            maxLength={300}
            value={resumeNote}
            onChange={(e) => setResumeNote(e.target.value)}
            placeholder="例如：写到第3页预算表 / 刚核对完第2条需求"
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="interrupt-urgent-title">
            现在突然要处理的急事 *
          </label>
          <input
            id="interrupt-urgent-title"
            className="field-input"
            type="text"
            maxLength={200}
            required
            autoFocus
            value={urgentTitle}
            onChange={(e) => setUrgentTitle(e.target.value)}
            placeholder="例如：立刻把测试账号发给客户"
          />
        </div>

        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="interrupt-person">
              谁找的你？（选填）
            </label>
            <input
              id="interrupt-person"
              className="field-input"
              type="text"
              maxLength={60}
              value={person}
              onChange={(e) => setPerson(e.target.value)}
              placeholder="例如：王总 / 客服"
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="interrupt-space">
              归属
            </label>
            <select
              id="interrupt-space"
              className="field-select"
              value={space}
              onChange={(e) => setSpace(e.target.value as ItemSpace)}
            >
              <option value="work">工作</option>
              <option value="life">生活</option>
              <option value="general">通用</option>
            </select>
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="interrupt-note">
            补充信息（选填）
          </label>
          <textarea
            id="interrupt-note"
            className="field-textarea"
            style={{ minHeight: 64 }}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="可粘贴对方刚发来的关键消息"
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
            disabled={!urgentTitle.trim() || submitting}
          >
            <Zap size={14} />
            {submitting ? '切换中…' : '挂起当前并切过去'}
          </button>
        </div>
      </form>
    </div>
  );
}
