import { useEffect, useState } from 'react';
import {
  Check,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  UserRound,
  Zap,
} from 'lucide-react';
import type { CaptureItem, StepEntry } from '../types';
import { formatRelativeTime, parseSteps, serializeSteps } from '../utils/parser';

interface FocusStageProps {
  nowItems: CaptureItem[];
  interruptedItems: CaptureItem[];
  onComplete: (item: CaptureItem) => void;
  onInterrupt: (item: CaptureItem) => void;
  onMoveLane: (item: CaptureItem, lane: 'now' | 'todo' | 'watch') => void;
  onResumeInterrupted: (item: CaptureItem) => void;
  onDismissInterrupted: (item: CaptureItem) => void;
  onToggleStep: (item: CaptureItem, nextSteps: string) => void;
  onSelect: (item: CaptureItem) => void;
  onQuickAdd: () => void;
}

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function FocusStage({
  nowItems,
  interruptedItems,
  onComplete,
  onInterrupt,
  onMoveLane,
  onResumeInterrupted,
  onDismissInterrupted,
  onToggleStep,
  onSelect,
  onQuickAdd,
}: FocusStageProps) {
  const primary = nowItems[0] ?? null;
  const secondaryNow = nowItems.slice(1);

  const [timerRunning, setTimerRunning] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Reset ambient timer cleanly when the primary focused task changes
  useEffect(() => {
    setElapsedSec(0);
    setTimerRunning(true);
  }, [primary?.id]);

  useEffect(() => {
    if (!primary || !timerRunning) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [primary, timerRunning]);

  const primarySteps = primary ? parseSteps(primary.steps) : [];
  const doneStepCount = primarySteps.filter((s) => s.done).length;
  const progressPct =
    primarySteps.length > 0 ? Math.round((doneStepCount / primarySteps.length) * 100) : 0;

  function handleStepToggle(item: CaptureItem, steps: StepEntry[], idx: number) {
    const next = steps.map((s, i) => (i === idx ? { ...s, done: !s.done } : s));
    onToggleStep(item, serializeSteps(next));
  }

  return (
    <section className="focus-stage-wrap" aria-label="此刻专注舞台">
      {/* Paused Thread Stack — browser-tab-like recovery pills for interrupted work */}
      {interruptedItems.length > 0 && (
        <div className="thread-stack" role="region" aria-label="刚才被打断的任务线程">
          <div className="thread-stack-label">
            <RotateCcw size={13} />
            <span>
              {primary
                ? `已挂起 ${interruptedItems.length} 个中断现场`
                : '急事已清！一键切回刚才被打断的事'}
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
                    切回继续
                  </button>
                  <button
                    type="button"
                    className="thread-park-btn"
                    onClick={() => onDismissInterrupted(item)}
                    title="不再置顶，保留在待做中"
                  >
                    放待做
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Primary Hero Focus Monolith */}
      {primary ? (
        <div className="focus-monolith" data-item-id={primary.id}>
          <div className="focus-monolith-top">
            <div className="focus-eyebrow">
              <span className="focus-live-dot" aria-hidden="true" />
              <span>此刻专注</span>
              {primary.priority === 'urgent' && (
                <span className="focus-chip-urgent">急事</span>
              )}
              {primary.space === 'work' && <span className="focus-chip-soft">工作</span>}
              {primary.space === 'life' && <span className="focus-chip-soft">生活</span>}
              {primary.person && (
                <span className="focus-chip-soft">
                  <UserRound size={11} /> @{primary.person}
                </span>
              )}
              {primary.source && <span className="focus-chip-soft">{primary.source}</span>}
            </div>

            <button
              type="button"
              className="focus-timer-pill tabular"
              onClick={() => setTimerRunning((v) => !v)}
              title={timerRunning ? '点击暂停计时' : '点击继续计时'}
            >
              <Timer size={13} />
              <span>{formatElapsed(elapsedSec)}</span>
              {timerRunning ? <Pause size={11} /> : <Play size={11} />}
            </button>
          </div>

          <div
            className="focus-monolith-body"
            onClick={() => onSelect(primary)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(primary);
              }
            }}
          >
            <h2 className="focus-monolith-title">{primary.title}</h2>
            {primary.resumeNote && (
              <div className="focus-resume-line">上次停在：{primary.resumeNote}</div>
            )}
            {primary.note && <p className="focus-monolith-note">{primary.note}</p>}
          </div>

          {primarySteps.length > 0 && (
            <div className="focus-steps-wrap">
              <div className="focus-progress-head tabular">
                <span>执行进度</span>
                <span>
                  {doneStepCount}/{primarySteps.length} · {progressPct}%
                </span>
              </div>
              <div className="focus-progress-track" aria-hidden="true">
                <div
                  className="focus-progress-fill"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="focus-steps-list">
                {primarySteps.map((step, idx) => (
                  <button
                    key={step.id}
                    type="button"
                    className={`focus-step-row ${step.done ? 'done' : ''}`}
                    onClick={() => handleStepToggle(primary, primarySteps, idx)}
                  >
                    <span className="focus-step-box">
                      <Check size={10} strokeWidth={3} />
                    </span>
                    <span>{step.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="focus-monolith-actions">
            <div className="focus-actions-left">
              <button
                id="focus-interrupt-btn"
                type="button"
                className="focus-btn-interrupt"
                onClick={() => onInterrupt(primary)}
              >
                <Zap size={15} />
                <span>急事插队</span>
                <span className="focus-kbd">I</span>
              </button>
              <button
                type="button"
                className="focus-btn-subtle"
                onClick={() => onMoveLane(primary, 'todo')}
              >
                放回待做
              </button>
              <button
                type="button"
                className="focus-btn-subtle"
                onClick={() => onMoveLane(primary, 'watch')}
              >
                转留意
              </button>
            </div>

            <button
              id="focus-complete-btn"
              type="button"
              className="focus-btn-done"
              onClick={() => onComplete(primary)}
            >
              <Check size={16} strokeWidth={2.8} />
              <span>这件搞定</span>
            </button>
          </div>

          {/* Secondary pinned Now items (compact queue pills inside the stage) */}
          {secondaryNow.length > 0 && (
            <div className="focus-secondary-queue">
              <span className="focus-queue-label">也在手头：</span>
              {secondaryNow.map((sec) => (
                <div key={sec.id} className="focus-queue-pill">
                  <button
                    type="button"
                    className="focus-queue-title"
                    onClick={() => onSelect(sec)}
                  >
                    {sec.title}
                  </button>
                  <button
                    type="button"
                    className="focus-queue-check"
                    onClick={() => onComplete(sec)}
                    title="标记完成"
                    aria-label={`完成「${sec.title}」`}
                  >
                    <Check size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="focus-idle-strip">
          <div className="focus-idle-copy">
            <span className="focus-idle-dot" aria-hidden="true" />
            <span>
              <strong>此刻舞台空着</strong> · 点下方任意待做的「⚡」拉上聚焦，或按 <code>/</code> 随时记一笔
            </span>
          </div>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '6px 12px', fontSize: 13 }}
            onClick={onQuickAdd}
          >
            <Plus size={14} /> 记一笔
          </button>
        </div>
      )}
    </section>
  );
}
