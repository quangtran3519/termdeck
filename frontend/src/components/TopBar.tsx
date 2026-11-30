import React, { useState, useRef, useEffect } from 'react';
import {
  PanelLeft,
  Plus,
  X,
  FolderOpen,
  Square,
  Columns2,
  Rows2,
  Grid2x2,
  Terminal as TerminalIcon,
  Bot,
  Sparkles,
  Bell,
  BellOff,
} from 'lucide-react';
import { main } from '../../wailsjs/go/models';
import { AttentionNotification, LayoutMode, SessionKind, TabInfo, ViewMode } from '../types';
import { formatShortcut } from '../utils/platform';

interface TopBarProps {
  tabs: TabInfo[];
  activeTabId: string;
  viewMode: ViewMode;
  layout: LayoutMode;
  sidebarVisible: boolean;
  brewCount: number;
  brewManager?: string;
  dockerRunning: boolean;
  dockerRunningCount: number;
  aiActiveCount: number;
  attentionSessionIds: string[];
  notifications: AttentionNotification[];
  notificationsMuted: boolean;
  isMac: boolean;
  buildInfo: main.BuildInfo | null;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onChangeView: (view: ViewMode) => void;
  onChangeLayout: (mode: LayoutMode) => void;
  onToggleSidebar: () => void;
  onNewSession: (kind: SessionKind) => void;
  onOpenFolder: () => void;
  onToggleMute: () => void;
  onClearNotifications: () => void;
  onTestNotification: () => void;
}

