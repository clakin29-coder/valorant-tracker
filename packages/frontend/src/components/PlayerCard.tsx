import { RefreshCw, History, Trash2, Star, BarChart3 } from 'lucide-react';
import type { TrackedPlayer } from '@valtracker/shared';
import { RankIcon } from '../context/AssetsContext.js';

interface PlayerCardProps {
  player: TrackedPlayer;
  busy: boolean;
  onSync: (puuid: string) => void;
  onBackfill: (puuid: string) => void;
  onSetSelf: (puuid: string) => void;
  onViewDashboard: (puuid: string) => void;
  onRequestRemove: (player: TrackedPlayer) => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Never';
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso));
}

export function PlayerCard({
  player,
  busy,
  onSync,
  onBackfill,
  onSetSelf,
  onViewDashboard,
  onRequestRemove,
}: PlayerCardProps) {
  return (
    <article className={`player-card ${player.isSelf ? 'is-self' : ''}`}>
      <div className="player-top">
        <div>
          <h3 className="player-name">
            {player.riotName}
            <span className="player-tag">#{player.riotTag}</span>
          </h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            {player.isSelf ? (
              <span className="badge badge-crimson">My Profile</span>
            ) : (
              <span className="badge badge-muted">Friend</span>
            )}
            <span className="badge badge-blue">
              {player.region.toUpperCase()} · {player.platform.toUpperCase()}
            </span>
            {player.accountLevel !== null && (
              <span className="badge badge-muted">Lvl {player.accountLevel}</span>
            )}
          </div>
        </div>

        {!player.isSelf && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            title="Set as my profile"
            onClick={() => onSetSelf(player.puuid)}
            disabled={busy}
          >
            <Star size={14} />
          </button>
        )}
      </div>

      <div className="player-meta-grid">
        <div className="meta-item">
          <span className="meta-label">Current Rank</span>
          <span className="meta-value" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <RankIcon tierId={player.currentTierId} tierName={player.currentTierName} size={22} />
            <span>
              {player.currentTierName
                ? `${player.currentTierName} (${player.currentRr ?? 0} RR)`
                : 'Unrated / N/A'}
            </span>
          </span>
        </div>
        <div className="meta-item">
          <span className="meta-label">Stored Matches</span>
          <span className="meta-value">{player.matchCount}</span>
        </div>
        <div className="meta-item">
          <span className="meta-label">Last Synced</span>
          <span className="meta-value">{formatDateTime(player.lastSyncedAt)}</span>
        </div>
        <div className="meta-item">
          <span className="meta-label">Consent Confirmed</span>
          <span className="meta-value">{formatDateTime(player.consentConfirmedAt)}</span>
        </div>
      </div>

      <div className="player-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => onViewDashboard(player.puuid)}
        >
          <BarChart3 size={14} />
          Dashboard
        </button>

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onSync(player.puuid)}
          disabled={busy}
        >
          <RefreshCw size={14} className={busy ? 'spin' : ''} />
          Sync
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => onBackfill(player.puuid)}
          disabled={busy}
          title="Load up to 10 older matches incrementally"
        >
          <History size={14} />
          Load older
        </button>

        <button
          type="button"
          className="btn btn-danger btn-sm"
          style={{ marginLeft: 'auto' }}
          onClick={() => onRequestRemove(player)}
          disabled={busy}
        >
          <Trash2 size={14} />
          Remove
        </button>
      </div>
    </article>
  );
}
