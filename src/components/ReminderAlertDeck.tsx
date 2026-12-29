import { BellRing, Check, Clock, Zap } from 'lucide-react';
import type { CaptureItem } from '../types';
import { formatRemindLabel } from '../utils/parser';

interface ReminderAlertDeckProps {
  dueItems: CaptureItem[];
  notifPermission: NotificationPermission | 'unsupported';
  onRequestNotif: () => void;
  onComplete: (item: CaptureItem) => void;
  onFocus: (item: CaptureItem) => void;
  onSnoozeMinutes: (item: CaptureItem, mins: number) => void;
  onDismiss: (item: CaptureItem) => void;
  onSelect: (item: CaptureItem) => void;
}

export function ReminderAlertDeck({
  dueItems,
  notifPermission,
  onRequestNotif,
  onComplete,
  onFocus,
  onSnoozeMinutes,
  onDismiss,
  onSelect,
}: ReminderAlertDeckProps) {
  if (dueItems.length === 0) return null;

  return (
    <section className="due-deck" role="alert" aria-live="assertive" aria-label="到点提醒">
      <div className="due-deck-head">
        <div className="due-deck-title">
          <span className="due-pulse-ring" aria-hidden="true" />
          <BellRing size={15} />
          <span>有 {dueItems.length} 件事已到提醒时间</span>
        </div>

        {notifPermission === 'default' && (
          <button
            type="button"
            className="due-enable-notif-btn"
            onClick={onRequestNotif}
          >
            开启系统弹窗通知
          </button>
        )}
      </div>

      <div className="due-deck-list">
        {dueItems.map((item) => (
          <div key={item.id} className="due-item-row">
            <button
              type="button"
              className="due-item-main"
              onClick={() => onSelect(item)}
            >
              <span className="due-item-title">{item.title}</span>
              <span className="due-item-meta tabular">
                原定 {formatRemindLabel(item.remindAt)}
                {item.person ? ` · @${item.person}` : ''}
                {item.lane === 'watch' ? ' · 留意雷达' : ''}
              </span>
            </button>

            <div className="due-item-actions">
              {item.lane !== 'now' && (
                <button
                  type="button"
                  className="due-btn primary"
                  onClick={() => onFocus(item)}
                  title="拉上专注台立刻处理"
                >
                  <Zap size={12} /> 立刻专注
                </button>
              )}
              <button
                type="button"
                className="due-btn"
                onClick={() => onSnoozeMinutes(item, 10)}
              >
                <Clock size={12} /> +10分
              </button>
              <button
                type="button"
                className="due-btn"
                onClick={() => onSnoozeMinutes(item, 60)}
              >
                +1小时
              </button>
              <button
                type="button"
                className="due-btn done"
                onClick={() => onComplete(item)}
              >
                <Check size={12} /> 搞定
              </button>
              <button
                type="button"
                className="due-btn ghost"
                onClick={() => onDismiss(item)}
              >
                知道了
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
