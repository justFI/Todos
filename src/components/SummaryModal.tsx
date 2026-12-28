import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { CaptureItem } from '../types';
import { buildDailySummary } from '../utils/parser';

interface SummaryModalProps {
  items: CaptureItem[];
  onClose: () => void;
}

export function SummaryModal({ items, onClose }: SummaryModalProps) {
  const [copied, setCopied] = useState(false);
  const summaryText = buildDailySummary(items);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="summary-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="summary-modal-title" className="modal-title">
              今日事项小结
            </h2>
            <p className="modal-subtitle">
              一键复制，方便睡前复盘、发日报或同步给同事。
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

        <pre className="summary-pre">{summaryText}</pre>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn-secondary" onClick={onClose}>
            关闭
          </button>
          <button
            id="copy-summary-btn"
            type="button"
            className="btn-primary"
            onClick={() => void handleCopy()}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? '已复制到剪贴板' : '复制小结文本'}
          </button>
        </div>
      </div>
    </div>
  );
}
