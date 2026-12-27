import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  LineChart,
  Lightbulb,
  MapPin,
  Users,
  UserCheck,
  Settings,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  Radio,
} from 'lucide-react';
import type {
  AppSettings,
  StoredMatchSummary,
  SyncRunRecord,
  SystemStatusResponse,
  TrackedPlayer,
  UpdateSettingsRequest,
  ValorantPlatform,
  ValorantRegion,
} from '@valtracker/shared';
import { api, ApiClientError } from './api/client.js';
import { AddPlayerForm } from './components/AddPlayerForm.js';
import { PlayerCard } from './components/PlayerCard.js';
import { ConfirmRemoveModal } from './components/ConfirmRemoveModal.js';
import { StoredMatchesList } from './components/StoredMatchesList.js';
import { SyncRunsList } from './components/SyncRunsList.js';
import { SettingsPanel } from './components/SettingsPanel.js';
import { DashboardPage } from './components/DashboardPage.js';
import { MatchDetailPage } from './components/MatchDetailPage.js';
import { AnalysisPage } from './components/AnalysisPage.js';
import { FriendsComparisonPage } from './components/FriendsComparisonPage.js';
import { HeatmapPage } from './components/HeatmapPage.js';
import { TipsPage } from './components/TipsPage.js';

type ActiveTab = 'dashboard' | 'analysis' | 'heatmaps' | 'tips' | 'friends' | 'players' | 'settings';

interface BannerMessage {
  kind: 'success' | 'error' | 'warn' | 'info';
  text: string;
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [dashboardPuuid, setDashboardPuuid] = useState('');

  const [status, setStatus] = useState<SystemStatusResponse | null>(null);
  const [players, setPlayers] = useState<TrackedPlayer[]>([]);
  const [matches, setMatches] = useState<StoredMatchSummary[]>([]);
  const [syncRuns, setSyncRuns] = useState<SyncRunRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [selectedMatchPuuid, setSelectedMatchPuuid] = useState('');

