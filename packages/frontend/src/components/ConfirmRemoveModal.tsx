import { AlertTriangle } from 'lucide-react';
import type { TrackedPlayer } from '@valtracker/shared';

interface ConfirmRemoveModalProps {
  player: TrackedPlayer | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (puuid: string) => void;
}

export function ConfirmRemoveModal({
  player,
  busy,
  onCancel,
  onConfirm,
}: ConfirmRemoveModalProps) {
  if (!player) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="remove-title">
      <div className="modal-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <AlertTriangle size={22} color="var(--accent-crimson)" />
          <h3 id="remove-title" className="card-title" style={{ fontSize: 18 }}>
            Remove player & delete data?
          </h3>
        </div>

        <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          Are you sure you want to remove{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {player.riotName}#{player.riotTag}
          </strong>
          ?
        </p>

        <ul
          style={{
            margin: 0,
            paddingLeft: 18,
            fontSize: 13,
            color: 'var(--text-secondary)',
            lineHeight: 1.55,
          }}
        >
          <li>Profile, rank/RR history, and sync references will be permanently deleted.</li>
          <li>Matches exclusive to this player will be completely removed.</li>
          <li>
            In shared matches with other tracked players, their name, tag, and ID will be fully
            anonymized.
          </li>
        </ul>

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onConfirm(player.puuid)}
            disabled={busy}
          >
            {busy ? 'Deleting…' : 'Remove permanently'}
          </button>
        </div>
      </div>
    </div>
  );
}
