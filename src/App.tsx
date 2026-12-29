import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  ExternalLink,
  Eye,
  FileText,
  Inbox,
  LayoutGrid,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  auth,
  getStandaloneUrl,
  isEmbeddedPreview,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  completeItem,
  createItem,
  createItemsBatch,
  deleteItem,
  interruptAndSwitch,
  restoreItem,
  resumeInterruptedItem,
  seedStarterExamples,
  subscribeUserItems,
  updateItem,
} from './services/itemsService';
import type { ActiveView, CaptureItem, ItemSpace, SpaceFilter } from './types';
import {
  formatRelativeTime,
  isOverdue,
  isSameLocalDay,
  isStaleWatch,
  isYesterdayLocalDay,
  sortActiveItems,
  sortDoneItems,
} from './utils/parser';
import { CaptureBar, type CaptureSubmitPayload } from './components/CaptureBar';
import { ItemCard } from './components/ItemCard';
import { InterruptModal } from './components/InterruptModal';
import { DetailDrawer } from './components/DetailDrawer';
import { SummaryModal } from './components/SummaryModal';
import { AccountMenu } from './components/AccountMenu';
import { TriageBanner } from './components/TriageBanner';

interface ToastState {
  id: number;
  message: string;
  undoCompleteItem?: CaptureItem;
  undoDeletedItem?: CaptureItem;
}

