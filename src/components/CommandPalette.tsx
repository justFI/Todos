import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileText,
  Inbox,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  Target,
  X,
  Zap,
} from 'lucide-react';
import type { CaptureItem } from '../types';
import { useImeGuard } from '../utils/ime';

interface CommandPaletteProps {
  items: CaptureItem[];
  theme: 'light' | 'dark';
  hasNowItem: boolean;
  onClose: () => void;
  onSelectItem: (item: CaptureItem) => void;
  onQuickCapture: () => void;
  onQuickInterrupt: () => void;
  onToggleTriage: () => void;
  onOpenSummary: () => void;
  onToggleTheme: () => void;
}

interface PaletteEntry {
  id: string;
  group: 'action' | 'item';
  title: string;
  subtitle: string;
  badge?: string;
  icon: 'plus' | 'zap' | 'sparkles' | 'summary' | 'theme' | 'now' | 'todo' | 'watch' | 'done';
  run: () => void;
}

export function CommandPalette({
  items,
  theme,
  hasNowItem,
  onClose,
  onSelectItem,
  onQuickCapture,
  onQuickInterrupt,
  onToggleTriage,
  onOpenSummary,
  onToggleTheme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const ime = useImeGuard();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();

    const quickActions: PaletteEntry[] = [
      {
        id: 'act-capture',
        group: 'action',
        title: '随手记一笔新事项',
        subtitle: '支持粘贴整段聊天与自动拆分',
        badge: '/',
        icon: 'plus',
        run: () => {
          onClose();
          onQuickCapture();
        },
      },
      ...(hasNowItem
        ? [
            {
              id: 'act-interrupt',
              group: 'action' as const,
              title: '急事插队 · 挂起当前手头任务',
              subtitle: '2 秒留断点切去处理急事',
              badge: 'I',
              icon: 'zap' as const,
              run: () => {
                onClose();
                onQuickInterrupt();
              },
            },
          ]
        : []),
      {
        id: 'act-triage',
        group: 'action',
        title: '智能理一理',
        subtitle: '一眼挑出此刻最该处理与该催办的事',
        icon: 'sparkles',
        run: () => {
          onClose();
          onToggleTriage();
        },
      },
      {
        id: 'act-summary',
        group: 'action',
        title: '生成今日事项小结',
        subtitle: '一键复制今日已完成、进行中与留意清单',
        icon: 'summary',
        run: () => {
          onClose();
          onOpenSummary();
        },
      },
      {
        id: 'act-theme',
        group: 'action',
        title: theme === 'light' ? '切换到深色护眼模式' : '切换到温润浅色模式',
        subtitle: '随时切换工作台外观',
        icon: 'theme',
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
    ];

    const filteredActions = q
      ? quickActions.filter(
          (a) => a.title.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q)
        )
      : quickActions;

    const matchedItems: PaletteEntry[] = items
      .filter((item) => {
        if (!q) return item.lane !== 'done';
        return (
          item.title.toLowerCase().includes(q) ||
          item.note.toLowerCase().includes(q) ||
          item.person.toLowerCase().includes(q) ||
          item.source.toLowerCase().includes(q) ||
          item.steps.toLowerCase().includes(q) ||
          item.resumeNote.toLowerCase().includes(q)
        );
      })
      .slice(0, 12)
      .map((item) => {
        const laneText =
          item.lane === 'now'
            ? '此刻在做'
            : item.lane === 'watch'
            ? item.kind === 'waiting'
              ? '等回复'
              : '留意'
            : item.lane === 'done'
            ? '已完成'
            : '待做';
        const subParts = [
          laneText,
          item.person ? `@${item.person}` : '',
          item.source || '',
          item.space === 'work' ? '工作' : item.space === 'life' ? '生活' : '',
        ].filter(Boolean);
        return {
          id: `item-${item.id}`,
          group: 'item',
          title: item.title,
          subtitle: subParts.join(' · '),
          icon: item.lane,
          run: () => {
            onClose();
            onSelectItem(item);
          },
        };
      });

    return q ? [...matchedItems, ...filteredActions] : [...filteredActions, ...matchedItems];
  }, [
    query,
    items,
    theme,
    hasNowItem,
    onClose,
    onSelectItem,
    onQuickCapture,
    onQuickInterrupt,
    onToggleTriage,
    onOpenSummary,
    onToggleTheme,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  function renderIcon(kind: PaletteEntry['icon']) {
    switch (kind) {
      case 'plus':
        return <Plus size={15} />;
      case 'zap':
        return <Zap size={15} />;
      case 'sparkles':
        return <Sparkles size={15} />;
      case 'summary':
        return <FileText size={15} />;
      case 'theme':
        return theme === 'light' ? <Moon size={15} /> : <Sun size={15} />;
      case 'now':
        return <Target size={15} />;
      case 'watch':
        return <Eye size={15} />;
      case 'done':
        return <CheckCircle2 size={15} />;
      default:
        return <Inbox size={15} />;
    }
  }

  return (
    <div
      className="cmd-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="全局搜索与命令面板"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cmd-card">
        <div className="cmd-input-row">
          <Search size={17} color="var(--ink-muted)" />
          <input
            id="command-palette-input"
            ref={inputRef}
            type="text"
            value={query}
            onCompositionStart={ime.onCompositionStart}
            onCompositionEnd={ime.onCompositionEnd}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (ime.isImeEvent(e)) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (entries.length ? (i + 1) % entries.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) =>
                  entries.length ? (i - 1 + entries.length) % entries.length : 0
                );
              } else if (e.key === 'Enter' && entries[activeIndex]) {
                e.preventDefault();
                entries[activeIndex].run();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="搜索任意事项、人名、聊天备注，或执行快捷指令…"
          />
          {query && (
            <button
              type="button"
              className="icon-btn"
              style={{ width: 28, height: 28 }}
              onClick={() => setQuery('')}
              aria-label="清空搜索"
            >
              <X size={14} />
            </button>
          )}
          <span className="kbd">ESC</span>
        </div>

        <div className="cmd-list" role="listbox">
          {entries.length > 0 ? (
            entries.map((entry, idx) => (
              <button
                key={entry.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`cmd-row ${idx === activeIndex ? 'active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => entry.run()}
              >
                <span className={`cmd-icon ${entry.icon}`}>{renderIcon(entry.icon)}</span>
                <span className="cmd-copy">
                  <span className="cmd-title">{entry.title}</span>
                  <span className="cmd-sub">{entry.subtitle}</span>
                </span>
                {entry.badge && <span className="kbd">{entry.badge}</span>}
              </button>
            ))
          ) : (
            <div className="cmd-empty">没有找到与「{query}」匹配的事项或指令</div>
          )}
        </div>
      </div>
    </div>
  );
}
