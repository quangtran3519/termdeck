import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { X, AlertCircle, Bell } from 'lucide-react';
import { TerminalView } from './components/TerminalView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { BrewPanel } from './components/BrewPanel';
import { DockerPanel } from './components/DockerPanel';
import { AIQuotaPanel } from './components/AIQuotaPanel';
import * as WailsApp from '../wailsjs/go/main/App';
import { aiquota, brew, docker, main, sysinfo } from '../wailsjs/go/models';
import { EventsOn } from '../wailsjs/runtime/runtime';
import { AttentionNotification, LayoutMode, SessionKind, TabInfo, ViewMode } from './types';
import { formatShortPath, formatShortcut, isMacOS } from './utils/platform';
import './App.css';

const getVisibleTabIds = (
  tabs: TabInfo[],
  activeTabId: string,
  layout: LayoutMode
): string[] => {
  if (tabs.length === 0) return [];
  if (layout === 'single' || tabs.length === 1) {
    return [activeTabId || tabs[0].id];
  }
  const maxPanes = layout === 'grid' ? 4 : 2;
  const activeIdx = Math.max(
    0,
    tabs.findIndex((t) => t.id === activeTabId)
  );
  const start = Math.max(0, Math.min(activeIdx, tabs.length - maxPanes));
  return tabs.slice(start, start + maxPanes).map((t) => t.id);
};

