import { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Eye,
  Flame,
  Pause,
  Plus,
  RotateCcw,
  UserRound,
  Zap,
} from 'lucide-react';
import type { CaptureItem, StepEntry } from '../types';
import {
  formatRelativeTime,
  formatRemindLabel,
  isOverdue,
  parseSteps,
  serializeSteps,
} from '../utils/parser';

interface FocusStageProps {
  nowItems: CaptureItem[];
  interruptedItems: CaptureItem[];
  nowTick: number;
  onComplete: (item: CaptureItem) => void;
  onInterrupt: (item: CaptureItem) => void;
  onMoveLane: (item: CaptureItem, lane: 'now' | 'todo' | 'watch') => void;
  onResumeInterrupted: (item: CaptureItem) => void;
  onDismissInterrupted: (item: CaptureItem) => void;
  onToggleStep: (item: CaptureItem, nextSteps: string) => void;
  onSelect: (item: CaptureItem) => void;
  onAddFocusedTask: () => void;
}

function formatDurationSince(iso: string, nowMs: number): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '进行中';
  const diffMin = Math.max(0, Math.floor((nowMs - ts) / 60_000));
  if (diffMin < 1) return '刚刚开始';
  if (diffMin < 60) return `已进行 ${diffMin}m`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `已进行 ${h}h ${m}m` : `已进行 ${h}h`;
}

