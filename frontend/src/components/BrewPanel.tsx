import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  RefreshCw,
  Download,
  ArrowUpCircle,
  Trash2,
  Terminal as TerminalIcon,
  ChevronDown,
  ChevronUp,
  Loader2,
} from 'lucide-react';
import * as WailsApp from '../../wailsjs/go/main/App';
import { brew } from '../../wailsjs/go/models';
import { EventsOn } from '../../wailsjs/runtime/runtime';

interface BrewPanelProps {
  status: brew.Status | null;
  installed: brew.BrewPackage[];
  loadingList: boolean;
  listError: string;
  onRefresh: () => Promise<void>;
  onOpenTerminal: () => void;
  onRunInTerminal: (cmd: string, title: string) => void;
}

type BrewTab = 'installed' | 'recommended' | 'search';
type KindFilter = 'all' | 'formula' | 'cask';

interface RecommendedTool {
  name: string;
  kind: 'formula' | 'cask';
  description: string;
}

const RECOMMENDED_TOOLS: RecommendedTool[] = [
  { name: 'ripgrep', kind: 'formula', description: 'Recursive regex search (rg)' },
  { name: 'fd', kind: 'formula', description: 'Fast alternative to find' },
  { name: 'fzf', kind: 'formula', description: 'Command-line fuzzy finder' },
  { name: 'jq', kind: 'formula', description: 'JSON processor & formatter' },
  { name: 'bat', kind: 'formula', description: 'cat with syntax highlighting' },
  { name: 'eza', kind: 'formula', description: 'Modern ls replacement' },
  { name: 'zoxide', kind: 'formula', description: 'Smarter cd command' },
  { name: 'tmux', kind: 'formula', description: 'Terminal multiplexer' },
  { name: 'neovim', kind: 'formula', description: 'Vim-based editor' },
  { name: 'git', kind: 'formula', description: 'Version control' },
  { name: 'gh', kind: 'formula', description: 'GitHub CLI' },
  { name: 'lazygit', kind: 'formula', description: 'Terminal UI for git' },
  { name: 'htop', kind: 'formula', description: 'Process viewer' },
  { name: 'node', kind: 'formula', description: 'Node.js runtime' },
  { name: 'go', kind: 'formula', description: 'Go toolchain' },
  { name: 'python@3.13', kind: 'formula', description: 'Python 3.13' },
  { name: 'uv', kind: 'formula', description: 'Fast Python package manager' },
  { name: 'docker', kind: 'formula', description: 'Docker CLI' },
];

const WINGET_TOOLS: RecommendedTool[] = [
  { name: 'BurntSushi.ripgrep.MSVC', kind: 'formula', description: 'Recursive regex search (rg)' },
  { name: 'sharkdp.fd', kind: 'formula', description: 'Fast alternative to find' },
  { name: 'junegunn.fzf', kind: 'formula', description: 'Command-line fuzzy finder' },
  { name: 'jqlang.jq', kind: 'formula', description: 'JSON processor & formatter' },
  { name: 'sharkdp.bat', kind: 'formula', description: 'cat with syntax highlighting' },
  { name: 'Neovim.Neovim', kind: 'formula', description: 'Vim-based editor' },
  { name: 'Git.Git', kind: 'formula', description: 'Version control' },
  { name: 'GitHub.cli', kind: 'formula', description: 'GitHub CLI' },
  { name: 'JesseDuffield.lazygit', kind: 'formula', description: 'Terminal UI for git' },
  { name: 'OpenJS.NodeJS.LTS', kind: 'formula', description: 'Node.js LTS' },
  { name: 'GoLang.Go', kind: 'formula', description: 'Go toolchain' },
  { name: 'Python.Python.3.13', kind: 'formula', description: 'Python 3.13' },
  { name: 'astral-sh.uv', kind: 'formula', description: 'Fast Python package manager' },
  { name: 'Docker.DockerDesktop', kind: 'formula', description: 'Docker Desktop' },
];

