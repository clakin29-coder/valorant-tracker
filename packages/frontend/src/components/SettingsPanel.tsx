import { useState, type FormEvent } from 'react';
import { Settings, Save, CheckCircle2, KeyRound, Sliders } from 'lucide-react';
import {
  VALORANT_PLATFORMS,
  VALORANT_REGIONS,
  type AppSettings,
  type SystemStatusResponse,
  type UpdateSettingsRequest,
  type ValorantPlatform,
  type ValorantRegion,
} from '@valtracker/shared';
import { ApiClientError } from '../api/client.js';

interface SettingsPanelProps {
  settings: AppSettings;
  status: SystemStatusResponse;
  onSave: (patch: UpdateSettingsRequest) => Promise<void>;
}

export function SettingsPanel({ settings, status, onSave }: SettingsPanelProps) {
  const [interval, setIntervalValue] = useState(settings.autoSyncIntervalMinutes);
  const [defaultRegion, setDefaultRegion] = useState<ValorantRegion>(settings.defaultRegion);
  const [defaultPlatform, setDefaultPlatform] = useState<ValorantPlatform>(settings.defaultPlatform);

  const [ecoMaxCredits, setEcoMaxCredits] = useState(settings.ecoMaxCredits);
  const [fullBuyMinCredits, setFullBuyMinCredits] = useState(settings.fullBuyMinCredits);
  const [sessionGapMinutes, setSessionGapMinutes] = useState(settings.sessionGapMinutes);
  const [minSampleMatches, setMinSampleMatches] = useState(settings.minSampleMatches);
  const [minSampleRounds, setMinSampleRounds] = useState(settings.minSampleRounds);

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      await onSave({
        autoSyncIntervalMinutes: interval,
        defaultRegion,
        defaultPlatform,
        ecoMaxCredits,
        fullBuyMinCredits,
        sessionGapMinutes,
        minSampleMatches,
        minSampleRounds,
      });
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Settings size={18} color="var(--accent-crimson)" />
            Sync & Default Configuration
          </h2>
        </div>

        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <div className="field">
            <label htmlFor="sync-interval">Automatic Sync Interval</label>
            <select
              id="sync-interval"
              className="select"
              value={interval}
              onChange={(e) => setIntervalValue(Number(e.target.value))}
            >
              <option value={0}>Disabled (manual only)</option>
              <option value={15}>Every 15 minutes</option>
              <option value={30}>Every 30 minutes</option>
              <option value={60}>Every 60 minutes</option>
              <option value={120}>Every 2 hours</option>
              <option value={360}>Every 6 hours</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="default-region">Default Region</label>
            <select
              id="default-region"
              className="select"
              value={defaultRegion}
              onChange={(e) => setDefaultRegion(e.target.value as ValorantRegion)}
            >
              {VALORANT_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="default-platform">Default Platform</label>
            <select
              id="default-platform"
              className="select"
              value={defaultPlatform}
              onChange={(e) => setDefaultPlatform(e.target.value as ValorantPlatform)}
            >
              {VALORANT_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Sliders size={18} color="var(--accent-teal)" />
            Analysis Thresholds (Round Economy, Sessions & Sample Guards)
          </h2>
        </div>

        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
          <div className="field">
            <label htmlFor="eco-max">Eco Max Loadout (Team Avg Credits)</label>
            <input
              id="eco-max"
              type="number"
              className="input mono"
              min={0}
              max={5000}
              step={50}
              value={ecoMaxCredits}
              onChange={(e) => setEcoMaxCredits(Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label htmlFor="fullbuy-min">Full-Buy Min Loadout (Team Avg Credits)</label>
            <input
              id="fullbuy-min"
              type="number"
              className="input mono"
              min={1000}
              max={9000}
              step={50}
              value={fullBuyMinCredits}
              onChange={(e) => setFullBuyMinCredits(Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label htmlFor="session-gap">Session Break Gap (Minutes)</label>
            <input
              id="session-gap"
              type="number"
              className="input mono"
              min={5}
              max={480}
              step={5}
              value={sessionGapMinutes}
              onChange={(e) => setSessionGapMinutes(Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label htmlFor="min-sample-matches">Min Sample Size (Matches)</label>
            <input
              id="min-sample-matches"
              type="number"
              className="input mono"
              min={1}
              max={50}
              value={minSampleMatches}
              onChange={(e) => setMinSampleMatches(Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label htmlFor="min-sample-rounds">Min Sample Size (Rounds)</label>
            <input
              id="min-sample-rounds"
              type="number"
              className="input mono"
              min={1}
              max={200}
              value={minSampleRounds}
              onChange={(e) => setMinSampleRounds(Number(e.target.value))}
            />
          </div>
        </div>

        <p style={{ margin: '12px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>
          Rounds between {ecoMaxCredits + 1} and {Math.max(ecoMaxCredits + 1, fullBuyMinCredits - 1)} credits
          are classified as Half / Force Buy. Pistol rounds are always Round 1 & 13 (Swiftplay: 1 & 5).
        </p>

        {error && (
          <div className="banner banner-error" style={{ marginTop: 14 }}>
            {error}
          </div>
        )}

        {savedNotice && (
          <div className="banner banner-success" style={{ marginTop: 14 }}>
            <CheckCircle2 size={18} />
            <span>Settings saved. Sync timer and analysis thresholds have been updated.</span>
          </div>
        )}

        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={15} />
            {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <KeyRound size={18} color="var(--accent-blue)" />
            Data Source & API Security
          </h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className={`badge ${status.activeProvider === 'henrik' ? 'badge-teal' : 'badge-amber'}`}>
              {status.activeProvider === 'henrik' ? 'HenrikDev Live API' : 'Fixture Mode (local sample data)'}
            </span>
            <span className={`badge ${status.hasGeminiApiKey ? 'badge-blue' : 'badge-muted'}`}>
              {status.hasGeminiApiKey ? `Gemini AI: ${status.geminiModel}` : 'Gemini AI: Not configured (optional)'}
            </span>
          </div>
        </div>

        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          Both <code className="mono">HENRIK_API_KEY</code> and the optional{' '}
          <code className="mono">GEMINI_API_KEY</code> / <code className="mono">GEMINI_MODEL</code>{' '}
          are read exclusively on the backend from <code className="mono">.env</code> and never
          exposed to the browser. AI tips send only aggregated statistics (no Riot IDs or names),
          run strictly on button click, and are cached in SQLite.
        </p>
      </section>
    </form>
  );
}