export function FocusStage({
  nowItems,
  interruptedItems,
  nowTick,
  onComplete,
  onInterrupt,
  onMoveLane,
  onResumeInterrupted,
  onDismissInterrupted,
  onToggleStep,
  onSelect,
  onAddFocusedTask,
}: FocusStageProps) {
  const [liveNow, setLiveNow] = useState(() => Date.now());

  useEffect(() => {
    setLiveNow(nowTick || Date.now());
  }, [nowTick]);

  function handleStepToggle(item: CaptureItem, steps: StepEntry[], idx: number) {
    const next = steps.map((s, i) => (i === idx ? { ...s, done: !s.done } : s));
    onToggleStep(item, serializeSteps(next));
  }

  const gridClass =
    nowItems.length === 1
      ? 'focus-grid single'
      : nowItems.length === 2
      ? 'focus-grid two'
      : 'focus-grid multi';

  return (
    <section className="focus-stage-wrap" aria-label="此刻并行专注台">
      {/* Interrupted Thread Recovery Pills */}
      {interruptedItems.length > 0 && (
        <div className="thread-stack" role="region" aria-label="刚才被打断的任务线程">
          <div className="thread-stack-label">
            <RotateCcw size={13} />
            <span>
              {nowItems.length > 0
                ? `有 ${interruptedItems.length} 条被打断的线程等待接回`
                : '急事已清！一键切回刚才被打断的任务'}
            </span>
          </div>
          <div className="thread-pills">
            {interruptedItems.map((item) => (
              <div key={item.id} className="thread-pill">
                <button
                  type="button"
                  className="thread-pill-main"
                  onClick={() => onSelect(item)}
                  title="查看断点详情"
                >
                  <span className="thread-pill-title">{item.title}</span>
                  <span className="thread-pill-sub">
                    {item.resumeNote
                      ? `停在：${item.resumeNote}`
                      : item.interruptedAt
                      ? `${formatRelativeTime(item.interruptedAt)}被打断`
                      : '待接回'}
                  </span>
                </button>
                <div className="thread-pill-actions">
                  <button
                    type="button"
                    className="thread-resume-btn"
                    onClick={() => onResumeInterrupted(item)}
                  >
                    切回专注
                  </button>
                  <button
                    type="button"
                    className="thread-park-btn"
                    onClick={() => onDismissInterrupted(item)}
                  >
                    放待做
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Parallel Focus Header */}
      <div className="focus-stage-head">
        <div className="col-title-wrap">
          <span className="focus-status-dot" aria-hidden="true" />
          <h2>此刻并行专注</h2>
          <span className="focus-count-pill tabular">{nowItems.length} 项进行中</span>
        </div>
        <button
          id="focus-add-parallel-btn"
          type="button"
          className="focus-new-btn"
          onClick={onAddFocusedTask}
        >
          <Plus size={13} /> 新开专注线
        </button>
      </div>

      {/* Multi-Thread / Multi-Agent Parallel Focus Grid */}
      {nowItems.length > 0 ? (
        <div className={gridClass}>
          {nowItems.map((item, idx) => {
            const steps = parseSteps(item.steps);
            const doneCount = steps.filter((s) => s.done).length;
            const pct = steps.length > 0 ? Math.round((doneCount / steps.length) * 100) : 0;
            const overdue = isOverdue(item.remindAt);

            return (
              <article
                key={item.id}
                className={`focus-card ${item.priority === 'urgent' ? 'is-urgent' : ''} ${
                  overdue ? 'is-overdue' : ''
                }`}
                data-item-id={item.id}
              >
                <div className="focus-card-top">
                  <div className="focus-card-tags">
                    <span className="focus-slot-tag tabular">#{idx + 1}</span>
                    {item.priority === 'urgent' && (
                      <span className="meta-pill urgent">
                        <Flame size={10} /> 急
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
                  </div>
                  <span className="focus-elapsed tabular">
                    {formatDurationSince(item.updatedAt || item.createdAt, liveNow)}
                  </span>
                </div>

                <div
                  className="focus-card-body"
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
                  <h3 className="focus-card-title">{item.title}</h3>
                  {item.resumeNote && (
                    <div className="focus-card-resume">断点：{item.resumeNote}</div>
                  )}
                  {item.note && <p className="focus-card-note">{item.note}</p>}
                  {item.remindAt && (
                    <div style={{ marginTop: 6 }}>
                      <span className={`meta-pill tabular ${overdue ? 'overdue' : 'watch'}`}>
                        <Bell size={10} />
                        {overdue
                          ? `已到点 · ${formatRemindLabel(item.remindAt)}`
                          : `提醒 · ${formatRemindLabel(item.remindAt)}`}
                      </span>
                    </div>
                  )}
                </div>

                {steps.length > 0 && (
                  <div className="focus-card-steps">
                    <div className="focus-card-progress-meta tabular">
                      <span>步骤进度</span>
                      <span>
                        {doneCount}/{steps.length}
                      </span>
                    </div>
                    <div className="focus-card-progress-bar" aria-hidden="true">
                      <div
                        className="focus-card-progress-fill"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="focus-card-step-list">
                      {steps.map((step, sIdx) => (
                        <button
                          key={step.id}
                          type="button"
                          className={`focus-card-step-btn ${step.done ? 'done' : ''}`}
                          onClick={() => handleStepToggle(item, steps, sIdx)}
                        >
                          <span className="step-box">
                            <Check size={10} strokeWidth={3} />
                          </span>
                          <span>{step.text}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="focus-card-foot">
                  <div className="focus-card-foot-left">
                    <button
                      type="button"
                      className="focus-mini-btn interrupt"
                      onClick={() => onInterrupt(item)}
                      title="有急事插队，挂起当前并记录断点"
                    >
                      <Zap size={13} /> 插队
                    </button>
                    <button
                      type="button"
                      className="focus-mini-btn"
                      onClick={() => onMoveLane(item, 'todo')}
                      title="暂停并放回待做"
                    >
                      <Pause size={12} /> 暂放
                    </button>
                    <button
                      type="button"
                      className="focus-mini-btn"
                      onClick={() => onMoveLane(item, 'watch')}
                      title="挂入留意雷达（比如等待 Agent 或他人产出）"
                    >
                      <Eye size={12} /> 转留意
                    </button>
                  </div>

                  <button
                    type="button"
                    className="focus-done-btn"
                    onClick={() => onComplete(item)}
                  >
                    <Check size={14} strokeWidth={2.7} /> 搞定
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="focus-idle-strip">
          <div className="focus-idle-copy">
            <span className="focus-idle-dot" aria-hidden="true" />
            <span>
              当前没有并行推进中的专注线 · 点下方待做的「⚡」拉上来，或点右上角「新开专注线」
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