const shortTabLabel = (tab: TabInfo) => {
  if (tab.title && tab.title !== 'Terminal') return tab.title;
  if (tab.cwd) {
    const parts = tab.cwd.split(/[\\/]/).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return tab.shell ? tab.shell.split(/[\\/]/).pop() || 'shell' : 'shell';
};

export const TopBar: React.FC<TopBarProps> = ({
  tabs,
  activeTabId,
  viewMode,
  layout,
  sidebarVisible,
  brewCount,
  brewManager = 'brew',
  dockerRunning,
  dockerRunningCount,
  aiActiveCount,
  attentionSessionIds,
  notifications,
  notificationsMuted,
  isMac,
  buildInfo,
  onSelectTab,
  onCloseTab,
  onChangeView,
  onChangeLayout,
  onToggleSidebar,
  onNewSession,
  onOpenFolder,
  onToggleMute,
  onClearNotifications,
  onTestNotification,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !bellOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [menuOpen, bellOpen]);

  const unreadCount = notifications.filter((n) => n.unread).length;

  const pkgLabel =
    brewManager === 'winget'
      ? 'Winget'
      : brewManager === 'apt'
      ? 'Apt'
      : 'Brew';

  const versionTitle = buildInfo
    ? `TermDeck v${buildInfo.version} (${buildInfo.buildNumber}${
        buildInfo.platform ? ` ${buildInfo.platform}/${buildInfo.arch}` : ''
      })`
    : 'TermDeck';

  return (
    <header className="tabstrip">
      <div className="tabstrip-left">
        <button
          className={`strip-icon-btn ${sidebarVisible ? 'active' : ''}`}
          onClick={onToggleSidebar}
          title={`Toggle sidebar (${formatShortcut(isMac, '\\', 'Ctrl+')})`}
        >
          <PanelLeft size={14} />
        </button>

        <div className="tabstrip-tabs" role="tablist">
          {tabs.map((tab, idx) => {
            const isActive = viewMode === 'terminal' && tab.id === activeTabId;
            const needsAttention = attentionSessionIds.includes(tab.id);
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                className={`strip-tab ${isActive ? 'active' : ''} ${
                  needsAttention ? 'attention' : ''
                }`}
                onClick={() => onSelectTab(tab.id)}
                title={needsAttention ? `${tab.cwd} (needs attention)` : tab.cwd}
              >
                <span className="strip-tab-idx">{idx + 1}</span>
                <span
                  className={
                    needsAttention
                      ? 'strip-tab-dot attention-dot'
                      : `strip-tab-dot kind-${tab.kind}`
                  }
                />
                <span className="strip-tab-label">{shortTabLabel(tab)}</span>
                <button
                  className="strip-tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  title={`Close (${formatShortcut(isMac, 'W')})`}
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
        </div>

        <div className="new-tab-anchor" ref={menuRef}>
            <button
              className="strip-icon-btn"
              onClick={() => onNewSession('shell')}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenuOpen((o) => !o);
              }}
              title={`New shell (${formatShortcut(isMac, 'T')})`}
            >
              <Plus size={14} />
            </button>
            <button
              className={`strip-caret-btn ${menuOpen ? 'active' : ''}`}
              onClick={() => setMenuOpen((o) => !o)}
              title="New session menu"
            >
              ▾
            </button>

            {menuOpen && (
              <div className="strip-menu">
                <button
                  className="strip-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onNewSession('shell');
                  }}
                >
                  <TerminalIcon size={12} />
                  <span>New shell</span>
                  <span className="menu-key">{formatShortcut(isMac, 'T')}</span>
                </button>
                <button
                  className="strip-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onNewSession('claude');
                  }}
                >
                  <Bot size={12} />
                  <span>New Claude session</span>
                </button>
                <button
                  className="strip-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onNewSession('antigravity');
                  }}
                >
                  <Sparkles size={12} />
                  <span>New Antigravity session</span>
                </button>
                <div className="strip-menu-sep" />
                <button
                  className="strip-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenFolder();
                  }}
                >
                  <FolderOpen size={12} />
                  <span>Open folder...</span>
                  <span className="menu-key">{formatShortcut(isMac, 'O')}</span>
                </button>
              </div>
            )}
          </div>
      </div>

      <div className="tabstrip-right">
        <div className="strip-layout">
          <button
            className={`strip-icon-btn ${viewMode === 'terminal' && layout === 'single' ? 'active' : ''}`}
            onClick={() => onChangeLayout('single')}
            title="Single pane"
          >
            <Square size={12} />
          </button>
          <button
            className={`strip-icon-btn ${viewMode === 'terminal' && layout === 'split-h' ? 'active' : ''}`}
            onClick={() => onChangeLayout('split-h')}
            title={`Split columns (${formatShortcut(isMac, 'D')})`}
          >
            <Columns2 size={12} />
          </button>
          <button
            className={`strip-icon-btn ${viewMode === 'terminal' && layout === 'split-v' ? 'active' : ''}`}
            onClick={() => onChangeLayout('split-v')}
            title={`Split rows (${isMac ? '⌘⇧D' : 'Ctrl+Alt+D'})`}
          >
            <Rows2 size={12} />
          </button>
          <button
            className={`strip-icon-btn ${viewMode === 'terminal' && layout === 'grid' ? 'active' : ''}`}
            onClick={() => onChangeLayout('grid')}
            title="2×2 grid"
          >
            <Grid2x2 size={12} />
          </button>
        </div>

        <span className="strip-divider" />

        <button
          className={`strip-mode-btn ${viewMode === 'docker' ? 'active' : ''}`}
          onClick={() => onChangeView(viewMode === 'docker' ? 'terminal' : 'docker')}
          title="Docker Engine containers"
        >
          <span className={`state-dot ${dockerRunning ? 'ok' : 'idle'}`} />
          <span>Docker</span>
          {dockerRunning && <span className="strip-count">{dockerRunningCount}</span>}
        </button>

        <button
          className={`strip-mode-btn ${viewMode === 'brew' ? 'active' : ''}`}
          onClick={() => onChangeView(viewMode === 'brew' ? 'terminal' : 'brew')}
          title={`Package manager (${formatShortcut(isMac, 'B')})`}
        >
          <span>{pkgLabel}</span>
          {brewCount > 0 && <span className="strip-count">{brewCount}</span>}
        </button>

        <button
          className={`strip-mode-btn ${viewMode === 'ai' ? 'active' : ''}`}
          onClick={() => onChangeView(viewMode === 'ai' ? 'terminal' : 'ai')}
          title="AI quota & auth"
        >
          <span>AI</span>
          <span className="strip-count">{aiActiveCount}</span>
        </button>

        <div className="bell-anchor" ref={bellRef}>
          <button
            className={`strip-mode-btn ${bellOpen ? 'active' : ''} ${
              unreadCount > 0 ? 'has-alert' : ''
            }`}
            onClick={() => setBellOpen((o) => !o)}
            title={
              notificationsMuted
                ? 'Attention notifications muted'
                : 'Attention notifications'
            }
          >
            {notificationsMuted ? <BellOff size={12} /> : <Bell size={12} />}
            {unreadCount > 0 && <span className="alert-count">{unreadCount}</span>}
          </button>

          {bellOpen && (
            <div className="bell-popover">
              <div className="bell-head">
                <span className="bell-title">Attention</span>
                <div className="bell-actions">
                  <button
                    className="term-btn xs"
                    onClick={onTestNotification}
                    title="Send test desktop notification"
                  >
                    Test
                  </button>
                  <button
                    className="term-btn xs"
                    onClick={onToggleMute}
                  >
                    {notificationsMuted ? 'Unmute' : 'Mute'}
                  </button>
                  {notifications.length > 0 && (
                    <button
                      className="term-btn xs"
                      onClick={onClearNotifications}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="bell-list">
                {notifications.length === 0 ? (
                  <div className="bell-empty">
                    No alerts yet. TermDeck notifies when a session rings bell, sends an OSC alert, asks for approval, or exits.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      className={`bell-item ${n.unread ? 'unread' : ''}`}
                      onClick={() => {
                        setBellOpen(false);
                        onSelectTab(n.sessionId);
                      }}
                    >
                      <div className="bell-item-top">
                        <span className="bell-item-session">
                          <span
                            className={`state-dot ${n.unread ? 'warn' : 'idle'}`}
                          />
                          {n.sessionTitle}
                        </span>
                        <span className="bell-item-time">
                          {new Date(n.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="bell-item-msg">{n.message}</div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {buildInfo?.version && (
          <span className="strip-version" title={versionTitle}>
            v{buildInfo.version}
          </span>
        )}
      </div>
    </header>
  );
};
