import { useState } from 'react';
import { Layers } from 'lucide-react';
import type { BreakdownRow } from '@valtracker/shared';

interface BreakdownTabsProps {
  byAgent: BreakdownRow[];
  byMap: BreakdownRow[];
  byMode: BreakdownRow[];
}

type BreakdownTabKey = 'agent' | 'map' | 'mode';

export function BreakdownTabs({ byAgent, byMap, byMode }: BreakdownTabsProps) {
  const [tab, setTab] = useState<BreakdownTabKey>('agent');

  const rows = tab === 'agent' ? byAgent : tab === 'map' ? byMap : byMode;
  const colLabel = tab === 'agent' ? 'Agent' : tab === 'map' ? 'Map' : 'Game Mode';

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">
          <Layers size={18} color="var(--accent-crimson)" />
          Performance Breakdown
        </h2>

        <div className="segmented-tabs" role="tablist" aria-label="Breakdown category">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'agent'}
            className={`seg-tab ${tab === 'agent' ? 'active' : ''}`}
            onClick={() => setTab('agent')}
          >
            Agents ({byAgent.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'map'}
            className={`seg-tab ${tab === 'map' ? 'active' : ''}`}
            onClick={() => setTab('map')}
          >
            Maps ({byMap.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mode'}
            className={`seg-tab ${tab === 'mode' ? 'active' : ''}`}
            onClick={() => setTab('mode')}
          >
            Modes ({byMode.length})
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
          No matches match the current filters.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{colLabel}</th>
                <th>Matches</th>
                <th>Winrate</th>
                <th>K/D</th>
                <th>KDA</th>
                <th>ACS</th>
                <th>ADR</th>
                <th>HS%</th>
                <th>KAST</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const wr = row.winratePct ?? 0;
                return (
                  <tr key={row.key}>
                    <td>
                      <strong>{row.label}</strong>
                    </td>
                    <td className="mono">
                      {row.matchesPlayed}{' '}
                      <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                        ({row.wins}W-{row.losses}L)
                      </span>
                    </td>
                    <td style={{ minWidth: 130 }}>
                      <div className="wr-cell">
                        <span
                          className="mono"
                          style={{
                            color: wr >= 50 ? 'var(--accent-teal)' : 'var(--accent-crimson)',
                            fontWeight: 600,
                            width: 46,
                          }}
                        >
                          {row.winratePct !== null ? `${row.winratePct}%` : '–'}
                        </span>
                        <div className="wr-bar-track">
                          <div
                            className="wr-bar-fill"
                            style={{
                              width: `${Math.min(100, Math.max(0, wr))}%`,
                              background:
                                wr >= 50 ? 'var(--accent-teal)' : 'var(--accent-crimson)',
                            }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="mono">{row.kd.toFixed(2)}</td>
                    <td className="mono">{row.kda.toFixed(2)}</td>
                    <td className="mono">{row.acs.toFixed(1)}</td>
                    <td className="mono">{row.adr.toFixed(1)}</td>
                    <td className="mono">
                      {row.headshotPct !== null ? `${row.headshotPct}%` : '–'}
                    </td>
                    <td className="mono">
                      {row.kastPct !== null ? `${row.kastPct}%` : '–'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
