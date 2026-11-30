import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { X, Terminal as TerminalIcon, Bot, Sparkles, AlertCircle } from 'lucide-react';
import { TerminalView } from './components/TerminalView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { BrewPanel } from './components/BrewPanel';
import * as WailsApp from '../wailsjs/go/main/App';
import { brew, main, terminal } from '../wailsjs/go/models';
import { LayoutMode, SessionKind, TabInfo, ViewMode } from './types';
import { formatShortcut, isMacOS } from './utils/platform';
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
    return parts.length > 0 ? parts[parts.length - 1] : 'Terminal';
  }
  return 'Terminal';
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
  const [buildInfo, setBuildInfo] = useState<main.BuildInfo | null>(null);
  const [agentStatuses, setAgentStatuses] = useState<terminal.AgentToolStatus[]>([]);

  const initializedRef = useRef(false);
  const tabsRef = useRef<TabInfo[]>([]);
  tabsRef.current = tabs;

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

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    loadBrewData();
    WailsApp.GetBuildInfo()
      .then(setBuildInfo)
      .catch(() => {});
    WailsApp.GetAgentStatuses()
      .then((list) => setAgentStatuses(list || []))
      .catch(() => {});

    WailsApp.WSPort()
      .then((port) => setWsPort(port || 19876))
      .catch(() => setWsPort(19876))
      .finally(() => {
        handleNewSession('shell', '');
      });
  }, [handleNewSession, loadBrewData]);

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

  const isMac = isMacOS(buildInfo?.platform);

  // Keyboard shortcuts (⌘ on macOS, Ctrl+Shift / Ctrl / Alt on Windows & Linux)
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
        setViewMode((prev) => (prev === 'terminal' ? 'brew' : 'terminal'));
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
        (isMac && e.metaKey && e.shiftKey && e.key === '[') ||
        (!isMac && e.ctrlKey && e.shiftKey && e.key === '[')
      ) {
        e.preventDefault();
        const idx = tabs.findIndex((t) => t.id === activeTabId);
        if (idx > 0) setActiveTabId(tabs[idx - 1].id);
      } else if (
        (isMac && e.metaKey && e.shiftKey && e.key === ']') ||
        (!isMac && e.ctrlKey && e.shiftKey && e.key === ']')
      ) {
        e.preventDefault();
        const idx = tabs.findIndex((t) => t.id === activeTabId);
        if (idx < tabs.length - 1) setActiveTabId(tabs[idx + 1].id);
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
    handleNewSession,
    handleCloseTab,
    handleOpenFolder,
    handleToggleSidebar,
  ]);

  const visibleTabIds = useMemo(
    () => getVisibleTabIds(tabs, activeTabId, layout),
    [tabs, activeTabId, layout]
  );

  const effectiveLayoutClass =
    visibleTabIds.length <= 1 ? 'layout-single' : `layout-${layout}`;

  const renderPaneIcon = (kind: SessionKind) => {
    if (kind === 'claude') return <Bot size={11} className="kind-claude" />;
    if (kind === 'antigravity') return <Sparkles size={11} className="kind-antigravity" />;
    return <TerminalIcon size={11} />;
  };

  return (
    <div className="app-shell">
      <TopBar
        viewMode={viewMode}
        layout={layout}
        sidebarVisible={sidebarVisible}
        activeCwd={activeTab?.cwd}
        brewCount={brewInstalled.length}
        brewManager={brewStatus?.manager}
        isMac={isMac}
        buildInfo={buildInfo}
        agentStatuses={agentStatuses}
        onChangeView={setViewMode}
        onChangeLayout={(mode) => {
          setLayout(mode);
          setViewMode('terminal');
        }}
        onToggleSidebar={handleToggleSidebar}
        onNewSession={(kind) => handleNewSession(kind)}
        onOpenFolder={handleOpenFolder}
      />

      {toastError && (
        <div className="app-toast error">
          <AlertCircle size={14} />
          <span>{toastError}</span>
          <button onClick={() => setToastError('')}>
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
          brewCount={brewInstalled.length}
          brewAvailable={Boolean(brewStatus?.available)}
          brewManager={brewStatus?.manager}
          isMac={isMac}
          agentStatuses={agentStatuses}
          onSelect={(id) => {
            setActiveTabId(id);
            setViewMode('terminal');
          }}
          onClose={handleCloseTab}
          onNewSession={(kind, cwd) => handleNewSession(kind, cwd)}
          onDuplicateSession={(tab) =>
            handleNewSession(tab.kind, tab.cwd, `${getDisplayTitle(tab)} (2)`)
          }
          onOpenFolder={handleOpenFolder}
          onRename={handleRenameTab}
          onOpenBrew={() => setViewMode('brew')}
        />

        <main className="workspace-main">
          {/* Keep terminal sessions mounted so PTY state & scrollback persist across views */}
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
                      onMouseDown={() => setActiveTabId(tab.id)}
                    >
                      {showPaneHeader && (
                        <div className="pane-header">
                          <div className="pane-header-title">
                            {renderPaneIcon(tab.kind)}
                            <span>{getDisplayTitle(tab)}</span>
                            <span className={`session-kind-tag ${tab.kind}`}>
                              {tab.kind === 'antigravity'
                                ? 'AGY'
                                : tab.kind.toUpperCase()}
                            </span>
                          </div>
                          <button
                            className="pane-header-close"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCloseTab(tab.id);
                            }}
                            title="Close Pane"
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

            <footer className="status-bar">
              <div className="status-left">
                <span className="status-pill">
                  <span className="status-dot" />
                  {activeTab?.kind && activeTab.kind !== 'shell'
                    ? activeTab.kind === 'antigravity'
                      ? 'Antigravity'
                      : 'Claude Code'
                    : activeTab?.shell
                    ? activeTab.shell.split(/[\\/]/).pop()
                    : isMac
                    ? 'zsh'
                    : 'shell'}
                </span>
                {activeTab?.cwd && (
                  <span className="status-cwd" title={activeTab.cwd}>
                    {activeTab.cwd}
                  </span>
                )}
              </div>
              <div className="status-right">
                <span className="status-hint">{formatShortcut(isMac, 'T')} Shell</span>
                <span className="status-hint">{formatShortcut(isMac, 'D')} Split</span>
                <span className="status-hint">{formatShortcut(isMac, 'B')} Packages</span>
                <span className="status-hint">
                  {formatShortcut(isMac, '\\', 'Ctrl+')} Sidebar
                </span>
                {buildInfo?.version && (
                  <span
                    className="status-version"
                    title={buildInfo.buildTime ? `Built ${buildInfo.buildTime}` : undefined}
                  >
                    v{buildInfo.version} ({buildInfo.buildNumber})
                    {buildInfo.platform ? ` · ${buildInfo.platform}` : ''}
                  </span>
                )}
              </div>
            </footer>
          </div>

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
        </main>
      </div>
    </div>
  );
}

export default App;
