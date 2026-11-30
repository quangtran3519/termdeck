import React, { useState } from 'react';
import { RefreshCw, Terminal as TerminalIcon, Key, Play } from 'lucide-react';
import * as WailsApp from '../../wailsjs/go/main/App';
import { aiquota } from '../../wailsjs/go/models';
import { SessionKind } from '../types';

interface AIQuotaPanelProps {
  quotas: aiquota.ProviderQuota[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onOpenTerminal: () => void;
  onLaunchAgent: (kind: SessionKind) => void;
}

export const AIQuotaPanel: React.FC<AIQuotaPanelProps> = ({
  quotas,
  loading,
  onRefresh,
  onOpenTerminal,
  onLaunchAgent,
}) => {
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState('');

  const handleImportClaude = async () => {
    setImporting(true);
    setMessage('');
    try {
      const jsonData = await WailsApp.OpenFile();
      await WailsApp.ImportClaudeCredentials(jsonData);
      setMessage('Claude credentials imported');
      await onRefresh();
    } catch (err: any) {
      setMessage(String(err?.message || err));
    } finally {
      setImporting(false);
    }
  };

  const activeCount = quotas.filter((q) => q.status === 'active').length;

  return (
    <section className="tool-view">
      <div className="tool-bar">
        <div className="tool-bar-left">
          <span className="tool-heading">AI quota</span>
          <span className="tool-meta">
            {activeCount} active / {quotas.length} providers
          </span>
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

      {message && <div className="term-notice">{message}</div>}

      <div className="tool-table-wrap">
        <table className="term-table">
          <thead>
            <tr>
              <th>Provider</th>
              <th>Plan / model</th>
              <th>Quota & 24h usage</th>
              <th>Details</th>
              <th className="col-actions">Actions</th>
            </tr>
          </thead>
          <tbody>
            {quotas.map((q) => (
              <tr key={q.id}>
                <td>
                  <div className="cell-primary">
                    <span
                      className={`state-dot ${
                        q.status === 'active'
                          ? 'ok'
                          : q.status === 'expired'
                          ? 'warn'
                          : 'idle'
                      }`}
                    />
                    <span className="mono-strong">{q.name}</span>
                  </div>
                </td>
                <td className="mono-dim">{q.plan}</td>
                <td>
                  <div className="quota-cell">
                    <span>{q.quotaLabel}</span>
                    {q.usedPercent >= 0 && (
                      <div className="quota-track" title={`${q.usedPercent}% elapsed`}>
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
                  </div>
                </td>
                <td className="mono-dim">{q.detail || '-'}</td>
                <td className="col-actions">
                  <div className="row-actions">
                    {(q.id === 'claude' || q.id === 'antigravity') && (
                      <button
                        className="term-btn xs primary"
                        onClick={() => onLaunchAgent(q.id as SessionKind)}
                      >
                        <Play size={10} />
                        <span>Open</span>
                      </button>
                    )}
                    {q.canImport && (
                      <button
                        className="term-btn xs"
                        onClick={handleImportClaude}
                        disabled={importing}
                      >
                        <Key size={10} />
                        <span>{importing ? 'Importing...' : 'Import JSON'}</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