const getDisplayTitle = (tab: TabInfo) => {
  if (tab.title && tab.title !== 'Terminal') return tab.title;
  if (tab.cwd) {
    const parts = tab.cwd.split(/[\\/]/).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return tab.shell ? tab.shell.split(/[\\/]/).pop() || 'shell' : 'shell';
};

export function App() {
  const [tabs, setTabs] = useState<TabInfo[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [wsPort, setWsPort] = useState<number>(0);
  const [sidebarVisible, setSidebarVisible] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<ViewMode>('terminal');
  const [layout, setLayout] = useState<LayoutMode>('single');
  const [toastError, setToastError] = useState<string>('');

  const [brewStatus, setBrewStatus] = useState<brew.Status | null>(null);
  const [brewInstalled, setBrewInstalled] = useState<brew.BrewPackage[]>([]);
  const [brewLoading, setBrewLoading] = useState<boolean>(false);
  const [brewError, setBrewError] = useState<string>('');

  const [dockerStatus, setDockerStatus] = useState<docker.EngineStatus | null>(null);
  const [dockerLoading, setDockerLoading] = useState<boolean>(false);

  const [aiQuotas, setAiQuotas] = useState<aiquota.ProviderQuota[]>([]);
  const [aiLoading, setAiLoading] = useState<boolean>(false);

  const [memStats, setMemStats] = useState<sysinfo.MemoryStats | null>(null);
  const [buildInfo, setBuildInfo] = useState<main.BuildInfo | null>(null);

  const [attentionSessionIds, setAttentionSessionIds] = useState<string[]>([]);
  const [notifications, setNotifications] = useState<AttentionNotification[]>([]);
  const [activeAlert, setActiveAlert] = useState<AttentionNotification | null>(null);
  const [notificationsMuted, setNotificationsMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('termdeck:notifyMuted') === '1';
    } catch {
      return false;
    }
  });

  const initializedRef = useRef(false);
  const tabsRef = useRef<TabInfo[]>([]);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const mutedRef = useRef(notificationsMuted);
  mutedRef.current = notificationsMuted;
  const alertTimerRef = useRef<number | null>(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0] || null,
    [tabs, activeTabId]
  );

  const showToast = useCallback((msg: string) => {
    setToastError(msg);
    setTimeout(() => {
      setToastError((cur) => (cur === msg ? '' : cur));
    }, 5000);
  }, []);

  const loadBrewData = useCallback(async () => {
    setBrewLoading(true);
    setBrewError('');
    try {
      const status = await WailsApp.BrewStatus();
      setBrewStatus(status);
      if (status.available) {
        const list = await WailsApp.BrewList();
        setBrewInstalled(list || []);
      } else {
        setBrewInstalled([]);
      }
    } catch (err: any) {
      setBrewError(String(err?.message || err));
    } finally {
      setBrewLoading(false);
    }
  }, []);

  const loadDockerData = useCallback(async () => {
    setDockerLoading(true);
    try {
      const status = await WailsApp.DockerStatus();
      setDockerStatus(status);
    } catch {
      setDockerStatus(null);
    } finally {
      setDockerLoading(false);
    }
  }, []);

  const loadAIQuotas = useCallback(async () => {
    setAiLoading(true);
    try {
      const list = await WailsApp.AIQuotas();
      setAiQuotas(list || []);
    } catch {
      setAiQuotas([]);
    } finally {
      setAiLoading(false);
    }
  }, []);

  const handleNewSession = useCallback(
    async (
      kind: SessionKind = 'shell',
      cwd?: string,
      title?: string,
      initialCmd?: string
    ) => {
      try {
        const targetCwd =
          cwd !== undefined
            ? cwd
            : kind !== 'shell'
            ? activeTab?.cwd || ''
            : '';
        const session = await WailsApp.CreateSessionWithOptions(
          kind,
          targetCwd,
          title || '',
          initialCmd || ''
        );
        const newTab: TabInfo = {
          id: session.id,
          kind: (session.kind as SessionKind) || kind,
          title: session.title || 'Terminal',
          shell: session.shell,
          cwd: session.cwd,
          command: session.command,
          status: session.status,
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(session.id);
        setViewMode('terminal');
        return session.id;
      } catch (err: any) {
        showToast(String(err?.message || err));
        return null;
      }
    },
    [activeTab?.cwd, showToast]
  );

  const clearAttentionForSession = useCallback((sessionId: string) => {
    if (!sessionId) return;
    setAttentionSessionIds((prev) => prev.filter((id) => id !== sessionId));
    setNotifications((prev) =>
      prev.map((n) => (n.sessionId === sessionId ? { ...n, unread: false } : n))
    );
    setActiveAlert((cur) => (cur?.sessionId === sessionId ? null : cur));
  }, []);

  const handleToggleMute = useCallback(() => {
    setNotificationsMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('termdeck:notifyMuted', next ? '1' : '0');
      } catch {}
      return next;
    });
  }, []);

  const handleTestNotification = useCallback(() => {
    const target = activeTabIdRef.current || tabsRef.current[0]?.id || '';
    const item: AttentionNotification = {
      id: `test-${Date.now()}`,
      sessionId: target,
      sessionTitle: 'TermDeck',
      kind: 'shell',
      reason: 'test',
      title: 'TermDeck notification',
      message: 'Attention alerts are active for background sessions.',
      timestamp: Date.now(),
      unread: true,
    };
    setNotifications((prev) => [item, ...prev].slice(0, 30));
    setActiveAlert(item);
    if (alertTimerRef.current) window.clearTimeout(alertTimerRef.current);
    alertTimerRef.current = window.setTimeout(() => setActiveAlert(null), 6000);
    if (!mutedRef.current) {
      WailsApp.SendNotification(item.title, item.message).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const off = EventsOn('session:attention', (payload: any) => {
      const sessionId = String(payload?.sessionId || '');
      if (!sessionId) return;

      const tab = tabsRef.current.find((t) => t.id === sessionId);
      const isFocusedHere =
        document.hasFocus() &&
        !document.hidden &&
        viewModeRef.current === 'terminal' &&
        activeTabIdRef.current === sessionId;

      if (isFocusedHere) return;

      const item: AttentionNotification = {
        id: `${sessionId}-${Date.now()}`,
        sessionId,
        sessionTitle: tab ? getDisplayTitle(tab) : String(payload?.sessionTitle || 'Terminal'),
        kind: (payload?.kind as SessionKind) || tab?.kind || 'shell',
        reason: String(payload?.reason || 'bell'),
        title: String(payload?.title || 'Attention needed'),
        message: String(payload?.message || 'Session needs your attention'),
        timestamp: Number(payload?.timestamp || Date.now()),
        unread: true,
      };

      setAttentionSessionIds((prev) =>
        prev.includes(sessionId) ? prev : [...prev, sessionId]
      );
      setNotifications((prev) => [item, ...prev].slice(0, 30));
      setActiveAlert(item);
      if (alertTimerRef.current) window.clearTimeout(alertTimerRef.current);
      alertTimerRef.current = window.setTimeout(() => setActiveAlert(null), 6000);

      if (!mutedRef.current) {
        WailsApp.SendNotification(
          `TermDeck · ${item.sessionTitle}`,
          item.message
        ).catch(() => {});
      }
    });

    const onWindowFocus = () => {
      if (viewModeRef.current === 'terminal' && activeTabIdRef.current) {
        clearAttentionForSession(activeTabIdRef.current);
      }
    };
    window.addEventListener('focus', onWindowFocus);
    return () => {
      off();
      window.removeEventListener('focus', onWindowFocus);
    };
  }, [clearAttentionForSession]);

  useEffect(() => {
    let active = true;
    const poll = () => {
      WailsApp.MemoryStats()
        .then((stats) => {
          if (active) setMemStats(stats);
        })
        .catch(() => {});
    };
    poll();
    const timer = setInterval(poll, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    loadBrewData();
    loadDockerData();
    loadAIQuotas();
    WailsApp.GetBuildInfo()
      .then(setBuildInfo)
      .catch(() => {});

    WailsApp.WSPort()
      .then((port) => setWsPort(port || 19876))
      .catch(() => setWsPort(19876))
      .finally(() => {
        handleNewSession('shell', '');
      });
  }, [handleNewSession, loadBrewData, loadDockerData, loadAIQuotas]);

  const handleOpenFolder = useCallback(async () => {
    try {
      const dir = await WailsApp.SelectDirectory();
      if (dir) {
        handleNewSession('shell', dir);
      }
    } catch (err) {
      console.error('Failed to select directory:', err);
    }
  }, [handleNewSession]);

  const handleToggleSidebar = useCallback(() => {
    setSidebarVisible((prev) => !prev);
  }, []);

  const handleCloseTab = useCallback(
    async (tabId: string) => {
      try {
        await WailsApp.CloseSession(tabId);
      } catch {
        // Session may already be closed
      }
      const currentTabs = tabsRef.current;
      const closedIdx = currentTabs.findIndex((t) => t.id === tabId);
      const remaining = currentTabs.filter((t) => t.id !== tabId);
      setTabs(remaining);
      if (remaining.length === 0) {
        handleNewSession('shell', '');
      } else if (activeTabId === tabId) {
        const newIdx = Math.min(Math.max(closedIdx, 0), remaining.length - 1);
        setActiveTabId(remaining[newIdx].id);
      }
    },
    [activeTabId, handleNewSession]
  );

  const handleRenameTab = useCallback(async (tabId: string, newTitle: string) => {
    try {
      await WailsApp.RenameSession(tabId, newTitle);
      setTabs((prev) =>
        prev.map((t) => (t.id === tabId ? { ...t, title: newTitle } : t))
      );
    } catch (err) {
      console.error('Failed to rename:', err);
    }
  }, []);

  const handleChangeView = useCallback(
    (next: ViewMode) => {
      setViewMode(next);
      if (next === 'docker') loadDockerData();
      if (next === 'ai') loadAIQuotas();
    },
    [loadDockerData, loadAIQuotas]
  );

  const isMac = isMacOS(buildInfo?.platform);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && e.shiftKey;
      const key = e.key.toLowerCase();

      if (mod && key === 't') {
        e.preventDefault();
        handleNewSession('shell');
      } else if (mod && key === 'w') {
        e.preventDefault();
        if (activeTabId) handleCloseTab(activeTabId);
      } else if (mod && key === 'o') {
        e.preventDefault();
        handleOpenFolder();
      } else if (mod && key === 'b') {
        e.preventDefault();
        handleChangeView(viewMode === 'brew' ? 'terminal' : 'brew');
      } else if (
        (isMac && e.metaKey && e.shiftKey && key === 'd') ||
        (!isMac && e.ctrlKey && e.altKey && key === 'd')
      ) {
        e.preventDefault();
        setLayout((prev) => (prev === 'split-v' ? 'single' : 'split-v'));
        setViewMode('terminal');
      } else if (mod && (!isMac || !e.shiftKey) && key === 'd') {
        e.preventDefault();
        setLayout((prev) => (prev === 'split-h' ? 'single' : 'split-h'));
        setViewMode('terminal');
      } else if (
        ((isMac && e.metaKey) || (!isMac && e.altKey)) &&
        e.key >= '1' &&
        e.key <= '9'
      ) {
        e.preventDefault();
        const tabIdx = parseInt(e.key, 10) - 1;
        if (tabIdx < tabs.length) {
          setActiveTabId(tabs[tabIdx].id);
          setViewMode('terminal');
          clearAttentionForSession(tabs[tabIdx].id);
        }
      } else if (
        ((isMac && e.metaKey) || (!isMac && e.ctrlKey && !e.shiftKey)) &&
        e.key === '\\'
      ) {
        e.preventDefault();
        handleToggleSidebar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isMac,
    tabs,
    activeTabId,
    viewMode,
    handleNewSession,
    handleCloseTab,
    handleOpenFolder,
    handleToggleSidebar,
    handleChangeView,
  ]);

  const visibleTabIds = useMemo(
    () => getVisibleTabIds(tabs, activeTabId, layout),
    [tabs, activeTabId, layout]
  );

  const effectiveLayoutClass =
    visibleTabIds.length <= 1 ? 'layout-single' : `layout-${layout}`;

  const aiActiveCount = useMemo(
    () => aiQuotas.filter((q) => q.status === 'active').length,
    [aiQuotas]
  );

  return (
    <div className="app-shell">
      <TopBar
        tabs={tabs}
        activeTabId={activeTabId}
        viewMode={viewMode}
        layout={layout}
        sidebarVisible={sidebarVisible}
        brewCount={brewInstalled.length}
        brewManager={brewStatus?.manager}
        dockerRunning={Boolean(dockerStatus?.running)}
        dockerRunningCount={dockerStatus?.runningCount || 0}
        aiActiveCount={aiActiveCount}
        attentionSessionIds={attentionSessionIds}
        notifications={notifications}
        notificationsMuted={notificationsMuted}
        isMac={isMac}
        buildInfo={buildInfo}
        onSelectTab={(id) => {
          setActiveTabId(id);
          setViewMode('terminal');
          clearAttentionForSession(id);
        }}
        onCloseTab={handleCloseTab}
        onChangeView={handleChangeView}
        onChangeLayout={(mode) => {
          setLayout(mode);
          setViewMode('terminal');
        }}
        onToggleSidebar={handleToggleSidebar}
        onNewSession={(kind) => handleNewSession(kind)}
        onOpenFolder={handleOpenFolder}
        onToggleMute={handleToggleMute}
        onClearNotifications={() => {
          setNotifications([]);
          setAttentionSessionIds([]);
          setActiveAlert(null);
        }}
        onTestNotification={handleTestNotification}
      />

      {toastError && (
        <div className="term-notice error">
          <AlertCircle size={13} />
          <span>{toastError}</span>
          <button className="term-notice-close" onClick={() => setToastError('')}>
            <X size={12} />
          </button>
        </div>
      )}

      <div className="app-body">
        <Sidebar
          tabs={tabs}
          activeTabId={activeTabId}
          visible={sidebarVisible}
          viewMode={viewMode}
          dockerStatus={dockerStatus}
          dockerLoading={dockerLoading}
          aiQuotas={aiQuotas}
          aiLoading={aiLoading}
          attentionSessionIds={attentionSessionIds}
          isMac={isMac}
          onSelect={(id) => {
            setActiveTabId(id);
            setViewMode('terminal');
            clearAttentionForSession(id);
          }}
          onClose={handleCloseTab}
          onNewSession={(kind, cwd) => handleNewSession(kind, cwd)}
          onDuplicateSession={(tab) =>
            handleNewSession(tab.kind, tab.cwd, `${getDisplayTitle(tab)} (2)`)
          }
          onOpenFolder={handleOpenFolder}
          onRename={handleRenameTab}
          onOpenView={handleChangeView}
          onRefreshDocker={loadDockerData}
          onRefreshAI={loadAIQuotas}
          onRunInTerminal={(cmd, title) =>
            handleNewSession('shell', activeTab?.cwd || '', title, cmd)
          }
        />

        <main className="workspace-main">
          <div
            className={`terminal-workspace ${
              viewMode === 'terminal' ? 'is-visible' : 'is-hidden'
            }`}
          >
            <div className={`terminal-grid ${effectiveLayoutClass}`}>
              {wsPort > 0 &&
                tabs.map((tab) => {
                  const isPaneVisible = visibleTabIds.includes(tab.id);
                  const isActive = tab.id === activeTabId;
                  const showPaneHeader = visibleTabIds.length > 1;
                  return (
                    <div
                      key={tab.id}
                      className={`terminal-pane ${isPaneVisible ? 'visible' : 'hidden'} ${
                        isActive ? 'focused' : ''
                      }`}
                      onMouseDown={() => {
                        setActiveTabId(tab.id);
                        clearAttentionForSession(tab.id);
                      }}
                    >
                      {showPaneHeader && (
                        <div className="pane-header">
                          <div className="pane-header-title">
                            <span className={`strip-tab-dot kind-${tab.kind}`} />
                            <span>{getDisplayTitle(tab)}</span>
                          </div>
                          <button
                            className="pane-header-close"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCloseTab(tab.id);
                            }}
                            title="Close pane"
                          >
                            <X size={11} />
                          </button>
                        </div>
                      )}
                      <TerminalView
                        sessionId={tab.id}
                        wsPort={wsPort}
                        isActive={isActive && viewMode === 'terminal'}
                        isVisible={isPaneVisible && viewMode === 'terminal'}
                        isMac={isMac}
                        onFocus={() => setActiveTabId(tab.id)}
                      />
                    </div>
                  );
                })}
            </div>
          </div>

          {viewMode === 'docker' && (
            <DockerPanel
              status={dockerStatus}
              loading={dockerLoading}
              onRefresh={loadDockerData}
              onOpenTerminal={() => setViewMode('terminal')}
              onRunInTerminal={(cmd, title) =>
                handleNewSession('shell', activeTab?.cwd || '', title, cmd)
              }
            />
          )}

          {viewMode === 'brew' && (
            <BrewPanel
              status={brewStatus}
              installed={brewInstalled}
              loadingList={brewLoading}
              listError={brewError}
              onRefresh={loadBrewData}
              onOpenTerminal={() => setViewMode('terminal')}
              onRunInTerminal={(cmd, title) =>
                handleNewSession('shell', activeTab?.cwd || '', title, cmd)
              }
            />
          )}

          {viewMode === 'ai' && (
            <AIQuotaPanel
              quotas={aiQuotas}
              loading={aiLoading}
              onRefresh={loadAIQuotas}
              onOpenTerminal={() => setViewMode('terminal')}
              onLaunchAgent={(kind) => handleNewSession(kind)}
            />
          )}

          {activeAlert && (
            <div
              className="attention-toast"
              onClick={() => {
                if (activeAlert.sessionId) {
                  setActiveTabId(activeAlert.sessionId);
                  setViewMode('terminal');
                  clearAttentionForSession(activeAlert.sessionId);
                }
                setActiveAlert(null);
              }}
            >
              <Bell size={13} className="attention-toast-icon" />
              <div className="attention-toast-body">
                <span className="attention-toast-title">{activeAlert.sessionTitle}</span>
                <span className="attention-toast-msg">{activeAlert.message}</span>
              </div>
              <button
                className="attention-toast-close"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveAlert(null);
                }}
              >
                <X size={12} />
              </button>
            </div>
          )}
        </main>
      </div>

      {/* Tmux-inspired 24px bottom status line */}
      <footer className="statusline">
        <div className="statusline-left">
          <span className="statusline-mode">
            {activeTab?.kind === 'claude'
              ? 'claude'
              : activeTab?.kind === 'antigravity'
              ? 'agy'
              : activeTab?.shell
              ? activeTab.shell.split(/[\\/]/).pop()
              : 'shell'}
          </span>
          {activeTab?.cwd && (
            <span className="statusline-cwd" title={activeTab.cwd}>
              {formatShortPath(activeTab.cwd)}
            </span>
          )}
        </div>

        <div className="statusline-right">
          {memStats && (
            <>
              <span
                className="statusline-ram"
                title={`RAM used: ${memStats.usedHuman} of ${memStats.totalHuman} (${Math.round(memStats.usedPercent)}%)`}
              >
                <span>
                  ram {memStats.usedHuman}/{memStats.totalHuman}
                </span>
                <span className="statusline-ram-bar">
                  <span
                    className={`quota-fill ${
                      memStats.usedPercent >= 85
                        ? 'err'
                        : memStats.usedPercent >= 70
                        ? 'warn'
                        : 'ok'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(4, memStats.usedPercent))}%`,
                    }}
                  />
                </span>
                <span
                  className={
                    memStats.usedPercent >= 85
                      ? 'ram-err'
                      : memStats.usedPercent >= 70
                      ? 'ram-warn'
                      : 'ram-ok'
                  }
                >
                  {Math.round(memStats.usedPercent)}%
                </span>
              </span>
              <span className="statusline-sep" />
            </>
          )}

          <button
            className="statusline-item"
            onClick={() => handleChangeView(viewMode === 'docker' ? 'terminal' : 'docker')}
          >
            <span className={`state-dot ${dockerStatus?.running ? 'ok' : 'idle'}`} />
            <span>
              docker{' '}
              {dockerStatus?.running
                ? `${dockerStatus.runningCount}/${dockerStatus.totalCount}`
                : 'off'}
            </span>
          </button>

          <span className="statusline-sep" />

          <button
            className="statusline-item"
            onClick={() => handleChangeView(viewMode === 'ai' ? 'terminal' : 'ai')}
          >
            <span>ai {aiActiveCount}/{aiQuotas.length}</span>
          </button>

          <span className="statusline-sep" />

          <span className="statusline-keys">
            {formatShortcut(isMac, 'T')} new
          </span>
          <span className="statusline-keys">
            {formatShortcut(isMac, 'D')} split
          </span>
          <span className="statusline-keys">
            {formatShortcut(isMac, '\\', 'Ctrl+')} rail
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
