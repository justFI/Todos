import {
  ArrowRight,
  Bell,
  Check,
  Clock,
  Eye,
  Flame,
  ListChecks,
  RotateCcw,
  UserRound,
  Zap,
} from 'lucide-react';
import type { CaptureItem, StepEntry } from '../types';
import {
  buildPresetRemindAt,
  formatClockTime,
  formatRelativeTime,
  formatRemindLabel,
  isOverdue,
  isStaleWatch,
  parseSteps,
  serializeSteps,
} from '../utils/parser';

interface ItemCardProps {
  item: CaptureItem;
  variant?: 'stream' | 'radar' | 'done';
  focusedByKeyboard?: boolean;
  onComplete: (item: CaptureItem) => void;
  onRestore: (item: CaptureItem) => void;
  onMoveLane: (item: CaptureItem, lane: 'now' | 'todo' | 'watch') => void;
  onToggleUrgent?: (item: CaptureItem) => void;
  onSnooze: (item: CaptureItem, remindAt: string, label: string) => void;
  onToggleStep?: (item: CaptureItem, nextSteps: string) => void;
  onSelect: (item: CaptureItem) => void;
}

export function ItemCard({
  item,
  variant = 'stream',
  focusedByKeyboard = false,
  onComplete,
  onRestore,
  onMoveLane,
  onToggleUrgent,
  onSnooze,
  onToggleStep,
  onSelect,
}: ItemCardProps) {
  const isWatch = item.lane === 'watch';
  const isDone = item.lane === 'done';
  const overdue = !isDone && isOverdue(item.remindAt);
  const stale = !isDone && isStaleWatch(item);
  const steps = parseSteps(item.steps);
  const doneSteps = steps.filter((s) => s.done).length;

  function handleStepClick(stepIndex: number) {
    if (!onToggleStep) return;
    const next: StepEntry[] = steps.map((s, idx) =>
      idx === stepIndex ? { ...s, done: !s.done } : s
    );
    onToggleStep(item, serializeSteps(next));
  }

  // Radar Card Variant (for Watch / Waiting sidebar & mobile horizontal snap-ribbon)
  if (variant === 'radar') {
    return (
      <article
        className={`radar-card ${stale || overdue ? 'attention' : ''}`}
        data-item-id={item.id}
      >
        <div className="radar-card-top">
          <span className={`radar-kind-badge ${item.kind === 'waiting' ? 'waiting' : ''}`}>
            {item.kind === 'waiting' ? '等回复' : '留意'}
          </span>
          <span className={`radar-age tabular ${overdue || stale ? 'hot' : ''}`}>
            {item.remindAt
              ? overdue
                ? `已到点 · ${formatRemindLabel(item.remindAt)}`
                : formatRemindLabel(item.remindAt)
              : stale
              ? '已超过 1 天'
              : formatRelativeTime(item.updatedAt || item.createdAt)}
          </span>
        </div>

        <div
          className="radar-body"
          onClick={() => onSelect(item)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(item);
            }
          }}
        >
          <div className="radar-title">{item.title}</div>
          {item.note && <div className="radar-note">{item.note}</div>}
          {(item.person || item.source || item.space !== 'general') && (
            <div className="radar-meta">
              {item.person && (
                <span className="meta-pill">
                  <UserRound size={10} /> @{item.person}
                </span>
              )}
              {item.source && <span className="meta-pill">{item.source}</span>}
              {item.space === 'work' && <span className="meta-pill work">工作</span>}
              {item.space === 'life' && <span className="meta-pill life">生活</span>}
            </div>
          )}
        </div>

        <div className="radar-actions">
          <button
            type="button"
            className="radar-act-btn pine"
            onClick={() => onMoveLane(item, 'todo')}
            title="转为待做行动项"
          >
            <ArrowRight size={12} /> 转待做
          </button>
          <button
            type="button"
            className="radar-act-btn"
            onClick={() =>
              onSnooze(item, buildPresetRemindAt('2h'), '已推迟到 2 小时后提醒')
            }
            title="2小时后再提醒"
          >
            <Clock size={12} /> +2h
          </button>
          <button
            type="button"
            className="radar-act-btn done"
            onClick={() => onComplete(item)}
            title="标记已处理"
          >
            <Check size={12} /> 好了
          </button>
        </div>
      </article>
    );
  }

  // Stream Row Variant (Linear/Superhuman high-efficiency hairline row)
  return (
    <article
      className={`stream-row lane-${item.lane} ${focusedByKeyboard ? 'kbd-active' : ''} ${
        overdue || stale ? 'is-hot' : ''
      }`}
      data-item-id={item.id}
    >
      <button
        type="button"
        className={`check-circle ${isDone ? 'checked' : ''} ${
          !isDone && item.priority === 'urgent' ? 'urgent' : ''
        } ${!isDone && isWatch ? 'watch' : ''}`}
        onClick={() => (isDone ? onRestore(item) : onComplete(item))}
        aria-label={isDone ? `恢复「${item.title}」` : `完成「${item.title}」`}
        title={isDone ? '放回原位' : '标记完成'}
      >
        <Check size={12} strokeWidth={3} />
      </button>

      <div
        className="stream-main"
        onClick={() => onSelect(item)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(item);
          }
        }}
      >
        <div className="stream-title-line">
          <span className="stream-title">{item.title}</span>
        </div>

        {item.resumeNote && !isDone && (
          <div className="stream-resume-hint">断点：{item.resumeNote}</div>
        )}

        {item.note && !isDone && <div className="stream-note-line">{item.note}</div>}

        <div className="stream-meta">
          {!isDone && item.priority === 'urgent' && (
            <span className="meta-pill urgent">
              <Flame size={10} /> 急
            </span>
          )}
          {isWatch && (
            <span className="meta-pill watch">
              {item.kind === 'waiting' ? '等回复' : '留意'}
            </span>
          )}
          {item.space === 'work' && <span className="meta-pill work">工作</span>}
          {item.space === 'life' && <span className="meta-pill life">生活</span>}
          {item.person && (
            <span className="meta-pill">
              <UserRound size={10} /> @{item.person}
            </span>
          )}
          {item.source && <span className="meta-pill">{item.source}</span>}
          {!isDone && item.remindAt && (
            <span className={`meta-pill tabular ${overdue ? 'overdue' : 'watch'}`}>
              <Bell size={10} />
              {overdue
                ? `已到点 · ${formatRemindLabel(item.remindAt)}`
                : formatRemindLabel(item.remindAt)}
            </span>
          )}
          {steps.length > 0 && !isDone && (
            <button
              type="button"
              className="meta-pill tabular"
              onClick={(e) => {
                e.stopPropagation();
                const firstUndone = steps.findIndex((s) => !s.done);
                if (firstUndone >= 0 && onToggleStep) {
                  handleStepClick(firstUndone);
                } else {
                  onSelect(item);
                }
              }}
              title="点击直接勾选下一小步"
            >
              <ListChecks size={10} /> {doneSteps}/{steps.length}
            </button>
          )}
          {isDone ? (
            <span className="stream-time tabular">
              {formatClockTime(item.completedAt || item.updatedAt)}
            </span>
          ) : (
            <span className="stream-time tabular">
              {formatRelativeTime(item.updatedAt || item.createdAt)}
            </span>
          )}
        </div>
      </div>

      {/* Hover-revealed ultra-fast icon actions on desktop, clean compact row on mobile */}
      <div className="stream-actions">
        {!isDone && item.lane !== 'now' && (
          <button
            type="button"
            className="stream-icon-act pine"
            onClick={() => onMoveLane(item, 'now')}
            title="拉上此刻专注舞台 (F)"
            aria-label="放到此刻专注"
          >
            <Zap size={14} />
            <span className="act-label">专注</span>
          </button>
        )}

        {item.lane === 'todo' && onToggleUrgent && (
          <button
            type="button"
            className={`stream-icon-act ${item.priority === 'urgent' ? 'urgent-on' : ''}`}
            onClick={() => onToggleUrgent(item)}
            title={item.priority === 'urgent' ? '取消紧急' : '标为紧急'}
            aria-label="切换紧急"
          >
            <Flame size={14} />
          </button>
        )}

        {item.lane === 'todo' && (
          <button
            type="button"
            className="stream-icon-act amber"
            onClick={() => onMoveLane(item, 'watch')}
            title="转入留意/等回复"
            aria-label="转入留意"
          >
            <Eye size={14} />
          </button>
        )}

        {isWatch && (
          <>
            <button
              type="button"
              className="stream-icon-act pine"
              onClick={() => onMoveLane(item, 'todo')}
              title="转为待做"
            >
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              className="stream-icon-act amber"
              onClick={() =>
                onSnooze(item, buildPresetRemindAt('2h'), '已推迟到 2 小时后提醒')
              }
              title="推迟 2 小时"
            >
              <Clock size={14} />
            </button>
          </>
        )}

        {isDone && (
          <button
            type="button"
            className="stream-icon-act"
            onClick={() => onRestore(item)}
            title="放回原位"
          >
            <RotateCcw size={14} />
            <span className="act-label">放回</span>
          </button>
        )}
      </div>
    </article>
  );
}
