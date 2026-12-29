import { useEffect, useRef } from 'react';
import type { User } from 'firebase/auth';
import { Bell, BellOff, FileText, LogOut, Moon, Sun, X } from 'lucide-react';

interface AccountMenuProps {
  user: User;
  theme: 'light' | 'dark';
  notifPermission: NotificationPermission | 'unsupported';
  soundEnabled: boolean;
  stats: {
    active: number;
    watch: number;
    doneToday: number;
  };
  onClose: () => void;
  onToggleTheme: () => void;
  onRequestNotif: () => void;
  onToggleSound: () => void;
  onOpenSummary: () => void;
  onSignOut: () => void;
}

export function AccountMenu({
  user,
  theme,
  notifPermission,
  soundEnabled,
  stats,
  onClose,
  onToggleTheme,
  onRequestNotif,
  onToggleSound,
  onOpenSummary,
  onSignOut,
}: AccountMenuProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const notifLabel =
    notifPermission === 'granted'
      ? '系统到点通知已开启'
      : notifPermission === 'denied'
      ? '系统通知已被浏览器拦截（请在地址栏允许）'
      : notifPermission === 'unsupported'
      ? '当前浏览器不支持系统通知（使用页面内提醒）'
      : '开启系统到点弹窗通知';

  return (
    <div
      className="account-menu-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="账号与同步设置"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="account-menu-card" ref={cardRef}>
        <div className="account-menu-head">
          <div className="account-info">
            <div className="avatar" style={{ width: 38, height: 38, fontSize: 15 }}>
              {user.photoURL ? (
                <img src={user.photoURL} alt={user.displayName || '用户头像'} />
              ) : (
                (user.displayName || user.email || '我').slice(0, 1).toUpperCase()
              )}
            </div>
            <div className="account-meta">
              <div className="account-name" style={{ fontSize: 14.5 }}>
                {user.displayName || '已登录用户'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {user.email || ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="关闭账号菜单"
          >
            <X size={17} />
          </button>
        </div>

        <div className="account-sync-pill">
          <span className="sync-dot" aria-hidden="true" />
          <span>云端已连接 · 手机与电脑实时同步中</span>
        </div>

        <div className="account-mini-stats tabular">
          <div className="account-stat-box">
            <span className="account-stat-val">{stats.active}</span>
            <span className="account-stat-label">进行与待做</span>
          </div>
          <div className="account-stat-box">
            <span className="account-stat-val">{stats.watch}</span>
            <span className="account-stat-label">留意 / 等回复</span>
          </div>
          <div className="account-stat-box">
            <span className="account-stat-val">{stats.doneToday}</span>
            <span className="account-stat-label">今日已完成</span>
          </div>
        </div>

        <div className="account-menu-actions">
          <button
            type="button"
            className="account-action-row"
            disabled={notifPermission !== 'default'}
            onClick={onRequestNotif}
            style={{ opacity: notifPermission === 'granted' ? 0.85 : 1 }}
          >
            <Bell size={16} />
            <span>{notifLabel}</span>
          </button>

          <button
            type="button"
            className="account-action-row"
            onClick={onToggleSound}
          >
            {soundEnabled ? <Bell size={16} /> : <BellOff size={16} />}
            <span>{soundEnabled ? '到点提示音：已开启' : '到点提示音：已静音'}</span>
          </button>

          <button
            type="button"
            className="account-action-row"
            onClick={onToggleTheme}
          >
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            <span>{theme === 'light' ? '切换深色护眼模式' : '切换纯净浅色模式'}</span>
          </button>

          <button
            type="button"
            className="account-action-row"
            onClick={() => {
              onClose();
              onOpenSummary();
            }}
          >
            <FileText size={16} />
            <span>生成今日事项小结</span>
          </button>

          <div className="account-divider" />

          <button
            id="account-menu-signout"
            type="button"
            className="account-action-row danger"
            onClick={() => {
              onClose();
              onSignOut();
            }}
          >
            <LogOut size={16} />
            <span>退出当前账号</span>
          </button>
        </div>
      </div>
    </div>
  );
}
