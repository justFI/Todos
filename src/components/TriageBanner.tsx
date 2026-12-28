import { ArrowRight, Clock, Sparkles, Target, X } from 'lucide-react';
import type { CaptureItem } from '../types';
import {
  buildPresetRemindAt,
  isOverdue,
  isStaleWatch,
  sortActiveItems,
} from '../utils/parser';

interface TriageBannerProps {
  items: CaptureItem[];
  onClose: () => void;
  onFocusItem: (item: CaptureItem) => void;
  onMoveToTodo: (item: CaptureItem) => void;
  onSnooze: (item: CaptureItem, iso: string, label: string) => void;
}

export function TriageBanner({
  items,
  onClose,
  onFocusItem,
  onMoveToTodo,
  onSnooze,
}: TriageBannerProps) {
  const active = items.filter((i) => i.lane !== 'done');
  const nowItems = active.filter((i) => i.lane === 'now');
  const interrupted = sortActiveItems(active.filter((i) => i.interrupted && i.lane !== 'now'));
  const urgentOrDueTodos = sortActiveItems(
    active.filter(
      (i) => i.lane === 'todo' && (i.priority === 'urgent' || isOverdue(i.remindAt))
    )
  );
  const watchNeedsNudge = sortActiveItems(
    active.filter((i) => i.lane === 'watch' && (isOverdue(i.remindAt) || isStaleWatch(i)))
  );

  const topCandidate =
    interrupted[0] ??
    urgentOrDueTodos[0] ??
    sortActiveItems(active.filter((i) => i.lane === 'todo'))[0] ??
    null;

  return (
    <section className="triage-card" aria-label="智能梳理建议">
      <div className="triage-head">
        <div className="triage-title">
          <Sparkles size={15} />
          <span>智能理一理 · 此刻最该先看这几件事</span>
        </div>
        <button
          type="button"
          className="icon-btn"
          style={{ width: 28, height: 28 }}
          onClick={onClose}
          aria-label="收起智能梳理"
        >
          <X size={15} />
        </button>
      </div>

      <div className="triage-rows">
        {/* Recommendation 1: Focus pick */}
        <div className="triage-row">
          <div className="triage-row-text">
            {nowItems.length >= 2 ? (
              <>
                <strong>手头同时挂着 {nowItems.length} 件事</strong> —— 建议一次只盯最急的 1 件，其余先放回待做减少切换消耗。
              </>
            ) : nowItems.length === 1 ? (
              <>
                <strong>当前节奏很好</strong> —— 先专注做完「{nowItems[0].title.slice(0, 24)}」，新的打断直接用「有急事插队」接住即可。
              </>
            ) : topCandidate ? (
              <>
                <strong>建议先做这件：</strong>「{topCandidate.title}」
                {topCandidate.interrupted
                  ? '（刚才被打断待接回）'
                  : topCandidate.priority === 'urgent'
                  ? '（标记紧急）'
                  : isOverdue(topCandidate.remindAt)
                  ? '（已到提醒时间）'
                  : ''}
              </>
            ) : (
              <>
                <strong>手头已经清空</strong> —— 暂时没有积压待办，保持轻松状态即可。
              </>
            )}
          </div>
          {nowItems.length === 0 && topCandidate && (
            <button
              type="button"
              className="btn-primary"
              style={{ padding: '5px 11px', fontSize: 12.5 }}
              onClick={() => onFocusItem(topCandidate)}
            >
              <Target size={13} /> 放到此刻做
            </button>
          )}
        </div>

        {/* Recommendation 2: Stale / Due Watch nudges */}
        {watchNeedsNudge.slice(0, 2).map((w) => (
          <div key={w.id} className="triage-row">
            <div className="triage-row-text">
              <strong>该回看 / 催一下：</strong>
              {w.person ? `@${w.person} · ` : ''}「{w.title}」
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '4px 9px', fontSize: 12 }}
                onClick={() => onMoveToTodo(w)}
              >
                <ArrowRight size={12} /> 转待做
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '4px 8px', fontSize: 12 }}
                onClick={() =>
                  onSnooze(w, buildPresetRemindAt('2h'), '已推迟到 2 小时后回看')
                }
              >
                <Clock size={12} /> +2h
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
