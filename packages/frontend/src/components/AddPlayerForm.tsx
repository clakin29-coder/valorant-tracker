import { useState, type FormEvent } from 'react';
import { UserPlus, ShieldCheck, AlertCircle } from 'lucide-react';
import {
  VALORANT_PLATFORMS,
  VALORANT_REGIONS,
  type FixtureAccountHint,
  type ValorantPlatform,
  type ValorantRegion,
} from '@valtracker/shared';
import { ApiClientError } from '../api/client.js';

interface AddPlayerFormProps {
  defaultRegion: ValorantRegion;
  defaultPlatform: ValorantPlatform;
  hasSelfPlayer: boolean;
  fixtureAccounts: FixtureAccountHint[];
  onAdd: (payload: {
    riotId: string;
    isSelf: boolean;
    consentConfirmed: boolean;
    region: ValorantRegion;
    platform: ValorantPlatform;
  }) => Promise<void>;
}

export function AddPlayerForm({
  defaultRegion,
  defaultPlatform,
  hasSelfPlayer,
  fixtureAccounts,
  onAdd,
}: AddPlayerFormProps) {
  const [riotId, setRiotId] = useState('');
  const [isSelf, setIsSelf] = useState(!hasSelfPlayer);
  const [region, setRegion] = useState<ValorantRegion>(defaultRegion);
  const [platform, setPlatform] = useState<ValorantPlatform>(defaultPlatform);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!consentConfirmed) {
      setError('Please confirm consent before adding this player.');
      return;
    }

    setSubmitting(true);
    try {
      await onAdd({
        riotId: riotId.trim(),
        isSelf,
        consentConfirmed,
        region,
        platform,
      });
      setRiotId('');
      setConsentConfirmed(false);
      setIsSelf(false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Could not add player.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card" aria-label="Add player">
      <div className="card-header">
        <h2 className="card-title">
          <UserPlus size={18} color="var(--accent-crimson)" />
          Add Profile or Friend
        </h2>
        <span className="badge badge-muted">
          <ShieldCheck size={13} />
          Consent required
        </span>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)}>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="riot-id-input">Riot ID (Name#Tag)</label>
            <input
              id="riot-id-input"
              className="input mono"
              type="text"
              placeholder="e.g. TaktikFuchs#EUW"
              value={riotId}
              onChange={(e) => setRiotId(e.target.value)}
              required
              disabled={submitting}
            />
          </div>

          <div className="field">
            <label htmlFor="role-select">Role</label>
            <select
              id="role-select"
              className="select"
              value={isSelf ? 'self' : 'friend'}
              onChange={(e) => setIsSelf(e.target.value === 'self')}
              disabled={submitting}
            >
              <option value="self">My Profile</option>
              <option value="friend">Friend</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="region-select">Region</label>
            <select
              id="region-select"
              className="select"
              value={region}
              onChange={(e) => setRegion(e.target.value as ValorantRegion)}
              disabled={submitting}
            >
              {VALORANT_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="platform-select">Platform</label>
            <select
              id="platform-select"
              className="select"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as ValorantPlatform)}
              disabled={submitting}
            >
              {VALORANT_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="consent-box">
          <input
            type="checkbox"
            checked={consentConfirmed}
            onChange={(e) => setConsentConfirmed(e.target.checked)}
            disabled={submitting}
          />
          <span>
            {isSelf
              ? 'I confirm this is my own Riot account and I want to store and analyze my match data locally.'
              : 'I confirm this person has explicitly consented to storing and analyzing their Valorant match data locally here. Removing them will delete their personal data.'}
          </span>
        </label>

        {fixtureAccounts.length > 0 && (
          <div className="demo-pills">
            <span>Sample accounts (Fixture Mode):</span>
            {fixtureAccounts.map((acc) => (
              <button
                key={acc.riotId}
                type="button"
                className="demo-pill"
                title={acc.description}
                onClick={() => setRiotId(acc.riotId)}
              >
                {acc.riotId}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="banner banner-error" style={{ marginTop: 12 }} role="alert">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{error}</span>
          </div>
        )}

        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || !riotId.trim() || !consentConfirmed}
          >
            <UserPlus size={16} />
            {submitting ? 'Loading & syncing…' : 'Add & Sync'}
          </button>
        </div>
      </form>
    </section>
  );
}
