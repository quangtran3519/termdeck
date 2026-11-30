import React, { useState } from 'react';
import { Plus, X, FolderOpen, Square, Columns2, Rows2, Grid2x2 } from 'lucide-react';

export type LayoutMode = 'single' | 'split-h' | 'split-v' | 'grid';

interface TabInfo {
  id: string;
  title: string;
  shell: string;
  cwd: string;
}

interface TabBarProps {
  tabs: TabInfo[];
  activeTabId: string;
  layout: LayoutMode;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNew: (cwd?: string) => void;
  onOpenFolder: () => void;
  onRename: (id: string, title: string) => void;
  onChangeLayout: (mode: LayoutMode) => void;
}

export const TabBar: React.FC<TabBarProps> = ({
  tabs,
  activeTabId,
  layout,
  onSelect,
  onClose,
  onNew,
  onOpenFolder,
  onRename,
  onChangeLayout,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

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

  return (
    <div className="tabbar" style={{ '--wails-draggable': 'drag' } as any}>
      {/* macOS traffic light spacer */}
      <div className="tabbar-spacer" />

      {/* Tabs */}
      <div className="tabbar-tabs">
        {tabs.map((tab, idx) => (
          <div
            key={tab.id}
            className={`tab ${tab.id === activeTabId ? 'active' : ''}`}
            onClick={() => onSelect(tab.id)}
            onDoubleClick={() => handleDoubleClick(tab)}
            style={{ '--wails-draggable': 'no-drag' } as any}
          >
            <span className="tab-index">{idx + 1}</span>
            {editingId === tab.id ? (
              <input
                className="tab-rename-input"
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
              <span className="tab-title" title={tab.cwd}>
                {getDisplayTitle(tab)}
              </span>
            )}
            <button
              className="tab-close"
              onClick={(e) => {
                e.stopPropagation();
                onClose(tab.id);
              }}
              title="Close Tab (⌘W)"
            >
              <X size={12} />
            </button>
          </div>
        ))}
      </div>

      {/* Action Buttons & Layout Switcher */}
      <div className="tabbar-actions">
        {/* Layout Modes */}
        <div className="layout-picker" style={{ '--wails-draggable': 'no-drag' } as any}>
          <button
            className={`tab-action-btn ${layout === 'single' ? 'active' : ''}`}
            onClick={() => onChangeLayout('single')}
            title="Single Window"
          >
            <Square size={12} />
          </button>
          <button
            className={`tab-action-btn ${layout === 'split-h' ? 'active' : ''}`}
            onClick={() => onChangeLayout('split-h')}
            title="Split Side-by-Side (⌘D)"
          >
            <Columns2 size={12} />
          </button>
          <button
            className={`tab-action-btn ${layout === 'split-v' ? 'active' : ''}`}
            onClick={() => onChangeLayout('split-v')}
            title="Split Top/Bottom (⌘⇧D)"
          >
            <Rows2 size={12} />
          </button>
          <button
            className={`tab-action-btn ${layout === 'grid' ? 'active' : ''}`}
            onClick={() => onChangeLayout('grid')}
            title="4-Way Grid"
          >
            <Grid2x2 size={12} />
          </button>
        </div>

        <div className="tabbar-divider" />

        <button
          className="tab-action-btn"
          onClick={onOpenFolder}
          title="Open Folder in Terminal (⌘O)"
          style={{ '--wails-draggable': 'no-drag' } as any}
        >
          <FolderOpen size={13} />
        </button>

        <button
          className="tab-action-btn"
          onClick={() => onNew()}
          title="New Tab (⌘T)"
          style={{ '--wails-draggable': 'no-drag' } as any}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
};
