import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Brain,
  Coins,
  Filter,
  Flame,
  Info,
  Settings,
  Shield,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  PlayerAnalysisResponse,
  StrengthWeaknessItem,
  TiltBucket,
  TimeframeFilter,
  TrackedPlayer,
  TrendPoint,
} from '@valtracker/shared';
import { api, ApiClientError } from '../api/client.js';

interface AnalysisPageProps {
  players: TrackedPlayer[];
  selectedPuuid: string;
  onSelectPlayer: (puuid: string) => void;
  onGoToPlayers: () => void;
  onGoToSettings: () => void;
}

type AnalysisSubTab = 'trends' | 'rounds' | 'tilt';

const TIMEFRAME_LABELS: Record<TimeframeFilter, string> = {
  all: 'All Time',
  '90d': 'Last 90 days',
  '30d': 'Last 30 days',
  '7d': 'Last 7 days',
};

function formatDelta(val: number | null, suffix = '', decimals = 1): string {
  if (val === null) return '–';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(decimals)}${suffix}`;
}

function DeltaBadge({ val, suffix = '', decimals = 1 }: { val: number | null; suffix?: string; decimals?: number }) {
  if (val === null) return <span className="badge badge-muted">–</span>;
  const cls = val > 0 ? 'badge-teal' : val < 0 ? 'badge-crimson' : 'badge-muted';
  return <span className={`badge ${cls} mono`}>{formatDelta(val, suffix, decimals)}</span>;
}

function RollingAcsChart({ series }: { series: TrendPoint[] }) {
  if (series.length < 2) {
    return (
      <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
        Need at least 2 matches to plot a rolling ACS trend.
      </p>
    );
  }

  const width = 760;
  const height = 190;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = series.flatMap((p) => [p.acs, p.rollingAcs]);
  const minV = Math.max(0, Math.min(...vals) - 25);
  const maxV = Math.max(...vals) + 25;
  const span = Math.max(1, maxV - minV);

  const mapPt = (idx: number, v: number) => ({
    x: padL + (idx / (series.length - 1)) * plotW,
    y: padT + plotH - ((v - minV) / span) * plotH,
  });

  const rollingPath = series
    .map((p, idx) => {
      const { x, y } = mapPt(idx, p.rollingAcs);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const yTicks = [0, 0.5, 1].map((t) => ({
    y: padT + plotH - t * plotH,
    label: Math.round(minV + t * span),
  }));

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="rr-chart-svg" role="img" aria-label="Rolling ACS trend">
        {yTicks.map((tick) => (
          <g key={tick.label}>
            <line
              x1={padL}
              x2={width - padR}
              y1={tick.y}
              y2={tick.y}
              stroke="#233042"
              strokeDasharray="3 4"
            />
            <text
              x={padL - 8}
              y={tick.y + 4}
              textAnchor="end"
              fill="#687a92"
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {series.map((p, idx) => {
          const { x, y } = mapPt(idx, p.acs);
          return (
            <circle
              key={p.matchId}
              cx={x}
              cy={y}
              r={3.5}
              fill={p.result === 'win' ? '#2dd4bf' : '#ff4655'}
              opacity={0.75}
            >
              <title>{`${p.mapName}: ACS ${p.acs} (5-match avg ${p.rollingAcs})`}</title>
            </circle>
          );
        })}

        <path
          d={rollingPath}
          fill="none"
          stroke="#60a5fa"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
        <span>Blue line: 5-match rolling ACS</span>
        <span>Teal dot: Win · Crimson dot: Loss</span>
      </div>
    </div>
  );
}

function StrengthTable({
  title,
  items,
  minSample,
}: {
  title: string;
  items: StrengthWeaknessItem[];
  minSample: number;
}) {
  return (
    <section className="card">
      <div className="card-header">
        <h3 className="card-title">{title}</h3>
        <span className="badge badge-muted">Min sample: {minSample} matches</span>
      </div>

      {items.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
          No matches in this filter.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Matches</th>
                <th>Winrate</th>
                <th>K/D</th>
                <th>ACS</th>
                <th>Assessment</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.key}>
                  <td>
                    <strong>{item.label}</strong>
                  </td>
                  <td className="mono">
                    {item.matchesPlayed}{' '}
                    <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                      ({item.wins}W-{item.losses}L)
                    </span>
                  </td>
                  <td className="mono">
                    {item.sampleSufficient && item.winratePct !== null
                      ? `${item.winratePct}%`
                      : '–'}
                  </td>
                  <td className="mono">{item.sampleSufficient ? item.kd.toFixed(2) : '–'}</td>
                  <td className="mono">{item.sampleSufficient ? item.acs.toFixed(1) : '–'}</td>
                  <td>
                    {item.classification === 'insufficient_sample' ? (
                      <span className="badge badge-amber">
                        Insufficient sample ({item.matchesPlayed}/{minSample})
                      </span>
                    ) : item.classification === 'strength' ? (
                      <span className="badge badge-teal">
                        Strength ({formatDelta(item.deltas.winratePct, ' pp')})
                      </span>
                    ) : item.classification === 'weakness' ? (
                      <span className="badge badge-crimson">
                        Weakness ({formatDelta(item.deltas.winratePct, ' pp')})
                      </span>
                    ) : (
                      <span className="badge badge-muted">Neutral</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function TiltBucketTable({
  title,
  subtitle,
  buckets,
  minSample,
}: {
  title: string;
  subtitle: string;
  buckets: TiltBucket[];
  minSample: number;
}) {
  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">{title}</h3>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>{subtitle}</p>
        </div>
        <span className="badge badge-muted">Min sample: {minSample} matches</span>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Bucket</th>
              <th>Matches</th>
              <th>Winrate</th>
              <th>K/D</th>
              <th>ACS</th>
              <th>ADR</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((b) => (
              <tr key={b.key}>
                <td>
                  <strong>{b.label}</strong>
                </td>
                <td className="mono">
                  {b.matchesPlayed}
                  {b.matchesPlayed > 0 && (
                    <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                      {' '}
                      ({b.wins}W-{b.losses}L)
                    </span>
                  )}
                </td>
                <td className="mono">
                  {b.sampleSufficient && b.winratePct !== null ? (
                    <span
                      style={{
                        color: b.winratePct >= 50 ? 'var(--accent-teal)' : 'var(--accent-crimson)',
                        fontWeight: 600,
                      }}
                    >
                      {b.winratePct}%
                    </span>
                  ) : (
                    '–'
                  )}
                </td>
                <td className="mono">{b.sampleSufficient ? b.kd.toFixed(2) : '–'}</td>
                <td className="mono">{b.sampleSufficient ? b.acs.toFixed(1) : '–'}</td>
                <td className="mono">{b.sampleSufficient ? b.adr.toFixed(1) : '–'}</td>
                <td>
                  {b.sampleSufficient ? (
                    <span className="badge badge-blue">Observed</span>
                  ) : (
                    <span className="badge badge-amber">
                      Insufficient sample ({b.matchesPlayed}/{minSample})
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function AnalysisPage({
  players,
  selectedPuuid,
  onSelectPlayer,
  onGoToPlayers,
  onGoToSettings,
}: AnalysisPageProps) {
  const [subTab, setSubTab] = useState<AnalysisSubTab>('trends');
  const [timeframe, setTimeframe] = useState<TimeframeFilter>('all');
  const [act, setAct] = useState('');
  const [mode, setMode] = useState('');
  const [trendWindow, setTrendWindow] = useState(20);

  const [data, setData] = useState<PlayerAnalysisResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalysis = useCallback(async () => {
    if (!selectedPuuid) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPlayerAnalysis(selectedPuuid, {
        timeframe,
        act: act || undefined,
        mode: mode || undefined,
        trendWindow,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load analysis.');
    } finally {
      setLoading(false);
    }
  }, [selectedPuuid, timeframe, act, mode, trendWindow]);

  useEffect(() => {
    void loadAnalysis();
  }, [loadAnalysis]);

  if (players.length === 0) {
    return (
      <section className="card">
        <div className="empty-state">
          <Users size={34} color="var(--text-muted)" />
          <h3>No tracked players yet</h3>
          <p>Add your profile or a friend first to run trends, round analysis, and tilt checks.</p>
          <button type="button" className="btn btn-primary" style={{ marginTop: 8 }} onClick={onGoToPlayers}>
            Go to Players & Sync
          </button>
        </div>
      </section>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Player Switcher + Filters */}
      <section className="card filter-bar-card">
        <div className="player-switcher" role="tablist" aria-label="Select player for analysis">
          {players.map((p) => (
            <button
              key={p.puuid}
              type="button"
              role="tab"
              aria-selected={p.puuid === selectedPuuid}
              className={`player-pill ${p.puuid === selectedPuuid ? 'active' : ''}`}
              onClick={() => {
                setAct('');
                setMode('');
                onSelectPlayer(p.puuid);
              }}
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

        <div className="dashboard-filters">
          <div className="filter-group">
            <Filter size={14} color="var(--text-muted)" />
            <select
              aria-label="Analysis timeframe filter"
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
            aria-label="Analysis act filter"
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
            aria-label="Analysis mode filter"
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

      {/* Sub-tabs */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div className="segmented-tabs" role="tablist" aria-label="Analysis sections">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'trends'}
            className={`seg-tab ${subTab === 'trends' ? 'active' : ''}`}
            onClick={() => setSubTab('trends')}
          >
            Trends & Strengths
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'rounds'}
            className={`seg-tab ${subTab === 'rounds' ? 'active' : ''}`}
            onClick={() => setSubTab('rounds')}
          >
            Round Analysis
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'tilt'}
            className={`seg-tab ${subTab === 'tilt' ? 'active' : ''}`}
            onClick={() => setSubTab('tilt')}
          >
            Tilt Check
          </button>
        </div>

        <button type="button" className="btn btn-ghost btn-sm" onClick={onGoToSettings}>
          <Settings size={14} />
          Configure thresholds
        </button>
      </div>

      {error && (
        <div className="banner banner-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="kpi-strip">
          <div className="skeleton" style={{ height: 100 }} />
          <div className="skeleton" style={{ height: 100 }} />
          <div className="skeleton" style={{ height: 100 }} />
          <div className="skeleton" style={{ height: 100 }} />
        </div>
      ) : data && subTab === 'trends' ? (
        <>
          {/* Trend Comparison Card */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <TrendingUp size={18} color="var(--accent-teal)" />
                Performance Trend (Last {data.trends.windowSize} vs. Previous {data.trends.windowSize})
              </h2>

              <select
                aria-label="Trend comparison window"
                className="select select-compact"
                value={trendWindow}
                onChange={(e) => setTrendWindow(Number(e.target.value))}
              >
                <option value={20}>Window: 20 matches</option>
                <option value={10}>Window: 10 matches</option>
                <option value={5}>Window: 5 matches</option>
              </select>
            </div>

            {!data.trends.hasEnoughData ? (
              <div className="banner banner-warn">
                <Info size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  <strong>Insufficient sample for trend comparison:</strong> Need at least{' '}
                  <strong>{data.trends.minSampleMatches}</strong> matches in both the recent window (
                  {data.trends.recentCount}) and the previous period ({data.trends.previousCount}).
                  Keep syncing matches or pick a smaller window.
                </span>
              </div>
            ) : (
              data.trends.recent &&
              data.trends.previous &&
              data.trends.deltas && (
                <div className="metrics-grid-6">
                  <div className="kpi-tile">
                    <span className="kpi-label">Winrate</span>
                    <span className="kpi-value">
                      {data.trends.recent.winratePct !== null ? `${data.trends.recent.winratePct}%` : '–'}
                    </span>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="kpi-sub">Prev {data.trends.previous.winratePct ?? '–'}%</span>
                      <DeltaBadge val={data.trends.deltas.winratePct} suffix="%" />
                    </div>
                  </div>
                  <div className="kpi-tile">
                    <span className="kpi-label">K/D</span>
                    <span className="kpi-value">{data.trends.recent.kd.toFixed(2)}</span>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="kpi-sub">Prev {data.trends.previous.kd.toFixed(2)}</span>
                      <DeltaBadge val={data.trends.deltas.kd} decimals={2} />
                    </div>
                  </div>
                  <div className="kpi-tile">
                    <span className="kpi-label">ACS</span>
                    <span className="kpi-value">{data.trends.recent.acs.toFixed(1)}</span>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="kpi-sub">Prev {data.trends.previous.acs.toFixed(1)}</span>
                      <DeltaBadge val={data.trends.deltas.acs} />
                    </div>
                  </div>
                  <div className="kpi-tile">
                    <span className="kpi-label">ADR</span>
                    <span className="kpi-value">{data.trends.recent.adr.toFixed(1)}</span>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="kpi-sub">Prev {data.trends.previous.adr.toFixed(1)}</span>
                      <DeltaBadge val={data.trends.deltas.adr} />
                    </div>
                  </div>
                  <div className="kpi-tile">
                    <span className="kpi-label">HS%</span>
                    <span className="kpi-value">
                      {data.trends.recent.headshotPct !== null ? `${data.trends.recent.headshotPct}%` : '–'}
                    </span>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="kpi-sub">Prev {data.trends.previous.headshotPct ?? '–'}%</span>
                      <DeltaBadge val={data.trends.deltas.headshotPct} suffix="%" />
                    </div>
                  </div>
                  <div className="kpi-tile">
                    <span className="kpi-label">KAST</span>
                    <span className="kpi-value">
                      {data.trends.recent.kastPct !== null ? `${data.trends.recent.kastPct}%` : '–'}
                    </span>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="kpi-sub">Prev {data.trends.previous.kastPct ?? '–'}%</span>
                      <DeltaBadge val={data.trends.deltas.kastPct} suffix="%" />
                    </div>
                  </div>
                </div>
              )
            )}

            <div style={{ marginTop: 18 }}>
              <RollingAcsChart series={data.trends.series} />
            </div>
          </section>

          {/* Strengths & Weaknesses */}
          <div className="two-col-grid">
            <StrengthTable
              title="Agent Strengths & Weaknesses"
              items={data.strengthsWeaknesses.agents}
              minSample={data.strengthsWeaknesses.minSampleMatches}
            />
            <StrengthTable
              title="Map Strengths & Weaknesses"
              items={data.strengthsWeaknesses.maps}
              minSample={data.strengthsWeaknesses.minSampleMatches}
            />
          </div>
        </>
      ) : data && subTab === 'rounds' ? (
        <>
          {/* First Bloods & First Deaths */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Flame size={18} color="var(--accent-amber)" />
                First Engagements ({data.rounds.totalRoundsAnalyzed} rounds)
              </h2>
              <span className="badge badge-muted">
                Min sample: {data.rounds.minSampleRounds} rounds
              </span>
            </div>

            <div className="kpi-strip">
              <div className="kpi-tile">
                <span className="kpi-label">First Bloods</span>
                <span className="kpi-value" style={{ color: 'var(--accent-teal)' }}>
                  {data.rounds.firstEngagements.firstBloods}
                </span>
                <span className="kpi-sub mono">
                  {data.rounds.firstEngagements.fbRatePct ?? 0}% of rounds
                </span>
              </div>

              <div className="kpi-tile">
                <span className="kpi-label">First Deaths</span>
                <span className="kpi-value" style={{ color: 'var(--accent-crimson)' }}>
                  {data.rounds.firstEngagements.firstDeaths}
                </span>
                <span className="kpi-sub mono">
                  {data.rounds.firstEngagements.fdRatePct ?? 0}% of rounds
                </span>
              </div>

              <div className="kpi-tile">
                <span className="kpi-label">Round Winrate after FB</span>
                <span className="kpi-value">
                  {data.rounds.firstEngagements.fbSampleSufficient &&
                  data.rounds.firstEngagements.roundWinrateAfterFbPct !== null
                    ? `${data.rounds.firstEngagements.roundWinrateAfterFbPct}%`
                    : '–'}
                </span>
                <span className="kpi-sub">
                  {data.rounds.firstEngagements.fbSampleSufficient
                    ? `${data.rounds.firstEngagements.fbRoundWins}/${data.rounds.firstEngagements.firstBloods} rounds won`
                    : `Insufficient sample (${data.rounds.firstEngagements.firstBloods}/${data.rounds.minSampleRounds})`}
                </span>
              </div>

              <div className="kpi-tile">
                <span className="kpi-label">Round Winrate after FD</span>
                <span className="kpi-value">
                  {data.rounds.firstEngagements.fdSampleSufficient &&
                  data.rounds.firstEngagements.roundWinrateAfterFdPct !== null
                    ? `${data.rounds.firstEngagements.roundWinrateAfterFdPct}%`
                    : '–'}
                </span>
                <span className="kpi-sub">
                  {data.rounds.firstEngagements.fdSampleSufficient
                    ? `${data.rounds.firstEngagements.fdRoundWins}/${data.rounds.firstEngagements.firstDeaths} rounds won`
                    : `Insufficient sample (${data.rounds.firstEngagements.firstDeaths}/${data.rounds.minSampleRounds})`}
                </span>
              </div>
            </div>
          </section>

          {/* Clutches (1vX) */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Target size={18} color="var(--accent-crimson)" />
                Clutches (1vX)
              </h2>
              <span className="badge badge-blue mono">
                Total: {data.rounds.clutches.totalWins}/{data.rounds.clutches.totalAttempts} (
                {data.rounds.clutches.overallWinratePct !== null
                  ? `${data.rounds.clutches.overallWinratePct}%`
                  : '–'}
                )
              </span>
            </div>

            <div className="clutch-grid">
              {data.rounds.clutches.bySituation.map((c) => (
                <div key={c.label} className="kpi-tile">
                  <span className="kpi-label">{c.label}</span>
                  <span className="kpi-value">
                    {c.wins}/{c.attempts}
                  </span>
                  <span className="kpi-sub mono">
                    {c.winratePct !== null ? `${c.winratePct}% won` : 'No attempts'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Economy Winrates */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Coins size={18} color="var(--accent-teal)" />
                Winrate by Round Economy
              </h2>
              <span className="badge badge-muted mono">
                Eco ≤ {data.rounds.economyThresholds.ecoMaxCredits.toLocaleString('en-US')} cr · Full
                Buy ≥ {data.rounds.economyThresholds.fullBuyMinCredits.toLocaleString('en-US')} cr
              </span>
            </div>

            <div className="kpi-strip">
              {data.rounds.economy.map((ec) => (
                <div key={ec.category} className="kpi-tile">
                  <span className="kpi-label">{ec.label}</span>
                  <span
                    className="kpi-value"
                    style={{
                      color:
                        !ec.sampleSufficient || ec.winratePct === null
                          ? 'var(--text-primary)'
                          : ec.winratePct >= 50
                            ? 'var(--accent-teal)'
                            : 'var(--accent-crimson)',
                    }}
                  >
                    {ec.sampleSufficient && ec.winratePct !== null ? `${ec.winratePct}%` : '–'}
                  </span>
                  <span className="kpi-sub mono">
                    {ec.wins}W / {ec.rounds} rounds
                  </span>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {ec.thresholdDescription}
                  </span>
                  {!ec.sampleSufficient && (
                    <span className="badge badge-amber" style={{ width: 'fit-content', marginTop: 4 }}>
                      Insufficient ({ec.rounds}/{data.rounds.minSampleRounds})
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        </>
      ) : data && subTab === 'tilt' ? (
        <>
          <div className="banner banner-info">
            <Brain size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong>Correlation only:</strong> {data.tilt.disclaimer} Sessions are split whenever
              the break between matches exceeds{' '}
              <strong>{data.tilt.sessionGapMinutes} minutes</strong> ({data.tilt.totalSessions}{' '}
              {data.tilt.totalSessions === 1 ? 'session' : 'sessions'} across{' '}
              {data.tilt.totalMatchesAnalyzed} matches).
            </span>
          </div>

          <TiltBucketTable
            title="Performance After Consecutive Losses"
            subtitle="Grouped by the loss streak immediately entering each match."
            buckets={data.tilt.afterLossStreak}
            minSample={data.tilt.minSampleMatches}
          />

          <TiltBucketTable
            title="Performance by Match Position in Session"
            subtitle={`New session starts after a break longer than ${data.tilt.sessionGapMinutes} minutes (configurable in Settings).`}
            buckets={data.tilt.bySessionPosition}
            minSample={data.tilt.minSampleMatches}
          />

          <TiltBucketTable
            title="Performance by Time of Day"
            subtitle="Grouped by local match start hour."
            buckets={data.tilt.byTimeOfDay}
            minSample={data.tilt.minSampleMatches}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
            <Shield size={13} />
            <span>Buckets below {data.tilt.minSampleMatches} matches are never evaluated to avoid misleading small-sample noise.</span>
          </div>
        </>
      ) : null}
    </div>
  );
}
