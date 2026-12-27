import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Filter,
  Lightbulb,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Users,
} from 'lucide-react';
import type {
  PlayerTipsResponse,
  TimeframeFilter,
  TipCategory,
  TipItem,
  TrackedPlayer,
} from '@valtracker/shared';
import { api, ApiClientError } from '../api/client.js';

interface TipsPageProps {
  players: TrackedPlayer[];
  selectedPuuid: string;
  onSelectPlayer: (puuid: string) => void;
  onGoToPlayers: () => void;
}

const TIMEFRAME_LABELS: Record<TimeframeFilter, string> = {
  all: 'All Time',
  '90d': 'Last 90 days',
  '30d': 'Last 30 days',
  '7d': 'Last 7 days',
};

const CATEGORY_LABELS: Record<TipCategory, string> = {
  first_engagements: 'Opening Duels',
  economy: 'Economy',
  map: 'Map Pool',
  agent: 'Agent Impact',
  tilt_session: 'Session & Streak',
  combat: 'Combat Mechanics',
  trend: 'Trend',
};

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function TipCard({ tip }: { tip: TipItem }) {
  const severityMeta =
    tip.severity === 'warning'
      ? { label: 'Focus Area', cls: 'badge-crimson', Icon: AlertTriangle }
      : tip.severity === 'strength'
        ? { label: 'Strength', cls: 'badge-teal', Icon: Award }
        : { label: 'Opportunity', cls: 'badge-amber', Icon: Sparkles };

  const Icon = severityMeta.Icon;

  return (
    <article className={`tip-card tip-${tip.severity}`}>
      <div className="tip-card-top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className={`badge ${severityMeta.cls}`}>
            <Icon size={12} />
            {severityMeta.label}
          </span>
          <span className="badge badge-muted">{CATEGORY_LABELS[tip.category]}</span>
        </div>
        <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
          {tip.ruleId}
        </span>
      </div>

      <h3 className="tip-title">{tip.title}</h3>
      <p className="tip-message">{tip.message}</p>

      <div className="tip-evidence">
        <div className="evidence-cell">
          <span className="meta-label">{tip.evidence.metricLabel}</span>
          <span className="meta-value">{tip.evidence.metricValue}</span>
        </div>
        <div className="evidence-cell">
          <span className="meta-label">Sample Size</span>
          <span className="meta-value">
            {tip.evidence.sampleSize} {tip.evidence.sampleUnit}
          </span>
        </div>
        {tip.evidence.comparisonValue && (
          <div className="evidence-cell">
            <span className="meta-label">Reference</span>
            <span className="meta-value" style={{ color: 'var(--text-secondary)' }}>
              {tip.evidence.comparisonValue}
            </span>
          </div>
        )}
      </div>
    </article>
  );
}

