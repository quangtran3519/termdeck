export type LayoutMode = 'single' | 'split-h' | 'split-v' | 'grid';
export type ViewMode = 'terminal' | 'docker' | 'brew' | 'ai';
export type SessionKind = 'shell' | 'claude' | 'antigravity';

export interface TabInfo {
  id: string;
  kind: SessionKind;
  title: string;
  shell: string;
  cwd: string;
  command?: string;
  status?: string;
}

export interface AttentionNotification {
  id: string;
  sessionId: string;
  sessionTitle: string;
  kind: SessionKind;
  reason: string;
  title: string;
  message: string;
  timestamp: number;
  unread: boolean;
}
