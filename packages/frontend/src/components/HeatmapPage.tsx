import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Crosshair, Filter, Layers, MapPin, Users } from 'lucide-react';
import type {
  HeatmapKillPositionMode,
  HeatmapSideFilter,
  PlayerHeatmapResponse,
  TimeframeFilter,
  TrackedPlayer,
} from '@valtracker/shared';
import { api, ApiClientError } from '../api/client.js';
import { MinimapCanvas, type HeatmapLayerMode } from './MinimapCanvas.js';

interface HeatmapPageProps {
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

export function HeatmapPage({
  players,
  selectedPuuid,
  onSelectPlayer,
  onGoToPlayers,
}: HeatmapPageProps) {
  const [selectedMap, setSelectedMap] = useState('');
  const [agent, setAgent] = useState('');
  const [side, setSide] = useState<HeatmapSideFilter>('all');
  const [timeframe, setTimeframe] = useState<TimeframeFilter>('all');
  const [killPosition, setKillPosition] = useState<HeatmapKillPositionMode>('killer');

  const [layerMode, setLayerMode] = useState<HeatmapLayerMode>('both');
  const [showHeatGlow, setShowHeatGlow] = useState(true);
  const [showExactPins, setShowExactPins] = useState(true);
  const [showCallouts, setShowCallouts] = useState(false);

  const [data, setData] = useState<PlayerHeatmapResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHeatmap = useCallback(async () => {
    if (!selectedPuuid) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPlayerHeatmap(selectedPuuid, {
        map: selectedMap || undefined,
        agent: agent || undefined,
        side,
        timeframe,
        killPosition,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load heatmap.');
    } finally {
      setLoading(false);
    }
  }, [selectedPuuid, selectedMap, agent, side, timeframe, killPosition]);

  useEffect(() => {
    void loadHeatmap();
  }, [loadHeatmap]);

  if (players.length === 0) {
    return (
      <section className="card">
        <div className="empty-state">
          <Users size={34} color="var(--text-muted)" />
          <h3>No tracked players yet</h3>
          <p>Add your profile or a consented friend first to view Kill & Death heatmaps.</p>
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

  const activeMapName = data?.filters.map ?? selectedMap;
  const kdRatio =
    data && data.summary.totalKills + data.summary.totalDeaths > 0
      ? (data.summary.totalKills / Math.max(1, data.summary.totalDeaths)).toFixed(2)
      : '–';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Player Switcher + Primary Filters */}
      <section className="card filter-bar-card">
        <div className="player-switcher" role="tablist" aria-label="Select player for heatmap">
          {players.map((p) => (
            <button
              key={p.puuid}
              type="button"
              role="tab"
              aria-selected={p.puuid === selectedPuuid}
              className={`player-pill ${p.puuid === selectedPuuid ? 'active' : ''}`}
              onClick={() => {
                setSelectedMap('');
                setAgent('');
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
              aria-label="Heatmap map selector"
              className="select select-compact"
              value={activeMapName}
              onChange={(e) => setSelectedMap(e.target.value)}
            >
              {data?.availableMaps.map((m) => (
                <option key={m.mapName} value={m.mapName}>
                  {m.mapName} ({m.matchCount})
                </option>
              ))}
            </select>
          </div>

          <select
            aria-label="Heatmap agent filter"
            className="select select-compact"
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
          >
            <option value="">All Agents</option>
            {data?.availableAgents.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <select
            aria-label="Heatmap side filter"
            className="select select-compact"
            value={side}
            onChange={(e) => setSide(e.target.value as HeatmapSideFilter)}
          >
            <option value="all">Both Sides</option>
            <option value="attack">Attack</option>
            <option value="defense">Defense</option>
          </select>

          <select
            aria-label="Heatmap timeframe filter"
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
      </section>

      {error && (
        <div className="banner banner-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="skeleton" style={{ height: 480 }} />
      ) : !data || !data.selectedMap ? (
        <section className="card">
          <div className="empty-state">
            <MapPin size={34} color="var(--text-muted)" />
            <h3>No map data available in this filter</h3>
            <p>
              Sync matches or widen the timeframe filter to plot kill and death positions on the
              minimap.
            </p>
          </div>
        </section>
      ) : (
        <div className="heatmap-layout">
          {/* Left: Minimap Canvas */}
          <section className="card heatmap-canvas-card">
            <div className="card-header">
              <h2 className="card-title">
                <MapPin size={18} color="var(--accent-crimson)" />
                {data.selectedMap.displayName}
                <span className="badge badge-muted">
                  {side === 'all' ? 'Attack & Defense' : side === 'attack' ? 'Attack' : 'Defense'}
                </span>
              </h2>

              <div className="segmented-tabs" role="tablist" aria-label="Event visibility">
                <button
                  type="button"
                  role="tab"
                  aria-selected={layerMode === 'both'}
                  className={`seg-tab ${layerMode === 'both' ? 'active' : ''}`}
                  onClick={() => setLayerMode('both')}
                >
                  Both
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={layerMode === 'kills'}
                  className={`seg-tab ${layerMode === 'kills' ? 'active' : ''}`}
                  onClick={() => setLayerMode('kills')}
                >
                  Kills ({data.summary.totalKills})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={layerMode === 'deaths'}
                  className={`seg-tab ${layerMode === 'deaths' ? 'active' : ''}`}
                  onClick={() => setLayerMode('deaths')}
                >
                  Deaths ({data.summary.totalDeaths})
                </button>
              </div>
            </div>

            <MinimapCanvas
              map={data.selectedMap}
              points={data.points}
              layerMode={layerMode}
              showHeatGlow={showHeatGlow}
              showExactPins={showExactPins}
              showCallouts={showCallouts}
            />

            <div className="heatmap-legend">
              <span className="legend-item">
                <span className="team-dot" style={{ background: 'var(--accent-teal)' }} />
                Kills ({killPosition === 'killer' ? 'your position' : 'victim position'})
              </span>
              <span className="legend-item">
                <span className="team-dot" style={{ background: 'var(--accent-crimson)' }} />
                Deaths (where you died)
              </span>
              {showCallouts && (
                <span className="legend-item">
                  <span className="team-dot" style={{ background: 'var(--accent-amber)' }} />
                  Official valorant-api.com callouts
                </span>
              )}
            </div>
          </section>

          {/* Right: Controls & Summary */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <section className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <Crosshair size={17} color="var(--accent-teal)" />
                  Filtered Summary
                </h3>
              </div>

              <div className="player-meta-grid">
                <div className="meta-item">
                  <span className="meta-label">Matches on Map</span>
                  <span className="meta-value">{data.summary.matchesMatched}</span>
                </div>
                <div className="meta-item">
                  <span className="meta-label">Filtered K/D</span>
                  <span className="meta-value">{kdRatio}</span>
                </div>
                <div className="meta-item">
                  <span className="meta-label">Kills Plotted</span>
                  <span className="meta-value" style={{ color: 'var(--accent-teal)' }}>
                    {data.summary.totalKills}
                  </span>
                </div>
                <div className="meta-item">
                  <span className="meta-label">Deaths Plotted</span>
                  <span className="meta-value" style={{ color: 'var(--accent-crimson)' }}>
                    {data.summary.totalDeaths}
                  </span>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <Layers size={17} color="var(--accent-blue)" />
                  Display Options
                </h3>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="field">
                  <label htmlFor="kill-pos-select">Kill Marker Position</label>
                  <select
                    id="kill-pos-select"
                    className="select"
                    value={killPosition}
                    onChange={(e) => setKillPosition(e.target.value as HeatmapKillPositionMode)}
                  >
                    <option value="killer">My Position (where I stood)</option>
                    <option value="victim">Victim Position (where enemy died)</option>
                  </select>
                </div>

                <label className="toggle-row">
                  <input
                    type="checkbox"
                    checked={showHeatGlow}
                    onChange={(e) => setShowHeatGlow(e.target.checked)}
                  />
                  <span>Show density heat glow</span>
                </label>

                <label className="toggle-row">
                  <input
                    type="checkbox"
                    checked={showExactPins}
                    onChange={(e) => setShowExactPins(e.target.checked)}
                  />
                  <span>Show exact event pins</span>
                </label>

                <label className="toggle-row">
                  <input
                    type="checkbox"
                    checked={showCallouts}
                    onChange={(e) => setShowCallouts(e.target.checked)}
                  />
                  <span>Show map callout labels (alignment check)</span>
                </label>
              </div>

              <p style={{ margin: '14px 0 0', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Coordinates are projected using <code className="mono">valorant-api.com</code>{' '}
                multipliers (<code className="mono">normX = worldY · xMult + xAdd</code>,{' '}
                <code className="mono">normY = worldX · yMult + yAdd</code>).
              </p>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
