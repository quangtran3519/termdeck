import React from 'react';
import {
  PanelLeft,
  Terminal as TerminalIcon,
  Package,
  Plus,
  FolderOpen,
  Square,
  Columns2,
  Rows2,
  Grid2x2,
} from 'lucide-react';
import { main } from '../../wailsjs/go/models';
import { LayoutMode, ViewMode } from '../types';
import { formatShortPath, formatShortcut } from '../utils/platform';

interface TopBarProps {
  viewMode: ViewMode;
  layout: LayoutMode;
  sidebarVisible: boolean;
  activeCwd?: string;
  brewCount: number;
  brewManager?: string;
  isMac: boolean;
  buildInfo: main.BuildInfo | null;
  onChangeView: (view: ViewMode) => void;
  onChangeLayout: (mode: LayoutMode) => void;
  onToggleSidebar: () => void;
  onNewTab: () => void;
  onOpenFolder: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  viewMode,
  layout,
  sidebarVisible,
  activeCwd,
  brewCount,
  brewManager = 'brew',
  isMac,
  buildInfo,
  onChangeView,
  onChangeLayout,
  onToggleSidebar,
  onNewTab,
  onOpenFolder,
}) => {
  const versionTitle = buildInfo
    ? `TermDeck v${buildInfo.version} (${buildInfo.buildNumber}${
        buildInfo.platform ? ` · ${buildInfo.platform}/${buildInfo.arch}` : ''
      }${buildInfo.buildTime ? ` · ${buildInfo.buildTime}` : ''})`
    : 'TermDeck';
  const pkgLabel = brewManager === 'winget' ? 'Winget Tools' : 'Brew Tools';

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          className={`topbar-icon-btn ${sidebarVisible ? 'is-active' : ''}`}
          onClick={onToggleSidebar}
          title={`Toggle Sidebar (${formatShortcut(isMac, '\\', 'Ctrl+')})`}
        >
          <PanelLeft size={15} />
        </button>

        <div className="brand-badge" title={versionTitle}>
          <span className="brand-dot" />
          <span className="brand-name">TermDeck</span>
          {buildInfo?.version && (
            <span className="brand-version">v{buildInfo.version}</span>
          )}
        </div>

        {viewMode === 'terminal' && activeCwd && (
          <div className="topbar-cwd" title={activeCwd}>
            {formatShortPath(activeCwd)}
          </div>
        )}
      </div>

      <div className="topbar-center">
        <div className="view-switcher">
          <button
            className={`view-pill ${viewMode === 'terminal' ? 'active' : ''}`}
            onClick={() => onChangeView('terminal')}
          >
            <TerminalIcon size={13} />
            <span>Terminal</span>
          </button>
          <button
            className={`view-pill ${viewMode === 'brew' ? 'active' : ''}`}
            onClick={() => onChangeView('brew')}
            title={`Package Manager (${formatShortcut(isMac, 'B')})`}
          >
            <Package size={13} />
            <span>{pkgLabel}</span>
            {brewCount > 0 && <span className="view-count">{brewCount}</span>}
          </button>
        </div>
      </div>

      <div className="topbar-right">
        {viewMode === 'terminal' && (
          <div className="layout-group" role="group" aria-label="Pane Layout">
            <button
              className={`topbar-icon-btn ${layout === 'single' ? 'is-active' : ''}`}
              onClick={() => onChangeLayout('single')}
              title="Single Pane"
            >
              <Square size={13} />
            </button>
            <button
              className={`topbar-icon-btn ${layout === 'split-h' ? 'is-active' : ''}`}
              onClick={() => onChangeLayout('split-h')}
              title={`Split Columns (${formatShortcut(isMac, 'D')})`}
            >
              <Columns2 size={13} />
            </button>
            <button
              className={`topbar-icon-btn ${layout === 'split-v' ? 'is-active' : ''}`}
              onClick={() => onChangeLayout('split-v')}
              title={`Split Rows (${isMac ? '⌘⇧D' : 'Ctrl+Alt+D'})`}
            >
              <Rows2 size={13} />
            </button>
            <button
              className={`topbar-icon-btn ${layout === 'grid' ? 'is-active' : ''}`}
              onClick={() => onChangeLayout('grid')}
              title="2×2 Grid"
            >
              <Grid2x2 size={13} />
            </button>
          </div>
        )}

        <div className="topbar-divider" />

        <button
          className="topbar-btn"
          onClick={onOpenFolder}
          title={`Open Folder (${formatShortcut(isMac, 'O')})`}
        >
          <FolderOpen size={13} />
          <span>Folder</span>
        </button>

        <button
          className="topbar-btn primary"
          onClick={onNewTab}
          title={`New Session (${formatShortcut(isMac, 'T')})`}
        >
          <Plus size={14} />
          <span>New Tab</span>
        </button>
      </div>
    </header>
  );
};
