import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  X,
  FolderOpen,
  Terminal as TerminalIcon,
  Key,
  Shield,
  Package,
  ChevronRight,
  Bot,
  Sparkles,
  Copy,
} from 'lucide-react';
import * as WailsApp from '../../wailsjs/go/main/App';
import { terminal } from '../../wailsjs/go/models';
import { SessionKind, TabInfo, ViewMode } from '../types';
import { formatShortPath, formatShortcut } from '../utils/platform';

interface ClaudeStatus {
  loggedIn: boolean;
  subscriptionType: string;
  rateLimitTier: string;
  expiresAt: number;
  expiresAtHuman: string;
  isExpired: boolean;
  refreshTokenLeft: boolean;
  refreshTokenHuman: string;
}

interface SidebarProps {
  tabs: TabInfo[];
  activeTabId: string;
  visible: boolean;
  viewMode: ViewMode;
  brewCount: number;
  brewAvailable: boolean;
  brewManager?: string;
  isMac: boolean;
  agentStatuses: terminal.AgentToolStatus[];
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNewSession: (kind: SessionKind, cwd?: string) => void;
  onDuplicateSession: (tab: TabInfo) => void;
  onOpenFolder: () => void;
  onRename: (id: string, title: string) => void;
  onOpenBrew: () => void;
}

type SessionFilter = 'all' | SessionKind;

const kindBadgeLabel = (kind: SessionKind) => {
  switch (kind) {
    case 'claude':
      return 'CLAUDE';
    case 'antigravity':
      return 'AGY';
    default:
      return 'SHELL';
  }
};

const renderKindIcon = (kind: SessionKind) => {
  switch (kind) {
    case 'claude':
      return <Bot size={13} className="sidebar-item-icon kind-claude" />;
    case 'antigravity':
      return <Sparkles size={13} className="sidebar-item-icon kind-antigravity" />;
    default:
      return <TerminalIcon size={13} className="sidebar-item-icon kind-shell" />;
  }
};

