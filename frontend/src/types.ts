export type LayoutMode = 'single' | 'split-h' | 'split-v' | 'grid';
export type ViewMode = 'terminal' | 'brew';

export interface TabInfo {
  id: string;
  title: string;
  shell: string;
  cwd: string;
}