export function TipsPage({
  players,
  selectedPuuid,
  onSelectPlayer,
  onGoToPlayers,
}: TipsPageProps) {
  const [timeframe, setTimeframe] = useState<TimeframeFilter>('all');
  const [act, setAct] = useState('');
  const [showRules, setShowRules] = useState(false);

  const [data, setData] = useState<PlayerTipsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadTips = useCallback(async () => {
    if (!selectedPuuid) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    setAiError(null);
    try {
      const res = await api.getPlayerTips(selectedPuuid, {
        timeframe,
        act: act || undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load tips.');
    } finally {
      setLoading(false);
    }
  }, [selectedPuuid, timeframe, act]);

  useEffect(() => {
    void loadTips();
  }, [loadTips]);

  const handleGenerateAiTips = async (forceRefresh: boolean) => {
    if (!selectedPuuid) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await api.generateAiTips(selectedPuuid, {
        timeframe,
        act: act || undefined,
        forceRefresh,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              ai: {
                ...prev.ai,
                cachedTips: res.tips,
                cachedAt: res.generatedAt,
                isStale: false,
              },
            }
          : prev,
      );
    } catch (err) {
      setAiError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to generate AI tips from Gemini.',
      );
    } finally {
      setAiBusy(false);
    }
  };

  if (players.length === 0) {
    return (
      <section className="card">
        <div className="empty-state">
          <Users size={34} color="var(--text-muted)" />
          <h3>No tracked players yet</h3>
          <p>Add your profile or a consented friend first to generate data-backed tips.</p>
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Player Switcher + Filters */}
      <section className="card filter-bar-card">
        <div className="player-switcher" role="tablist" aria-label="Select player for tips">
          {players.map((p) => (
            <button
              key={p.puuid}
              type="button"
              role="tab"
              aria-selected={p.puuid === selectedPuuid}
              className={`player-pill ${p.puuid === selectedPuuid ? 'active' : ''}`}
              onClick={() => {
                setAct('');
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
              aria-label="Tips timeframe filter"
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
            aria-label="Tips act filter"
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
        </div>
      </section>

      {error && (
        <div className="banner banner-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="two-col-grid">
          <div className="skeleton" style={{ height: 170 }} />
          <div className="skeleton" style={{ height: 170 }} />
        </div>
      ) : data ? (
        <>
          {/* Rule-Based Tips (Always Available, Local, Zero LLM) */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Lightbulb size={18} color="var(--accent-amber)" />
                Rule-Based Coaching Insights ({data.tips.length})
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="badge badge-teal">{data.providerDisplayName} · Local</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowRules((v) => !v)}
                >
                  <Sliders size={13} />
                  Rule thresholds
                  {showRules ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              </div>
            </div>

            {showRules && (
              <div className="rules-drawer">
                <div className="rules-grid mono">
                  <div>Min sample (matches): <strong>{data.rulesConfig.minMatches}</strong></div>
                  <div>Min sample (rounds): <strong>{data.rulesConfig.minRounds}</strong></div>
                  <div>Map First Death alert: <strong>≥ {data.rulesConfig.mapHighFirstDeathRatePct}%</strong> (min {data.rulesConfig.mapMinRoundsForFirstDeaths} rounds)</div>
                  <div>Overall First Death alert: <strong>≥ {data.rulesConfig.overallHighFirstDeathRatePct}%</strong></div>
                  <div>Low Pistol winrate: <strong>≤ {data.rulesConfig.lowPistolWinratePct}%</strong></div>
                  <div>Low Full-Buy winrate: <strong>≤ {data.rulesConfig.lowFullBuyWinratePct}%</strong></div>
                  <div>Low KAST: <strong>&lt; {data.rulesConfig.lowKastPct}%</strong></div>
                  <div>Low Headshot %: <strong>&lt; {data.rulesConfig.lowHeadshotPct}%</strong></div>
                  <div>Session / Streak drop: <strong>≥ {data.rulesConfig.sessionDropWinratePp} pp</strong></div>
                  <div>ACS trend dip: <strong>≤ {data.rulesConfig.negativeTrendAcsDelta} ACS</strong></div>
                </div>
              </div>
            )}

            {data.tips.length === 0 ? (
              <div className="empty-state">
                <CheckCircle2 size={32} color="var(--accent-teal)" />
                <h3>No rule-based flags in this filter</h3>
                <p>
                  Either all metrics with sufficient sample size are currently within target ranges,
                  or more Competitive matches are needed to meet the minimum sample guard (
                  {data.rulesConfig.minMatches} matches / {data.rulesConfig.minRounds} rounds).
                </p>
              </div>
            ) : (
              <div className="tips-grid">
                {data.tips.map((tip) => (
                  <TipCard key={tip.id} tip={tip} />
                ))}
              </div>
            )}
          </section>

          {/* Optional Gemini AI Coach (On-Demand + Cached + Anonymized Only) */}
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Sparkles size={18} color="var(--accent-blue)" />
                AI Coach (Gemini · Optional)
              </h2>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="badge badge-muted">
                  <ShieldCheck size={12} />
                  Aggregated numbers only · No Riot IDs sent
                </span>
                {data.ai.configured ? (
                  <span className="badge badge-blue mono">{data.ai.model}</span>
                ) : (
                  <span className="badge badge-muted">Not configured</span>
                )}
              </div>
            </div>

            {!data.ai.configured ? (
              <div className="banner banner-info">
                <Sparkles size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  <strong>Optional Gemini AI Tips are inactive:</strong> The app works completely
                  without a Gemini key. To enable on-demand AI tips on the Google AI Studio Free
                  Tier, set <code className="mono">GEMINI_API_KEY</code> and{' '}
                  <code className="mono">GEMINI_MODEL</code> in <code className="mono">.env</code>{' '}
                  and restart the backend.
                </span>
              </div>
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    flexWrap: 'wrap',
                    marginBottom: 16,
                  }}
                >
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    {data.ai.cachedAt ? (
                      <span>
                        Cached insights generated on{' '}
                        <strong className="mono">{formatDateTime(data.ai.cachedAt)}</strong>
                        {data.ai.isStale && (
                          <span className="badge badge-amber" style={{ marginLeft: 8 }}>
                            New data available – refresh recommended
                          </span>
                        )}
                      </span>
                    ) : (
                      <span>
                        AI tips are generated strictly on button click and cached locally in SQLite.
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={aiBusy}
                    onClick={() => void handleGenerateAiTips(Boolean(data.ai.cachedTips))}
                  >
                    <RefreshCw size={14} className={aiBusy ? 'spin' : ''} />
                    {aiBusy
                      ? 'Generating with Gemini…'
                      : data.ai.cachedTips
                        ? 'Regenerate AI Tips'
                        : 'Generate AI Tips'}
                  </button>
                </div>

                {aiError && (
                  <div className="banner banner-error" style={{ marginBottom: 14 }} role="alert">
                    <AlertCircle size={18} />
                    <span>{aiError}</span>
                  </div>
                )}

                {data.ai.cachedTips === null ? (
                  <div className="empty-state" style={{ padding: '24px 16px' }}>
                    <h3>No AI tips generated yet for this filter</h3>
                    <p>
                      Click <strong>Generate AI Tips</strong> to send only your anonymized
                      aggregated statistics to Gemini (<code className="mono">{data.ai.model}</code>
                      ) and cache the resulting grounded insights.
                    </p>
                  </div>
                ) : data.ai.cachedTips.length === 0 ? (
                  <div className="empty-state" style={{ padding: '24px 16px' }}>
                    <h3>Not enough data for AI coaching insights</h3>
                    <p>
                      Need at least {data.rulesConfig.minMatches} Competitive matches in this filter
                      before Gemini generates grounded tips.
                    </p>
                  </div>
                ) : (
                  <div className="tips-grid">
                    {data.ai.cachedTips.map((tip) => (
                      <TipCard key={tip.id} tip={tip} />
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
