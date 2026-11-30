import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Package,
  Search,
  RefreshCw,
  Download,
  ArrowUpCircle,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Terminal as TerminalIcon,
  ChevronDown,
  ChevronUp,
  Loader2,
  Sparkles,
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
  category: string;
  description: string;
}

const RECOMMENDED_TOOLS: RecommendedTool[] = [
  { name: 'ripgrep', kind: 'formula', category: 'CLI', description: 'Ultra-fast recursive regex search (rg)' },
  { name: 'fd', kind: 'formula', category: 'CLI', description: 'Simple, fast alternative to find' },
  { name: 'fzf', kind: 'formula', category: 'CLI', description: 'Interactive command-line fuzzy finder' },
  { name: 'jq', kind: 'formula', category: 'CLI', description: 'Lightweight JSON processor & formatter' },
  { name: 'bat', kind: 'formula', category: 'CLI', description: 'cat clone with syntax highlighting' },
  { name: 'eza', kind: 'formula', category: 'CLI', description: 'Modern replacement for ls' },
  { name: 'zoxide', kind: 'formula', category: 'CLI', description: 'Smarter cd command that learns habits' },
  { name: 'wget', kind: 'formula', category: 'CLI', description: 'Internet file retriever' },
  { name: 'htop', kind: 'formula', category: 'System', description: 'Interactive terminal process viewer' },
  { name: 'tmux', kind: 'formula', category: 'Workflow', description: 'Terminal multiplexer for persistent sessions' },
  { name: 'neovim', kind: 'formula', category: 'Editor', description: 'Extensible Vim-based code editor' },
  { name: 'git', kind: 'formula', category: 'Git', description: 'Distributed version control system' },
  { name: 'gh', kind: 'formula', category: 'Git', description: 'Official GitHub CLI tool' },
  { name: 'lazygit', kind: 'formula', category: 'Git', description: 'Simple terminal UI for git commands' },
  { name: 'node', kind: 'formula', category: 'Runtime', description: 'JavaScript runtime built on V8' },
  { name: 'go', kind: 'formula', category: 'Runtime', description: 'Go programming language & toolchain' },
  { name: 'python@3.13', kind: 'formula', category: 'Runtime', description: 'Python 3.13 interpreter & stdlib' },
  { name: 'uv', kind: 'formula', category: 'Runtime', description: 'Fast Python package & project manager' },
  { name: 'docker', kind: 'formula', category: 'Containers', description: 'Docker CLI client for containers' },
];

const WINGET_RECOMMENDED_TOOLS: RecommendedTool[] = [
  { name: 'BurntSushi.ripgrep.MSVC', kind: 'formula', category: 'CLI', description: 'Ultra-fast recursive regex search (rg)' },
  { name: 'sharkdp.fd', kind: 'formula', category: 'CLI', description: 'Simple, fast alternative to find' },
  { name: 'junegunn.fzf', kind: 'formula', category: 'CLI', description: 'Interactive command-line fuzzy finder' },
  { name: 'jqlang.jq', kind: 'formula', category: 'CLI', description: 'Lightweight JSON processor & formatter' },
  { name: 'sharkdp.bat', kind: 'formula', category: 'CLI', description: 'cat clone with syntax highlighting' },
  { name: 'ajeetdsouza.zoxide', kind: 'formula', category: 'CLI', description: 'Smarter cd command that learns habits' },
  { name: 'Neovim.Neovim', kind: 'formula', category: 'Editor', description: 'Extensible Vim-based code editor' },
  { name: 'Git.Git', kind: 'formula', category: 'Git', description: 'Distributed version control system' },
  { name: 'GitHub.cli', kind: 'formula', category: 'Git', description: 'Official GitHub CLI tool' },
  { name: 'JesseDuffield.lazygit', kind: 'formula', category: 'Git', description: 'Simple terminal UI for git commands' },
  { name: 'OpenJS.NodeJS.LTS', kind: 'formula', category: 'Runtime', description: 'JavaScript runtime built on V8' },
  { name: 'GoLang.Go', kind: 'formula', category: 'Runtime', description: 'Go programming language & toolchain' },
  { name: 'Python.Python.3.13', kind: 'formula', category: 'Runtime', description: 'Python 3.13 interpreter & stdlib' },
  { name: 'astral-sh.uv', kind: 'formula', category: 'Runtime', description: 'Fast Python package & project manager' },
  { name: 'Docker.DockerDesktop', kind: 'formula', category: 'Containers', description: 'Docker Desktop for Windows' },
];

