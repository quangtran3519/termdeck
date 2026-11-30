import React, { useState, useMemo } from 'react';
import {
  Play,
  Square,
  RotateCw,
  Terminal as TerminalIcon,
  FileText,
  Trash2,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import * as WailsApp from '../../wailsjs/go/main/App';
import { docker } from '../../wailsjs/go/models';

interface DockerPanelProps {
  status: docker.EngineStatus | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onOpenTerminal: () => void;
  onRunInTerminal: (cmd: string, title: string) => void;
}

type StateFilter = 'all' | 'running' | 'stopped';

export const DockerPanel: React.FC<DockerPanelProps> = ({
  status,
  loading,
  onRefresh,
  onOpenTerminal,
  onRunInTerminal,
}) => {
  const [filterState, setFilterState] = useState<StateFilter>('all');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const containers = status?.containers || [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return containers.filter((c) => {
      if (filterState === 'running' && c.state !== 'running') return false;
      if (filterState === 'stopped' && c.state === 'running') return false;
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.image.toLowerCase().includes(q) &&
        !c.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [containers, filterState, query]);

  const handleAction = async (
    action: 'start' | 'stop' | 'restart' | 'remove',
    c: docker.Container
  ) => {
    setBusyId(c.id);
    setActionError('');
    try {
      await WailsApp.DockerAction(action, c.id);
      await onRefresh();
    } catch (err: any) {
      setActionError(String(err?.message || err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="tool-view">
      <div className="tool-bar">
        <div className="tool-bar-left">
          <span className="tool-heading">Docker Engine</span>
          <span className={`tool-state ${status?.running ? 'ok' : 'err'}`}>
            {status?.running
              ? `running${status.version ? ` v${status.version}` : ''}`
              : status?.available
              ? 'daemon stopped'
              : 'not installed'}
          </span>
          {status?.running && (
            <span className="tool-meta">
              {status.runningCount} up / {status.totalCount} total
            </span>
          )}
        </div>

        <div className="tool-bar-right">
          <button
            className="term-btn"
            onClick={() => onRefresh()}
            disabled={loading}
          >
            <RefreshCw size={12} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
          <button className="term-btn" onClick={onOpenTerminal}>
            <TerminalIcon size={12} />
            <span>Terminal</span>
          </button>
        </div>
      </div>

      {actionError && <div className="term-notice error">{actionError}</div>}

      {!status?.running ? (
        <div className="term-empty">
          <p className="term-empty-title">
            {status?.available
              ? 'Docker daemon is not running'
              : 'Docker CLI was not found'}
          </p>
          <p className="term-empty-hint">
            {status?.available
              ? 'Start Docker Desktop (macOS/Windows) or run `sudo systemctl start docker` on Ubuntu, then refresh.'
              : 'Install Docker Engine or Docker Desktop to inspect containers here.'}
          </p>
          <button className="term-btn primary" onClick={() => onRefresh()}>
            <RefreshCw size={12} />
            <span>Retry connection</span>
          </button>
        </div>
      ) : (
        <>
          <div className="tool-subbar">
            <div className="term-tabs">
              <button
                className={`term-tab ${filterState === 'all' ? 'active' : ''}`}
                onClick={() => setFilterState('all')}
              >
                All ({containers.length})
              </button>
              <button
                className={`term-tab ${filterState === 'running' ? 'active' : ''}`}
                onClick={() => setFilterState('running')}
              >
                Running ({status.runningCount})
              </button>
              <button
                className={`term-tab ${filterState === 'stopped' ? 'active' : ''}`}
                onClick={() => setFilterState('stopped')}
              >
                Stopped ({containers.length - status.runningCount})
              </button>
            </div>

            <input
              type="text"
              className="term-input"
              placeholder="Filter by name, image, or id..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="tool-table-wrap">
            {filtered.length === 0 ? (
              <div className="term-empty">
                <p className="term-empty-title">No containers match this filter</p>
              </div>
            ) : (
              <table className="term-table">
                <thead>
                  <tr>
                    <th>Container</th>
                    <th>Image</th>
                    <th>Status</th>
                    <th>Ports</th>
                    <th className="col-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((c) => {
                    const isRunning = c.state === 'running';
                    const isBusy = busyId === c.id;
                    return (
                      <tr key={c.id}>
                        <td>
                          <div className="cell-primary">
                            <span
                              className={`state-dot ${isRunning ? 'ok' : 'idle'}`}
                            />
                            <span className="mono-strong">{c.name}</span>
                            <span className="mono-dim">{c.id.slice(0, 12)}</span>
                          </div>
                        </td>
                        <td className="mono-dim">{c.image}</td>
                        <td>
                          <span className={isRunning ? 'text-ok' : 'mono-dim'}>
                            {c.status}
                          </span>
                        </td>
                        <td className="mono-dim cell-ports" title={c.ports}>
                          {c.ports || '-'}
                        </td>
                        <td className="col-actions">
                          <div className="row-actions">
                            {isRunning ? (
                              <>
                                <button
                                  className="term-btn xs"
                                  disabled={isBusy}
                                  onClick={() =>
                                    onRunInTerminal(
                                      `docker exec -it ${c.id} /bin/sh`,
                                      `docker:${c.name}`
                                    )
                                  }
                                  title="Attach interactive shell"
                                >
                                  <TerminalIcon size={11} />
                                  <span>Shell</span>
                                </button>
                                <button
                                  className="term-btn xs"
                                  disabled={isBusy}
                                  onClick={() =>
                                    onRunInTerminal(
                                      `docker logs -f --tail 100 ${c.id}`,
                                      `logs:${c.name}`
                                    )
                                  }
                                  title="Follow container logs"
                                >
                                  <FileText size={11} />
                                  <span>Logs</span>
                                </button>
                                <button
                                  className="term-btn xs"
                                  disabled={isBusy}
                                  onClick={() => handleAction('restart', c)}
                                  title="Restart container"
                                >
                                  {isBusy ? (
                                    <Loader2 size={11} className="spin" />
                                  ) : (
                                    <RotateCw size={11} />
                                  )}
                                </button>
                                <button
                                  className="term-btn xs danger"
                                  disabled={isBusy}
                                  onClick={() => handleAction('stop', c)}
                                  title="Stop container"
                                >
                                  <Square size={10} />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  className="term-btn xs primary"
                                  disabled={isBusy}
                                  onClick={() => handleAction('start', c)}
                                  title="Start container"
                                >
                                  {isBusy ? (
                                    <Loader2 size={11} className="spin" />
                                  ) : (
                                    <Play size={11} />
                                  )}
                                  <span>Start</span>
                                </button>
                                <button
                                  className="term-btn xs"
                                  disabled={isBusy}
                                  onClick={() =>
                                    onRunInTerminal(
                                      `docker logs --tail 100 ${c.id}`,
                                      `logs:${c.name}`
                                    )
                                  }
                                  title="View container logs"
                                >
                                  <FileText size={11} />
                                  <span>Logs</span>
                                </button>
                                <button
                                  className="term-btn xs danger"
                                  disabled={isBusy}
                                  onClick={() => handleAction('remove', c)}
                                  title="Remove container"
                                >
                                  <Trash2 size={11} />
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
          </div>
        </>
      )}
    </section>
  );
};