export const Sidebar: React.FC<SidebarProps> = ({
  tabs,
  activeTabId,
  visible,
  viewMode,
  brewCount,
  brewAvailable,
  brewManager = 'brew',
  isMac,
  agentStatuses,
  onSelect,
  onClose,
  onNewSession,
  onDuplicateSession,
  onOpenFolder,
  onRename,
  onOpenBrew,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [filterKind, setFilterKind] = useState<SessionFilter>('all');
  const [searchText, setSearchText] = useState('');
  const [claudeStatus, setClaudeStatus] = useState<ClaudeStatus | null>(null);
  const [claudeLoading, setClaudeLoading] = useState(false);
  const [claudeMessage, setClaudeMessage] = useState('');

  useEffect(() => {
    loadClaudeStatus();
  }, []);

  const loadClaudeStatus = async () => {
    try {
      const status = (await WailsApp.ClaudeStatus()) as unknown as ClaudeStatus;
      setClaudeStatus(status);
    } catch {
      setClaudeStatus({
        loggedIn: false,
        subscriptionType: '',
        rateLimitTier: '',
        expiresAt: 0,
        expiresAtHuman: '',
        isExpired: false,
        refreshTokenLeft: false,
        refreshTokenHuman: '',
      });
    }
  };

  const handleImportCredentials = async () => {
    setClaudeLoading(true);
    setClaudeMessage('Selecting JSON...');
    try {
      const jsonData = await WailsApp.OpenFile();
      setClaudeMessage('Importing...');
      await WailsApp.ImportClaudeCredentials(jsonData);
      setClaudeMessage('Imported');
      await loadClaudeStatus();
      setTimeout(() => setClaudeMessage(''), 3000);
    } catch (err: any) {
      setClaudeMessage(String(err?.message || err));
      setTimeout(() => setClaudeMessage(''), 4000);
    } finally {
      setClaudeLoading(false);
    }
  };

  const handleDoubleClick = (tab: TabInfo) => {
    setEditingId(tab.id);
    setEditValue(tab.title);
  };

  const handleRenameSubmit = (tabId: string) => {
    if (editValue.trim()) {
      onRename(tabId, editValue.trim());
    }
    setEditingId(null);
  };

  const getDisplayTitle = (tab: TabInfo) => {
    if (tab.title && tab.title !== 'Terminal') return tab.title;
    if (tab.cwd) {
      const parts = tab.cwd.split(/[\\/]/).filter(Boolean);
      return parts.length > 0 ? parts[parts.length - 1] : 'Terminal';
    }
    return 'Terminal';
  };

  const filteredTabs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return tabs.filter((tab) => {
      if (filterKind !== 'all' && tab.kind !== filterKind) return false;
      if (
        q &&
        !tab.title.toLowerCase().includes(q) &&
        !tab.cwd.toLowerCase().includes(q) &&
        !tab.kind.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tabs, filterKind, searchText]);

  const counts = useMemo(() => {
    return {
      shell: tabs.filter((t) => t.kind === 'shell').length,
      claude: tabs.filter((t) => t.kind === 'claude').length,
      antigravity: tabs.filter((t) => t.kind === 'antigravity').length,
    };
  }, [tabs]);

  if (!visible) {
    return null;
  }

  const claudeReady = agentStatuses.find((a) => a.kind === 'claude')?.available;
  const agyReady = agentStatuses.find((a) => a.kind === 'antigravity')?.available;

  const pkgTitle =
    brewManager === 'winget'
      ? 'Winget'
      : brewManager === 'apt'
      ? 'Ubuntu Apt'
      : 'Homebrew';

  return (
    <aside className="sidebar">
      {/* Quick Launch Strip for Shell, Claude, Antigravity */}
      <div className="sidebar-launchers">
        <button
          className="launcher-chip shell"
          onClick={() => onNewSession('shell')}
          title={`New Shell (${formatShortcut(isMac, 'T')})`}
        >
          <TerminalIcon size={12} />
          <span>+ Shell</span>
        </button>
        <button
          className="launcher-chip claude"
          onClick={() => onNewSession('claude')}
          title={
            claudeReady
              ? 'New Claude Code session in active workspace'
              : 'Claude CLI not found yet (click to check)'
          }
        >
          <Bot size={12} />
          <span>+ Claude</span>
          <span className={`cli-dot ${claudeReady ? 'ready' : 'missing'}`} />
        </button>
        <button
          className="launcher-chip antigravity"
          onClick={() => onNewSession('antigravity')}
          title={
            agyReady
              ? 'New Antigravity session in active workspace'
              : 'Antigravity CLI (agy) not found yet'
          }
        >
          <Sparkles size={12} />
          <span>+ Agy</span>
          <span className={`cli-dot ${agyReady ? 'ready' : 'missing'}`} />
        </button>
      </div>

      {/* Filter pills & search */}
      <div className="sidebar-section-header">
        <span className="sidebar-title">Sessions ({tabs.length})</span>
        <button
          className="sidebar-mini-btn"
          onClick={() => onNewSession('shell')}
          title={`New Session (${formatShortcut(isMac, 'T')})`}
        >
          <Plus size={13} />
        </button>
      </div>

      <div className="sidebar-filters">
        <button
          className={`filter-chip ${filterKind === 'all' ? 'active' : ''}`}
          onClick={() => setFilterKind('all')}
        >
          All
        </button>
        <button
          className={`filter-chip ${filterKind === 'shell' ? 'active' : ''}`}
          onClick={() => setFilterKind('shell')}
        >
          Shell {counts.shell > 0 ? `(${counts.shell})` : ''}
        </button>
        <button
          className={`filter-chip ${filterKind === 'claude' ? 'active' : ''}`}
          onClick={() => setFilterKind('claude')}
        >
          Claude {counts.claude > 0 ? `(${counts.claude})` : ''}
        </button>
        <button
          className={`filter-chip ${filterKind === 'antigravity' ? 'active' : ''}`}
          onClick={() => setFilterKind('antigravity')}
        >
          Agy {counts.antigravity > 0 ? `(${counts.antigravity})` : ''}
        </button>
      </div>

      {tabs.length > 3 && (
        <div className="sidebar-search-wrap">
          <input
            type="text"
            className="sidebar-search-input"
            placeholder="Filter sessions..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </div>
      )}

      <div className="sidebar-list">
        {filteredTabs.map((tab) => {
          const globalIdx = tabs.findIndex((t) => t.id === tab.id);
          const isActive = tab.id === activeTabId && viewMode === 'terminal';
          return (
            <div
              key={tab.id}
              className={`sidebar-item kind-${tab.kind} ${isActive ? 'active' : ''}`}
              onClick={() => onSelect(tab.id)}
              onDoubleClick={() => handleDoubleClick(tab)}
            >
              <span className={`session-dot ${isActive ? 'active' : ''}`} />
              {renderKindIcon(tab.kind)}
              <div className="sidebar-item-meta">
                {editingId === tab.id ? (
                  <input
                    className="sidebar-rename-input"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onBlur={() => handleRenameSubmit(tab.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRenameSubmit(tab.id);
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <>
                    <div className="sidebar-item-title-row">
                      <span className="sidebar-item-title" title={tab.cwd}>
                        {getDisplayTitle(tab)}
                      </span>
                      <span className={`session-kind-tag ${tab.kind}`}>
                        {kindBadgeLabel(tab.kind)}
                      </span>
                    </div>
                    <span className="sidebar-item-cwd" title={tab.cwd}>
                      {formatShortPath(tab.cwd)}
                    </span>
                  </>
                )}
              </div>
              {globalIdx >= 0 && globalIdx < 9 && (
                <span className="sidebar-shortcut">
                  {isMac ? `⌘${globalIdx + 1}` : `Alt+${globalIdx + 1}`}
                </span>
              )}
              <div className="sidebar-item-actions">
                <button
                  className="sidebar-item-action"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDuplicateSession(tab);
                  }}
                  title="Clone session in same folder"
                >
                  <Copy size={11} />
                </button>
                <button
                  className="sidebar-item-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose(tab.id);
                  }}
                  title={`Close Session (${formatShortcut(isMac, 'W')})`}
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="sidebar-bottom">
        <button
          className={`sidebar-brew-card ${viewMode === 'brew' ? 'active' : ''}`}
          onClick={onOpenBrew}
          title={`Open Package Manager (${formatShortcut(isMac, 'B')})`}
        >
          <div className="brew-card-left">
            <div className="brew-card-icon">
              <Package size={14} />
            </div>
            <div className="brew-card-text">
              <span className="brew-card-title">{pkgTitle}</span>
              <span className="brew-card-sub">
                {brewAvailable ? `${brewCount} packages` : 'Not detected'}
              </span>
            </div>
          </div>
          <ChevronRight size={14} className="brew-card-arrow" />
        </button>

        <div className="sidebar-claude-card">
          <div className="sidebar-claude-header">
            <div className="sidebar-claude-title">
              <Key size={12} />
              <span>Claude Auth</span>
            </div>
            <span
              className={`claude-pill ${
                claudeStatus?.loggedIn
                  ? claudeStatus.isExpired
                    ? 'warn'
                    : 'ok'
                  : 'idle'
              }`}
            >
              {claudeStatus?.loggedIn
                ? claudeStatus.isExpired
                  ? 'Expired'
                  : 'Active'
                : 'Offline'}
            </span>
          </div>

          {claudeStatus?.loggedIn ? (
            <div className="sidebar-claude-info">
              <div className="sidebar-claude-row">
                <Shield size={11} />
                <span className="sidebar-claude-sub">
                  {claudeStatus.subscriptionType || 'Claude'}
                </span>
              </div>
              <div className="sidebar-claude-expires">
                {claudeStatus.isExpired
                  ? 'Access token expired'
                  : `Expires ${claudeStatus.expiresAtHuman}`}
              </div>
            </div>
          ) : (
            <div className="sidebar-claude-not-logged">No credentials loaded</div>
          )}

          <button
            className="sidebar-claude-action-btn"
            onClick={handleImportCredentials}
            disabled={claudeLoading}
            title="Import Claude credentials JSON"
          >
            <Key size={11} />
            <span>{claudeLoading ? 'Importing...' : 'Import JSON'}</span>
          </button>

          {claudeMessage && (
            <div className="sidebar-claude-message">{claudeMessage}</div>
          )}
        </div>

        <div className="sidebar-footer">
          <button
            className="sidebar-action-btn"
            onClick={() => onNewSession('shell')}
            title={`New Shell (${formatShortcut(isMac, 'T')})`}
          >
            <Plus size={14} />
            <span>New Shell</span>
          </button>
          <button
            className="sidebar-action-btn"
            onClick={onOpenFolder}
            title={`Open Folder (${formatShortcut(isMac, 'O')})`}
          >
            <FolderOpen size={14} />
            <span>Open Folder</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
