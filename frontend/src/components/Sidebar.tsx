import React, { useState } from 'react';
import {
  Plus,
  X,
  FolderOpen,
  Copy,
  RefreshCw,
} from 'lucide-react';
import { aiquota, docker } from '../../wailsjs/go/models';
import { SessionKind, TabInfo, ViewMode } from '../types';
import { formatShortPath, formatShortcut } from '../utils/platform';

interface SidebarProps {
  tabs: TabInfo[];
  activeTabId: string;
  visible: boolean;
  viewMode: ViewMode;
  dockerStatus: docker.EngineStatus | null;
  dockerLoading: boolean;
  aiQuotas: aiquota.ProviderQuota[];
  aiLoading: boolean;
  attentionSessionIds: string[];
  isMac: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNewSession: (kind: SessionKind, cwd?: string) => void;
  onDuplicateSession: (tab: TabInfo) => void;
  onOpenFolder: () => void;
  onRename: (id: string, title: string) => void;
  onOpenView: (view: ViewMode) => void;
  onRefreshDocker: () => void;
  onRefreshAI: () => void;
  onRunInTerminal: (cmd: string, title: string) => void;
}

const getDisplayTitle = (tab: TabInfo) => {
  if (tab.title && tab.title !== 'Terminal') return tab.title;
  if (tab.cwd) {
    const parts = tab.cwd.split(/[\\/]/).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return tab.shell ? tab.shell.split(/[\\/]/).pop() || 'shell' : 'shell';
};

export const Sidebar: React.FC<SidebarProps> = ({
  tabs,
  activeTabId,
  visible,
  viewMode,
  dockerStatus,
  dockerLoading,
  aiQuotas,
  aiLoading,
  attentionSessionIds,
  isMac,
  onSelect,
  onClose,
  onNewSession,
  onDuplicateSession,
  onOpenFolder,
  onRename,
  onOpenView,
  onRefreshDocker,
  onRefreshAI,
  onRunInTerminal,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  if (!visible) return null;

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

  const previewContainers = (dockerStatus?.containers || []).slice(0, 5);

  return (
    <aside className="rail">
      {/* Sessions */}
      <div className="rail-section rail-sessions">
        <div className="rail-head">
          <span className="rail-label">Sessions</span>
          <div className="rail-head-actions">
            <button
              className="rail-mini"
              onClick={onOpenFolder}
              title={`Open folder (${formatShortcut(isMac, 'O')})`}
            >
              <FolderOpen size={12} />
            </button>
            <button
              className="rail-mini"
              onClick={() => onNewSession('shell')}
              title={`New shell (${formatShortcut(isMac, 'T')})`}
            >
              <Plus size={12} />
            </button>
          </div>
        </div>

        <div className="rail-quick-row">
          <button className="rail-cmd" onClick={() => onNewSession('shell')}>
            + shell
          </button>
          <button className="rail-cmd" onClick={() => onNewSession('claude')}>
            + claude
          </button>
          <button className="rail-cmd" onClick={() => onNewSession('antigravity')}>
            + agy
          </button>
        </div>

        <div className="rail-list">
          {tabs.map((tab) => {
            const isActive = viewMode === 'terminal' && tab.id === activeTabId;
            const needsAttention = attentionSessionIds.includes(tab.id);
            return (
              <div
                key={tab.id}
                className={`rail-row ${isActive ? 'active' : ''} ${
                  needsAttention ? 'attention' : ''
                }`}
                onClick={() => onSelect(tab.id)}
                onDoubleClick={() => handleDoubleClick(tab)}
              >
                <span
                  className={
                    needsAttention
                      ? 'strip-tab-dot attention-dot'
                      : `strip-tab-dot kind-${tab.kind}`
                  }
                />
                <div className="rail-row-body">
                  {editingId === tab.id ? (
                    <input
                      className="rail-rename"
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
                      <span className="rail-row-title">{getDisplayTitle(tab)}</span>
                      <span className="rail-row-sub" title={tab.cwd}>
                        {formatShortPath(tab.cwd)}
                      </span>
                    </>
                  )}
                </div>
                <div className="rail-row-actions">
                  <button
                    className="rail-mini"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicateSession(tab);
                    }}
                    title="Duplicate"
                  >
                    <Copy size={11} />
                  </button>
                  <button
                    className="rail-mini"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClose(tab.id);
                    }}
                    title="Close"
                  >
                    <X size={11} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Docker Engine */}
      <div className="rail-section">
        <div className="rail-head">
          <button
            className="rail-label-btn"
            onClick={() => onOpenView('docker')}
          >
            Docker
            <span className="rail-count">
              {dockerStatus?.running
                ? `${dockerStatus.runningCount}/${dockerStatus.totalCount}`
                : 'off'}
            </span>
          </button>
          <button
            className="rail-mini"
            onClick={onRefreshDocker}
            title="Refresh Docker containers"
          >
            <RefreshCw size={11} className={dockerLoading ? 'spin' : ''} />
          </button>
        </div>

        <div className="rail-compact-list">
          {!dockerStatus?.running ? (
            <button
              className="rail-empty-link"
              onClick={() => onOpenView('docker')}
            >
              {dockerStatus?.available ? 'Daemon stopped' : 'Docker not installed'}
            </button>
          ) : previewContainers.length === 0 ? (
            <button
              className="rail-empty-link"
              onClick={() => onOpenView('docker')}
            >
              No containers
            </button>
          ) : (
            previewContainers.map((c) => {
              const isRunning = c.state === 'running';
              return (
                <div
                  key={c.id}
                  className="rail-subrow"
                  onClick={() =>
                    isRunning
                      ? onRunInTerminal(
                          `docker exec -it ${c.id} /bin/sh`,
                          `docker:${c.name}`
                        )
                      : onOpenView('docker')
                  }
                  title={
                    isRunning
                      ? `Attach shell to ${c.name} (${c.image})`
                      : `${c.name}: ${c.status}`
                  }
                >
                  <span className={`state-dot ${isRunning ? 'ok' : 'idle'}`} />
                  <span className="rail-subrow-name">{c.name}</span>
                  <span className="rail-subrow-meta">
                    {isRunning ? 'up' : 'stop'}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Multi-AI Quota */}
      <div className="rail-section">
        <div className="rail-head">
          <button className="rail-label-btn" onClick={() => onOpenView('ai')}>
            AI quota
          </button>
          <button
            className="rail-mini"
            onClick={onRefreshAI}
            title="Refresh AI quotas"
          >
            <RefreshCw size={11} className={aiLoading ? 'spin' : ''} />
          </button>
        </div>

        <div className="rail-quota-list">
          {aiQuotas.map((q) => (
            <button
              key={q.id}
              className="rail-quota-item"
              onClick={() => onOpenView('ai')}
              title={`${q.name}: ${q.plan} — ${q.quotaLabel}`}
            >
              <div className="rail-quota-top">
                <span className="rail-quota-name">
                  <span
                    className={`state-dot ${
                      q.status === 'active'
                        ? 'ok'
                        : q.status === 'expired'
                        ? 'warn'
                        : 'idle'
                    }`}
                  />
                  {q.name}
                </span>
                <span className="rail-quota-plan">{q.plan}</span>
              </div>
              <div className="rail-quota-sub">{q.quotaLabel}</div>
              {q.usedPercent >= 0 && (
                <div className="quota-track thin">
                  <div
                    className={`quota-fill ${
                      q.usedPercent >= 85
                        ? 'err'
                        : q.usedPercent >= 65
                        ? 'warn'
                        : 'ok'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(4, q.usedPercent))}%` }}
                  />
                </div>
              )}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
};
