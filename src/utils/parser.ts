import type {
  CaptureItem,
  ItemKind,
  ItemLane,
  ItemPriority,
  ItemSpace,
  StepEntry,
} from '../types';

export interface ParsedCapture {
  title: string;
  lane: ItemLane;
  kind: ItemKind;
  space: ItemSpace;
  priority: ItemPriority;
  person: string;
  remindAt: string;
  remindLabel: string;
}

export function buildPresetRemindAt(preset: '2h' | 'tonight' | 'tomorrow9'): string {
  const now = new Date();
  if (preset === '2h') {
    const d = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    d.setSeconds(0, 0);
    return d.toISOString();
  }
  if (preset === 'tonight') {
    const d = new Date(now);
    d.setHours(18, 0, 0, 0);
    if (d.getTime() <= now.getTime() + 15 * 60 * 1000) {
      d.setHours(21, 0, 0, 0);
    }
    if (d.getTime() <= now.getTime() + 15 * 60 * 1000) {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    }
    return d.toISOString();
  }
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

export function parseQuickCapture(
  raw: string,
  defaults: {
    lane: ItemLane;
    kind: ItemKind;
    space: ItemSpace;
    priority: ItemPriority;
    remindAt: string;
  }
): ParsedCapture {
  let text = raw.trim();
  let lane: ItemLane = defaults.lane;
  let kind: ItemKind = defaults.kind;
  let space: ItemSpace = defaults.space;
  let priority: ItemPriority = defaults.priority;
  let person = '';
  let remindAt = defaults.remindAt;
  let remindLabel = remindAt ? formatRemindLabel(remindAt) : '';

  if (/^(留意|注意|备忘)[:：\s]+/.test(text)) {
    lane = 'watch';
    kind = 'info';
    text = text.replace(/^(留意|注意|备忘)[:：\s]+/, '');
  } else if (/^(等回复|跟进|等)[:：\s]+/.test(text)) {
    lane = 'watch';
    kind = 'waiting';
    text = text.replace(/^(等回复|跟进|等)[:：\s]+/, '');
  } else if (/^(此刻|现在|马上做)[:：\s]+/.test(text)) {
    lane = 'now';
    kind = 'action';
    text = text.replace(/^(此刻|现在|马上做)[:：\s]+/, '');
  }

  if (/^(急|紧急|马上)[!！:：\s]+/.test(text) || /[!！]{1,2}$/.test(text)) {
    priority = 'urgent';
    text = text
      .replace(/^(急|紧急|马上)[!！:：\s]+/, '')
      .replace(/[!！]+$/, '')
      .trim();
  }

  const personMatch = text.match(/@([\u4e00-\u9fa5A-Za-z0-9_-]{1,20})/);
  if (personMatch) {
    person = personMatch[1];
    text = text.replace(personMatch[0], ' ').replace(/\s+/g, ' ').trim();
  }

  if (/#工作|#work\b/i.test(text)) {
    space = 'work';
    text = text.replace(/#工作|#work\b/gi, '').replace(/\s+/g, ' ').trim();
  } else if (/#生活|#life\b/i.test(text)) {
    space = 'life';
    text = text.replace(/#生活|#life\b/gi, '').replace(/\s+/g, ' ').trim();
  }

  if (!remindAt) {
    if (/(2小时后|两小时后)/.test(text)) {
      remindAt = buildPresetRemindAt('2h');
      remindLabel = '2小时后';
    } else if (/(今晚|今天傍晚|下班前)/.test(text)) {
      remindAt = buildPresetRemindAt('tonight');
      remindLabel = formatRemindLabel(remindAt);
    } else if (/(明早|明天上午|明天)/.test(text)) {
      remindAt = buildPresetRemindAt('tomorrow9');
      remindLabel = '明天 09:00';
    }
  }

  const finalTitle = (text || raw.trim()).slice(0, 200);
  return {
    title: finalTitle,
    lane,
    kind,
    space,
    priority,
    person: person.slice(0, 60),
    remindAt,
    remindLabel,
  };
}

export function parseSteps(stepsRaw: string): StepEntry[] {
  if (!stepsRaw.trim()) return [];
  return stepsRaw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const done = /^\[x\]\s*/i.test(line);
      const text = line.replace(/^\[[ xX]?\]\s*/, '').trim();
      return {
        id: `step-${index}-${text.slice(0, 12)}`,
        text,
        done,
      };
    })
    .filter((s) => s.text.length > 0);
}

export function serializeSteps(entries: StepEntry[]): string {
  const lines = entries
    .map((e) => `${e.done ? '[x]' : '[ ]'} ${e.text.replace(/\n+/g, ' ').trim()}`)
    .filter((l) => l.length > 4);
  return lines.join('\n').slice(0, 1500);
}

export function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffMs = Date.now() - ts;
  if (diffMs < 60_000) return '刚刚';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days === 1) return '昨天';
  if (days < 7) return `${days} 天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatClockTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function isOverdue(remindAt: string): boolean {
  if (!remindAt) return false;
  const ts = Date.parse(remindAt);
  return !Number.isNaN(ts) && ts <= Date.now();
}

export function isStaleWatch(item: CaptureItem): boolean {
  if (item.lane !== 'watch') return false;
  if (item.remindAt) return isOverdue(item.remindAt);
  const updated = Date.parse(item.updatedAt || item.createdAt);
  if (Number.isNaN(updated)) return false;
  return Date.now() - updated > 24 * 60 * 60 * 1000;
}

export function formatRemindLabel(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    d.getFullYear() === tomorrow.getFullYear() &&
    d.getMonth() === tomorrow.getMonth() &&
    d.getDate() === tomorrow.getDate();

  const hhmm = formatClockTime(iso);
  if (sameDay) return `今天 ${hhmm}`;
  if (isTomorrow) return `明天 ${hhmm}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${hhmm}`;
}

export function toDateTimeLocalValue(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function isSameLocalDay(iso: string, refDate: Date = new Date()): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
}

export function isYesterdayLocalDay(iso: string): boolean {
  const y = new Date();
  y.setDate(y.getDate() - 1);
  return isSameLocalDay(iso, y);
}

const PRIORITY_WEIGHT: Record<ItemPriority, number> = {
  urgent: 0,
  normal: 1,
  low: 2,
};

export function sortActiveItems(items: CaptureItem[]): CaptureItem[] {
  return [...items].sort((a, b) => {
    if (a.interrupted !== b.interrupted) return a.interrupted ? -1 : 1;
    const aDue = isOverdue(a.remindAt) || isStaleWatch(a);
    const bDue = isOverdue(b.remindAt) || isStaleWatch(b);
    if (aDue !== bDue) return aDue ? -1 : 1;
    if (PRIORITY_WEIGHT[a.priority] !== PRIORITY_WEIGHT[b.priority]) {
      return PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
    }
    return Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt);
  });
}

export function sortDoneItems(items: CaptureItem[]): CaptureItem[] {
  return [...items].sort((a, b) => {
    const aTs = Date.parse(a.completedAt || a.updatedAt);
    const bTs = Date.parse(b.completedAt || b.updatedAt);
    return bTs - aTs;
  });
}

export function buildDailySummary(items: CaptureItem[]): string {
  const today = new Date();
  const dateStr = `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`;

  const doneToday = sortDoneItems(
    items.filter((i) => i.lane === 'done' && isSameLocalDay(i.completedAt || i.updatedAt))
  );
  const nowItems = sortActiveItems(items.filter((i) => i.lane === 'now'));
  const todoItems = sortActiveItems(items.filter((i) => i.lane === 'todo'));
  const watchItems = sortActiveItems(items.filter((i) => i.lane === 'watch'));

  const fmtLine = (i: CaptureItem) => {
    const tags: string[] = [];
    if (i.space === 'work') tags.push('工作');
    if (i.space === 'life') tags.push('生活');
    if (i.person) tags.push(`@${i.person}`);
    if (i.priority === 'urgent' && i.lane !== 'done') tags.push('急');
    const suffix = tags.length ? `（${tags.join(' · ')}）` : '';
    return `- ${i.title}${suffix}`;
  };

  const sections: string[] = [`【今日事项小结 · ${dateStr}】`];

  sections.push(
    `\n✅ 今日已完成（${doneToday.length}）`,
    doneToday.length ? doneToday.map(fmtLine).join('\n') : '- 暂无'
  );

  if (nowItems.length) {
    sections.push(`\n🎯 此刻进行中（${nowItems.length}）`, nowItems.map(fmtLine).join('\n'));
  }

  sections.push(
    `\n📌 仍待处理（${todoItems.length}）`,
    todoItems.length ? todoItems.map(fmtLine).join('\n') : '- 已清空'
  );

  if (watchItems.length) {
    sections.push(`\n👀 留意 / 等回复（${watchItems.length}）`, watchItems.map(fmtLine).join('\n'));
  }

  return sections.join('\n');
}