const APT_RECOMMENDED_TOOLS: RecommendedTool[] = [
  { name: 'ripgrep', kind: 'formula', category: 'CLI', description: 'Ultra-fast recursive regex search (rg)' },
  { name: 'fd-find', kind: 'formula', category: 'CLI', description: 'Simple, fast alternative to find' },
  { name: 'fzf', kind: 'formula', category: 'CLI', description: 'Interactive command-line fuzzy finder' },
  { name: 'jq', kind: 'formula', category: 'CLI', description: 'Lightweight JSON processor & formatter' },
  { name: 'bat', kind: 'formula', category: 'CLI', description: 'cat clone with syntax highlighting' },
  { name: 'tmux', kind: 'formula', category: 'Workflow', description: 'Terminal multiplexer for persistent sessions' },
  { name: 'neovim', kind: 'formula', category: 'Editor', description: 'Extensible Vim-based code editor' },
  { name: 'git', kind: 'formula', category: 'Git', description: 'Distributed version control system' },
  { name: 'gh', kind: 'formula', category: 'Git', description: 'Official GitHub CLI tool' },
  { name: 'htop', kind: 'formula', category: 'System', description: 'Interactive terminal process viewer' },
  { name: 'curl', kind: 'formula', category: 'CLI', description: 'Command-line data transfer tool' },
  { name: 'wget', kind: 'formula', category: 'CLI', description: 'Internet file retriever' },
  { name: 'build-essential', kind: 'formula', category: 'Build', description: 'GCC/G++ compiler & make toolchain' },
  { name: 'nodejs', kind: 'formula', category: 'Runtime', description: 'Node.js JavaScript runtime' },
  { name: 'golang-go', kind: 'formula', category: 'Runtime', description: 'Go programming language compiler' },
  { name: 'python3', kind: 'formula', category: 'Runtime', description: 'Python 3 interpreter' },
  { name: 'docker.io', kind: 'formula', category: 'Containers', description: 'Docker container runtime' },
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
        setLastResult({
          ok: true,
          message: `Completed ${payload.action} ${payload.name}`,
        });
        onRefresh();
      } else {
        setLastResult({
          ok: false,
          message: payload?.error || `Failed ${payload?.action} ${payload?.name}`,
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
      // Also store by plain name for quick lookup when versioned formula matches
      if (!map.has(pkg.name)) {
        map.set(pkg.name, pkg);
      }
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

  const formulaCount = useMemo(
    () => installed.filter((p) => p.kind === 'formula').length,
    [installed]
  );
  const caskCount = useMemo(
    () => installed.filter((p) => p.kind === 'cask').length,
    [installed]
  );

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

  const runPackageAction = async (
    action: 'install' | 'upgrade' | 'uninstall',
    name: string,
    kind: string
  ) => {
    if (activeJob) return;
    setConsoleOpen(true);
    setLastResult(null);
    setActiveJob({ action, name });
    try {
      if (action === 'install') {
        await WailsApp.BrewInstall(name, kind);
      } else if (action === 'upgrade') {
        await WailsApp.BrewUpgrade(name, kind);
      } else {
        await WailsApp.BrewUninstall(name, kind);
      }
    } catch (err: any) {
      // Event listener already captures brew:done error, keep fallback clean
      setActiveJob(null);
      setLastResult({ ok: false, message: String(err?.message || err) });
    }
  };

  const isWinget = status?.manager === 'winget';
  const isApt = status?.manager === 'apt';
  const recommendedList = isWinget
    ? WINGET_RECOMMENDED_TOOLS
    : isApt
    ? APT_RECOMMENDED_TOOLS
    : RECOMMENDED_TOOLS;
  const managerTitle = isWinget
    ? 'Winget Package Manager'
    : isApt
    ? 'Ubuntu Apt Package Manager'
    : 'Homebrew Package Manager';

  const buildTerminalCommand = (action: 'install' | 'upgrade' | 'uninstall', name: string, kind: string) => {
    if (isWinget) {
      return `winget ${action} --id ${name} --exact`;
    }
    if (isApt) {
      const aptAct = action === 'uninstall' ? 'remove' : action === 'upgrade' ? 'install' : 'install';
      return `sudo apt-get update && sudo apt-get ${aptAct} -y ${name}`;
    }
    const flag = kind === 'cask' ? '--cask ' : '';
    return `brew ${action} ${flag}${name}`;
  };

  return (
    <div className="brew-panel">
      {/* Header */}
      <div className="brew-header">
        <div className="brew-header-top">
          <div className="brew-title-wrap">
            <div className="brew-title-icon">
              <Package size={18} />
            </div>
            <div>
              <h1 className="brew-title">{managerTitle}</h1>
              <p className="brew-subtitle">
                {status?.available
                  ? `${status.version || (isWinget ? 'winget' : isApt ? 'apt-get' : 'Homebrew')} · ${status.path}`
                  : status?.error || 'Package manager not found'}
              </p>
            </div>
          </div>

          <div className="brew-header-actions">
            <button
              className="brew-btn secondary"
              onClick={onOpenTerminal}
              title="Back to Terminal"
            >
              <TerminalIcon size={13} />
              <span>Terminal</span>
            </button>
            <button
              className="brew-btn secondary"
              onClick={() => onRefresh()}
              disabled={loadingList}
              title="Refresh brew list"
            >
              <RefreshCw size={13} className={loadingList ? 'spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Search & Tabs Row */}
        <div className="brew-controls-row">
          <div className="brew-subtabs">
            <button
              className={`brew-subtab ${activeTab === 'installed' ? 'active' : ''}`}
              onClick={() => setActiveTab('installed')}
            >
              <span>Installed</span>
              <span className="brew-badge">{installed.length}</span>
            </button>
            <button
              className={`brew-subtab ${activeTab === 'recommended' ? 'active' : ''}`}
              onClick={() => setActiveTab('recommended')}
            >
              <Sparkles size={12} />
              <span>Quick Install</span>
            </button>
            <button
              className={`brew-subtab ${activeTab === 'search' ? 'active' : ''}`}
              onClick={() => setActiveTab('search')}
            >
              <Search size={12} />
              <span>Search</span>
            </button>
          </div>

          <form className="brew-search-form" onSubmit={handleSearch}>
            <Search size={13} className="brew-search-icon" />
            <input
              type="text"
              className="brew-search-input"
              placeholder="Search Homebrew to install (e.g. ripgrep, docker, raycast)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button
              type="submit"
              className="brew-btn primary"
              disabled={searching || !searchQuery.trim()}
            >
              {searching ? 'Searching...' : 'Search'}
            </button>
          </form>
        </div>
      </div>

      {/* Main Content */}
      <div className="brew-content">
        {!status?.available && status !== null && (
          <div className="brew-alert error">
            <AlertCircle size={15} />
            <div>
              {isWinget ? (
                <>
                  <strong>Winget is not detected.</strong> Install <em>App Installer</em> from Microsoft Store to enable `winget`.
                </>
              ) : (
                <>
                  <strong>Homebrew is not detected.</strong> Install Homebrew / Linuxbrew in a terminal first:
                  <code> /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"</code>
                </>
              )}
            </div>
          </div>
        )}

        {listError && (
          <div className="brew-alert error">
            <AlertCircle size={15} />
            <span>{listError}</span>
          </div>
        )}

        {activeTab === 'installed' && (
          <>
            <div className="brew-filter-bar">
              <div className="brew-kind-pills">
                <button
                  className={`kind-pill ${kindFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setKindFilter('all')}
                >
                  All ({installed.length})
                </button>
                {!isWinget && !isApt && (
                  <>
                    <button
                      className={`kind-pill ${kindFilter === 'formula' ? 'active' : ''}`}
                      onClick={() => setKindFilter('formula')}
                    >
                      Formulae ({formulaCount})
                    </button>
                    <button
                      className={`kind-pill ${kindFilter === 'cask' ? 'active' : ''}`}
                      onClick={() => setKindFilter('cask')}
                    >
                      Casks ({caskCount})
                    </button>
                  </>
                )}
              </div>

              <input
                type="text"
                className="brew-filter-input"
                placeholder="Filter installed packages..."
                value={localFilter}
                onChange={(e) => setLocalFilter(e.target.value)}
              />
            </div>

            {loadingList && installed.length === 0 ? (
              <div className="brew-empty">
                <Loader2 size={18} className="spin" />
                <span>Loading installed packages via brew list...</span>
              </div>
            ) : filteredInstalled.length === 0 ? (
              <div className="brew-empty">
                <Package size={20} />
                <span>No matching installed packages found.</span>
              </div>
            ) : (
              <div className="brew-grid">
                {filteredInstalled.map((pkg) => {
                  const isBusy = activeJob?.name === pkg.name;
                  return (
                    <div key={`${pkg.kind}-${pkg.name}`} className="brew-pkg-card">
                      <div className="brew-pkg-top">
                        <div className="brew-pkg-name-wrap">
                          <span className="brew-pkg-name">{pkg.name}</span>
                          <span className={`brew-kind-tag ${pkg.kind}`}>{pkg.kind}</span>
                        </div>
                        <span className="brew-pkg-version" title={pkg.version}>
                          {pkg.version || 'installed'}
                        </span>
                      </div>
                      <div className="brew-pkg-actions">
                        <button
                          className="brew-card-btn"
                          disabled={!!activeJob}
                          onClick={() => runPackageAction('upgrade', pkg.name, pkg.kind)}
                          title={`brew upgrade ${pkg.name}`}
                        >
                          {isBusy && activeJob?.action === 'upgrade' ? (
                            <Loader2 size={12} className="spin" />
                          ) : (
                            <ArrowUpCircle size={12} />
                          )}
                          <span>Upgrade</span>
                        </button>
                        <button
                          className="brew-card-btn danger"
                          disabled={!!activeJob}
                          onClick={() => runPackageAction('uninstall', pkg.name, pkg.kind)}
                          title={`brew uninstall ${pkg.name}`}
                        >
                          {isBusy && activeJob?.action === 'uninstall' ? (
                            <Loader2 size={12} className="spin" />
                          ) : (
                            <Trash2 size={12} />
                          )}
                          <span>Uninstall</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {activeTab === 'recommended' && (
          <div className="brew-grid">
            {recommendedList.map((tool) => {
              const actionKind = isWinget ? 'winget' : isApt ? 'apt' : tool.kind;
              const existing =
                installedMap.get(`${actionKind}:${tool.name}`) ||
                installedMap.get(tool.name);
              const isBusy = activeJob?.name === tool.name;
              return (
                <div key={tool.name} className="brew-pkg-card recommended">
                  <div className="brew-pkg-top">
                    <div className="brew-pkg-name-wrap">
                      <span className="brew-pkg-name">{tool.name}</span>
                      <span className="brew-category-tag">{tool.category}</span>
                    </div>
                    {existing ? (
                      <span className="brew-installed-pill">
                        <CheckCircle2 size={11} />
                        <span>{existing.version || 'Installed'}</span>
                      </span>
                    ) : (
                      <span className="brew-kind-tag formula">{actionKind}</span>
                    )}
                  </div>
                  <p className="brew-pkg-desc">{tool.description}</p>
                  <div className="brew-pkg-actions">
                    {existing ? (
                      <button
                        className="brew-card-btn"
                        disabled={!!activeJob}
                        onClick={() => runPackageAction('upgrade', tool.name, actionKind)}
                      >
                        {isBusy ? (
                          <Loader2 size={12} className="spin" />
                        ) : (
                          <ArrowUpCircle size={12} />
                        )}
                        <span>Upgrade</span>
                      </button>
                    ) : (
                      <>
                        <button
                          className="brew-card-btn primary"
                          disabled={!!activeJob}
                          onClick={() => runPackageAction('install', tool.name, actionKind)}
                        >
                          {isBusy ? (
                            <Loader2 size={12} className="spin" />
                          ) : (
                            <Download size={12} />
                          )}
                          <span>Install</span>
                        </button>
                        <button
                          className="brew-card-btn"
                          onClick={() =>
                            onRunInTerminal(
                              buildTerminalCommand('install', tool.name, actionKind),
                              `Install ${tool.name}`
                            )
                          }
                          title="Run install in interactive TermDeck terminal"
                        >
                          <TerminalIcon size={12} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'search' && (
          <div>
            {searchError && (
              <div className="brew-alert error">
                <AlertCircle size={15} />
                <span>{searchError}</span>
              </div>
            )}

            {searching ? (
              <div className="brew-empty">
                <Loader2 size={18} className="spin" />
                <span>Searching Homebrew for "{searchQuery}"...</span>
              </div>
            ) : !searchResults ? (
              <div className="brew-empty">
                <Search size={20} />
                <span>Enter a tool name above to search Homebrew formulae & casks.</span>
              </div>
            ) : searchResults.formulae.length === 0 && searchResults.casks.length === 0 ? (
              <div className="brew-empty">
                <Package size={20} />
                <span>No formulae or casks matched "{searchQuery}".</span>
              </div>
            ) : (
              <div className="brew-search-sections">
                {searchResults.formulae.length > 0 && (
                  <div className="brew-section">
                    <h3 className="brew-section-title">
                      {isWinget || isApt ? 'Packages' : 'Formulae'} ({searchResults.formulae.length})
                    </h3>
                    <div className="brew-grid">
                      {searchResults.formulae.map((pkg) => {
                        const pkgKind = pkg.kind || (isWinget ? 'winget' : isApt ? 'apt' : 'formula');
                        const existing =
                          installedMap.get(`${pkgKind}:${pkg.name}`) ||
                          installedMap.get(pkg.name);
                        const isBusy = activeJob?.name === pkg.name;
                        return (
                          <div key={`f-${pkg.name}`} className="brew-pkg-card">
                            <div className="brew-pkg-top">
                              <div className="brew-pkg-name-wrap">
                                <span className="brew-pkg-name">{pkg.name}</span>
                                <span className="brew-kind-tag formula">{pkgKind}</span>
                              </div>
                              {existing && (
                                <span className="brew-installed-pill">
                                  <CheckCircle2 size={11} />
                                  <span>{existing.version || 'Installed'}</span>
                                </span>
                              )}
                            </div>
                            <div className="brew-pkg-actions">
                              {existing ? (
                                <button
                                  className="brew-card-btn"
                                  disabled={!!activeJob}
                                  onClick={() => runPackageAction('upgrade', pkg.name, pkgKind)}
                                >
                                  <ArrowUpCircle size={12} />
                                  <span>Upgrade</span>
                                </button>
                              ) : (
                                <button
                                  className="brew-card-btn primary"
                                  disabled={!!activeJob}
                                  onClick={() => runPackageAction('install', pkg.name, pkgKind)}
                                >
                                  {isBusy ? (
                                    <Loader2 size={12} className="spin" />
                                  ) : (
                                    <Download size={12} />
                                  )}
                                  <span>Install</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {searchResults.casks.length > 0 && (
                  <div className="brew-section">
                    <h3 className="brew-section-title">Casks ({searchResults.casks.length})</h3>
                    <div className="brew-grid">
                      {searchResults.casks.map((pkg) => {
                        const existing = installedMap.get(`cask:${pkg.name}`);
                        const isBusy = activeJob?.name === pkg.name;
                        return (
                          <div key={`c-${pkg.name}`} className="brew-pkg-card">
                            <div className="brew-pkg-top">
                              <div className="brew-pkg-name-wrap">
                                <span className="brew-pkg-name">{pkg.name}</span>
                                <span className="brew-kind-tag cask">cask</span>
                              </div>
                              {existing && (
                                <span className="brew-installed-pill">
                                  <CheckCircle2 size={11} />
                                  <span>{existing.version || 'Installed'}</span>
                                </span>
                              )}
                            </div>
                            <div className="brew-pkg-actions">
                              {existing ? (
                                <button
                                  className="brew-card-btn"
                                  disabled={!!activeJob}
                                  onClick={() => runPackageAction('upgrade', pkg.name, 'cask')}
                                >
                                  <ArrowUpCircle size={12} />
                                  <span>Upgrade</span>
                                </button>
                              ) : (
                                <button
                                  className="brew-card-btn primary"
                                  disabled={!!activeJob}
                                  onClick={() => runPackageAction('install', pkg.name, 'cask')}
                                >
                                  {isBusy ? (
                                    <Loader2 size={12} className="spin" />
                                  ) : (
                                    <Download size={12} />
                                  )}
                                  <span>Install</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Output Console */}
      {(logs.length > 0 || activeJob || lastResult) && (
        <div className={`brew-console ${consoleOpen ? 'open' : 'collapsed'}`}>
          <div
            className="brew-console-header"
            onClick={() => setConsoleOpen((prev) => !prev)}
          >
            <div className="brew-console-status">
              {activeJob ? (
                <>
                  <Loader2 size={13} className="spin" />
                  <span>
                    Running <strong>brew {activeJob.action} {activeJob.name}</strong>...
                  </span>
                </>
              ) : lastResult ? (
                <>
                  {lastResult.ok ? (
                    <CheckCircle2 size={13} className="status-ok" />
                  ) : (
                    <AlertCircle size={13} className="status-err" />
                  )}
                  <span>{lastResult.message}</span>
                </>
              ) : (
                <span>Brew Output ({logs.length} lines)</span>
              )}
            </div>

            <div className="brew-console-actions" onClick={(e) => e.stopPropagation()}>
              <button
                className="brew-console-btn"
                onClick={() => {
                  setLogs([]);
                  setLastResult(null);
                }}
              >
                Clear
              </button>
              <button
                className="brew-console-btn"
                onClick={() => setConsoleOpen((prev) => !prev)}
              >
                {consoleOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
              </button>
            </div>
          </div>

          {consoleOpen && (
            <div className="brew-console-body">
              {logs.map((line, i) => (
                <div key={i} className="brew-console-line">
                  {line}
                </div>
              ))}
              <div ref={logEndRef} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