const APT_TOOLS: RecommendedTool[] = [
  { name: 'ripgrep', kind: 'formula', description: 'Recursive regex search (rg)' },
  { name: 'fd-find', kind: 'formula', description: 'Fast alternative to find' },
  { name: 'fzf', kind: 'formula', description: 'Command-line fuzzy finder' },
  { name: 'jq', kind: 'formula', description: 'JSON processor & formatter' },
  { name: 'bat', kind: 'formula', description: 'cat with syntax highlighting' },
  { name: 'tmux', kind: 'formula', description: 'Terminal multiplexer' },
  { name: 'neovim', kind: 'formula', description: 'Vim-based editor' },
  { name: 'git', kind: 'formula', description: 'Version control' },
  { name: 'gh', kind: 'formula', description: 'GitHub CLI' },
  { name: 'htop', kind: 'formula', description: 'Process viewer' },
  { name: 'build-essential', kind: 'formula', description: 'GCC/G++ & make' },
  { name: 'nodejs', kind: 'formula', description: 'Node.js runtime' },
  { name: 'golang-go', kind: 'formula', description: 'Go toolchain' },
  { name: 'python3', kind: 'formula', description: 'Python 3' },
  { name: 'docker.io', kind: 'formula', description: 'Docker Engine' },
];

export const BrewPanel: React.FC<BrewPanelProps> = ({
  status,
  installed,
  loadingList,
  listError,
  onRefresh,
  onOpenTerminal,
  onRunInTerminal,
}) => {
  const [activeTab, setActiveTab] = useState<BrewTab>('installed');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [localFilter, setLocalFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchResults, setSearchResults] = useState<brew.SearchResult | null>(null);

  const [activeJob, setActiveJob] = useState<{ action: string; name: string } | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [lastResult, setLastResult] = useState<{ ok: boolean; message: string } | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const offLog = EventsOn('brew:log', (line: string) => {
      setLogs((prev) => [...prev.slice(-400), String(line)]);
    });
    const offDone = EventsOn('brew:done', (payload: any) => {
      setActiveJob(null);
      if (payload?.ok) {
        setLastResult({ ok: true, message: `Done: ${payload.action} ${payload.name}` });
        onRefresh();
      } else {
        setLastResult({
          ok: false,
          message: payload?.error || `Failed: ${payload?.action} ${payload?.name}`,
        });
      }
    });
    return () => {
      offLog();
      offDone();
    };
  }, [onRefresh]);

  useEffect(() => {
    if (consoleOpen && logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, consoleOpen]);

  const installedMap = useMemo(() => {
    const map = new Map<string, brew.BrewPackage>();
    for (const pkg of installed) {
      map.set(`${pkg.kind}:${pkg.name}`, pkg);
      if (!map.has(pkg.name)) map.set(pkg.name, pkg);
    }
    return map;
  }, [installed]);

  const filteredInstalled = useMemo(() => {
    const q = localFilter.trim().toLowerCase();
    return installed.filter((pkg) => {
      if (kindFilter !== 'all' && pkg.kind !== kindFilter) return false;
      if (q && !pkg.name.toLowerCase().includes(q) && !pkg.version.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [installed, kindFilter, localFilter]);

  const isWinget = status?.manager === 'winget';
  const isApt = status?.manager === 'apt';
  const recommendedList = isWinget ? WINGET_TOOLS : isApt ? APT_TOOLS : RECOMMENDED_TOOLS;
  const managerName = isWinget ? 'Winget' : isApt ? 'Ubuntu Apt' : 'Homebrew';

  const buildTerminalCmd = (action: 'install' | 'upgrade' | 'uninstall', name: string, kind: string) => {
    if (isWinget) return `winget ${action} --id ${name} --exact`;
    if (isApt) {
      const act = action === 'uninstall' ? 'remove' : 'install';
      return `sudo apt-get update && sudo apt-get ${act} -y ${name}`;
    }
    return `brew ${action} ${kind === 'cask' ? '--cask ' : ''}${name}`;
  };

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setActiveTab('search');
    setSearching(true);
    setSearchError('');
    try {
      const res = await WailsApp.BrewSearch(q);
      setSearchResults(res);
    } catch (err: any) {
      setSearchError(String(err?.message || err));
      setSearchResults(null);
    } finally {
      setSearching(false);
    }
  };

  const runAction = async (
    action: 'install' | 'upgrade' | 'uninstall',
    name: string,
    kind: string
  ) => {
    if (activeJob) return;
    setConsoleOpen(true);
    setLastResult(null);
    setActiveJob({ action, name });
    try {
      if (action === 'install') await WailsApp.BrewInstall(name, kind);
      else if (action === 'upgrade') await WailsApp.BrewUpgrade(name, kind);
      else await WailsApp.BrewUninstall(name, kind);
    } catch (err: any) {
      setActiveJob(null);
      setLastResult({ ok: false, message: String(err?.message || err) });
    }
  };

  const searchItems = useMemo(() => {
    if (!searchResults) return [];
    return [...(searchResults.formulae || []), ...(searchResults.casks || [])];
  }, [searchResults]);

  return (
    <section className="tool-view">
      <div className="tool-bar">
        <div className="tool-bar-left">
          <span className="tool-heading">{managerName}</span>
          <span className={`tool-state ${status?.available ? 'ok' : 'err'}`}>
            {status?.available ? status.version || 'ready' : 'not found'}
          </span>
        </div>

        <div className="tool-bar-right">
          <form className="tool-search-inline" onSubmit={handleSearch}>
            <input
              type="text"
              className="term-input"
              placeholder={`Search ${managerName.toLowerCase()}...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button
              type="submit"
              className="term-btn primary"
              disabled={searching || !searchQuery.trim()}
            >
              <Search size={12} />
              <span>{searching ? 'Searching' : 'Search'}</span>
            </button>
          </form>

          <button className="term-btn" onClick={() => onRefresh()} disabled={loadingList}>
            <RefreshCw size={12} className={loadingList ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
          <button className="term-btn" onClick={onOpenTerminal}>
            <TerminalIcon size={12} />
            <span>Terminal</span>
          </button>
        </div>
      </div>

      {listError && <div className="term-notice error">{listError}</div>}
      {searchError && <div className="term-notice error">{searchError}</div>}

      <div className="tool-subbar">
        <div className="term-tabs">
          <button
            className={`term-tab ${activeTab === 'installed' ? 'active' : ''}`}
            onClick={() => setActiveTab('installed')}
          >
            Installed ({installed.length})
          </button>
          <button
            className={`term-tab ${activeTab === 'recommended' ? 'active' : ''}`}
            onClick={() => setActiveTab('recommended')}
          >
            Quick install
          </button>
          <button
            className={`term-tab ${activeTab === 'search' ? 'active' : ''}`}
            onClick={() => setActiveTab('search')}
          >
            Search{searchItems.length > 0 ? ` (${searchItems.length})` : ''}
          </button>
        </div>

        {activeTab === 'installed' && (
          <div className="tool-subbar-right">
            {!isWinget && !isApt && (
              <div className="term-tabs">
                <button
                  className={`term-tab ${kindFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setKindFilter('all')}
                >
                  All
                </button>
                <button
                  className={`term-tab ${kindFilter === 'formula' ? 'active' : ''}`}
                  onClick={() => setKindFilter('formula')}
                >
                  Formula
                </button>
                <button
                  className={`term-tab ${kindFilter === 'cask' ? 'active' : ''}`}
                  onClick={() => setKindFilter('cask')}
                >
                  Cask
                </button>
              </div>
            )}
            <input
              type="text"
              className="term-input"
              placeholder="Filter installed..."
              value={localFilter}
              onChange={(e) => setLocalFilter(e.target.value)}
            />
          </div>
        )}
      </div>

      <div className="tool-table-wrap">
        {activeTab === 'installed' && (
          <table className="term-table">
            <thead>
              <tr>
                <th>Package</th>
                <th>Type</th>
                <th>Version</th>
                <th className="col-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredInstalled.map((pkg) => {
                const isBusy = activeJob?.name === pkg.name;
                return (
                  <tr key={`${pkg.kind}-${pkg.name}`}>
                    <td className="mono-strong">{pkg.name}</td>
                    <td className="mono-dim">{pkg.kind}</td>
                    <td className="mono-dim">{pkg.version || '-'}</td>
                    <td className="col-actions">
                      <div className="row-actions">
                        <button
                          className="term-btn xs"
                          disabled={!!activeJob}
                          onClick={() => runAction('upgrade', pkg.name, pkg.kind)}
                        >
                          {isBusy && activeJob?.action === 'upgrade' ? (
                            <Loader2 size={11} className="spin" />
                          ) : (
                            <ArrowUpCircle size={11} />
                          )}
                          <span>Upgrade</span>
                        </button>
                        <button
                          className="term-btn xs danger"
                          disabled={!!activeJob}
                          onClick={() => runAction('uninstall', pkg.name, pkg.kind)}
                        >
                          <Trash2 size={11} />
                          <span>Remove</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {activeTab === 'recommended' && (
          <table className="term-table">
            <thead>
              <tr>
                <th>Tool</th>
                <th>Description</th>
                <th>Status</th>
                <th className="col-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {recommendedList.map((tool) => {
                const actionKind = isWinget ? 'winget' : isApt ? 'apt' : tool.kind;
                const existing =
                  installedMap.get(`${actionKind}:${tool.name}`) ||
                  installedMap.get(tool.name);
                const isBusy = activeJob?.name === tool.name;
                return (
                  <tr key={tool.name}>
                    <td className="mono-strong">{tool.name}</td>
                    <td className="mono-dim">{tool.description}</td>
                    <td>
                      {existing ? (
                        <span className="text-ok">
                          installed {existing.version ? `(${existing.version})` : ''}
                        </span>
                      ) : (
                        <span className="mono-dim">not installed</span>
                      )}
                    </td>
                    <td className="col-actions">
                      <div className="row-actions">
                        {existing ? (
                          <button
                            className="term-btn xs"
                            disabled={!!activeJob}
                            onClick={() => runAction('upgrade', tool.name, actionKind)}
                          >
                            <ArrowUpCircle size={11} />
                            <span>Upgrade</span>
                          </button>
                        ) : (
                          <>
                            <button
                              className="term-btn xs primary"
                              disabled={!!activeJob}
                              onClick={() => runAction('install', tool.name, actionKind)}
                            >
                              {isBusy ? (
                                <Loader2 size={11} className="spin" />
                              ) : (
                                <Download size={11} />
                              )}
                              <span>Install</span>
                            </button>
                            <button
                              className="term-btn xs"
                              onClick={() =>
                                onRunInTerminal(
                                  buildTerminalCmd('install', tool.name, actionKind),
                                  `install:${tool.name}`
                                )
                              }
                              title="Run in terminal"
                            >
                              <TerminalIcon size={11} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {activeTab === 'search' && (
          searchItems.length === 0 ? (
            <div className="term-empty">
              <p className="term-empty-title">
                {searching ? `Searching "${searchQuery}"...` : 'No search results'}
              </p>
              <p className="term-empty-hint">
                Enter a package name in the search box above and press Enter.
              </p>
            </div>
          ) : (
            <table className="term-table">
              <thead>
                <tr>
                  <th>Package</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th className="col-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {searchItems.map((pkg) => {
                  const pkgKind = pkg.kind || (isWinget ? 'winget' : isApt ? 'apt' : 'formula');
                  const existing =
                    installedMap.get(`${pkgKind}:${pkg.name}`) ||
                    installedMap.get(pkg.name);
                  const isBusy = activeJob?.name === pkg.name;
                  return (
                    <tr key={`${pkgKind}-${pkg.name}`}>
                      <td className="mono-strong">{pkg.name}</td>
                      <td className="mono-dim">{pkgKind}</td>
                      <td>
                        {existing ? (
                          <span className="text-ok">installed</span>
                        ) : (
                          <span className="mono-dim">{pkg.version || 'available'}</span>
                        )}
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          {existing ? (
                            <button
                              className="term-btn xs"
                              disabled={!!activeJob}
                              onClick={() => runAction('upgrade', pkg.name, pkgKind)}
                            >
                              <ArrowUpCircle size={11} />
                              <span>Upgrade</span>
                            </button>
                          ) : (
                            <button
                              className="term-btn xs primary"
                              disabled={!!activeJob}
                              onClick={() => runAction('install', pkg.name, pkgKind)}
                            >
                              {isBusy ? (
                                <Loader2 size={11} className="spin" />
                              ) : (
                                <Download size={11} />
                              )}
                              <span>Install</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        )}
      </div>

      {(logs.length > 0 || activeJob || lastResult) && (
        <div className="term-console">
          <div
            className="term-console-head"
            onClick={() => setConsoleOpen((o) => !o)}
          >
            <span className="mono-dim">
              {activeJob
                ? `Running ${activeJob.action} ${activeJob.name}...`
                : lastResult?.message || `Output (${logs.length} lines)`}
            </span>
            <div className="row-actions" onClick={(e) => e.stopPropagation()}>
              <button
                className="term-btn xs"
                onClick={() => {
                  setLogs([]);
                  setLastResult(null);
                }}
              >
                Clear
              </button>
              <button
                className="term-btn xs"
                onClick={() => setConsoleOpen((o) => !o)}
              >
                {consoleOpen ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
              </button>
            </div>
          </div>
          {consoleOpen && (
            <div className="term-console-body">
              {logs.map((line, idx) => (
                <div key={idx} className="term-console-line">
                  {line}
                </div>
              ))}
              <div ref={logEndRef} />
            </div>
          )}
        </div>
      )}
    </section>
  );
};
