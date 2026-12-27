import { Database, Users } from 'lucide-react';
import type { StoredMatchSummary, TrackedPlayer } from '@valtracker/shared';
import { AgentPortrait } from '../context/AssetsContext.js';

interface StoredMatchesListProps {
  matches: StoredMatchSummary[];
  players: TrackedPlayer[];
  selectedPuuid: string;
  onSelectPuuid: (puuid: string) => void;
  onOpenMatch: (matchId: string) => void;
  loading: boolean;
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso));
}

export function StoredMatchesList({
  matches,
  players,
  selectedPuuid,
  onSelectPuuid,
  onOpenMatch,
  loading,
}: StoredMatchesListProps) {
  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">
          <Database size={18} color="var(--accent-teal)" />
          Stored Match History ({matches.length})
        </h2>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <label htmlFor="match-player-filter" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            Player:
          </label>
          <select
            id="match-player-filter"
            className="select"
            style={{ width: 'auto', padding: '6px 10px', fontSize: 13 }}
            value={selectedPuuid}
            onChange={(e) => onSelectPuuid(e.target.value)}
          >
            <option value="">All tracked players</option>
            {players.map((p) => (
              <option key={p.puuid} value={p.puuid}>
                {p.riotName}#{p.riotTag}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="skeleton" style={{ height: 42 }} />
          <div className="skeleton" style={{ height: 42 }} />
          <div className="skeleton" style={{ height: 42 }} />
        </div>
      ) : matches.length === 0 ? (
        <div className="empty-state">
          <h3>No matches stored yet</h3>
          <p>
            Add your profile or a friend above — recent matches will sync automatically and be
            saved permanently in SQLite.
          </p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Map</th>
                <th>Mode / Act</th>
                <th>Score</th>
                <th>Tracked Participants</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((m) => (
                <tr
                  key={m.matchId}
                  className="clickable-row"
                  onClick={() => onOpenMatch(m.matchId)}
                >
                  <td className="mono" style={{ whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                    {formatDate(m.startedAt)}
                  </td>
                  <td>
                    <strong>{m.mapName}</strong>
                  </td>
                  <td>
                    <span className="badge badge-muted">{m.queueName}</span>{' '}
                    <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {m.seasonShort}
                    </span>
                  </td>
                  <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                    {m.redRoundsWon}:{m.blueRoundsWon}
                  </td>
                  <td>
                    <div className="participant-chips">
                      {m.trackedParticipants.length > 1 && (
                        <span
                          className="badge badge-teal"
                          title="Shared match — stored once by unique Match ID"
                        >
                          <Users size={12} />
                          Shared
                        </span>
                      )}
                      {m.trackedParticipants.map((tp) => (
                        <span
                          key={tp.puuid}
                          className={`participant-chip ${tp.won ? 'win' : 'loss'}`}
                        >
                          <AgentPortrait agentName={tp.agentName} size={20} />
                          <strong>{tp.riotName}</strong>
                          <span style={{ color: 'var(--text-muted)' }}>{tp.agentName}</span>
                          <span className="mono">
                            {tp.kills}/{tp.deaths}/{tp.assists}
                          </span>
                          <span
                            style={{
                              color: tp.won ? 'var(--accent-teal)' : 'var(--accent-crimson)',
                              fontWeight: 700,
                            }}
                          >
                            {tp.won ? 'W' : 'L'}
                          </span>
                        </span>
                      ))}
                    </div>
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
