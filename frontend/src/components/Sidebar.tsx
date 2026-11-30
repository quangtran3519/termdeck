import React, { useState, useEffect } from 'react';
import {
  Plus,
  X,
  FolderOpen,
  Terminal as TerminalIcon,
  Key,
  Shield,
  Package,
  ChevronRight,
} from 'lucide-react';
import * as WailsApp from '../../wailsjs/go/main/App';
import { TabInfo, ViewMode } from '../types';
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
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNew: (cwd?: string) => void;
  onOpenFolder: () => void;
  onRename: (id: string, title: string) => void;
  onOpenBrew: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  tabs,
  activeTabId,
  visible,
  viewMode,
  brewCount,
  brewAvailable,
  brewManager = 'brew',
  isMac,
  onSelect,
  onClose,
  onNew,
  onOpenFolder,
  onRename,
  onOpenBrew,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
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

  if (!visible) {
    return null;
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-section-header">
        <span className="sidebar-title">Sessions ({tabs.length})</span>
        <button
          className="sidebar-mini-btn"
          onClick={() => onNew()}
          title="New Session (⌘T)"
        >
          <Plus size={13} />
        </button>
      </div>

      <div className="sidebar-list">
        {tabs.map((tab, idx) => {
          const isActive = tab.id === activeTabId && viewMode === 'terminal';
          return (
            <div
              key={tab.id}
              className={`sidebar-item ${isActive ? 'active' : ''}`}
              onClick={() => onSelect(tab.id)}
              onDoubleClick={() => handleDoubleClick(tab)}
            >
              <span className={`session-dot ${isActive ? 'active' : ''}`} />
              <TerminalIcon size={13} className="sidebar-item-icon" />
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
                    <span className="sidebar-item-title" title={tab.cwd}>
                      {getDisplayTitle(tab)}
                    </span>
                    <span className="sidebar-item-cwd" title={tab.cwd}>
                      {formatShortPath(tab.cwd)}
                    </span>
                  </>
                )}
              </div>
              {idx < 9 && (
                <span className="sidebar-shortcut">
                  {isMac ? `⌘${idx + 1}` : `Alt+${idx + 1}`}
                </span>
              )}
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
          );
        })}
      </div>

      <div className="sidebar-bottom">
        {/* Package manager quick card */}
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
              <span className="brew-card-title">
                {brewManager === 'winget' ? 'Winget' : 'Homebrew'}
              </span>
              <span className="brew-card-sub">
                {brewAvailable ? `${brewCount} packages` : 'Not detected'}
              </span>
            </div>
          </div>
          <ChevronRight size={14} className="brew-card-arrow" />
        </button>

        {/* Claude credentials card */}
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

        {/* Footer quick actions */}
        <div className="sidebar-footer">
          <button
            className="sidebar-action-btn"
            onClick={() => onNew()}
            title={`New Session (${formatShortcut(isMac, 'T')})`}
          >
            <Plus size={14} />
            <span>New Session</span>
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
