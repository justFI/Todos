import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  Command,
  ExternalLink,
  Eye,
  FileText,
  Inbox,
  LayoutGrid,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  X,
  Zap,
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
import type { ActiveView, CaptureItem, ItemLane, ItemSpace, SpaceFilter } from './types';
import {
  isOverdue,
  isSameLocalDay,
  isStaleWatch,
  isYesterdayLocalDay,
  sortActiveItems,
  sortDoneItems,
} from './utils/parser';
import { playReminderChime } from './utils/chime';
import { CaptureBar, type CaptureSubmitPayload } from './components/CaptureBar';
import { ItemCard } from './components/ItemCard';
import { FocusStage } from './components/FocusStage';
import { ReminderAlertDeck } from './components/ReminderAlertDeck';
import { CommandPalette } from './components/CommandPalette';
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

const DEFAULT_TITLE = 'Unlost · 不漏 — 随时接住每一件事';

function formatTodayBadge(): string {
  const now = new Date();
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${now.getMonth() + 1}月${now.getDate()}日 ${weekdays[now.getDay()]}`;
}

function getInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getNotifPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [items, setItems] = useState<CaptureItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);

  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [spaceFilter, setSpaceFilter] = useState<SpaceFilter>('all');
  const [doneTodayExpanded, setDoneTodayExpanded] = useState(false);
  const [triageOpen, setTriageOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);

  const [submitting, setSubmitting] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [showStandaloneLink, setShowStandaloneLink] = useState(false);

  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureDefaultLane, setCaptureDefaultLane] = useState<ItemLane>('todo');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [interruptTarget, setInterruptTarget] = useState<CaptureItem | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [kbdFocusIdx, setKbdFocusIdx] = useState<number>(-1);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Live Reminder Watcher state
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [notifPermission, setNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(getNotifPermission);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [dismissedDueKeys, setDismissedDueKeys] = useState<Set<string>>(() => new Set());
  const notifiedDueKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // 10-second live heartbeat so due reminders trigger automatically right on time
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 10_000);
    return () => window.clearInterval(id);
  }, []);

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

  const showToast = useCallback(
    (
      message: string,
      opts?: { undoCompleteItem?: CaptureItem; undoDeletedItem?: CaptureItem }
    ) => {
      setToast({
        id: Date.now(),
        message,
        undoCompleteItem: opts?.undoCompleteItem,
        undoDeletedItem: opts?.undoDeletedItem,
      });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const requestSystemNotification = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const res = await Notification.requestPermission();
      setNotifPermission(res);
      if (res === 'granted') {
        showToast('已开启系统到点提醒，切去别的标签页也能收到通知');
      }
    } catch {
      // Ignore permission prompt cancellation
    }
  }, [showToast]);

  // Compute live due reminders across all active items
  const activeDueItems = useMemo(() => {
    return items
      .filter((item) => {
        if (item.lane === 'done' || !item.remindAt) return false;
        const ts = Date.parse(item.remindAt);
        if (Number.isNaN(ts) || ts > nowTick) return false;
        const key = `${item.id}@${item.remindAt}`;
        return !dismissedDueKeys.has(key);
      })
      .sort((a, b) => Date.parse(a.remindAt) - Date.parse(b.remindAt));
  }, [items, nowTick, dismissedDueKeys]);

  // Fire chime + OS notification + dynamic browser tab title when new reminders hit
  useEffect(() => {
    if (activeDueItems.length > 0) {
      document.title = `🔔 (${activeDueItems.length}) 到点提醒 · Unlost`;
    } else {
      document.title = DEFAULT_TITLE;
    }

    const newlyTriggered = activeDueItems.filter((item) => {
      const key = `${item.id}@${item.remindAt}`;
      return !notifiedDueKeysRef.current.has(key);
    });

    if (newlyTriggered.length === 0) return;

    for (const item of newlyTriggered) {
      const key = `${item.id}@${item.remindAt}`;
      notifiedDueKeysRef.current.add(key);

      if (notifPermission === 'granted' && typeof Notification !== 'undefined') {
        try {
          const notif = new Notification(`⏰ 到点提醒：${item.title}`, {
            body:
              [item.person ? `@${item.person}` : '', item.note || '点击回到 Unlost 查看处理']
                .filter(Boolean)
                .join(' · ')
                .slice(0, 120),
            icon: '/favicon.svg',
            tag: key,
          });
          notif.onclick = () => {
            window.focus();
            setSelectedItemId(item.id);
            notif.close();
          };
        } catch {
          // Fallback to in-app ReminderAlertDeck already visible
        }
      }
    }

    if (soundEnabled) {
      playReminderChime();
    }
  }, [activeDueItems, notifPermission, soundEnabled]);

  useEffect(() => {
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, []);

  function openCapture(lane?: ItemLane) {
    setCaptureDefaultLane(lane ?? (activeView === 'watch' ? 'watch' : 'todo'));
    setCaptureOpen(true);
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
          ? '并行专注台'
          : payload.lane === 'watch'
          ? payload.kind === 'waiting'
            ? '等回复'
            : '留意雷达'
          : '待做';
      showToast(`已接住并放入「${laneName}」`);
      setCaptureOpen(false);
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
      setCaptureOpen(false);
      return true;
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '批量保存失败，请重试。');
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  const handleComplete = useCallback(
    async (item: CaptureItem) => {
      try {
        await completeItem(item);
        showToast(`已搞定「${item.title.slice(0, 18)}」`, { undoCompleteItem: item });
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '更新失败，请重试。');
      }
    },
    [showToast]
  );

  const handleRestore = useCallback(
    async (item: CaptureItem) => {
      try {
        await restoreItem(item);
        showToast('已放回原列表');
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '恢复失败，请重试。');
      }
    },
    [showToast]
  );

  const handleMoveLane = useCallback(
    async (item: CaptureItem, lane: 'now' | 'todo' | 'watch') => {
      try {
        await updateItem(item.id, {
          lane,
          interrupted: false,
          interruptedAt: '',
          kind: lane === 'watch' && item.kind === 'action' ? 'info' : item.kind,
        });
        const label =
          lane === 'now'
            ? '已加入并行专注台'
            : lane === 'watch'
            ? '已挂入留意雷达'
            : '已移回待做';
        showToast(label);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '移动失败，请重试。');
      }
    },
    [showToast]
  );

  const handleToggleUrgent = useCallback(
    async (item: CaptureItem) => {
      try {
        const next = item.priority === 'urgent' ? 'normal' : 'urgent';
        await updateItem(item.id, { priority: next });
        showToast(next === 'urgent' ? '已标为紧急' : '已取消紧急');
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '更新失败。');
      }
    },
    [showToast]
  );

  const handleSnooze = useCallback(
    async (item: CaptureItem, remindAt: string, label: string) => {
      try {
        await updateItem(item.id, { remindAt });
        showToast(label);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : '设置提醒失败。');
      }
    },
    [showToast]
  );

  const handleSnoozeMinutes = useCallback(
    async (item: CaptureItem, mins: number) => {
      const nextIso = new Date(Date.now() + mins * 60_000).toISOString();
      const label = mins >= 60 ? `已推迟 ${Math.round(mins / 60)} 小时后提醒` : `已推迟 ${mins} 分钟后提醒`;
      await handleSnooze(item, nextIso, label);
    },
    [handleSnooze]
  );

  const handleDismissDue = useCallback((item: CaptureItem) => {
    const key = `${item.id}@${item.remindAt}`;
    setDismissedDueKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  const handleToggleStep = useCallback(async (item: CaptureItem, nextSteps: string) => {
    try {
      await updateItem(item.id, { steps: nextSteps });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '更新子步骤失败。');
    }
  }, []);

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
      showToast('已挂起原线程并切去处理急事');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '切换失败，请重试。');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResumeInterrupted(item: CaptureItem) {
    try {
      await resumeInterruptedItem(item);
      showToast('已切回并行专注台继续');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '恢复失败。');
    }
  }

  async function handleDismissInterrupted(item: CaptureItem) {
    try {
      await updateItem(item.id, { interrupted: false, interruptedAt: '' });
      showToast('已保留在待做中');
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
      showToast('已放入 3 条示例，点击任意任务可拉入并行专注台');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '导入示例失败。');
    } finally {
      setSubmitting(false);
    }
  }

  const scopedItems = useMemo(() => {
    if (spaceFilter === 'all') return items;
    return items.filter((item) => item.space === spaceFilter);
  }, [items, spaceFilter]);

  const interruptedItems = useMemo(
    () =>
      sortActiveItems(
        scopedItems.filter((i) => i.lane !== 'done' && i.lane !== 'now' && i.interrupted)
      ),
    [scopedItems, nowTick]
  );

  const nowItems = useMemo(
    () => sortActiveItems(scopedItems.filter((i) => i.lane === 'now')),
    [scopedItems, nowTick]
  );

  const todoItems = useMemo(
    () => sortActiveItems(scopedItems.filter((i) => i.lane === 'todo')),
    [scopedItems, nowTick]
  );

  const watchItems = useMemo(
    () => sortActiveItems(scopedItems.filter((i) => i.lane === 'watch')),
    [scopedItems, nowTick]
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
    [watchItems, nowTick]
  );

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) ?? null,
    [items, selectedItemId]
  );

  const navigableStream = useMemo(() => {
    if (activeView === 'watch') return watchItems;
    if (activeView === 'done') return doneItems;
    return todoItems;
  }, [activeView, todoItems, watchItems, doneItems]);

  useEffect(() => {
    if (kbdFocusIdx >= navigableStream.length) {
      setKbdFocusIdx(navigableStream.length - 1);
    }
  }, [navigableStream.length, kbdFocusIdx]);

  // Global keyboard shortcuts (100% Chinese IME protected)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }

      if (e.key === 'Escape') {
        if (paletteOpen) setPaletteOpen(false);
        else if (accountMenuOpen) setAccountMenuOpen(false);
        else if (interruptTarget) setInterruptTarget(null);
        else if (selectedItemId) setSelectedItemId(null);
        else if (summaryOpen) setSummaryOpen(false);
        else if (captureOpen) setCaptureOpen(false);
        else setKbdFocusIdx(-1);
        return;
      }

      const anyOverlay =
        paletteOpen ||
        accountMenuOpen ||
        Boolean(interruptTarget) ||
        Boolean(selectedItemId) ||
        summaryOpen ||
        captureOpen;
      if (anyOverlay) return;

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;

      const key = e.key.toLowerCase();
      if (key === '/' || key === 'n') {
        e.preventDefault();
        setCaptureDefaultLane(activeView === 'watch' ? 'watch' : 'todo');
        setCaptureOpen(true);
      } else if (key === 'i' && nowItems[0]) {
        e.preventDefault();
        setInterruptTarget(nowItems[0]);
      } else if (key === 'j' && navigableStream.length > 0) {
        e.preventDefault();
        setKbdFocusIdx((idx) => (idx + 1) % navigableStream.length);
      } else if (key === 'k' && navigableStream.length > 0) {
        e.preventDefault();
        setKbdFocusIdx((idx) => (idx <= 0 ? navigableStream.length - 1 : idx - 1));
      } else if (kbdFocusIdx >= 0 && navigableStream[kbdFocusIdx]) {
        const focused = navigableStream[kbdFocusIdx];
        if (key === 'f' && focused.lane !== 'done') {
          e.preventDefault();
          void handleMoveLane(focused, 'now');
        } else if (key === 'e') {
          e.preventDefault();
          setSelectedItemId(focused.id);
        } else if (e.key === ' ' && focused.lane !== 'done') {
          e.preventDefault();
          void handleComplete(focused);
        }
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    paletteOpen,
    accountMenuOpen,
    interruptTarget,
    selectedItemId,
    summaryOpen,
    captureOpen,
    activeView,
    nowItems,
    navigableStream,
    kbdFocusIdx,
    handleMoveLane,
    handleComplete,
  ]);

  const defaultCaptureSpace: ItemSpace =
    spaceFilter === 'work' ? 'work' : spaceFilter === 'life' ? 'life' : 'general';

  const standaloneUrl = typeof window !== 'undefined' ? getStandaloneUrl() : '';

  return (
    <div className="spatial-shell">
      {/* ==================== FLOATING GLASS TOP BAR ==================== */}
      <header className="glass-topbar">
        <div className="glass-topbar-inner">
          <div className="topbar-left">
            <button
              type="button"
              className="brand-home-btn"
              onClick={() => setActiveView('overview')}
              aria-label="回到聚焦台"
            >
              <span className="brand-seal" aria-hidden="true">
                <Check size={15} strokeWidth={3} />
              </span>
              <span className="brand-wordmark">Unlost</span>
            </button>
            <span className="topbar-date tabular">{formatTodayBadge()}</span>
          </div>

          <nav className="topbar-center-nav" aria-label="主视图切换">
            <div className="nav-capsule">
              <button
                id="nav-overview"
                type="button"
                className={`nav-cap-btn ${activeView === 'overview' ? 'active' : ''}`}
                onClick={() => setActiveView('overview')}
              >
                聚焦台
                {nowItems.length > 0 && (
                  <span className="nav-cap-num active-dot tabular">{nowItems.length}</span>
                )}
              </button>
              <button
                id="nav-todo"
                type="button"
                className={`nav-cap-btn ${activeView === 'todo' ? 'active' : ''}`}
                onClick={() => setActiveView('todo')}
              >
                待做
                {todoItems.length > 0 && (
                  <span className="nav-cap-num tabular">{todoItems.length}</span>
                )}
              </button>
              <button
                id="nav-watch"
                type="button"
                className={`nav-cap-btn ${activeView === 'watch' ? 'active' : ''}`}
                onClick={() => setActiveView('watch')}
              >
                留意
                {watchItems.length > 0 && (
                  <span
                    className={`nav-cap-num tabular ${watchAttentionCount > 0 ? 'hot' : ''}`}
                  >
                    {watchItems.length}
                  </span>
                )}
              </button>
              <button
                id="nav-done"
                type="button"
                className={`nav-cap-btn ${activeView === 'done' ? 'active' : ''}`}
                onClick={() => setActiveView('done')}
              >
                已做
                {doneToday.length > 0 && (
                  <span className="nav-cap-num tabular">{doneToday.length}</span>
                )}
              </button>
            </div>

            <div className="space-capsule" role="group" aria-label="场景切换">
              {(['all', 'work', 'life'] as const).map((sp) => (
                <button
                  key={sp}
                  id={`space-filter-${sp}`}
                  type="button"
                  className={`space-cap-btn ${spaceFilter === sp ? 'active' : ''}`}
                  onClick={() => setSpaceFilter(sp)}
                >
                  {sp === 'all' ? '全部' : sp === 'work' ? '工作' : '生活'}
                </button>
              ))}
            </div>
          </nav>

          <div className="topbar-right">
            <button
              id="topbar-cmd-btn"
              type="button"
              className="cmd-trigger-pill"
              onClick={() => setPaletteOpen(true)}
              aria-label="打开搜索与命令面板"
            >
              <Search size={14} />
              <span className="cmd-trigger-text">搜索或指令</span>
              <span className="kbd">⌘K</span>
            </button>

            {user && notifPermission === 'default' && (
              <button
                id="topbar-notif-btn"
                type="button"
                className="icon-btn"
                onClick={() => void requestSystemNotification()}
                aria-label="开启系统到点提醒"
                title="开启系统到点弹窗通知"
              >
                <Bell size={16} />
              </button>
            )}

            {user && items.length > 0 && (
              <button
                id="header-triage-btn"
                type="button"
                className={`icon-btn ${triageOpen ? 'active-pill-btn' : ''}`}
                onClick={() => {
                  setActiveView('overview');
                  setTriageOpen((v) => !v);
                }}
                aria-label="帮我理一理"
                title="帮我理一理"
              >
                <Sparkles size={16} />
              </button>
            )}

            <button
              id="rail-summary-btn"
              type="button"
              className="icon-btn"
              onClick={() => setSummaryOpen(true)}
              aria-label="生成今日小结"
              title="生成今日小结"
            >
              <FileText size={16} />
            </button>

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

            {user ? (
              <button
                id="account-trigger-btn"
                type="button"
                className="profile-pill-btn"
                onClick={() => setAccountMenuOpen(true)}
                aria-label="打开账号与同步设置"
              >
                <span className="avatar" style={{ width: 26, height: 26 }}>
                  {user.photoURL ? (
                    <img src={user.photoURL} alt="" />
                  ) : (
                    (user.displayName || user.email || '我').slice(0, 1).toUpperCase()
                  )}
                </span>
                <span className="profile-sync-dot" aria-hidden="true" />
              </button>
            ) : (
              <button
                id="topbar-signin-btn"
                type="button"
                className="btn-primary"
                style={{ padding: '7px 13px', fontSize: 13 }}
                disabled={authBusy}
                onClick={() => void ensureSignedIn()}
              >
                {authBusy ? '登录中…' : 'Google 登录'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ==================== MAIN SPATIAL WORKSPACE ==================== */}
      <main className="spatial-main">
        <div className="spatial-container">
          {/* Mobile Space Filter Strip */}
          <div className="mobile-space-row" role="group" aria-label="手机场景切换">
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
                {sp === 'all' ? '全部' : sp === 'work' ? '工作' : '生活'}
              </button>
            ))}
            <span className="mobile-rhythm-stat tabular">
              专注 {nowItems.length} · 待做 {todoItems.length} · 留意 {watchItems.length}
            </span>
          </div>

          {/* LIVE DUE REMINDER ALERT DECK */}
          {user && activeDueItems.length > 0 && (
            <ReminderAlertDeck
              dueItems={activeDueItems}
              notifPermission={notifPermission}
              onRequestNotif={() => void requestSystemNotification()}
              onComplete={(item) => void handleComplete(item)}
              onFocus={(item) => {
                handleDismissDue(item);
                void handleMoveLane(item, 'now');
              }}
              onSnoozeMinutes={(item, mins) => void handleSnoozeMinutes(item, mins)}
              onDismiss={handleDismissDue}
              onSelect={(item) => setSelectedItemId(item.id)}
            />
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

          {/* Signed-Out Architectural Hero */}
          {authReady && !user && (
            <section className="hero-welcome">
              <div className="hero-welcome-card">
                <div className="hero-welcome-top">
                  <div>
                    <h1>多线并行，事事不漏</h1>
                    <p className="hero-welcome-sub">
                      专为多 Agent 并行与高频被打断打造的轻盈工作台。手机电脑实时同步，到点准时响铃提醒。
                    </p>
                  </div>
                  <button
                    id="banner-signin-btn"
                    type="button"
                    className="btn-primary hero-cta"
                    disabled={authBusy}
                    onClick={() => void ensureSignedIn()}
                  >
                    <Cloud size={16} />
                    {authBusy ? '正在登录…' : 'Google 登录同步'}
                  </button>
                </div>

                <div className="pillar-grid">
                  <div className="pillar-item">
                    <span className="pillar-num pine">01</span>
                    <h3>多线并行专注台</h3>
                    <p>
                      同时跟进多个 Agent 或多项核心任务时，所有进行中的专注线并排清晰呈现，各自独立计时与推进。
                    </p>
                  </div>
                  <div className="pillar-item">
                    <span className="pillar-num amber">02</span>
                    <h3>到点实时强提醒 + 留意雷达</h3>
                    <p>
                      到点自动弹出提醒卡、响铃、闪烁标签页并推送系统通知，支持一键延后 10 分钟或直接拉上专注。
                    </p>
                  </div>
                  <div className="pillar-item">
                    <span className="pillar-num">03</span>
                    <h3>零表单自由画布 · 粘贴一键拆</h3>
                    <p>
                      点下方「＋」粘贴整段聊天自动拆成多条；点开事项就是自动保存的自由纸面，随时直接改步骤。
                    </p>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Loading State */}
          {loadingItems && (
            <div className="empty-card" style={{ borderStyle: 'solid' }}>
              <div className="empty-desc">正在同步你的记录…</div>
            </div>
          )}

          {/* Signed-In Empty First-Run State */}
          {user && !loadingItems && items.length === 0 && (
            <div className="empty-card">
              <div className="empty-title">此刻无比清爽，还没有待处理事项</div>
              <div className="empty-desc">
                点下方「＋」或按 <code>/</code> 随时记下最怕忘的事（支持粘贴整段聊天自动拆条），或一键放入示例体验多线专注台。
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => openCapture('now')}
                >
                  <Plus size={15} /> 新开第一条专注线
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

          {/* Smart Triage Banner */}
          {user && triageOpen && items.length > 0 && (
            <TriageBanner
              items={scopedItems}
              onClose={() => setTriageOpen(false)}
              onFocusItem={(item) => void handleMoveLane(item, 'now')}
              onMoveToTodo={(item) => void handleMoveLane(item, 'todo')}
              onSnooze={handleSnooze}
            />
          )}

          {/* ==================== VIEW 1: OVERVIEW (MULTI-AGENT SPATIAL DECK) ==================== */}
          {user && !loadingItems && items.length > 0 && activeView === 'overview' && (
            <div className="spatial-deck">
              <h1 className="sr-only">Unlost 多线专注台</h1>

              {/* Parallel Multi-Agent Focus Grid */}
              <FocusStage
                nowItems={nowItems}
                interruptedItems={interruptedItems}
                nowTick={nowTick}
                onComplete={(item) => void handleComplete(item)}
                onInterrupt={(item) => setInterruptTarget(item)}
                onMoveLane={(item, lane) => void handleMoveLane(item, lane)}
                onResumeInterrupted={(item) => void handleResumeInterrupted(item)}
                onDismissInterrupted={(item) => void handleDismissInterrupted(item)}
                onToggleStep={(item, steps) => void handleToggleStep(item, steps)}
                onSelect={(item) => setSelectedItemId(item.id)}
                onAddFocusedTask={() => openCapture('now')}
              />

              {/* Asymmetric 2-Column Split: Action Stream + Watch Radar */}
              <div className="spatial-split">
                <section className="stream-column" aria-label="接下来要做">
                  <div className="col-head">
                    <div className="col-title-wrap">
                      <span className="section-dot ink" />
                      <h2>接下来要做</h2>
                      <span className="col-count tabular">{todoItems.length}</span>
                    </div>
                    {todoItems.length > 12 && (
                      <button
                        type="button"
                        className="section-link"
                        onClick={() => setActiveView('todo')}
                      >
                        全部 <ChevronRight size={14} />
                      </button>
                    )}
                  </div>

                  {todoItems.length > 0 ? (
                    <div className="stream-surface">
                      {todoItems.slice(0, 14).map((item, idx) => (
                        <ItemCard
                          key={item.id}
                          item={item}
                          variant="stream"
                          focusedByKeyboard={kbdFocusIdx === idx}
                          onComplete={(t) => void handleComplete(t)}
                          onRestore={(t) => void handleRestore(t)}
                          onMoveLane={(t, l) => void handleMoveLane(t, l)}
                          onToggleUrgent={(t) => void handleToggleUrgent(t)}
                          onSnooze={(t, r, lbl) => void handleSnooze(t, r, lbl)}
                          onToggleStep={(t, s) => void handleToggleStep(t, s)}
                          onSelect={(t) => setSelectedItemId(t.id)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="quiet-empty">待做队列已清空，轻装前行。</div>
                  )}
                </section>

                <aside className="radar-column" aria-label="留意雷达与今日完成">
                  <div className="col-head">
                    <div className="col-title-wrap">
                      <span className="section-dot amber" />
                      <h2>留意雷达</h2>
                      <span className="col-count tabular">{watchItems.length}</span>
                    </div>
                    {watchItems.length > 5 && (
                      <button
                        type="button"
                        className="section-link"
                        onClick={() => setActiveView('watch')}
                      >
                        全部 <ChevronRight size={14} />
                      </button>
                    )}
                  </div>

                  {watchItems.length > 0 ? (
                    <div className="radar-ribbon">
                      {watchItems.slice(0, 6).map((item) => (
                        <ItemCard
                          key={item.id}
                          item={item}
                          variant="radar"
                          onComplete={(t) => void handleComplete(t)}
                          onRestore={(t) => void handleRestore(t)}
                          onMoveLane={(t, l) => void handleMoveLane(t, l)}
                          onSnooze={(t, r, lbl) => void handleSnooze(t, r, lbl)}
                          onSelect={(t) => setSelectedItemId(t.id)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="quiet-empty">暂无挂着的留意或等回复事项。</div>
                  )}

                  {doneToday.length > 0 && (
                    <div className="done-pulse-box">
                      <div className="done-pulse-head">
                        <button
                          type="button"
                          className="done-pulse-toggle"
                          onClick={() => setDoneTodayExpanded((v) => !v)}
                        >
                          {doneTodayExpanded ? (
                            <ChevronDown size={14} />
                          ) : (
                            <ChevronRight size={14} />
                          )}
                          <span>今日已搞定</span>
                          <span className="done-pulse-num tabular">{doneToday.length}</span>
                        </button>
                        <button
                          type="button"
                          className="section-link"
                          onClick={() => setSummaryOpen(true)}
                        >
                          复制小结
                        </button>
                      </div>

                      {doneTodayExpanded && (
                        <div className="stream-surface compact-done">
                          {doneToday.map((item) => (
                            <ItemCard
                              key={item.id}
                              item={item}
                              variant="done"
                              onComplete={(t) => void handleComplete(t)}
                              onRestore={(t) => void handleRestore(t)}
                              onMoveLane={(t, l) => void handleMoveLane(t, l)}
                              onSnooze={(t, r, lbl) => void handleSnooze(t, r, lbl)}
                              onSelect={(t) => setSelectedItemId(t.id)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </aside>
              </div>
            </div>
          )}

          {/* ==================== VIEW 2: FULL TODO ==================== */}
          {user && !loadingItems && activeView === 'todo' && (
            <section className="focused-list-page">
              <div className="focused-page-head">
                <h1>待做清单</h1>
                <span className="col-count tabular">{todoItems.length} 项</span>
              </div>
              {todoItems.length > 0 ? (
                <div className="stream-surface">
                  {todoItems.map((item, idx) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      variant="stream"
                      focusedByKeyboard={kbdFocusIdx === idx}
                      onComplete={(t) => void handleComplete(t)}
                      onRestore={(t) => void handleRestore(t)}
                      onMoveLane={(t, l) => void handleMoveLane(t, l)}
                      onToggleUrgent={(t) => void handleToggleUrgent(t)}
                      onSnooze={(t, r, lbl) => void handleSnooze(t, r, lbl)}
                      onToggleStep={(t, s) => void handleToggleStep(t, s)}
                      onSelect={(t) => setSelectedItemId(t.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty-card">
                  <div className="empty-title">待做清单已清空</div>
                  <div className="empty-desc">点下方「＋」随时记下新事项。</div>
                </div>
              )}
            </section>
          )}

          {/* ==================== VIEW 3: FULL WATCH ==================== */}
          {user && !loadingItems && activeView === 'watch' && (
            <section className="focused-list-page">
              <div className="focused-page-head">
                <h1>留意与等回复</h1>
                <span className="col-count tabular">{watchItems.length} 项</span>
              </div>
              {watchItems.length > 0 ? (
                <div className="radar-grid-full">
                  {watchItems.map((item) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      variant="radar"
                      onComplete={(t) => void handleComplete(t)}
                      onRestore={(t) => void handleRestore(t)}
                      onMoveLane={(t, l) => void handleMoveLane(t, l)}
                      onSnooze={(t, r, lbl) => void handleSnooze(t, r, lbl)}
                      onSelect={(t) => setSelectedItemId(t.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty-card">
                  <div className="empty-title">没有挂着的留意或等回复事项</div>
                  <div className="empty-desc">
                    口头交代要注意的事、等别人或 Agent 产出的事，都会汇集在这里。
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ==================== VIEW 4: FULL DONE ==================== */}
          {user && !loadingItems && activeView === 'done' && (
            <section className="focused-list-page">
              <div className="focused-page-head">
                <h1>已达成记录</h1>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '6px 12px', fontSize: 13 }}
                  onClick={() => setSummaryOpen(true)}
                >
                  <FileText size={14} /> 复制今日小结
                </button>
              </div>
              {doneItems.length > 0 ? (
                <div className="done-timeline">
                  {doneToday.length > 0 && (
                    <>
                      <div className="done-group-label">今天（{doneToday.length}）</div>
                      <div className="stream-surface">
                        {doneToday.map((item) => (
                          <ItemCard
                            key={item.id}
                            item={item}
                            variant="done"
                            onComplete={(t) => void handleComplete(t)}
                            onRestore={(t) => void handleRestore(t)}
                            onMoveLane={(t, l) => void handleMoveLane(t, l)}
                            onSnooze={(t, r, lbl) => void handleSnooze(t, r, lbl)}
                            onSelect={(t) => setSelectedItemId(t.id)}
                          />
                        ))}
                      </div>
                    </>
                  )}
                  {doneYesterday.length > 0 && (
                    <>
                      <div className="done-group-label">昨天（{doneYesterday.length}）</div>
                      <div className="stream-surface">
                        {doneYesterday.map((item) => (
                          <ItemCard
                            key={item.id}
                            item={item}
                            variant="done"
                            onComplete={(t) => void handleComplete(t)}
                            onRestore={(t) => void handleRestore(t)}
                            onMoveLane={(t, l) => void handleMoveLane(t, l)}
                            onSnooze={(t, r, lbl) => void handleSnooze(t, r, lbl)}
                            onSelect={(t) => setSelectedItemId(t.id)}
                          />
                        ))}
                      </div>
                    </>
                  )}
                  {doneEarlier.length > 0 && (
                    <>
                      <div className="done-group-label">更早（{doneEarlier.length}）</div>
                      <div className="stream-surface">
                        {doneEarlier.map((item) => (
                          <ItemCard
                            key={item.id}
                            item={item}
                            variant="done"
                            onComplete={(t) => void handleComplete(t)}
                            onRestore={(t) => void handleRestore(t)}
                            onMoveLane={(t, l) => void handleMoveLane(t, l)}
                            onSnooze={(t, r, lbl) => void handleSnooze(t, r, lbl)}
                            onSelect={(t) => setSelectedItemId(t.id)}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="empty-card">
                  <div className="empty-title">还没有已完成记录</div>
                  <div className="empty-desc">每搞定一件事，都会清晰记录在这里。</div>
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      {/* ==================== DESKTOP FLOATING GLASS DOCK ==================== */}
      <div className="desktop-dock" role="toolbar" aria-label="快捷操作坞">
        <button
          id="desktop-quick-add-fab"
          type="button"
          className="dock-primary-btn"
          onClick={() => openCapture()}
        >
          <Plus size={18} strokeWidth={2.7} />
          <span>记一笔</span>
          <span className="dock-kbd">/</span>
        </button>

        {nowItems[0] && (
          <button
            type="button"
            className="dock-interrupt-btn"
            onClick={() => setInterruptTarget(nowItems[0])}
            title="挂起当前手头任务，切去处理急事 (I)"
          >
            <Zap size={15} />
            <span>急事插队</span>
            <span className="dock-kbd light">I</span>
          </button>
        )}

        <button
          type="button"
          className="dock-icon-btn"
          onClick={() => setPaletteOpen(true)}
          title="全局搜索与命令 (⌘K)"
          aria-label="全局搜索与命令"
        >
          <Command size={16} />
        </button>
      </div>

      {/* ==================== MOBILE FLOATING GLASS DOCK ==================== */}
      <nav className="mobile-dock" aria-label="移动底部导航">
        <button
          type="button"
          className={`mobile-nav-btn ${activeView === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveView('overview')}
        >
          <LayoutGrid size={19} />
          <span>聚焦</span>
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
          className="mobile-dock-plus"
          onClick={() => openCapture()}
          aria-label="快速记一笔"
        >
          <Plus size={22} strokeWidth={2.6} />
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
      {captureOpen && (
        <div
          className="mobile-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="快速记录"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCaptureOpen(false);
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
              <strong style={{ fontSize: 15 }}>
                {captureDefaultLane === 'now' ? '新开一条并行专注' : '随手记一笔'}
              </strong>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setCaptureOpen(false)}
                aria-label="关闭"
              >
                <X size={18} />
              </button>
            </div>
            <CaptureBar
              inputId="quick-capture-input"
              defaultSpace={defaultCaptureSpace}
              defaultLane={captureDefaultLane}
              autoFocus
              submitting={submitting}
              onSubmit={handleCaptureSubmit}
              onSubmitBatch={handleCaptureBatchSubmit}
            />
          </div>
        </div>
      )}

      {/* ==================== RAYCAST-STYLE COMMAND PALETTE (⌘K) ==================== */}
      {paletteOpen && (
        <CommandPalette
          items={items}
          theme={theme}
          hasNowItem={Boolean(nowItems[0])}
          onClose={() => setPaletteOpen(false)}
          onSelectItem={(item) => setSelectedItemId(item.id)}
          onQuickCapture={() => openCapture()}
          onQuickInterrupt={() => {
            if (nowItems[0]) setInterruptTarget(nowItems[0]);
          }}
          onToggleTriage={() => {
            setActiveView('overview');
            setTriageOpen((v) => !v);
          }}
          onOpenSummary={() => setSummaryOpen(true)}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        />
      )}

      {/* ==================== ACCOUNT MENU ==================== */}
      {user && accountMenuOpen && (
        <AccountMenu
          user={user}
          theme={theme}
          notifPermission={notifPermission}
          soundEnabled={soundEnabled}
          stats={{
            active: nowItems.length + todoItems.length,
            watch: watchItems.length,
            doneToday: doneToday.length,
          }}
          onClose={() => setAccountMenuOpen(false)}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          onRequestNotif={() => void requestSystemNotification()}
          onToggleSound={() => setSoundEnabled((v) => !v)}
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
