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
