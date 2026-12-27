import { Activity } from 'lucide-react';
import type { SyncRunRecord } from '@valtracker/shared';

interface SyncRunsListProps {
  runs: SyncRunRecord[];
}

const TRIGGER_LABELS: Record<SyncRunRecord['triggerType'], string> = {
  manual: 'Manual',
  auto: 'Automatic',
  backfill: 'Load older',
  player_add: 'New player',
};

const STATUS_BADGE: Record<SyncRunRecord['status'], { label: string; cls: string }> = {
  running: { label: 'Running', cls: 'badge-blue' },
  success: { label: 'OK', cls: 'badge-teal' },
  partial: { label: 'Partial', cls: 'badge-amber' },
  error: { label: 'Error', cls: 'badge-crimson' },
};

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date(iso));
}

export function SyncRunsList({ runs }: SyncRunsListProps) {
  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">
          <Activity size={18} color="var(--accent-blue)" />
          Recent Sync Runs
        </h2>
      </div>

      {runs.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
          No sync runs logged yet.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Trigger</th>
                <th>Target</th>
                <th>Status</th>
                <th>Added / Skipped</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => {
                const badge = STATUS_BADGE[r.status];
                return (
                  <tr key={r.id}>
                    <td className="mono" style={{ whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                      {formatTime(r.startedAt)}
                    </td>
                    <td>{TRIGGER_LABELS[r.triggerType]}</td>
                    <td>{r.targetLabel ?? '–'}</td>
                    <td>
                      <span className={`badge ${badge.cls}`}>{badge.label}</span>
                    </td>
                    <td className="mono">
                      +{r.matchesAdded} / {r.matchesSkipped} dupes
                    </td>
                    <td style={{ color: r.errorMessage ? '#fecdd3' : 'var(--text-muted)', fontSize: 12.5 }}>
                      {r.errorMessage ?? '–'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
