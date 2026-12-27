import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Filter, Sparkles, Swords, Users } from 'lucide-react';
import type { FriendsComparisonResponse, TimeframeFilter } from '@valtracker/shared';
import { api, ApiClientError } from '../api/client.js';
import { AgentPortrait } from '../context/AssetsContext.js';

interface FriendsComparisonPageProps {
  onSelectPlayerDashboard: (puuid: string) => void;
  onGoToPlayers: () => void;
}

const TIMEFRAME_LABELS: Record<TimeframeFilter, string> = {
  all: 'All Time',
  '90d': 'Last 90 days',
  '30d': 'Last 30 days',
  '7d': 'Last 7 days',
};

export function FriendsComparisonPage({
  onSelectPlayerDashboard,
  onGoToPlayers,
}: FriendsComparisonPageProps) {
  const [timeframe, setTimeframe] = useState<TimeframeFilter>('all');
  const [act, setAct] = useState('');
  const [mode, setMode] = useState('');

  const [data, setData] = useState<FriendsComparisonResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getFriendsComparison({
        timeframe,
        act: act || undefined,
        mode: mode || undefined,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to load friends comparison.',
      );
    } finally {
      setLoading(false);
    }
  }, [timeframe, act, mode]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Filter Bar */}
      <section className="card filter-bar-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Users size={18} color="var(--accent-crimson)" />
          <strong>Friends & Squad Comparison</strong>
          <span className="badge badge-teal">Same-team matches only for squads</span>
        </div>

        <div className="dashboard-filters">
          <div className="filter-group">
            <Filter size={14} color="var(--text-muted)" />
            <select
              aria-label="Friends timeframe filter"
              className="select select-compact"
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as TimeframeFilter)}
            >
              {(Object.keys(TIMEFRAME_LABELS) as TimeframeFilter[]).map((tf) => (
                <option key={tf} value={tf}>
                  {TIMEFRAME_LABELS[tf]}
                </option>
              ))}
            </select>
          </div>

          <select
            aria-label="Friends act filter"
            className="select select-compact"
            value={act}
            onChange={(e) => setAct(e.target.value)}
          >
            <option value="">All Acts</option>
            {data?.filters.availableActs.map((a) => (
              <option key={a} value={a}>
                Act {a}
              </option>
            ))}
          </select>

          <select
            aria-label="Friends mode filter"
            className="select select-compact"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="">All Modes</option>
            {data?.filters.availableModes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {error && (
        <div className="banner banner-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="skeleton" style={{ height: 220 }} />
      ) : data && data.players.length === 0 ? (
        <section className="card">
          <div className="empty-state">
            <h3>No players tracked yet</h3>
            <p>Add yourself and consented friends under Players & Sync to compare stats.</p>
            <button type="button" className="btn btn-primary" style={{ marginTop: 8 }} onClick={onGoToPlayers}>
              Go to Players & Sync
            </button>
          </div>
        </section>
      ) : data ? (
        <>
          {/* Side-by-Side Comparison */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Swords size={18} color="var(--accent-crimson)" />
                Side-by-Side Metrics ({data.players.length} players)
              </h2>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Player</th>
                    <th>Rank</th>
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
                  {data.players.map((p) => (
                    <tr
                      key={p.puuid}
                      className="clickable-row"
                      onClick={() => onSelectPlayerDashboard(p.puuid)}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong>{p.riotName}</strong>
                          <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            #{p.riotTag}
                          </span>
                          {p.isSelf && <span className="badge badge-crimson">You</span>}
                        </div>
                      </td>
                      <td style={{ color: 'var(--text-secondary)', fontSize: 12.5 }}>
                        {p.currentTierName ? `${p.currentTierName} (${p.currentRr ?? 0} RR)` : 'Unrated'}
                      </td>
                      <td className="mono">
                        {p.metrics.matchesPlayed}{' '}
                        <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                          ({p.metrics.wins}W-{p.metrics.losses}L)
                        </span>
                      </td>
                      <td className="mono">
                        {p.metrics.winratePct !== null ? (
                          <span
                            style={{
                              color:
                                p.metrics.winratePct >= 50
                                  ? 'var(--accent-teal)'
                                  : 'var(--accent-crimson)',
                              fontWeight: 600,
                            }}
                          >
                            {p.metrics.winratePct}%
                          </span>
                        ) : (
                          '–'
                        )}
                      </td>
                      <td className="mono">{p.metrics.kd.toFixed(2)}</td>
                      <td className="mono">{p.metrics.kda.toFixed(2)}</td>
                      <td className="mono">{p.metrics.acs.toFixed(1)}</td>
                      <td className="mono">{p.metrics.adr.toFixed(1)}</td>
                      <td className="mono">
                        {p.metrics.headshotPct !== null ? `${p.metrics.headshotPct}%` : '–'}
                      </td>
                      <td className="mono">
                        {p.metrics.kastPct !== null ? `${p.metrics.kastPct}%` : '–'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Squad Winrates */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Users size={18} color="var(--accent-teal)" />
                Squad Winrates (Duo, Trio & Stacks)
              </h2>
              <span className="badge badge-muted">Min sample: {data.minSampleMatches} matches</span>
            </div>

            {data.groups.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 16px' }}>
                <h3>No shared same-team matches found</h3>
                <p>
                  Add friends you queue with and sync both profiles. Only matches where tracked
                  players were on the same team are counted here.
                </p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Stack</th>
                      <th>Players</th>
                      <th>Matches</th>
                      <th>Winrate</th>
                      <th>Sample</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.groups.map((g) => (
                      <tr key={g.key}>
                        <td>
                          <span className="badge badge-blue">{g.groupTypeLabel}</span>
                        </td>
                        <td>
                          <strong>{g.memberNames.join(' + ')}</strong>
                        </td>
                        <td className="mono">
                          {g.matchesPlayed} ({g.wins}W-{g.losses}L)
                        </td>
                        <td style={{ minWidth: 140 }}>
                          {g.sampleSufficient && g.winratePct !== null ? (
                            <div className="wr-cell">
                              <span
                                className="mono"
                                style={{
                                  color:
                                    g.winratePct >= 50
                                      ? 'var(--accent-teal)'
                                      : 'var(--accent-crimson)',
                                  fontWeight: 600,
                                  width: 48,
                                }}
                              >
                                {g.winratePct}%
                              </span>
                              <div className="wr-bar-track">
                                <div
                                  className="wr-bar-fill"
                                  style={{
                                    width: `${g.winratePct}%`,
                                    background:
                                      g.winratePct >= 50
                                        ? 'var(--accent-teal)'
                                        : 'var(--accent-crimson)',
                                  }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="mono" style={{ color: 'var(--text-muted)' }}>
                              –
                            </span>
                          )}
                        </td>
                        <td>
                          {g.sampleSufficient ? (
                            <span className="badge badge-teal">Sufficient</span>
                          ) : (
                            <span className="badge badge-amber">
                              Insufficient ({g.matchesPlayed}/{data.minSampleMatches})
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Agent Combinations */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Sparkles size={18} color="var(--accent-amber)" />
                Agent Combinations (Same Team)
              </h2>
              <span className="badge badge-muted">Min sample: {data.minSampleMatches} matches</span>
            </div>

            {data.agentCombos.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
                No shared same-team agent combinations in this filter.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Agent Combination</th>
                      <th>Size</th>
                      <th>Matches</th>
                      <th>Winrate</th>
                      <th>Sample</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.agentCombos.map((c) => (
                      <tr key={c.key}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div style={{ display: 'flex', gap: 4 }}>
                              {c.agents.map((ag, idx) => (
                                <AgentPortrait key={`${ag}-${idx}`} agentName={ag} size={24} />
                              ))}
                            </div>
                            <strong>{c.comboLabel}</strong>
                          </div>
                        </td>
                        <td className="mono">{c.groupSize}p</td>
                        <td className="mono">
                          {c.matchesPlayed} ({c.wins}W-{c.losses}L)
                        </td>
                        <td className="mono">
                          {c.sampleSufficient && c.winratePct !== null ? (
                            <span
                              style={{
                                color:
                                  c.winratePct >= 50
                                    ? 'var(--accent-teal)'
                                    : 'var(--accent-crimson)',
                                fontWeight: 600,
                              }}
                            >
                              {c.winratePct}%
                            </span>
                          ) : (
                            '–'
                          )}
                        </td>
                        <td>
                          {c.sampleSufficient ? (
                            <span className="badge badge-teal">Sufficient</span>
                          ) : (
                            <span className="badge badge-amber">
                              Insufficient ({c.matchesPlayed}/{data.minSampleMatches})
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
