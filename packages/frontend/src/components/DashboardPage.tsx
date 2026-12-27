import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Filter,
  Users,
} from 'lucide-react';
import type {
  AccuracyBreakdown,
  PlayerDashboardResponse,
  PlayerMatchListItem,
  TimeframeFilter,
  TrackedPlayer,
} from '@valtracker/shared';
import { api, ApiClientError } from '../api/client.js';
import {
  AgentPortrait,
  RankIcon,
  WeaponSilhouette,
  useValorantAssets,
} from '../context/AssetsContext.js';
import { RrHistoryChart } from './RrHistoryChart.js';
import { DeathmatchView } from './DeathmatchView.js';

type DashboardQueueTab = 'ranked' | 'deathmatch';

interface DashboardPageProps {
  players: TrackedPlayer[];
  selectedPuuid: string;
  onSelectPlayer: (puuid: string) => void;
  onOpenMatch: (matchId: string) => void;
  onGoToPlayers: () => void;
}

const TIMEFRAME_LABELS: Record<TimeframeFilter, string> = {
  all: 'All Time',
  '90d': 'Last 90 days',
  '30d': 'Last 30 days',
  '7d': 'Last 7 days',
};

function formatDayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDayLabel(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  const diffHours = Math.floor(diffMs / 3_600_000);
  if (diffHours < 1) return 'Just now';
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return formatDayLabel(iso);
}

function WinLossDonut({ wins, losses }: { wins: number; losses: number }) {
  const total = Math.max(1, wins + losses);
  const winRatio = wins / total;
  const r = 24;
  const circ = 2 * Math.PI * r;
  const winStroke = circ * winRatio;

  return (
    <div className="wl-donut-wrap" title={`${wins} Wins / ${losses} Losses`}>
      <svg width="62" height="62" viewBox="0 0 62 62">
        <circle
          cx="31"
          cy="31"
          r={r}
          fill="none"
          stroke="var(--accent-crimson)"
          strokeWidth="5.5"
          opacity="0.85"
        />
        <circle
          cx="31"
          cy="31"
          r={r}
          fill="none"
          stroke="var(--accent-teal)"
          strokeWidth="5.5"
          strokeDasharray={`${winStroke} ${circ}`}
          strokeLinecap="round"
          transform="rotate(-90 31 31)"
        />
      </svg>
      <div className="wl-donut-text mono">
        <span style={{ color: 'var(--accent-teal)' }}>{wins}W</span>
        <span style={{ color: 'var(--accent-crimson)' }}>{losses}L</span>
      </div>
    </div>
  );
}

function AccuracyCard({ accuracy }: { accuracy: AccuracyBreakdown }) {
  return (
    <section className="card rail-card">
      <div className="rail-card-head">
        <h3 className="rail-title">Accuracy</h3>
        <span className="rail-sub">Hit distribution</span>
      </div>

      <div className="accuracy-body">
        <svg viewBox="0 0 64 116" width="52" height="96" className="hitbox-svg" aria-hidden="true">
          {/* Head */}
          <circle cx="32" cy="14" r="10" fill="var(--accent-teal)" />
          {/* Neck + Torso + Arms */}
          <path
            d="M20 28 C16 28 13 31 12 36 L8 62 C7.5 65 10 67 13 66 L18 65 L20 44 L22 68 L42 68 L44 44 L46 65 L51 66 C54 67 56.5 65 56 62 L52 36 C51 31 48 28 44 28 Z"
            fill="#cbd5e1"
            opacity="0.88"
          />
          {/* Legs */}
          <path
            d="M22 72 L18 110 C18 113 21 114 24 114 L27 114 L31 82 L33 82 L37 114 L40 114 C43 114 46 113 46 110 L42 72 Z"
            fill="#64748b"
            opacity="0.72"
          />
        </svg>

        <div className="accuracy-rows">
          <div className="accuracy-row">
            <span className="acc-label">Head</span>
            <strong className="mono" style={{ color: 'var(--accent-teal)' }}>
              {accuracy.headshotPct !== null ? `${accuracy.headshotPct}%` : '–'}
            </strong>
            <span className="acc-hits mono">{accuracy.headshots} hits</span>
          </div>
          <div className="accuracy-row">
            <span className="acc-label">Body</span>
            <strong className="mono">
              {accuracy.bodyshotPct !== null ? `${accuracy.bodyshotPct}%` : '–'}
            </strong>
            <span className="acc-hits mono">{accuracy.bodyshots} hits</span>
          </div>
          <div className="accuracy-row">
            <span className="acc-label">Legs</span>
            <strong className="mono" style={{ color: 'var(--text-secondary)' }}>
              {accuracy.legshotPct !== null ? `${accuracy.legshotPct}%` : '–'}
            </strong>
            <span className="acc-hits mono">{accuracy.legshots} hits</span>
          </div>
        </div>
      </div>
    </section>
  );
}

