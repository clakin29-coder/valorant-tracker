import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Clock, RefreshCw, Shield, Swords } from 'lucide-react';
import type { PlayerDeathmatchesResponse } from '@valtracker/shared';
import { api, ApiClientError } from '../api/client.js';
import { AgentPortrait, RankIcon, useValorantAssets } from '../context/AssetsContext.js';

interface DeathmatchViewProps {
  puuid: string;
}

function formatDuration(ms: number): string {
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function formatRelativeTime(iso: string): string {
  const diffHours = Math.floor((Date.now() - Date.parse(iso)) / 3_600_000);
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${Math.floor(diffHours / 24)}d ago`;
}

export function DeathmatchView({ puuid }: DeathmatchViewProps) {
  const { getMap } = useValorantAssets();
  const [data, setData] = useState<PlayerDeathmatchesResponse | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvingMatchId, setResolvingMatchId] = useState<string | null>(null);
  const [resolveNotice, setResolveNotice] = useState<string | null>(null);
  const autoAttemptedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setResolveNotice(null);
    autoAttemptedRef.current.clear();

    api
      .getPlayerDeathmatches(puuid)
      .then((res) => {
        if (!active) return;
        setData(res);
        setSelectedMatchId(res.deathmatches[0]?.matchId ?? '');
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiClientError ? err.message : 'Failed to load Deathmatch history.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [puuid]);

  const handleResolveRanks = useCallback(
    async (matchId: string, force = false) => {
      if (!matchId || resolvingMatchId === matchId) return;
      setResolvingMatchId(matchId);
      setResolveNotice(null);
      try {
        const res = await api.resolveDeathmatchRanks(puuid, matchId, force);
        // Re-fetch list so any overlapping players across the 6 cards also reflect newly cached ranks
        const refreshed = await api.getPlayerDeathmatches(puuid);
        setData(refreshed);
        if (res.rateLimited) {
          const waitText = res.retryAfterSeconds ? ` (~${res.retryAfterSeconds}s)` : '';
          setResolveNotice(
            `Rate limit reached after resolving ${res.resolvedCount} players. Saved all fetched ranks — wait a moment${waitText} and click "Load Ranks" to finish the rest.`,
          );
        } else if (res.failedCount > 0) {
          setResolveNotice(
            `Resolved lobby ranks (${res.failedCount} player${res.failedCount === 1 ? '' : 's'} unavailable).`,
          );
        }
      } catch (err) {
        setResolveNotice(
          err instanceof ApiClientError
            ? err.message
            : 'Could not load lobby ranks right now. Try again shortly.',
        );
      } finally {
        setResolvingMatchId((cur) => (cur === matchId ? null : cur));
      }
    },
    [puuid, resolvingMatchId],
  );

  // Automatically resolve lobby Current Ranks for the currently selected Deathmatch once if unresolved
  const selectedDmForEffect =
    data?.deathmatches.find((m) => m.matchId === selectedMatchId) ?? data?.deathmatches[0];

  useEffect(() => {
    if (!selectedDmForEffect) return;
    if (selectedDmForEffect.unresolvedPlayerCount <= 0) return;
    if (resolvingMatchId !== null) return;
    if (autoAttemptedRef.current.has(selectedDmForEffect.matchId)) return;

    autoAttemptedRef.current.add(selectedDmForEffect.matchId);
    void handleResolveRanks(selectedDmForEffect.matchId, false);
  }, [selectedDmForEffect, resolvingMatchId, handleResolveRanks]);

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="dm-strip">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="skeleton" style={{ height: 82 }} />
          ))}
        </div>
        <div className="skeleton" style={{ height: 340 }} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="banner banner-error" role="alert">
        <AlertCircle size={18} />
        <span>{error}</span>
      </div>
    );
  }

  if (!data || data.deathmatches.length === 0) {
    return (
      <section className="card">
        <div className="empty-state">
          <Swords size={32} color="var(--text-muted)" />
          <h3>No Deathmatches synced yet</h3>
          <p>
            Click <strong>Sync All</strong> to fetch your latest 6 Deathmatches. Deathmatches are
            stored strictly for checking lobby ranks & scoreboards and never affect your Ranked
            stats, Analysis, Heatmaps, or Tips.
          </p>
        </div>
      </section>
    );
  }

  const activeDm =
    data.deathmatches.find((m) => m.matchId === selectedMatchId) ?? data.deathmatches[0]!;
  const mapAsset = getMap(activeDm.mapName);
  const isResolvingActive = resolvingMatchId === activeDm.matchId;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="banner banner-info" style={{ padding: '10px 14px', fontSize: 13 }}>
        <Shield size={16} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>
          Showing the latest <strong>{data.deathmatches.length}</strong> (max {data.maxStored})
          Deathmatches — Scoreboard &amp; live lobby ranks only. Excluded from Ranked Dashboard,
          Analysis, Heatmaps, Friends, and Tips.
        </span>
      </div>

      {resolveNotice && (
        <div className="banner banner-warn" role="status" style={{ padding: '10px 14px', fontSize: 13 }}>
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{resolveNotice}</span>
        </div>
      )}

      {/* Selector Strip for the Latest 6 Deathmatches */}
      <div className="dm-strip" role="tablist" aria-label="Latest Deathmatches">
        {data.deathmatches.map((dm) => {
          const isSelected = dm.matchId === activeDm.matchId;
          const dmMap = getMap(dm.mapName);
          return (
            <button
              key={dm.matchId}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`dm-selector-card ${isSelected ? 'selected' : ''}`}
              onClick={() => setSelectedMatchId(dm.matchId)}
              style={
                dmMap?.listViewIcon
                  ? {
                      backgroundImage: `linear-gradient(135deg, rgba(13, 19, 28, 0.92) 25%, rgba(13, 19, 28, 0.72) 100%), url("${dmMap.listViewIcon}")`,
                    }
                  : undefined
              }
            >
              <div className="dm-card-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AgentPortrait agentName={dm.playerAgentName} size={28} />
                  <div style={{ textAlign: 'left' }}>
                    <strong style={{ fontSize: 14 }}>{dm.mapName}</strong>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {formatRelativeTime(dm.startedAt)}
                    </div>
                  </div>
                </div>
                <span className="badge badge-muted mono">#{dm.playerPlacement}</span>
              </div>

              <div className="dm-card-bottom mono">
                <span>
                  {dm.playerKills}/{dm.playerDeaths}/{dm.playerAssists}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <RankIcon
                    tierId={dm.averageTierId}
                    tierName={dm.averageTierName}
                    size={18}
                  />
                  <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {dm.averageTierName ?? 'Unrated'}
                  </span>
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Full FFA Deathmatch Scoreboard (Ranks + K/D/A + Score) */}
      <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          className="dm-sb-header"
          style={
            mapAsset?.listViewIcon
              ? {
                  backgroundImage: `linear-gradient(90deg, rgba(14, 20, 29, 0.94) 15%, rgba(14, 20, 29, 0.72) 60%, rgba(14, 20, 29, 0.92) 100%), url("${mapAsset.listViewIcon}")`,
                }
              : undefined
          }
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            <div>
              <span className="meta-label">Deathmatch</span>
              <h2 className="page-title" style={{ fontSize: 22 }}>
                {activeDm.mapName}
              </h2>
            </div>

            <div className="overview-divider" />

            <div>
              <span className="meta-label">{formatDateTime(activeDm.startedAt)}</span>
              <div className="mono" style={{ fontSize: 14, fontWeight: 600 }}>
                <Clock size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
                {formatDuration(activeDm.gameLengthMs)}
              </div>
            </div>

            <div className="overview-divider" />

            <div>
              <span className="meta-label">Average Rank</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
                <RankIcon
                  tierId={activeDm.averageTierId}
                  tierName={activeDm.averageTierName}
                  size={24}
                />
                <strong style={{ fontSize: 15 }}>
                  {activeDm.averageTierName ?? 'Unrated'}
                </strong>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isResolvingActive}
              onClick={() =>
                void handleResolveRanks(activeDm.matchId, activeDm.unresolvedPlayerCount === 0)
              }
              title="Look up Current Competitive Ranks for players in this Deathmatch lobby (cached 24h)"
            >
              <RefreshCw size={13} className={isResolvingActive ? 'spin' : undefined} />
              {isResolvingActive
                ? 'Loading lobby ranks…'
                : activeDm.unresolvedPlayerCount > 0
                  ? `Load Ranks (${activeDm.unresolvedPlayerCount})`
                  : 'Refresh Ranks'}
            </button>
            <span className="badge badge-muted mono">{activeDm.scoreboard.length} players</span>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table scoreboard-table">
            <thead>
              <tr>
                <th style={{ width: 42 }}>#</th>
                <th>Player</th>
                <th>Current Rank</th>
                <th>Score</th>
                <th>K</th>
                <th>D</th>
                <th>A</th>
                <th>+/-</th>
                <th>K/D</th>
              </tr>
            </thead>
            <tbody>
              {activeDm.scoreboard.map((row) => {
                const isViewed = row.puuid === puuid;
                return (
                  <tr
                    key={row.puuid}
                    className={isViewed ? 'dm-row-self' : undefined}
                  >
                    <td className="mono" style={{ color: 'var(--text-muted)', fontWeight: 700 }}>
                      {row.placement}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <AgentPortrait agentName={row.agentName} size={32} />
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong>{row.riotName}</strong>
                            {!row.isAnonymized && (
                              <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                #{row.riotTag}
                              </span>
                            )}
                            {row.isSelf && <span className="badge badge-crimson">You</span>}
                            {!row.isSelf && row.isTracked && (
                              <span className="badge badge-blue">Friend</span>
                            )}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {row.agentName}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <RankIcon tierId={row.tierId} tierName={row.tierName} size={26} />
                        <span
                          style={{
                            fontSize: 12.5,
                            color:
                              row.tierId >= 3 ? 'var(--text-secondary)' : 'var(--text-muted)',
                          }}
                        >
                          {row.tierId >= 3
                            ? row.tierName
                            : isResolvingActive
                              ? 'Loading…'
                              : 'Unrated'}
                        </span>
                      </div>
                    </td>
                    <td className="mono" style={{ fontWeight: 700 }}>
                      {row.score.toLocaleString('en-US')}
                    </td>
                    <td className="mono">{row.kills}</td>
                    <td className="mono">{row.deaths}</td>
                    <td className="mono">{row.assists}</td>
                    <td
                      className="mono"
                      style={{
                        color:
                          row.kdDiff > 0
                            ? 'var(--accent-teal)'
                            : row.kdDiff < 0
                              ? 'var(--accent-crimson)'
                              : 'var(--text-secondary)',
                        fontWeight: 600,
                      }}
                    >
                      {row.kdDiff > 0 ? `+${row.kdDiff}` : row.kdDiff}
                    </td>
                    <td
                      className="mono"
                      style={{
                        color: row.kd >= 1 ? 'var(--accent-teal)' : 'var(--accent-crimson)',
                        fontWeight: 600,
                      }}
                    >
                      {row.kd.toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