  const [loading, setLoading] = useState(true);
  const [syncingBusy, setSyncingBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [banner, setBanner] = useState<BannerMessage | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TrackedPlayer | null>(null);
  const [removingBusy, setRemovingBusy] = useState(false);

  const loadAll = useCallback(async (matchFilterPuuid?: string) => {
    try {
      setLoadError(null);
      const filterPuuid = matchFilterPuuid ?? selectedMatchPuuid;
      const [nextStatus, nextPlayers, nextMatches, nextRuns, nextSettings] = await Promise.all([
        api.getStatus(),
        api.getPlayers(),
        api.getStoredMatches(filterPuuid || undefined, 50),
        api.getSyncRuns(15),
        api.getSettings(),
      ]);
      setStatus(nextStatus);
      setPlayers(nextPlayers);
      setMatches(nextMatches);
      setSyncRuns(nextRuns);
      setSettings(nextSettings);

      setDashboardPuuid((current) => {
        if (current && nextPlayers.some((p) => p.puuid === current)) {
          return current;
        }
        const preferred = nextPlayers.find((p) => p.isSelf) ?? nextPlayers[0];
        return preferred?.puuid ?? '';
      });

      // On first load with 0 players, show Players & Sync so the user can add their Riot ID immediately
      setActiveTab((prev) => {
        if (loading && nextPlayers.length === 0 && prev === 'dashboard') {
          return 'players';
        }
        return prev;
      });
    } catch (err) {
      setLoadError(
        err instanceof ApiClientError
          ? err.message
          : 'Backend unreachable. Please make sure the server is running on port 3001.',
      );
    } finally {
      setLoading(false);
    }
  }, [selectedMatchPuuid, loading]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSelectMatchFilter = async (puuid: string) => {
    setSelectedMatchPuuid(puuid);
    try {
      const nextMatches = await api.getStoredMatches(puuid || undefined, 50);
      setMatches(nextMatches);
    } catch {
      // ignore transient filter error
    }
  };

  const handleAddPlayer = async (payload: {
    riotId: string;
    isSelf: boolean;
    consentConfirmed: boolean;
    region: ValorantRegion;
    platform: ValorantPlatform;
  }) => {
    setBanner(null);
    const res = await api.addPlayer(payload);
    setBanner({
      kind: res.sync.status === 'error' ? 'warn' : 'success',
      text:
        res.sync.status === 'error'
          ? `${res.player.riotName}#${res.player.riotTag} was added, but initial sync reported: ${res.sync.errors[0]?.message ?? 'Error'}`
          : `Added ${res.player.riotName}#${res.player.riotTag} (${res.sync.matchesAdded} new matches saved, ${res.sync.matchesSkipped} already stored).`,
    });
    setDashboardPuuid(res.player.puuid);
    await loadAll();
  };

  const handleSyncAll = async () => {
    setSyncingBusy(true);
    setBanner(null);
    try {
      const res = await api.syncAll();
      if (res.status === 'error') {
        const first = res.errors[0];
        setBanner({
          kind: first?.code === 'RATE_LIMITED' ? 'warn' : 'error',
          text: first?.message ?? 'Sync failed.',
        });
      } else if (res.status === 'partial') {
        setBanner({
          kind: 'warn',
          text: `Partially synced: +${res.matchesAdded} new matches, ${res.errors.length} error(s) (${res.errors[0]?.message ?? ''}).`,
        });
      } else {
        setBanner({
          kind: 'success',
          text: `Sync complete: ${res.matchesAdded} new matches saved, ${res.matchesSkipped} duplicates skipped.`,
        });
      }
      await loadAll();
    } catch (err) {
      setBanner({
        kind: err instanceof ApiClientError && err.code === 'RATE_LIMITED' ? 'warn' : 'error',
        text: err instanceof Error ? err.message : 'Sync failed.',
      });
    } finally {
      setSyncingBusy(false);
    }
  };

  const handleSyncSingle = async (puuid: string) => {
    setSyncingBusy(true);
    setBanner(null);
    try {
      const res = await api.syncPlayer(puuid);
      if (res.status === 'error') {
        setBanner({
          kind: res.errors[0]?.code === 'RATE_LIMITED' ? 'warn' : 'error',
          text: res.errors[0]?.message ?? 'Sync failed.',
        });
      } else {
        setBanner({
          kind: 'success',
          text: `Player synced: +${res.matchesAdded} new matches (${res.matchesSkipped} already stored).`,
        });
      }
      await loadAll();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Sync failed.',
      });
    } finally {
      setSyncingBusy(false);
    }
  };