export function DashboardPage({
  players,
  selectedPuuid,
  onSelectPlayer,
  onOpenMatch,
  onGoToPlayers,
}: DashboardPageProps) {
  const { getAgent, getWeapon, getMap, getPlayerCardUrls } = useValorantAssets();

  const [queueTab, setQueueTab] = useState<DashboardQueueTab>('ranked');
  const [timeframe, setTimeframe] = useState<TimeframeFilter>('all');
  const [act, setAct] = useState('');
  const [mode, setMode] = useState('');
  const [cardFailed, setCardFailed] = useState(false);

  const [data, setData] = useState<PlayerDashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!selectedPuuid) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPlayerDashboard(selectedPuuid, {
        timeframe,
        act: act || undefined,
        mode: mode || undefined,
      });
      setData(res);
      setCardFailed(false);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to load player dashboard.',
      );
    } finally {
      setLoading(false);
    }
  }, [selectedPuuid, timeframe, act, mode]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  // Aggregate Role performance from byAgent + official agent role catalog
  const roleStats = useMemo(() => {
    if (!data) return [];
    const map = new Map<
      string,
      {
        roleName: string;
        roleIcon: string | null;
        wins: number;
        losses: number;
        kills: number;
        deaths: number;
        assists: number;
      }
    >();

    for (const row of data.byAgent) {
      const asset = getAgent(row.label);
      const roleName = asset?.roleName ?? 'Other';
      const cur = map.get(roleName) ?? {
        roleName,
        roleIcon: asset?.roleIcon ?? null,
        wins: 0,
        losses: 0,
        kills: 0,
        deaths: 0,
        assists: 0,
      };
      cur.wins += row.wins;
      cur.losses += row.losses;
      cur.kills += row.kills;
      cur.deaths += row.deaths;
      cur.assists += row.assists;
      if (!cur.roleIcon && asset?.roleIcon) cur.roleIcon = asset.roleIcon;
      map.set(roleName, cur);
    }

    return Array.from(map.values())
      .map((r) => {
        const games = r.wins + r.losses;
        return {
          ...r,
          games,
          winratePct: games > 0 ? Math.round((r.wins / games) * 1000) / 10 : 0,
          kda: ((r.kills + r.assists) / Math.max(1, r.deaths)).toFixed(2),
        };
      })
      .sort((a, b) => b.games - a.games);
  }, [data, getAgent]);

  // Group recent matches by day (just like tracker.gg daily blocks!)
  const groupedMatches = useMemo(() => {
    if (!data) return [];
    const groups: Array<{
      dayKey: string;
      dayLabel: string;
      matches: PlayerMatchListItem[];
      wins: number;
      losses: number;
      kills: number;
      deaths: number;
      assists: number;
      avgAcs: number;
      avgKd: string;
    }> = [];

    const byKey = new Map<string, PlayerMatchListItem[]>();
    for (const m of data.recentMatches) {
      const key = formatDayKey(m.startedAt);
      const arr = byKey.get(key);
      if (arr) arr.push(m);
      else byKey.set(key, [m]);
    }

    for (const [dayKey, items] of byKey.entries()) {
      let wins = 0;
      let losses = 0;
      let kills = 0;
      let deaths = 0;
      let assists = 0;
      let acsSum = 0;
      for (const m of items) {
        if (m.result === 'win') wins += 1;
        else if (m.result === 'loss') losses += 1;
        kills += m.kills;
        deaths += m.deaths;
        assists += m.assists;
        acsSum += m.acs;
      }
      groups.push({
        dayKey,
        dayLabel: formatDayLabel(items[0]!.startedAt),
        matches: items,
        wins,
        losses,
        kills,
        deaths,
        assists,
        avgAcs: Math.round(acsSum / items.length),
        avgKd: (kills / Math.max(1, deaths)).toFixed(2),
      });
    }

    return groups;
  }, [data]);

  const handlePlayerSwitch = (nextPuuid: string) => {
    setAct('');
    setMode('');
    onSelectPlayer(nextPuuid);
  };

  if (players.length === 0) {
    return (
      <section className="card">
        <div className="empty-state">
          <Users size={34} color="var(--text-muted)" />
          <h3>No tracked players yet</h3>
          <p>
            Add your own Riot ID or a consented friend under <strong>Players & Sync</strong> to
            unlock your profile dashboard, RR chart, weapons, and match breakdowns.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            style={{ marginTop: 8 }}
            onClick={onGoToPlayers}
          >
            Go to Players & Sync
          </button>
        </div>
      </section>
    );
  }

  const cardUrls = getPlayerCardUrls(data?.player.cardId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Atmospheric Profile Banner */}
      {data && (
        <section
          className="profile-banner"
          style={
            cardUrls.wideArt && !cardFailed
              ? {
                  backgroundImage: `linear-gradient(90deg, rgba(13, 19, 28, 0.94) 18%, rgba(13, 19, 28, 0.72) 60%, rgba(13, 19, 28, 0.88) 100%), url("${cardUrls.wideArt}")`,
                }
              : undefined
          }
        >
          <div className="profile-banner-top">
            <div className="profile-banner-identity">
              {cardUrls.smallArt && !cardFailed ? (
                <img
                  src={cardUrls.smallArt}
                  alt={data.player.riotName}
                  className="profile-card-avatar"
                  onError={() => setCardFailed(true)}
                />
              ) : (
                <div className="profile-avatar">
                  {data.player.riotName.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h2 className="profile-hero-name">
                    {data.player.riotName}
                    <span className="player-tag">#{data.player.riotTag}</span>
                  </h2>
                  {data.player.isSelf ? (
                    <span className="badge badge-crimson">My Profile</span>
                  ) : (
                    <span className="badge badge-muted">Friend</span>
                  )}
                  <span className="badge badge-blue">
                    {data.player.region.toUpperCase()} · {data.player.platform.toUpperCase()}
                  </span>
                  {data.player.accountLevel !== null && (
                    <span className="badge badge-muted mono">Lvl {data.player.accountLevel}</span>
                  )}
                </div>
                <p className="page-subtitle" style={{ marginTop: 5 }}>
                  <strong>{data.summary.matchesPlayed}</strong>{' '}
                  {data.summary.matchesPlayed === 1 ? 'Match' : 'Matches'} ·{' '}
                  {data.summary.roundsPlayed} Rounds · {TIMEFRAME_LABELS[data.filters.timeframe]}
                  {data.filters.act ? ` · Act ${data.filters.act}` : ''}
                  {data.filters.mode
                    ? ` · ${data.filters.availableModes.find((m) => m.id === data.filters.mode)?.name ?? data.filters.mode}`
                    : ''}
                </p>
              </div>
            </div>

            {players.length > 1 && (
              <div className="player-switcher" role="tablist" aria-label="Select player">
                {players.map((p) => (
                  <button
                    key={p.puuid}
                    type="button"
                    role="tab"
                    aria-selected={p.puuid === selectedPuuid}
                    className={`player-pill ${p.puuid === selectedPuuid ? 'active' : ''}`}
                    onClick={() => handlePlayerSwitch(p.puuid)}
                  >
                    <span>
                      {p.riotName}
                      <span className="mono" style={{ opacity: 0.65 }}>
                        #{p.riotTag}
                      </span>
                    </span>
                    {p.isSelf && <span className="badge badge-crimson">You</span>}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Queue Mode Switcher (Ranked vs. Deathmatch) + Ranked Filters */}
          <div className="profile-banner-filters">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div className="segmented-tabs" role="tablist" aria-label="Dashboard queue view">
                <button
                  type="button"
                  role="tab"
                  aria-selected={queueTab === 'ranked'}
                  className={`seg-tab ${queueTab === 'ranked' ? 'active-crimson' : ''}`}
                  onClick={() => setQueueTab('ranked')}
                >
                  Ranked
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={queueTab === 'deathmatch'}
                  className={`seg-tab ${queueTab === 'deathmatch' ? 'active-crimson' : ''}`}
                  onClick={() => setQueueTab('deathmatch')}
                >
                  Deathmatch (Last 6)
                </button>
              </div>

              {queueTab === 'ranked' && (
                <div className="segmented-tabs" role="group" aria-label="Timeframe filter">
                  {(Object.keys(TIMEFRAME_LABELS) as TimeframeFilter[]).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      className={`seg-tab ${timeframe === tf ? 'active' : ''}`}
                      onClick={() => setTimeframe(tf)}
                    >
                      {TIMEFRAME_LABELS[tf]}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {queueTab === 'ranked' && (
              <div className="dashboard-filters">
                <div className="filter-group">
                  <Filter size={14} color="var(--text-muted)" />
                  <select
                    aria-label="Act filter"
                    className="select select-compact"
                    value={act}
                    onChange={(e) => setAct(e.target.value)}
                  >
                    <option value="">All Acts</option>
                    {data.filters.availableActs.map((a) => (
                      <option key={a} value={a}>
                        Act {a}
                      </option>
                    ))}
                  </select>
                </div>

                {data.filters.availableModes.length > 1 && (
                  <select
                    aria-label="Mode filter"
                    className="select select-compact"
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    <option value="">All Modes</option>
                    {data.filters.availableModes.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                )}

                {(timeframe !== 'all' || act !== '' || mode !== '') && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setTimeframe('all');
                      setAct('');
                      setMode('');
                    }}
                  >
                    Reset
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {error && (
        <div className="banner banner-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {queueTab === 'deathmatch' ? (
        <DeathmatchView puuid={selectedPuuid} />
      ) : loading && !data ? (
        <div className="metrics-grid-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="skeleton" style={{ height: 96 }} />
          ))}
        </div>
      ) : data ? (
        <div className="tracker-dashboard-grid">
          {/* === LEFT TACTICAL RAIL === */}
          <aside className="dashboard-left-rail">
            {/* Rating Card */}
            <section className="card rail-card">
              <div className="rail-card-head">
                <h3 className="rail-title">Current Rating</h3>
              </div>

              <div className="rating-current-row">
                <RankIcon
                  tierId={data.player.currentTierId}
                  tierName={data.player.currentTierName}
                  size={48}
                />
                <div style={{ flex: 1 }}>
                  <div className="rating-tier-name">
                    {data.player.currentTierName ?? 'Unrated'}
                  </div>
                  <div className="rr-bar-row">
                    <div className="rr-bar-track">
                      <div
                        className="rr-bar-fill"
                        style={{ width: `${Math.min(100, Math.max(0, data.player.currentRr ?? 0))}%` }}
                      />
                    </div>
                    <span className="mono" style={{ fontSize: 12, color: 'var(--accent-teal)' }}>
                      {data.player.currentRr ?? 0} RR
                    </span>
                  </div>
                </div>
              </div>

              <div className="rating-peak-row">
                <span className="rail-sub">Peak Rating</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
                  <RankIcon
                    tierId={data.player.peakTierId}
                    tierName={data.player.peakTierName}
                    size={34}
                  />
                  <div>
                    <strong style={{ display: 'block', fontSize: 14.5 }}>
                      {data.player.peakTierName ?? '–'}
                    </strong>
                    <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {data.player.peakSeasonShort ? `Act ${data.player.peakSeasonShort}` : '–'}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Accuracy Hitbox Card */}
            <AccuracyCard accuracy={data.accuracy} />

            {/* Roles Card */}
            {roleStats.length > 0 && (
              <section className="card rail-card">
                <div className="rail-card-head">
                  <h3 className="rail-title">Roles</h3>
                </div>
                <div className="rail-list">
                  {roleStats.map((r) => (
                    <div key={r.roleName} className="role-row">
                      <div className="role-icon-wrap">
                        {r.roleIcon ? (
                          <img src={r.roleIcon} alt={r.roleName} width={22} height={22} />
                        ) : (
                          <span className="mono">{r.roleName.slice(0, 1)}</span>
                        )}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{r.roleName}</div>
                        <div className="mono" style={{ fontSize: 12 }}>
                          <span
                            style={{
                              color:
                                r.winratePct >= 50
                                  ? 'var(--accent-teal)'
                                  : 'var(--accent-crimson)',
                              fontWeight: 700,
                            }}
                          >
                            WR {r.winratePct}%
                          </span>{' '}
                          <span style={{ color: 'var(--text-muted)' }}>
                            {r.wins}W–{r.losses}L
                          </span>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="mono" style={{ fontSize: 13, fontWeight: 700 }}>
                          KDA {r.kda}
                        </div>
                        <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {r.kills}/{r.deaths}/{r.assists}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Top Weapons Card */}
            {data.topWeapons.length > 0 && (
              <section className="card rail-card">
                <div className="rail-card-head">
                  <h3 className="rail-title">Top Weapons</h3>
                  <span className="rail-sub">By kills</span>
                </div>
                <div className="rail-list">
                  {data.topWeapons.slice(0, 5).map((w) => {
                    const asset = getWeapon(w.weaponName);
                    return (
                      <div key={w.weaponName} className="weapon-row">
                        <div className="weapon-row-left">
                          <WeaponSilhouette weaponName={w.weaponName} height={22} />
                          <div>
                            <div style={{ fontSize: 13.5, fontWeight: 700 }}>{w.weaponName}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {asset?.category ?? 'Weapon'}
                            </div>
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div className="mono" style={{ fontSize: 15, fontWeight: 700 }}>
                            {w.kills}
                          </div>
                          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {w.pctOfKills}% kills
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Top Maps Card with Map ListView Banners */}
            {data.byMap.length > 0 && (
              <section className="card rail-card" style={{ padding: 0, overflow: 'hidden' }}>
                <div className="rail-card-head" style={{ padding: '16px 16px 10px' }}>
                  <h3 className="rail-title">Top Maps</h3>
                  <span className="rail-sub">Win %</span>
                </div>
                <div className="top-maps-list">
                  {data.byMap.map((m) => {
                    const mapAsset = getMap(m.label);
                    const wr = m.winratePct ?? 0;
                    return (
                      <div
                        key={m.key}
                        className="top-map-banner-row"
                        style={
                          mapAsset?.listViewIcon
                            ? {
                                backgroundImage: `linear-gradient(90deg, rgba(15, 20, 28, 0.88) 12%, rgba(15, 20, 28, 0.56) 55%, rgba(15, 20, 28, 0.9) 100%), url("${mapAsset.listViewIcon}")`,
                              }
                            : undefined
                        }
                      >
                        <strong>{m.label}</strong>
                        <div style={{ textAlign: 'right' }}>
                          <div
                            className="mono"
                            style={{
                              fontWeight: 700,
                              fontSize: 14,
                              color:
                                wr >= 50 ? 'var(--accent-teal)' : 'var(--accent-crimson)',
                            }}
                          >
                            {m.winratePct !== null ? `${m.winratePct}%` : '–'}
                          </div>
                          <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                            {m.wins}W – {m.losses}L
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </aside>

          {/* === MAIN COLUMN === */}
          <div className="dashboard-main-col">
            {/* Overview Hero Stats Card */}
            <section className="card overview-card">
              <div className="overview-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <RankIcon
                      tierId={data.player.currentTierId}
                      tierName={data.player.currentTierName}
                      size={44}
                    />
                    <div>
                      <span className="meta-label">Competitive Rating</span>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 700 }}>
                        {data.player.currentTierName ?? 'Unrated'}
                      </div>
                    </div>
                  </div>
                  <div className="overview-divider" />
                  <div>
                    <span className="meta-label">Level</span>
                    <div className="mono" style={{ fontSize: 20, fontWeight: 700 }}>
                      {data.player.accountLevel ?? '–'}
                    </div>
                  </div>
                  <div className="overview-divider" />
                  <WinLossDonut wins={data.summary.wins} losses={data.summary.losses} />
                </div>
              </div>

              {/* 4 Primary Hero KPI Cards */}
              <div className="hero-kpi-grid">
                <div className="hero-kpi-card">
                  <span className="hero-kpi-rail" style={{ background: 'var(--accent-blue)' }} />
                  <span className="kpi-label">Damage / Round</span>
                  <span className="hero-kpi-val mono">{data.summary.adr.toFixed(1)}</span>
                </div>
                <div className="hero-kpi-card">
                  <span
                    className="hero-kpi-rail"
                    style={{
                      background:
                        data.summary.kd >= 1 ? 'var(--accent-teal)' : 'var(--accent-crimson)',
                    }}
                  />
                  <span className="kpi-label">K/D Ratio</span>
                  <span className="hero-kpi-val mono">{data.summary.kd.toFixed(2)}</span>
                </div>
                <div className="hero-kpi-card">
                  <span className="hero-kpi-rail" style={{ background: 'var(--accent-amber)' }} />
                  <span className="kpi-label">Headshot %</span>
                  <span className="hero-kpi-val mono">
                    {data.summary.headshotPct !== null ? `${data.summary.headshotPct}%` : '–'}
                  </span>
                </div>
                <div className="hero-kpi-card">
                  <span
                    className="hero-kpi-rail"
                    style={{
                      background:
                        (data.summary.winratePct ?? 0) >= 50
                          ? 'var(--accent-teal)'
                          : 'var(--accent-crimson)',
                    }}
                  />
                  <span className="kpi-label">Win %</span>
                  <span className="hero-kpi-val mono">
                    {data.summary.winratePct !== null ? `${data.summary.winratePct}%` : '–'}
                  </span>
                </div>
              </div>

              {/* 6 Secondary Compact Stats */}
              <div className="secondary-stats-grid">
                <div className="sec-stat">
                  <span className="sec-stat-label">ACS</span>
                  <strong className="mono">{data.summary.acs.toFixed(1)}</strong>
                </div>
                <div className="sec-stat">
                  <span className="sec-stat-label">KAST</span>
                  <strong className="mono">
                    {data.summary.kastPct !== null ? `${data.summary.kastPct}%` : '–'}
                  </strong>
                </div>
                <div className="sec-stat">
                  <span className="sec-stat-label">KDA Ratio</span>
                  <strong className="mono">{data.summary.kda.toFixed(2)}</strong>
                </div>
                <div className="sec-stat">
                  <span className="sec-stat-label">Kills</span>
                  <strong className="mono">{data.summary.kills.toLocaleString('en-US')}</strong>
                </div>
                <div className="sec-stat">
                  <span className="sec-stat-label">Deaths</span>
                  <strong className="mono">{data.summary.deaths.toLocaleString('en-US')}</strong>
                </div>
                <div className="sec-stat">
                  <span className="sec-stat-label">Assists</span>
                  <strong className="mono">{data.summary.assists.toLocaleString('en-US')}</strong>
                </div>
              </div>
            </section>

            {/* Top Agents Table with Official Portraits */}
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Top Agents</h2>
                <span className="rail-sub">{data.byAgent.length} played</span>
              </div>

              {data.byAgent.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
                  No matches in this filter.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Agent</th>
                        <th>Matches</th>
                        <th>Win %</th>
                        <th>K/D</th>
                        <th>ADR</th>
                        <th>ACS</th>
                        <th>KAST</th>
                        <th>Best Map</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.byAgent.map((row) => {
                        const wr = row.winratePct ?? 0;
                        return (
                          <tr key={row.key}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <AgentPortrait agentName={row.label} size={34} />
                                <div>
                                  <strong>{row.label}</strong>
                                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                    {row.wins}W – {row.losses}L
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="mono">{row.matchesPlayed}</td>
                            <td
                              className="mono"
                              style={{
                                color: wr >= 50 ? 'var(--accent-teal)' : 'var(--accent-crimson)',
                                fontWeight: 700,
                              }}
                            >
                              {row.winratePct !== null ? `${row.winratePct}%` : '–'}
                            </td>
                            <td className="mono">{row.kd.toFixed(2)}</td>
                            <td className="mono">{row.adr.toFixed(1)}</td>
                            <td className="mono">{row.acs.toFixed(1)}</td>
                            <td className="mono">
                              {row.kastPct !== null ? `${row.kastPct}%` : '–'}
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              {row.bestMapName ? (
                                <span style={{ fontSize: 12.5 }}>
                                  <strong>{row.bestMapName}</strong>{' '}
                                  <span
                                    className="mono"
                                    style={{ color: 'var(--accent-teal)', fontWeight: 600 }}
                                  >
                                    {row.bestMapWinratePct ?? 0}% WR
                                  </span>
                                </span>
                              ) : (
                                '–'
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* RR Progression Chart */}
            <RrHistoryChart points={data.mmrHistory} onSelectMatch={onOpenMatch} />

            {/* Recent Matches (Form Strip + Day-Grouped Match Feed) */}
            <section className="card">
              <div className="card-header">
                <h2 className="card-title">Recent Matches ({data.recentMatches.length})</h2>
                <span className="rail-sub">Click any match for full scoreboard & rounds</span>
              </div>

              {data.recentMatches.length === 0 ? (
                <div className="empty-state">
                  <h3>No matches in this filter</h3>
                  <p>Adjust your Timeframe or Act filter above, or sync more Competitive games.</p>
                </div>
              ) : (
                <>
                  {/* Quick Form Strip */}
                  <div className="form-strip">
                    {data.recentMatches.slice(0, 8).map((m) => (
                      <button
                        key={m.matchId}
                        type="button"
                        className={`form-tile form-${m.result}`}
                        onClick={() => onOpenMatch(m.matchId)}
                        title={`${m.mapName} (${m.agentName})`}
                      >
                        <span className="form-tile-time">{formatRelativeTime(m.startedAt)}</span>
                        <strong className="mono form-tile-score">
                          <span style={{ color: 'var(--accent-teal)' }}>{m.teamRoundsWon}</span>
                          <span style={{ color: 'var(--text-muted)' }}> : </span>
                          <span style={{ color: 'var(--accent-crimson)' }}>{m.enemyRoundsWon}</span>
                        </strong>
                        <span className="mono form-tile-kd">K/D {m.kd.toFixed(1)}</span>
                      </button>
                    ))}
                  </div>

                  {/* Day-Grouped Match Feed */}
                  <div className="day-groups">
                    {groupedMatches.map((group) => (
                      <div key={group.dayKey} className="day-group">
                        <div className="day-group-header">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <strong style={{ fontSize: 14.5 }}>{group.dayLabel}</strong>
                            <span className="badge badge-muted mono">{group.matches.length}</span>
                            <span className="mono" style={{ fontSize: 12.5 }}>
                              <span style={{ color: 'var(--accent-teal)', fontWeight: 700 }}>
                                {group.wins}W
                              </span>{' '}
                              <span style={{ color: 'var(--text-muted)' }}>//</span>{' '}
                              <span style={{ color: 'var(--accent-crimson)', fontWeight: 700 }}>
                                {group.losses}L
                              </span>
                            </span>
                          </div>
                          <div className="day-group-summary mono">
                            <span>K/D {group.avgKd}</span>
                            <span>
                              {group.kills}K / {group.deaths}D / {group.assists}A
                            </span>
                            <span>ACS {group.avgAcs}</span>
                          </div>
                        </div>

                        <div className="match-list">
                          {group.matches.map((m) => (
                            <button
                              key={m.matchId}
                              type="button"
                              className={`tracker-match-row tracker-match-${m.result}`}
                              onClick={() => onOpenMatch(m.matchId)}
                            >
                              <div className="tm-left">
                                <AgentPortrait agentName={m.agentName} size={42} />
                                <div style={{ textAlign: 'left' }}>
                                  <div className="tm-sub">
                                    {formatRelativeTime(m.startedAt)} // {m.queueName}
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                                    <strong style={{ fontSize: 15.5 }}>{m.mapName}</strong>
                                    <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                      {m.seasonShort}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="tm-mid">
                                <RankIcon tierId={m.tierId} tierName={m.tierName} size={28} />
                                <div className="tm-score-block">
                                  <span className="stat-mini-label">Score</span>
                                  <strong className="mono" style={{ fontSize: 16 }}>
                                    <span
                                      style={{
                                        color:
                                          m.result === 'win'
                                            ? 'var(--accent-teal)'
                                            : 'var(--accent-crimson)',
                                      }}
                                    >
                                      {m.teamRoundsWon}
                                    </span>
                                    <span style={{ color: 'var(--text-muted)' }}> : </span>
                                    <span>{m.enemyRoundsWon}</span>
                                  </strong>
                                </div>
                                {m.rrChange !== null && (
                                  <span
                                    className={`badge ${m.rrChange >= 0 ? 'badge-teal' : 'badge-crimson'} mono`}
                                  >
                                    {m.rrChange >= 0 ? `+${m.rrChange}` : m.rrChange} RR
                                  </span>
                                )}
                              </div>

                              <div className="tm-stats mono">
                                <div>
                                  <span className="stat-mini-label">K/D</span>
                                  <strong
                                    style={{
                                      color:
                                        m.kd >= 1
                                          ? 'var(--accent-teal)'
                                          : 'var(--accent-crimson)',
                                    }}
                                  >
                                    {m.kd.toFixed(1)}
                                  </strong>
                                </div>
                                <div>
                                  <span className="stat-mini-label">K / D / A</span>
                                  <strong>
                                    {m.kills}/{m.deaths}/{m.assists}
                                  </strong>
                                </div>
                                <div>
                                  <span className="stat-mini-label">DDΔ</span>
                                  <strong
                                    style={{
                                      color:
                                        m.damageDeltaPerRound >= 0
                                          ? 'var(--accent-teal)'
                                          : 'var(--accent-crimson)',
                                    }}
                                  >
                                    {m.damageDeltaPerRound >= 0
                                      ? `+${m.damageDeltaPerRound}`
                                      : m.damageDeltaPerRound}
                                  </strong>
                                </div>
                                <div>
                                  <span className="stat-mini-label">HS%</span>
                                  <strong>
                                    {m.headshotPct !== null ? `${Math.round(m.headshotPct)}%` : '–'}
                                  </strong>
                                </div>
                                <div>
                                  <span className="stat-mini-label">ACS</span>
                                  <strong>{m.acs.toFixed(0)}</strong>
                                </div>
                                <div>
                                  <span className="stat-mini-label">KAST</span>
                                  <strong>
                                    {m.kastPct !== null ? `${Math.round(m.kastPct)}%` : '–'}
                                  </strong>
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
}