function formatTodayHeading(): string {
  const now = new Date();
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${now.getMonth() + 1}月${now.getDate()}日 · ${weekdays[now.getDay()]}`;
}

function getInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [items, setItems] = useState<CaptureItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);

  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [spaceFilter, setSpaceFilter] = useState<SpaceFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [doneTodayExpanded, setDoneTodayExpanded] = useState(true);
  const [triageOpen, setTriageOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);

  const [submitting, setSubmitting] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [showStandaloneLink, setShowStandaloneLink] = useState(false);

  const [interruptTarget, setInterruptTarget] = useState<CaptureItem | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    let unsubItems: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubItems?.();
      unsubItems = null;
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        setItems([]);
        setLoadingItems(false);
        setAccountMenuOpen(false);
        setTriageOpen(false);
        return;
      }

      setLoadingItems(true);
      setBannerError(null);
      setShowStandaloneLink(false);

      unsubItems = subscribeUserItems(
        currentUser.uid,
        (nextItems) => {
          setItems(nextItems);
          setLoadingItems(false);
        },
        (errMsg) => {
          setLoadingItems(false);
          setBannerError(`云端同步异常：${errMsg}`);
        }
      );
    });

    return () => {
      unsubItems?.();
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 20);
        return;
      }

      if (e.key === 'Escape') {
        if (accountMenuOpen) setAccountMenuOpen(false);
        else if (interruptTarget) setInterruptTarget(null);
        else if (selectedItemId) setSelectedItemId(null);
        else if (summaryOpen) setSummaryOpen(false);
        else if (mobileSheetOpen) setMobileSheetOpen(false);
        else if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
        }
        return;
      }

      if (!isTyping && (e.key === '/' || e.key.toLowerCase() === 'n')) {
        e.preventDefault();
        setMobileSheetOpen(true);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    accountMenuOpen,
    interruptTarget,
    selectedItemId,
    summaryOpen,
    mobileSheetOpen,
    searchOpen,
  ]);

  function showToast(
    message: string,
    opts?: { undoCompleteItem?: CaptureItem; undoDeletedItem?: CaptureItem }
  ) {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({
      id: Date.now(),
      message,
      undoCompleteItem: opts?.undoCompleteItem,
      undoDeletedItem: opts?.undoDeletedItem,
    });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 5000);
  }

  async function ensureSignedIn(): Promise<User | null> {
    if (auth.currentUser) return auth.currentUser;
    setAuthBusy(true);
    setBannerError(null);
    const result = await signInWithGoogle();
    setAuthBusy(false);
    if (result.user) {
      setShowStandaloneLink(false);
      return result.user;
    }
    if (result.errorMessage) {
      setBannerError(result.errorMessage);
    }
    if (result.needsStandaloneWindow || isEmbeddedPreview()) {
      setShowStandaloneLink(true);
    }
    return null;
  }

  async function handleCaptureSubmit(payload: CaptureSubmitPayload): Promise<boolean> {
    setSubmitting(true);
    try {
      const signedInUser = await ensureSignedIn();
      if (!signedInUser) return false;

      await createItem(signedInUser.uid, payload);
      const laneName =
        payload.lane === 'now'
          ? '此刻在做'
          : payload.lane === 'watch'
          ? payload.kind === 'waiting'
            ? '等回复'
            : '留意'
          : '待做清单';
      showToast(`已接住并放入「${laneName}」`);
      setMobileSheetOpen(false);
      return true;
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '保存失败，请重试。');
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCaptureBatchSubmit(
    payloads: CaptureSubmitPayload[]
  ): Promise<boolean> {
    setSubmitting(true);
    try {
      const signedInUser = await ensureSignedIn();
      if (!signedInUser) return false;

      const count = await createItemsBatch(signedInUser.uid, payloads);
      showToast(`已自动拆开并接住 ${count} 件事`);
      setMobileSheetOpen(false);
      return true;
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '批量保存失败，请重试。');
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleComplete(item: CaptureItem) {
    try {
      await completeItem(item);
      showToast(`已完成「${item.title.slice(0, 18)}」`, { undoCompleteItem: item });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '更新失败，请重试。');
    }
  }

  async function handleRestore(item: CaptureItem) {
    try {
      await restoreItem(item);
      showToast('已放回原列表');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '恢复失败，请重试。');
    }
  }

  async function handleMoveLane(item: CaptureItem, lane: 'now' | 'todo' | 'watch') {
    try {
      await updateItem(item.id, {
        lane,
        interrupted: false,
        interruptedAt: '',
        kind: lane === 'watch' && item.kind === 'action' ? 'info' : item.kind,
      });
      const label =
        lane === 'now' ? '已放到此刻手头' : lane === 'watch' ? '已移入留意' : '已移回待做';
      showToast(label);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '移动失败，请重试。');
    }
  }

  async function handleSnooze(item: CaptureItem, remindAt: string, label: string) {
    try {
      await updateItem(item.id, { remindAt });
      showToast(label);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '设置提醒失败。');
    }
  }

  async function handleToggleStep(item: CaptureItem, nextSteps: string) {
    try {
      await updateItem(item.id, { steps: nextSteps });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '更新子步骤失败。');
    }
  }

  async function handleConfirmInterrupt(
    resumeNote: string,
    urgentDraft: { title: string; person: string; space: ItemSpace; note: string }
  ) {
    if (!interruptTarget) return;
    setSubmitting(true);
    try {
      const signedInUser = await ensureSignedIn();
      if (!signedInUser) return;
      await interruptAndSwitch(signedInUser.uid, interruptTarget, resumeNote, urgentDraft);
      setInterruptTarget(null);
      showToast('已挂起原任务并切去处理急事');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '切换失败，请重试。');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResumeInterrupted(item: CaptureItem) {
    try {
      await resumeInterruptedItem(item);
      showToast('已回到手头继续处理');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '恢复失败。');
    }
  }

  async function handleDismissInterrupted(item: CaptureItem) {
    try {
      await updateItem(item.id, { interrupted: false, interruptedAt: '' });
      showToast('已保留在待做清单中');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '操作失败。');
    }
  }

  const handleAutoSaveDrawer = useCallback(
    async (
      itemId: string,
      patch: Partial<Omit<CaptureItem, 'id' | 'ownerId' | 'createdAt'>>
    ) => {
      try {
        await updateItem(itemId, patch);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '自动保存失败。');
      }
    },
    []
  );

  async function handleDeleteItem(item: CaptureItem) {
    try {
      setSelectedItemId(null);
      await deleteItem(item.id);
      showToast(`已删除「${item.title.slice(0, 16)}」`, { undoDeletedItem: item });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '删除失败。');
    }
  }

  async function handleUndoDelete(item: CaptureItem) {
    if (!user) return;
    try {
      await createItem(user.uid, {
        title: item.title,
        note: item.note,
        lane: item.lane,
        kind: item.kind,
        space: item.space,
        priority: item.priority,
        person: item.person,
        source: item.source,
        remindAt: item.remindAt,
        steps: item.steps,
      });
      showToast('已撤回删除');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '撤回失败。');
    }
  }

  async function handleSeedExamples() {
    if (!user) return;
    setSubmitting(true);
    try {
      await seedStarterExamples(user.uid);
      showToast('已放入 3 条示例，点开卡片即可体验自由画布与一句话快改');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '导入示例失败。');
    } finally {
      setSubmitting(false);
    }
  }

  const scopedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (spaceFilter !== 'all' && item.space !== spaceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q) ||
        item.person.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        item.steps.toLowerCase().includes(q) ||
        item.resumeNote.toLowerCase().includes(q)
      );
    });
  }, [items, spaceFilter, searchQuery]);

  const interruptedItems = useMemo(
    () =>
      sortActiveItems(
        scopedItems.filter((i) => i.lane !== 'done' && i.lane !== 'now' && i.interrupted)
      ),
    [scopedItems]
  );

  const nowItems = useMemo(
    () => sortActiveItems(scopedItems.filter((i) => i.lane === 'now')),
    [scopedItems]
  );

  const todoItems = useMemo(
    () => sortActiveItems(scopedItems.filter((i) => i.lane === 'todo')),
    [scopedItems]
  );

  const watchItems = useMemo(
    () => sortActiveItems(scopedItems.filter((i) => i.lane === 'watch')),
    [scopedItems]
  );

  const doneItems = useMemo(
    () => sortDoneItems(scopedItems.filter((i) => i.lane === 'done')),
    [scopedItems]
  );

  const doneToday = useMemo(
    () => doneItems.filter((i) => isSameLocalDay(i.completedAt || i.updatedAt)),
    [doneItems]
  );

  const doneYesterday = useMemo(
    () => doneItems.filter((i) => isYesterdayLocalDay(i.completedAt || i.updatedAt)),
    [doneItems]
  );

  const doneEarlier = useMemo(
    () =>
      doneItems.filter(
        (i) =>
          !isSameLocalDay(i.completedAt || i.updatedAt) &&
          !isYesterdayLocalDay(i.completedAt || i.updatedAt)
      ),
    [doneItems]
  );

  const watchAttentionCount = useMemo(
    () => watchItems.filter((i) => isOverdue(i.remindAt) || isStaleWatch(i)).length,
    [watchItems]
  );

  const urgentCount = useMemo(
    () =>
      scopedItems.filter((i) => i.lane !== 'done' && i.priority === 'urgent').length,
    [scopedItems]
  );

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) ?? null,
    [items, selectedItemId]
  );

  const defaultCaptureSpace: ItemSpace =
    spaceFilter === 'work' ? 'work' : spaceFilter === 'life' ? 'life' : 'general';

  const viewTitleMap: Record<ActiveView, string> = {
    overview: '全景今日',
    todo: '待做清单',
    watch: '留意与等回复',
    done: '已完成记录',
  };

  const standaloneUrl = typeof window !== 'undefined' ? getStandaloneUrl() : '';

  return (
    <div className="app-shell">
      {/* ==================== DESKTOP LEFT RAIL ==================== */}
      <aside className="rail" aria-label="主导航">
        <div className="brand-row">
          <div className="brand-mark">
            <div className="brand-seal" aria-hidden="true">
              <Check size={17} strokeWidth={3} />
            </div>
            <div className="brand-text">
              <span className="brand-name">Unlost</span>
              <span className="brand-sub">不漏 · 随时接住每件事</span>
            </div>
          </div>
          <button
            id="desktop-theme-toggle"
            type="button"
            className="icon-btn"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            aria-label={theme === 'light' ? '切换到深色模式' : '切换到浅色模式'}
            title={theme === 'light' ? '深色模式' : '浅色模式'}
          >
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>

        <button
          id="rail-search-btn"
          type="button"
          className="rail-search-btn"
          onClick={() => {
            setSearchOpen(true);
            setTimeout(() => searchInputRef.current?.focus(), 20);
          }}
        >
          <span className="rail-search-left">
            <Search size={14} /> 搜索事项、人名…
          </span>
          <span className="kbd">⌘K</span>
        </button>

        <nav className="rail-nav" aria-label="视图切换">
          <div className="rail-section-label">一眼看清</div>
          <button
            id="nav-overview"
            type="button"
            className={`rail-item ${activeView === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveView('overview')}
          >
            <span className="rail-item-left">
              <LayoutGrid size={16} /> 全景今日
            </span>
            <span className={`rail-count ${urgentCount > 0 ? 'urgent' : ''}`}>
              {nowItems.length + todoItems.length + watchItems.length}
            </span>
          </button>

          <button
            id="nav-todo"
            type="button"
            className={`rail-item ${activeView === 'todo' ? 'active' : ''}`}
            onClick={() => setActiveView('todo')}
          >
            <span className="rail-item-left">
              <Inbox size={16} /> 待做清单
            </span>
            <span className="rail-count">{todoItems.length}</span>
          </button>

          <button
            id="nav-watch"
            type="button"
            className={`rail-item ${activeView === 'watch' ? 'active' : ''}`}
            onClick={() => setActiveView('watch')}
          >
            <span className="rail-item-left">
              <Eye size={16} /> 留意 / 等回复
            </span>
            <span className={`rail-count ${watchAttentionCount > 0 ? 'alert' : ''}`}>
              {watchItems.length}
            </span>
          </button>

          <button
            id="nav-done"
            type="button"
            className={`rail-item ${activeView === 'done' ? 'active' : ''}`}
            onClick={() => setActiveView('done')}
          >
            <span className="rail-item-left">
              <CheckCircle2 size={16} /> 已完成
            </span>
            <span className="rail-count">{doneToday.length}</span>
          </button>
        </nav>

        <div>
          <div className="rail-section-label">场景筛选</div>
          <div className="space-segmented" role="group" aria-label="场景切换">
            {(['all', 'work', 'life'] as const).map((sp) => (
              <button
                key={sp}
                id={`space-filter-${sp}`}
                type="button"
                className={`space-seg-btn ${spaceFilter === sp ? 'active' : ''}`}
                onClick={() => setSpaceFilter(sp)}
              >
                {sp === 'all' ? '全部' : sp === 'work' ? '工作' : '生活'}
              </button>
            ))}
          </div>
        </div>

        <div className="rail-footer">
          {user && items.length > 0 && (
            <button
              id="rail-triage-btn"
              type="button"
              className="rail-utility-btn"
              onClick={() => {
                setActiveView('overview');
                setTriageOpen((v) => !v);
              }}
            >
              <Sparkles size={15} color="var(--pine)" /> 帮我理一理
            </button>
          )}

          <button
            id="rail-summary-btn"
            type="button"
            className="rail-utility-btn"
            onClick={() => setSummaryOpen(true)}
          >
            <FileText size={15} /> 生成今日小结
          </button>

          {user ? (
            <button
              id="desktop-account-btn"
              type="button"
              className="account-card account-card-btn"
              onClick={() => setAccountMenuOpen(true)}
              aria-label="打开账号与同步菜单"
            >
              <div className="account-info">
                <div className="avatar">
                  {user.photoURL ? (
                    <img src={user.photoURL} alt={user.displayName || '用户头像'} />
                  ) : (
                    (user.displayName || user.email || '我').slice(0, 1).toUpperCase()
                  )}
                </div>
                <div className="account-meta">
                  <div className="account-name">
                    {user.displayName || user.email || '已登录'}
                  </div>
                  <div className="account-sync">
                    <span className="sync-dot" aria-hidden="true" /> 实时同步中
                  </div>
                </div>
              </div>
              <ChevronDown size={15} color="var(--ink-muted)" />
            </button>
          ) : (
            <button
              id="rail-signin-btn"
              type="button"
              className="btn-primary"
              style={{ width: '100%' }}
              disabled={authBusy}
              onClick={() => void ensureSignedIn()}
            >
              <Cloud size={15} />
              {authBusy ? '正在登录…' : 'Google 登录同步'}
            </button>
          )}
        </div>
      </aside>

      {/* ==================== MAIN COLUMN ==================== */}
      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {/* Mobile Top Header */}
        <header className="mobile-header">
          <div className="brand-mark">
            <div className="brand-seal" style={{ width: 28, height: 28 }}>
              <Check size={15} strokeWidth={3} />
            </div>
            <span className="brand-name" style={{ fontSize: 15.5 }}>
              Unlost
            </span>
          </div>

          <div className="mobile-header-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setSearchOpen((v) => !v);
                setTimeout(() => searchInputRef.current?.focus(), 20);
              }}
              aria-label="搜索"
            >
              <Search size={18} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSummaryOpen(true)}
              aria-label="今日小结"
            >
              <FileText size={18} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              aria-label="切换主题"
            >
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            {user ? (
              <button
                id="mobile-account-btn"
                type="button"
                className="mobile-profile-chip"
                onClick={() => setAccountMenuOpen(true)}
                aria-label="打开账号与设置菜单"
              >
                <span className="avatar" style={{ width: 26, height: 26 }}>
                  {user.photoURL ? (
                    <img src={user.photoURL} alt="" />
                  ) : (
                    (user.displayName || user.email || '我').slice(0, 1).toUpperCase()
                  )}
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary"
                style={{ padding: '6px 11px', fontSize: 12.5 }}
                disabled={authBusy}
                onClick={() => void ensureSignedIn()}
              >
                登录
              </button>
            )}
          </div>
        </header>

        <main className="main-wrap">
          <div className="main-inner">
            {/* Page Heading + Compact Counters + Smart Triage Trigger */}
            <div className="page-header">
              <div className="page-title-group">
                <h1>{viewTitleMap[activeView]}</h1>
                <p className="page-date">{formatTodayHeading()}</p>
              </div>
              <div className="header-right-cluster">
                <div className="stat-strip tabular" aria-label="事项概览">
                  <span className="stat-item">
                    手头 <span className="stat-num pine">{nowItems.length}</span>
                  </span>
                  <span className="stat-item">
                    待做 <span className="stat-num">{todoItems.length}</span>
                  </span>
                  <span className="stat-item">
                    留意 <span className="stat-num amber">{watchItems.length}</span>
                  </span>
                  <span className="stat-item">
                    已做 <span className="stat-num">{doneToday.length}</span>
                  </span>
                </div>
                {user && nowItems.length + todoItems.length + watchItems.length > 0 && (
                  <button
                    id="header-triage-btn"
                    type="button"
                    className={`chip ${triageOpen ? 'active-pine' : ''}`}
                    onClick={() => setTriageOpen((v) => !v)}
                  >
                    <Sparkles size={12} /> 帮我理一理
                  </button>
                )}
              </div>
            </div>

            {/* Mobile-only space filter chips (desktop uses the left rail) */}
            <div className="capture-chips mobile-only-spaces" role="group" aria-label="快速按场景筛选">
              {(['all', 'work', 'life'] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  className={`chip ${
                    spaceFilter === sp
                      ? sp === 'work'
                        ? 'active-work'
                        : sp === 'life'
                        ? 'active-life'
                        : 'active-pine'
                      : ''
                  }`}
                  onClick={() => setSpaceFilter(sp)}
                >
                  {sp === 'all' ? '全部场景' : sp === 'work' ? '仅看工作' : '仅看生活'}
                </button>
              ))}
            </div>

            {/* Search Bar (when active) */}
            {searchOpen && (
              <div className="search-bar-inline">
                <Search size={16} color="var(--ink-muted)" />
                <input
                  id="global-search-input"
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索任意标题、备注、人名、来源或子步骤…"
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ padding: '3px 7px', fontSize: 12 }}
                    onClick={() => setSearchQuery('')}
                  >
                    清空
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                  aria-label="关闭搜索"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            {/* Auth / Error Alert Banner */}
            {bannerError && (
              <div className="alert-banner" role="alert">
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flex: 1 }}>
                  <AlertCircle size={17} style={{ marginTop: 2, flexShrink: 0 }} />
                  <div>
                    <div>{bannerError}</div>
                    {showStandaloneLink && standaloneUrl && (
                      <div className="alert-banner-actions">
                        <a
                          href={standaloneUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="standalone-link"
                        >
                          在新窗口打开以登录 <ExternalLink size={13} />
                        </a>
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26, color: 'inherit' }}
                  onClick={() => setBannerError(null)}
                  aria-label="关闭提示"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            {/* Sign-in Sync Banner when logged out */}
            {authReady && !user && (
              <div className="sync-banner">
                <div className="sync-banner-copy">
                  <div className="sync-banner-icon" aria-hidden="true">
                    <Cloud size={18} />
                  </div>
                  <div>
                    <div className="sync-banner-title">
                      手机、电脑实时同步，随时记随时看
                    </div>
                    <div className="sync-banner-desc">
                      点下方「＋」随时记下任何事，登录 Google 账号即可自动跨设备云端同步。
                    </div>
                  </div>
                </div>
                <button
                  id="banner-signin-btn"
                  type="button"
                  className="btn-primary"
                  disabled={authBusy}
                  onClick={() => void ensureSignedIn()}
                >
                  {authBusy ? '正在登录…' : 'Google 登录同步'}
                </button>
              </div>
            )}

            {/* Smart Focus Triage Brief */}
            {user && triageOpen && (
              <TriageBanner
                items={scopedItems}
                onClose={() => setTriageOpen(false)}
                onFocusItem={(item) => void handleMoveLane(item, 'now')}
                onMoveToTodo={(item) => void handleMoveLane(item, 'todo')}
                onSnooze={handleSnooze}
              />
            )}

            {/* ==================== INTERRUPTED RECOVERY BANNER ==================== */}
            {interruptedItems.length > 0 && activeView !== 'done' && (
              <section className="recovery-banner" aria-label="刚才被打断的任务">
                <div className="recovery-header">
                  <RotateCcw size={14} />
                  <span>
                    {nowItems.length === 0
                      ? '急事处理完了！要回到刚才被打断的事吗？'
                      : `还有 ${interruptedItems.length} 件刚才被打断的事在等你回去接上`}
                  </span>
                </div>
                {interruptedItems.map((item) => (
                  <div key={item.id} className="recovery-item-row">
                    <div
                      className="recovery-item-main"
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedItemId(item.id)}
                    >
                      <div className="recovery-item-title">{item.title}</div>
                      <div className="recovery-breadcrumb">
                        {item.interruptedAt && (
                          <span>{formatRelativeTime(item.interruptedAt)}被打断</span>
                        )}
                        {item.resumeNote && (
                          <span>· 停在：{item.resumeNote}</span>
                        )}
                      </div>
                    </div>
                    <div className="recovery-actions">
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => void handleResumeInterrupted(item)}
                      >
                        回到手头继续
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => void handleDismissInterrupted(item)}
                      >
                        先放待做
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* ==================== LOADING STATE ==================== */}
            {loadingItems && (
              <div className="empty-card" style={{ borderStyle: 'solid' }}>
                <div className="empty-desc">正在同步你的记录…</div>
              </div>
            )}

            {/* ==================== SIGNED-OUT WORKFLOW GUIDE ==================== */}
            {authReady && !user && (
              <section className="section-block" aria-label="零表单自由工作台">
                <div className="section-head">
                  <div className="section-title-wrap">
                    <span className="section-dot pine" />
                    <h2 className="section-title">扔掉传统死板表单，真正贴合你忙碌的节奏</h2>
                  </div>
                </div>
                <div className="guide-grid">
                  <div className="guide-card">
                    <span className="guide-tag">01 · 随手扔进来</span>
                    <h3>不用填表，自动识别并拆条</h3>
                    <p>
                      直接粘贴整段微信/飞书消息，自动识别人名、工作/生活、时间、来源和留意状态；多件事一键拆成独立卡片。
                    </p>
                  </div>
                  <div className="guide-card">
                    <span className="guide-tag terracotta">02 · 2秒防断片</span>
                    <h3>急事插队，忙完秒接回</h3>
                    <p>
                      正忙 A 时突然来急事 B，按一下「有急事插队」立刻切过去；做完 B 自动提醒你回到 A 的断点继续。
                    </p>
                  </div>
                  <div className="guide-card">
                    <span className="guide-tag amber">03 · 自由画布</span>
                    <h3>像便签纸一样自由，一句话快改</h3>
                    <p>
                      点开事项不再是一堆下拉框，而是自动保存的自由纸面；底下一句话就能改提醒、加步骤、转等回复。
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* ==================== SIGNED-IN EMPTY FIRST-RUN CARD ==================== */}
            {user && !loadingItems && items.length === 0 && (
              <div className="empty-card">
                <div className="empty-title">手头很清爽，还没有记录任何事项</div>
                <div className="empty-desc">
                  点下方「＋」随时记下最怕忘的事（支持粘贴整段聊天自动拆分），也可以先放入 3 条示例快速体验。
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setMobileSheetOpen(true)}
                  >
                    <Plus size={15} /> 记下第一件事
                  </button>
                  <button
                    id="seed-examples-btn"
                    type="button"
                    className="btn-secondary"
                    disabled={submitting}
                    onClick={() => void handleSeedExamples()}
                  >
                    <Sparkles size={14} /> 放入 3 条示例
                  </button>
                </div>
              </div>
            )}

            {/* ==================== VIEW: OVERVIEW ==================== */}
            {user && !loadingItems && items.length > 0 && activeView === 'overview' && (
              <>
                {/* 1. NOW */}
                <section className="section-block" aria-label="此刻在做">
                  <div className="section-head">
                    <div className="section-title-wrap">
                      <span className="section-dot pine" />
                      <h2 className="section-title">此刻正在做</h2>
                      <span className="section-badge">{nowItems.length}</span>
                    </div>
                  </div>
                  {nowItems.length > 0 ? (
                    <div className="item-list">
                      {nowItems.map((item) => (
                        <ItemCard
                          key={item.id}
                          item={item}
                          onComplete={handleComplete}
                          onRestore={handleRestore}
                          onMoveLane={handleMoveLane}
                          onInterrupt={(target) => setInterruptTarget(target)}
                          onSnooze={handleSnooze}
                          onToggleStep={handleToggleStep}
                          onSelect={(target) => setSelectedItemId(target.id)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div
                      className="empty-card"
                      style={{ padding: '16px 18px', borderRadius: 'var(--radius-md)' }}
                    >
                      <div className="empty-desc">
                        当前手头没有固定焦点 — 点下方任意待做的「此刻做」，或在上方选「此刻做」开始专注。
                      </div>
                    </div>
                  )}
                </section>

                {/* 2. WATCH / FOLLOW-UP */}
                {watchItems.length > 0 && (
                  <section className="section-block" aria-label="留意与等回复">
                    <div className="section-head">
                      <div className="section-title-wrap">
                        <span className="section-dot amber" />
                        <h2 className="section-title">需要注意 & 等回复</h2>
                        <span className="section-badge">{watchItems.length}</span>
                      </div>
                      {watchItems.length > 4 && (
                        <button
                          type="button"
                          className="section-link"
                          onClick={() => setActiveView('watch')}
                        >
                          查看全部 <ChevronRight size={14} />
                        </button>
                      )}
                    </div>
                    <div className="item-list">
                      {watchItems.slice(0, 5).map((item) => (
                        <ItemCard
                          key={item.id}
                          item={item}
                          onComplete={handleComplete}
                          onRestore={handleRestore}
                          onMoveLane={handleMoveLane}
                          onSnooze={handleSnooze}
                          onSelect={(target) => setSelectedItemId(target.id)}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* 3. TODO */}
                <section className="section-block" aria-label="接下来要做">
                  <div className="section-head">
                    <div className="section-title-wrap">
                      <span className="section-dot ink" />
                      <h2 className="section-title">还有啥要做</h2>
                      <span className="section-badge">{todoItems.length}</span>
                    </div>
                    {todoItems.length > 8 && (
                      <button
                        type="button"
                        className="section-link"
                        onClick={() => setActiveView('todo')}
                      >
                        查看全部 <ChevronRight size={14} />
                      </button>
                    )}
                  </div>
                  {todoItems.length > 0 ? (
                    <div className="item-list">
                      {todoItems.slice(0, 10).map((item) => (
                        <ItemCard
                          key={item.id}
                          item={item}
                          onComplete={handleComplete}
                          onRestore={handleRestore}
                          onMoveLane={handleMoveLane}
                          onSnooze={handleSnooze}
                          onSelect={(target) => setSelectedItemId(target.id)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div
                      className="empty-card"
                      style={{ padding: '16px 18px', borderRadius: 'var(--radius-md)' }}
                    >
                      <div className="empty-desc">
                        {searchQuery ? '没有匹配的待做事项。' : '待做清单已清空。'}
                      </div>
                    </div>
                  )}
                </section>

                {/* 4. DONE TODAY */}
                {doneToday.length > 0 && (
                  <section className="section-block" aria-label="今日已完成">
                    <div className="section-head">
                      <button
                        type="button"
                        className="section-title-wrap"
                        onClick={() => setDoneTodayExpanded((v) => !v)}
                      >
                        {doneTodayExpanded ? (
                          <ChevronDown size={15} color="var(--ink-muted)" />
                        ) : (
                          <ChevronRight size={15} color="var(--ink-muted)" />
                        )}
                        <h2 className="section-title">今天已经做完</h2>
                        <span className="section-badge">{doneToday.length}</span>
                      </button>
                      <button
                        type="button"
                        className="section-link"
                        onClick={() => setSummaryOpen(true)}
                      >
                        复制今日小结
                      </button>
                    </div>
                    {doneTodayExpanded && (
                      <div className="item-list">
                        {doneToday.map((item) => (
                          <ItemCard
                            key={item.id}
                            item={item}
                            onComplete={handleComplete}
                            onRestore={handleRestore}
                            onMoveLane={handleMoveLane}
                            onSnooze={handleSnooze}
                            onSelect={(target) => setSelectedItemId(target.id)}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </>
            )}

            {/* ==================== VIEW: TODO ==================== */}
            {user && !loadingItems && activeView === 'todo' && (
              <section className="section-block">
                {todoItems.length > 0 ? (
                  <div className="item-list">
                    {todoItems.map((item) => (
                      <ItemCard
                        key={item.id}
                        item={item}
                        onComplete={handleComplete}
                        onRestore={handleRestore}
                        onMoveLane={handleMoveLane}
                        onSnooze={handleSnooze}
                        onSelect={(target) => setSelectedItemId(target.id)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="empty-card">
                    <div className="empty-title">暂无待做事项</div>
                    <div className="empty-desc">
                      {searchQuery
                        ? '换个关键词试试，或清空筛选条件。'
                        : '脑子里冒出新事情时，直接在上方敲下回车就能稳稳接住。'}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* ==================== VIEW: WATCH ==================== */}
            {user && !loadingItems && activeView === 'watch' && (
              <section className="section-block">
                {watchItems.length > 0 ? (
                  <div className="item-list">
                    {watchItems.map((item) => (
                      <ItemCard
                        key={item.id}
                        item={item}
                        onComplete={handleComplete}
                        onRestore={handleRestore}
                        onMoveLane={handleMoveLane}
                        onSnooze={handleSnooze}
                        onSelect={(target) => setSelectedItemId(target.id)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="empty-card">
                    <div className="empty-title">没有挂着的留意或等回复事项</div>
                    <div className="empty-desc">
                      别人提了一嘴需要关注的事、或交给别人正在等答复的事，写下来会自动归到这里，绝不遗漏。
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* ==================== VIEW: DONE ==================== */}
            {user && !loadingItems && activeView === 'done' && (
              <section className="section-block">
                {doneItems.length > 0 ? (
                  <div>
                    {doneToday.length > 0 && (
                      <>
                        <div className="done-group-label">今天（{doneToday.length}）</div>
                        <div className="item-list">
                          {doneToday.map((item) => (
                            <ItemCard
                              key={item.id}
                              item={item}
                              onComplete={handleComplete}
                              onRestore={handleRestore}
                              onMoveLane={handleMoveLane}
                              onSnooze={handleSnooze}
                              onSelect={(target) => setSelectedItemId(target.id)}
                            />
                          ))}
                        </div>
                      </>
                    )}
                    {doneYesterday.length > 0 && (
                      <>
                        <div className="done-group-label">
                          昨天（{doneYesterday.length}）
                        </div>
                        <div className="item-list">
                          {doneYesterday.map((item) => (
                            <ItemCard
                              key={item.id}
                              item={item}
                              onComplete={handleComplete}
                              onRestore={handleRestore}
                              onMoveLane={handleMoveLane}
                              onSnooze={handleSnooze}
                              onSelect={(target) => setSelectedItemId(target.id)}
                            />
                          ))}
                        </div>
                      </>
                    )}
                    {doneEarlier.length > 0 && (
                      <>
                        <div className="done-group-label">
                          更早（{doneEarlier.length}）
                        </div>
                        <div className="item-list">
                          {doneEarlier.map((item) => (
                            <ItemCard
                              key={item.id}
                              item={item}
                              onComplete={handleComplete}
                              onRestore={handleRestore}
                              onMoveLane={handleMoveLane}
                              onSnooze={handleSnooze}
                              onSelect={(target) => setSelectedItemId(target.id)}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="empty-card">
                    <div className="empty-title">还没有已完成记录</div>
                    <div className="empty-desc">
                      每勾选完成一件事，都会清晰记录在这里，随时可追溯或生成今日复盘。
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        </main>
      </div>

      {/* ==================== DESKTOP FLOATING + BUTTON ==================== */}
      <button
        id="desktop-quick-add-fab"
        type="button"
        className="desktop-fab"
        onClick={() => setMobileSheetOpen(true)}
        aria-label="快速记一笔（快捷键 /）"
        title="随时记一笔（快捷键 /）"
      >
        <Plus size={20} strokeWidth={2.6} />
        <span>记一笔</span>
        <span className="desktop-fab-kbd">/</span>
      </button>

      {/* ==================== MOBILE BOTTOM NAV ==================== */}
      <nav className="mobile-nav" aria-label="移动底部导航">
        <button
          type="button"
          className={`mobile-nav-btn ${activeView === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveView('overview')}
        >
          <LayoutGrid size={19} />
          <span>全景</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-btn ${activeView === 'todo' ? 'active' : ''}`}
          onClick={() => setActiveView('todo')}
        >
          <Inbox size={19} />
          <span>待做</span>
        </button>

        <button
          id="mobile-quick-add-fab"
          type="button"
          className="mobile-fab"
          onClick={() => setMobileSheetOpen(true)}
          aria-label="快速记一笔"
        >
          <Plus size={22} strokeWidth={2.5} />
        </button>

        <button
          type="button"
          className={`mobile-nav-btn ${activeView === 'watch' ? 'active' : ''}`}
          onClick={() => setActiveView('watch')}
        >
          <Eye size={19} />
          <span>留意</span>
          {watchAttentionCount > 0 && (
            <span className="mobile-nav-badge">{watchAttentionCount}</span>
          )}
        </button>

        <button
          type="button"
          className={`mobile-nav-btn ${activeView === 'done' ? 'active' : ''}`}
          onClick={() => setActiveView('done')}
        >
          <CheckCircle2 size={19} />
          <span>已做</span>
        </button>
      </nav>

      {/* ==================== UNIFIED QUICK CAPTURE SHEET / MODAL ==================== */}
      {mobileSheetOpen && (
        <div
          className="mobile-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="快速记录"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileSheetOpen(false);
          }}
        >
          <div className="mobile-sheet">
            <div className="sheet-handle" aria-hidden="true" />
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 10,
              }}
            >
              <strong style={{ fontSize: 15 }}>随手记一笔</strong>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="关闭"
              >
                <X size={18} />
              </button>
            </div>
            <CaptureBar
              inputId="quick-capture-input"
              defaultSpace={defaultCaptureSpace}
              defaultLane={activeView === 'watch' ? 'watch' : 'todo'}
              autoFocus
              submitting={submitting}
              onSubmit={handleCaptureSubmit}
              onSubmitBatch={handleCaptureBatchSubmit}
            />
          </div>
        </div>
      )}

      {/* ==================== ACCOUNT MENU (NO INSTANT LOGOUT!) ==================== */}
      {user && accountMenuOpen && (
        <AccountMenu
          user={user}
          theme={theme}
          stats={{
            active: nowItems.length + todoItems.length,
            watch: watchItems.length,
            doneToday: doneToday.length,
          }}
          onClose={() => setAccountMenuOpen(false)}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          onOpenSummary={() => setSummaryOpen(true)}
          onSignOut={() => void signOutUser()}
        />
      )}

      {/* ==================== INTERRUPT MODAL ==================== */}
      {interruptTarget && (
        <InterruptModal
          currentItem={interruptTarget}
          submitting={submitting}
          onClose={() => setInterruptTarget(null)}
          onConfirm={handleConfirmInterrupt}
        />
      )}

      {/* ==================== ZERO-FORM FLUID DETAIL CANVAS ==================== */}
      {selectedItem && (
        <DetailDrawer
          item={selectedItem}
          onAutoSave={handleAutoSaveDrawer}
          onDelete={handleDeleteItem}
          onClose={() => setSelectedItemId(null)}
        />
      )}

      {/* ==================== DAILY SUMMARY MODAL ==================== */}
      {summaryOpen && (
        <SummaryModal items={items} onClose={() => setSummaryOpen(false)} />
      )}

      {/* ==================== TOAST WITH UNDO ==================== */}
      {toast && (
        <div className="toast-container" role="status" aria-live="polite">
          <span>{toast.message}</span>
          {toast.undoCompleteItem && (
            <button
              type="button"
              className="toast-undo"
              onClick={() => {
                const target = toast.undoCompleteItem;
                setToast(null);
                if (target) void handleRestore(target);
              }}
            >
              撤回
            </button>
          )}
          {toast.undoDeletedItem && (
            <button
              type="button"
              className="toast-undo"
              onClick={() => {
                const target = toast.undoDeletedItem;
                setToast(null);
                if (target) void handleUndoDelete(target);
              }}
            >
              撤回删除
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
