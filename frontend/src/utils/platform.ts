export function isMacOS(platform?: string): boolean {
  if (platform) {
    return platform === 'darwin';
  }
  if (typeof navigator !== 'undefined') {
    const p = (navigator.platform || navigator.userAgent || '').toLowerCase();
    return p.includes('mac');
  }
  return false;
}

export function formatShortPath(cwd?: string): string {
  if (!cwd) return '~';
  const macMatch = cwd.match(/^\/Users\/[^/]+(.*)$/);
  if (macMatch) return '~' + (macMatch[1] || '');
  const linuxMatch = cwd.match(/^\/home\/[^/]+(.*)$/);
  if (linuxMatch) return '~' + (linuxMatch[1] || '');
  const winMatch = cwd.match(/^[A-Za-z]:\\Users\\[^\\]+(.*)$/);
  if (winMatch) return '~' + (winMatch[1] || '');
  return cwd;
}

export function formatShortcut(
  isMac: boolean,
  key: string,
  nonMacPrefix = 'Ctrl+Shift+'
): string {
  return isMac ? `⌘${key}` : `${nonMacPrefix}${key}`;
}
