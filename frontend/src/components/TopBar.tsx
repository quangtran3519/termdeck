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
} from 'lucide-react';
import { main } from '../../wailsjs/go/models';
import { LayoutMode, SessionKind, TabInfo, ViewMode } from '../types';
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
  isMac: boolean;
  buildInfo: main.BuildInfo | null;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onChangeView: (view: ViewMode) => void;
  onChangeLayout: (mode: LayoutMode) => void;
  onToggleSidebar: () => void;
  onNewSession: (kind: SessionKind) => void;
  onOpenFolder: () => void;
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
  isMac,
  buildInfo,
  onSelectTab,
  onCloseTab,
  onChangeView,
  onChangeLayout,
  onToggleSidebar,
  onNewSession,
  onOpenFolder,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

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
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                className={`strip-tab ${isActive ? 'active' : ''}`}
                onClick={() => onSelectTab(tab.id)}
                title={tab.cwd}
              >
                <span className="strip-tab-idx">{idx + 1}</span>
                <span className={`strip-tab-dot kind-${tab.kind}`} />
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

        {buildInfo?.version && (
          <span className="strip-version" title={versionTitle}>
            v{buildInfo.version}
          </span>
        )}
      </div>
    </header>
  );
};
