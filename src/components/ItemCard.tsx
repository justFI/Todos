import {
  ArrowRight,
  Bell,
  Check,
  Clock,
  Eye,
  Flame,
  ListChecks,
  RotateCcw,
  Target,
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
  onComplete: (item: CaptureItem) => void;
  onRestore: (item: CaptureItem) => void;
  onMoveLane: (item: CaptureItem, lane: 'now' | 'todo' | 'watch') => void;
  onInterrupt?: (item: CaptureItem) => void;
  onSnooze: (item: CaptureItem, remindAt: string, label: string) => void;
  onToggleStep?: (item: CaptureItem, nextSteps: string) => void;
  onSelect: (item: CaptureItem) => void;
}

export function ItemCard({
  item,
  onComplete,
  onRestore,
  onMoveLane,
  onInterrupt,
  onSnooze,
  onToggleStep,
  onSelect,
}: ItemCardProps) {
  const isNow = item.lane === 'now';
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

  return (
    <article
      className={`item-card lane-${item.lane} ${stale ? 'stale' : ''}`}
      data-item-id={item.id}
    >
      <div className="item-row-top">
        <button
          type="button"
          className={`check-circle ${isDone ? 'checked' : ''} ${
            !isDone && item.priority === 'urgent' ? 'urgent' : ''
          } ${!isDone && isWatch ? 'watch' : ''}`}
          onClick={() => (isDone ? onRestore(item) : onComplete(item))}
          aria-label={isDone ? `恢复「${item.title}」` : `完成「${item.title}」`}
          title={isDone ? '放回原位' : '标记完成'}
        >
          <Check size={13} strokeWidth={2.8} />
        </button>

        <div
          className="item-content"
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
          <div className="item-title">{item.title}</div>

          {item.resumeNote && !isDone && (
            <div className="recovery-breadcrumb" style={{ marginTop: 4 }}>
              <span className="meta-pill overdue">断点</span>
              <span>停在：{item.resumeNote}</span>
            </div>
          )}

          {item.note && <div className="item-note-preview">{item.note}</div>}

          <div className="item-meta-row">
            {!isDone && item.priority === 'urgent' && (
              <span className="meta-pill urgent">
                <Flame size={11} /> 急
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
                <UserRound size={11} /> @{item.person}
              </span>
            )}

            {item.source && <span className="meta-pill">{item.source}</span>}

            {!isDone && item.remindAt && (
              <span className={`meta-pill tabular ${overdue ? 'overdue' : 'watch'}`}>
                <Bell size={11} />
                {overdue ? `已到点 · ${formatRemindLabel(item.remindAt)}` : formatRemindLabel(item.remindAt)}
              </span>
            )}

            {stale && !item.remindAt && (
              <span className="meta-pill overdue">
                <Clock size={11} /> 记下已超过 1 天，别忘了回看
              </span>
            )}

            {!isNow && steps.length > 0 && (
              <span className="meta-pill tabular">
                <ListChecks size={11} /> {doneSteps}/{steps.length}
              </span>
            )}

            {isDone ? (
              <span className="meta-pill tabular">
                完成于 {formatClockTime(item.completedAt || item.updatedAt)}
              </span>
            ) : (
              <span className="meta-pill tabular" style={{ background: 'transparent', paddingLeft: 2 }}>
                {formatRelativeTime(item.updatedAt || item.createdAt)}
              </span>
            )}
          </div>
        </div>

        {!isNow && (
          <div className="item-quick-actions">
            {item.lane === 'todo' && (
              <>
                <button
                  type="button"
                  className="row-action-btn pine"
                  onClick={() => onMoveLane(item, 'now')}
                  title="放到此刻手头去做"
                >
                  <Target size={13} /> 此刻做
                </button>
                <button
                  type="button"
                  className="row-action-btn amber"
                  onClick={() => onMoveLane(item, 'watch')}
                  title="先挂入留意/等回复"
                >
                  <Eye size={13} /> 留意
                </button>
              </>
            )}

            {item.lane === 'watch' && (
              <>
                <button
                  type="button"
                  className="row-action-btn pine"
                  onClick={() => onMoveLane(item, 'todo')}
                  title="转为待做行动项"
                >
                  <ArrowRight size={13} /> 转待做
                </button>
                <button
                  type="button"
                  className="row-action-btn amber"
                  onClick={() =>
                    onSnooze(item, buildPresetRemindAt('2h'), '已推迟到 2 小时后提醒')
                  }
                  title="2小时后再提醒"
                >
                  <Clock size={13} /> +2h
                </button>
              </>
            )}

            {isDone && (
              <button
                type="button"
                className="row-action-btn"
                onClick={() => onRestore(item)}
                title="恢复到原来的列表"
              >
                <RotateCcw size={13} /> 放回
              </button>
            )}
          </div>
        )}
      </div>

      {isNow && steps.length > 0 && (
        <div className="inline-steps" aria-label="子步骤">
          {steps.map((step, idx) => (
            <button
              key={step.id}
              type="button"
              className={`inline-step-btn ${step.done ? 'done' : ''}`}
              onClick={() => handleStepClick(idx)}
            >
              <span className="step-box" aria-hidden="true">
                <Check size={10} strokeWidth={3} />
              </span>
              <span>{step.text}</span>
            </button>
          ))}
        </div>
      )}

      {isNow && (
        <div className="now-footer-actions">
          <div className="now-footer-left">
            {onInterrupt && (
              <button
                type="button"
                className="btn-terracotta"
                onClick={() => onInterrupt(item)}
              >
                <Zap size={14} /> 有急事插队
              </button>
            )}
            <button
              type="button"
              className="btn-ghost"
              onClick={() => onMoveLane(item, 'todo')}
            >
              先放回待做
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => onMoveLane(item, 'watch')}
            >
              转入留意
            </button>
          </div>
          <div className="now-footer-right">
            <button
              type="button"
              className="btn-primary"
              onClick={() => onComplete(item)}
            >
              <Check size={15} /> 这件做完了
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