  const handleBackfill = async (puuid: string) => {
    setSyncingBusy(true);
    setBanner(null);
    try {
      const res = await api.backfillPlayer(puuid);
      if (res.status === 'error') {
        setBanner({
          kind: res.errors[0]?.code === 'RATE_LIMITED' ? 'warn' : 'error',
          text: res.errors[0]?.message ?? 'Failed to load older matches.',
        });
      } else if (res.matchesAdded === 0) {
        setBanner({
          kind: 'info',
          text: 'No additional older matches available (all fetched matches are already stored).',
        });
      } else {
        setBanner({
          kind: 'success',
          text: `Loaded and saved ${res.matchesAdded} older matches.`,
        });
      }
      await loadAll();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load older matches.',
      });
    } finally {
      setSyncingBusy(false);
    }
  };

  const handleSetSelf = async (puuid: string) => {
    setBanner(null);
    try {
      await api.updatePlayer(puuid, { isSelf: true });
      await loadAll();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not update profile.',
      });
    }
  };

  const handleConfirmRemove = async (puuid: string) => {
    setRemovingBusy(true);
    setBanner(null);
    try {
      const res = await api.removePlayer(puuid);
      setRemoveTarget(null);
      if (selectedMatchPuuid === puuid) {
        setSelectedMatchPuuid('');
      }
      setBanner({
        kind: 'info',
        text: `Player removed. Deleted ${res.deletedExclusiveMatches} exclusive matches, anonymized ${res.anonymizedSharedMatches} shared matches.`,
      });
      await loadAll(selectedMatchPuuid === puuid ? '' : selectedMatchPuuid);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not remove player.',
      });
    } finally {
      setRemovingBusy(false);
    }
  };

  const handleSaveSettings = async (patch: UpdateSettingsRequest) => {
    const updated = await api.updateSettings(patch);
    setSettings(updated);
    const nextStatus = await api.getStatus();
    setStatus(nextStatus);
  };

  const handleSwitchTab = (tab: ActiveTab) => {
    setActiveMatchId(null);
    setActiveTab(tab);
  };

  const handleViewDashboard = (puuid: string) => {
    setDashboardPuuid(puuid);
    setActiveMatchId(null);
    setActiveTab('dashboard');
  };

  const hasSelfPlayer = players.some((p) => p.isSelf);

  const pageTitle = activeMatchId
    ? 'Match Details'
    : activeTab === 'dashboard'
      ? 'Profile Dashboard'
      : activeTab === 'analysis'
        ? 'Performance Analysis'
        : activeTab === 'heatmaps'
          ? 'Map Heatmaps'
          : activeTab === 'tips'
            ? 'Improvement Tips'
            : activeTab === 'friends'
              ? 'Friends & Squads'
              : activeTab === 'players'
                ? 'Players & Sync'
                : 'Settings';

  const pageSubtitle = activeMatchId
    ? 'Full 10-player scoreboard, economy overview, and round-by-round kill timeline.'
    : activeTab === 'dashboard'
      ? 'Current rank, RR progression, core combat metrics, and breakdowns by Agent, Map, and Mode.'
      : activeTab === 'analysis'
        ? 'Trends over time, Agent & Map strengths, round economy, clutches, and non-causal tilt correlations.'
        : activeTab === 'heatmaps'
          ? 'Kill and death positions projected onto official Valorant minimaps with Agent, Side, and Timeframe filters.'
          : activeTab === 'tips'
            ? 'Deterministic, evidence-backed coaching insights with exact numbers and sample sizes.'
            : activeTab === 'friends'
              ? 'Side-by-side metrics plus Duo, Trio, Stack, and Agent combination winrates from same-team matches.'
              : activeTab === 'players'
                ? 'Manage your profile and consented friends, and build your permanent local match history.'
                : 'Configure automatic sync intervals, default region/platform, and analysis thresholds.';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">VP</div>
          <div>
            <p className="brand-title">VALPULSE</p>
            <p className="brand-sub">Local Valorant Tracker</p>
          </div>
        </div>

        <nav className="nav-list" aria-label="Main navigation">
          <button
            type="button"
            className={`nav-btn ${activeTab === 'dashboard' && !activeMatchId ? 'active' : ''}`}
            onClick={() => handleSwitchTab('dashboard')}
          >
            <LayoutDashboard size={18} />
            Dashboard
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'analysis' && !activeMatchId ? 'active' : ''}`}
            onClick={() => handleSwitchTab('analysis')}
          >
            <LineChart size={18} />
            Analysis
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'heatmaps' && !activeMatchId ? 'active' : ''}`}
            onClick={() => handleSwitchTab('heatmaps')}
          >
            <MapPin size={18} />
            Heatmaps
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'tips' && !activeMatchId ? 'active' : ''}`}
            onClick={() => handleSwitchTab('tips')}
          >
            <Lightbulb size={18} />
            Tips
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'friends' && !activeMatchId ? 'active' : ''}`}
            onClick={() => handleSwitchTab('friends')}
          >
            <UserCheck size={18} />
            Friends
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'players' && !activeMatchId ? 'active' : ''}`}
            onClick={() => handleSwitchTab('players')}
          >
            <Users size={18} />
            Players & Sync
          </button>
          <button
            type="button"
            className={`nav-btn ${activeTab === 'settings' && !activeMatchId ? 'active' : ''}`}
            onClick={() => handleSwitchTab('settings')}
          >
            <Settings size={18} />
            Settings
          </button>
        </nav>

        {status && (
          <div className="sidebar-status">
            <div className="status-row">
              <span>Source</span>
              <span className={`badge ${status.activeProvider === 'henrik' ? 'badge-teal' : 'badge-amber'}`}>
                {status.activeProvider === 'henrik' ? 'HenrikDev' : 'Fixture'}
              </span>
            </div>
            <div className="status-row">
              <span>Rate Limit</span>
              <span className="status-value">
                {status.rateLimit.remaining ?? '–'}/{status.rateLimit.limit ?? 30}
              </span>
            </div>
            <div className="status-row">
              <span>Auto Sync</span>
              <span className="status-value">
                {status.autoSyncEnabled ? `${status.autoSyncIntervalMinutes}m` : 'Off'}
              </span>
            </div>
            <div className="status-row">
              <span>Matches in DB</span>
              <span className="status-value">{status.totalMatchesStored}</span>
            </div>
          </div>
        )}
      </aside>

      <main className="main-content">
        <header className="page-header">
          <div>
            <h1 className="page-title">{pageTitle}</h1>
            <p className="page-subtitle">{pageSubtitle}</p>
          </div>

          {!activeMatchId && activeTab !== 'settings' && (
            <div className="header-actions">
              <span
                className="badge badge-blue"
                title="Syncs Competitive matches + latest 6 Deathmatches (scoreboard only, isolated from stats/heatmaps/tips)"
              >
                Ranked + Last 6 DM
              </span>
              {status && (
                <span className={`badge ${status.activeProvider === 'henrik' ? 'badge-teal' : 'badge-amber'}`}>
                  {status.activeProvider === 'henrik' ? <Radio size={13} /> : <FlaskConical size={13} />}
                  {status.activeProvider === 'henrik' ? 'Live API' : 'Fixture Mode'}
                </span>
              )}
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleSyncAll()}
                disabled={syncingBusy || players.length === 0 || loading}
              >
                <RefreshCw size={16} className={syncingBusy ? 'spin' : ''} />
                {syncingBusy ? 'Syncing…' : 'Sync All'}
              </button>
            </div>
          )}
        </header>

        {status?.activeProvider === 'fixture' && !activeMatchId && (
          <div className="banner banner-info">
            <FlaskConical size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong>Fixture Mode active:</strong> No HenrikDev API key configured yet. Sample
              accounts are ready for testing (e.g. <code className="mono">TaktikFuchs#EUW</code>{' '}
              and <code className="mono">NebelKlinge#DE1</code>). Add{' '}
              <code className="mono">HENRIK_API_KEY</code> to <code className="mono">.env</code>{' '}
              and restart the backend to switch to live data.
            </span>
          </div>
        )}

        {status?.rateLimit.isPaused && (
          <div className="banner banner-warn">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Rate-limit buffer reached — queue paused automatically for ~
              <strong>{status.rateLimit.retryAfterSeconds ?? 15} seconds</strong>.
            </span>
          </div>
        )}

        {loadError && (
          <div className="banner banner-error" role="alert">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{loadError}</span>
          </div>
        )}

        {banner && !activeMatchId && (
          <div className={`banner banner-${banner.kind}`} role="status">
            {banner.kind === 'success' ? (
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            ) : (
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {loading ? (
          <div className="kpi-strip">
            <div className="skeleton" style={{ height: 92 }} />
            <div className="skeleton" style={{ height: 92 }} />
            <div className="skeleton" style={{ height: 92 }} />
            <div className="skeleton" style={{ height: 92 }} />
          </div>
        ) : activeMatchId ? (
          <MatchDetailPage
            matchId={activeMatchId}
            highlightPuuid={dashboardPuuid || undefined}
            onBack={() => setActiveMatchId(null)}
          />
        ) : activeTab === 'dashboard' ? (
          <DashboardPage
            players={players}
            selectedPuuid={dashboardPuuid}
            onSelectPlayer={setDashboardPuuid}
            onOpenMatch={(id) => setActiveMatchId(id)}
            onGoToPlayers={() => handleSwitchTab('players')}
          />
        ) : activeTab === 'analysis' ? (
          <AnalysisPage
            players={players}
            selectedPuuid={dashboardPuuid}
            onSelectPlayer={setDashboardPuuid}
            onGoToPlayers={() => handleSwitchTab('players')}
            onGoToSettings={() => handleSwitchTab('settings')}
          />
        ) : activeTab === 'heatmaps' ? (
          <HeatmapPage
            players={players}
            selectedPuuid={dashboardPuuid}
            onSelectPlayer={setDashboardPuuid}
            onGoToPlayers={() => handleSwitchTab('players')}
          />
        ) : activeTab === 'tips' ? (
          <TipsPage
            players={players}
            selectedPuuid={dashboardPuuid}
            onSelectPlayer={setDashboardPuuid}
            onGoToPlayers={() => handleSwitchTab('players')}
          />
        ) : activeTab === 'friends' ? (
          <FriendsComparisonPage
            onSelectPlayerDashboard={handleViewDashboard}
            onGoToPlayers={() => handleSwitchTab('players')}
          />
        ) : activeTab === 'settings' && settings && status ? (
          <SettingsPanel settings={settings} status={status} onSave={handleSaveSettings} />
        ) : (
          <>
            {status && (
              <section className="kpi-strip" aria-label="System overview">
                <div className="kpi-tile">
                  <span className="kpi-label">Tracked Players</span>
                  <span className="kpi-value">{status.totalTrackedPlayers}</span>
                  <span className="kpi-sub">
                    {hasSelfPlayer ? 'Own profile active' : 'No own profile set'}
                  </span>
                </div>
                <div className="kpi-tile">
                  <span className="kpi-label">Unique Matches</span>
                  <span className="kpi-value">{status.totalMatchesStored}</span>
                  <span className="kpi-sub">Deduplicated by Match ID</span>
                </div>
                <div className="kpi-tile">
                  <span className="kpi-label">API Budget (Queue)</span>
                  <span className="kpi-value">
                    {status.rateLimit.remaining ?? '–'}/{status.rateLimit.limit ?? 30}
                  </span>
                  <span className="kpi-sub">
                    Cache: {status.rateLimit.lastCacheStatus ?? '–'} · {status.rateLimit.totalRequestsMade} calls
                  </span>
                </div>
                <div className="kpi-tile">
                  <span className="kpi-label">Auto Sync</span>
                  <span className="kpi-value">
                    {status.autoSyncEnabled ? `${status.autoSyncIntervalMinutes}m` : 'Off'}
                  </span>
                  <span className="kpi-sub">
                    {status.autoSyncEnabled && status.nextAutoSyncAt
                      ? `Next: ${new Intl.DateTimeFormat('en-US', { timeStyle: 'short' }).format(new Date(status.nextAutoSyncAt))}`
                      : 'Enable in Settings'}
                  </span>
                </div>
              </section>
            )}

            {settings && status && (
              <AddPlayerForm
                defaultRegion={settings.defaultRegion}
                defaultPlatform={settings.defaultPlatform}
                hasSelfPlayer={hasSelfPlayer}
                fixtureAccounts={status.fixtureAccounts}
                onAdd={handleAddPlayer}
              />
            )}

            <section className="card">
              <div className="card-header">
                <h2 className="card-title">
                  <Users size={18} color="var(--accent-crimson)" />
                  Tracked Players ({players.length})
                </h2>
              </div>

              {players.length === 0 ? (
                <div className="empty-state">
                  <h3>No players added yet</h3>
                  <p>
                    Start by adding your own Riot ID (<code className="mono">Name#Tag</code>)
                    above, then add friends who have consented.
                  </p>
                </div>
              ) : (
                <div className="players-grid">
                  {players.map((player) => (
                    <PlayerCard
                      key={player.puuid}
                      player={player}
                      busy={syncingBusy}
                      onSync={(puuid) => void handleSyncSingle(puuid)}
                      onBackfill={(puuid) => void handleBackfill(puuid)}
                      onSetSelf={(puuid) => void handleSetSelf(puuid)}
                      onViewDashboard={handleViewDashboard}
                      onRequestRemove={(p) => setRemoveTarget(p)}
                    />
                  ))}
                </div>
              )}
            </section>

            <StoredMatchesList
              matches={matches}
              players={players}
              selectedPuuid={selectedMatchPuuid}
              onSelectPuuid={(puuid) => void handleSelectMatchFilter(puuid)}
              onOpenMatch={(id) => setActiveMatchId(id)}
              loading={loading}
            />

            <SyncRunsList runs={syncRuns} />
          </>
        )}
      </main>

      <ConfirmRemoveModal
        player={removeTarget}
        busy={removingBusy}
        onCancel={() => setRemoveTarget(null)}
        onConfirm={(puuid) => void handleConfirmRemove(puuid)}
      />
    </div>
  );
}
