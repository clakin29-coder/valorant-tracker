import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Crosshair,
  Flame,
  Shield,
  ShieldCheck,
  Skull,
} from 'lucide-react';
import type { MatchDetailResponse, MatchDetailScoreboardRow } from '@valtracker/shared';
import { api, ApiClientError } from '../api/client.js';
import {
  AgentPortrait,
  RankIcon,
  WeaponSilhouette,
  useValorantAssets,
} from '../context/AssetsContext.js';

interface MatchDetailPageProps {
  matchId: string;
  highlightPuuid?: string;
  onBack: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

function formatRoundTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function RoundResultIcon({ result, color }: { result: string; color: string }) {
  const lower = result.toLowerCase();
  if (lower.includes('defus')) return <ShieldCheck size={16} color={color} />;
  if (lower.includes('detonat')) return <Flame size={16} color={color} />;
  if (lower.includes('time')) return <Clock size={15} color={color} />;
  return <Skull size={15} color={color} />;
}

function ScoreboardTable({
  title,
  teamColor,
  won,
  roundsWon,
  rows,
  highlightPuuid,
}: {
  title: string;
  teamColor: 'crimson' | 'teal';
  won: boolean;
  roundsWon: number;
  rows: MatchDetailScoreboardRow[];
  highlightPuuid?: string;
}) {
  return (
    <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div className={`team-sb-bar team-sb-${teamColor}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <strong>{title}</strong>
          <span className={`badge ${won ? 'badge-teal' : 'badge-crimson'}`}>
            {won ? 'VICTORY' : 'DEFEAT'} · {roundsWon}
          </span>
        </div>
        <span className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
          5 players
        </span>
      </div>

      <div className="table-wrap">
        <table className="data-table scoreboard-table">
          <thead>
            <tr>
              <th>Player</th>
              <th>Rank</th>
              <th>ACS</th>
              <th>K</th>
              <th>D</th>
              <th>A</th>
              <th>+/-</th>
              <th>K/D</th>
              <th>DDΔ</th>
              <th>ADR</th>
              <th>HS%</th>
              <th>KAST</th>
              <th>FK</th>
              <th>FD</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const isHighlighted = highlightPuuid && p.puuid === highlightPuuid;
              return (
                <tr
                  key={p.puuid}
                  className={isHighlighted ? 'scoreboard-row-highlight' : undefined}
                >
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <AgentPortrait agentName={p.agentName} size={34} />
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong>{p.riotName}</strong>
                          {!p.isAnonymized && (
                            <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              #{p.riotTag}
                            </span>
                          )}
                          {p.isSelf && <span className="badge badge-crimson">You</span>}
                          {!p.isSelf && p.isTracked && <span className="badge badge-blue">Friend</span>}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {p.agentName} · {p.tierName}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <RankIcon tierId={p.tierId} tierName={p.tierName} size={26} />
                  </td>
                  <td className="mono" style={{ fontWeight: 700 }}>
                    {p.acs.toFixed(0)}
                  </td>
                  <td className="mono">{p.kills}</td>
                  <td className="mono">{p.deaths}</td>
                  <td className="mono">{p.assists}</td>
                  <td
                    className="mono"
                    style={{
                      color:
                        p.kdDiff > 0
                          ? 'var(--accent-teal)'
                          : p.kdDiff < 0
                            ? 'var(--accent-crimson)'
                            : 'var(--text-secondary)',
                      fontWeight: 600,
                    }}
                  >
                    {p.kdDiff > 0 ? `+${p.kdDiff}` : p.kdDiff}
                  </td>
                  <td
                    className="mono"
                    style={{
                      color: p.kd >= 1 ? 'var(--accent-teal)' : 'var(--accent-crimson)',
                      fontWeight: 600,
                    }}
                  >
                    {p.kd.toFixed(1)}
                  </td>
                  <td
                    className="mono"
                    style={{
                      color:
                        p.damageDeltaPerRound >= 0
                          ? 'var(--accent-teal)'
                          : 'var(--accent-crimson)',
                    }}
                  >
                    {p.damageDeltaPerRound >= 0
                      ? `+${p.damageDeltaPerRound}`
                      : p.damageDeltaPerRound}
                  </td>
                  <td className="mono">{p.adr.toFixed(1)}</td>
                  <td className="mono">
                    {p.headshotPct !== null ? `${Math.round(p.headshotPct)}%` : '–'}
                  </td>
                  <td className="mono">
                    {p.kastPct !== null ? `${Math.round(p.kastPct)}%` : '–'}
                  </td>
                  <td className="mono">{p.firstKills}</td>
                  <td className="mono">{p.firstDeaths}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function MatchDetailPage({
  matchId,
  highlightPuuid,
  onBack,
}: MatchDetailPageProps) {
  const { getMap } = useValorantAssets();
  const [detail, setDetail] = useState<MatchDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRoundIdx, setSelectedRoundIdx] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setSelectedRoundIdx(0);

    api
      .getMatchDetail(matchId)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiClientError ? err.message : 'Failed to load match details.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [matchId]);

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <button type="button" className="btn btn-ghost btn-sm" style={{ width: 'fit-content' }} onClick={onBack}>
          <ArrowLeft size={15} /> Back
        </button>
        <div className="skeleton" style={{ height: 110 }} />
        <div className="skeleton" style={{ height: 240 }} />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <button type="button" className="btn btn-ghost btn-sm" style={{ width: 'fit-content' }} onClick={onBack}>
          <ArrowLeft size={15} /> Back
        </button>
        <div className="banner banner-error" role="alert">
          <AlertCircle size={18} />
          <span>{error ?? 'Match not found.'}</span>
        </div>
      </div>
    );
  }

  const redRows = detail.scoreboard.filter((p) => p.teamId.toLowerCase() === 'red');
  const blueRows = detail.scoreboard.filter((p) => p.teamId.toLowerCase() !== 'red');
  const selectedRound = detail.rounds[selectedRoundIdx] ?? detail.rounds[0] ?? null;
  const mapAsset = getMap(detail.mapName);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ArrowLeft size={15} /> Back to Dashboard
        </button>
        <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Match ID: {detail.matchId}
        </span>
      </div>

      {/* Match Banner Header */}
      <section
        className="card match-detail-header match-banner-bg"
        style={
          mapAsset?.listViewIcon
            ? {
                backgroundImage: `linear-gradient(90deg, rgba(14, 20, 29, 0.94) 15%, rgba(14, 20, 29, 0.72) 58%, rgba(14, 20, 29, 0.92) 100%), url("${mapAsset.listViewIcon}")`,
              }
            : undefined
        }
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 className="page-title" style={{ fontSize: 26 }}>
              {detail.mapName}
            </h2>
            <span className="badge badge-blue">{detail.queueName}</span>
            <span className="badge badge-muted">Act {detail.seasonShort}</span>
          </div>
          <p className="page-subtitle" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 8 }}>
            <span>{formatDateTime(detail.startedAt)}</span>
            <span>
              <Clock size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
              {formatDuration(detail.gameLengthMs)}
            </span>
            <span>{detail.roundsPlayed} rounds</span>
          </p>
        </div>

        <div className="match-detail-score mono">
          <div className="score-side">
            <span className="meta-label">Team Red</span>
            <strong style={{ color: 'var(--accent-crimson)', fontSize: 32 }}>
              {detail.redRoundsWon}
            </strong>
          </div>
          <span style={{ color: 'var(--text-muted)', fontSize: 24 }}>:</span>
          <div className="score-side">
            <span className="meta-label">Team Blue</span>
            <strong style={{ color: 'var(--accent-teal)', fontSize: 32 }}>
              {detail.blueRoundsWon}
            </strong>
          </div>
        </div>
      </section>

      {/* 2-Row Team Round Matrix + Round Inspector */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Round Timeline ({detail.rounds.length} rounds)</h2>
          <span className="rail-sub">Click any round to inspect economy & kill feed</span>
        </div>

        <div className="round-matrix-wrap">
          <div className="round-matrix">
            <div className="rm-team-col">
              <div className="rm-team-label" style={{ color: 'var(--accent-teal)' }}>
                Blue <strong className="mono">{detail.blueRoundsWon}</strong>
              </div>
              <div className="rm-team-label" style={{ color: 'var(--accent-crimson)' }}>
                Red <strong className="mono">{detail.redRoundsWon}</strong>
              </div>
              <div className="rm-round-num" />
            </div>

            {detail.rounds.map((r, idx) => {
              const isRedWin = r.winningTeam.toLowerCase() === 'red';
              const isHalftimeBefore =
                (detail.queueId.toLowerCase() === 'swiftplay' && idx === 4) ||
                (detail.queueId.toLowerCase() !== 'swiftplay' && (idx === 12 || idx === 24));
              return (
                <div key={r.roundIndex} style={{ display: 'flex', alignItems: 'stretch' }}>
                  {isHalftimeBefore && <div className="rm-halftime" title="Side swap" />}
                  <button
                    type="button"
                    className={`rm-col ${selectedRoundIdx === idx ? 'selected' : ''}`}
                    onClick={() => setSelectedRoundIdx(idx)}
                    title={`Round ${r.roundIndex + 1}: ${r.winningTeam} (${r.result})`}
                  >
                    <span className="rm-cell">
                      {!isRedWin ? (
                        <RoundResultIcon result={r.result} color="var(--accent-teal)" />
                      ) : (
                        <span className="rm-dot" />
                      )}
                    </span>
                    <span className="rm-cell">
                      {isRedWin ? (
                        <RoundResultIcon result={r.result} color="var(--accent-crimson)" />
                      ) : (
                        <span className="rm-dot" />
                      )}
                    </span>
                    <span className="rm-round-num mono">{r.roundIndex + 1}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {selectedRound && (
          <div className="round-inspector">
            <div className="round-inspector-top">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 16 }}>Round {selectedRound.roundIndex + 1}</strong>
                <span
                  className={`badge ${
                    selectedRound.winningTeam.toLowerCase() === 'red'
                      ? 'badge-crimson'
                      : 'badge-teal'
                  }`}
                >
                  {selectedRound.winningTeam} Win · {selectedRound.result}
                </span>
                {selectedRound.plantSite && (
                  <span className="badge badge-amber">
                    Plant Site {selectedRound.plantSite} (
                    {formatRoundTime(selectedRound.plantTimeMs ?? 0)})
                  </span>
                )}
                {selectedRound.defuseTimeMs !== null && (
                  <span className="badge badge-teal">
                    Defused at {formatRoundTime(selectedRound.defuseTimeMs)}
                  </span>
                )}
              </div>

              <div className="round-inspector-meta mono">
                <span>
                  Red ({selectedRound.redSide}):{' '}
                  <strong>{selectedRound.redAvgLoadout.toLocaleString('en-US')}</strong> cr
                </span>
                <span>
                  Blue ({selectedRound.blueSide}):{' '}
                  <strong>{selectedRound.blueAvgLoadout.toLocaleString('en-US')}</strong> cr
                </span>
                {selectedRound.firstBloodName && (
                  <span style={{ color: 'var(--accent-amber)' }}>
                    <Flame size={13} style={{ verticalAlign: -2, marginRight: 3 }} />
                    First Blood: <strong>{selectedRound.firstBloodName}</strong>
                  </span>
                )}
              </div>
            </div>

            {selectedRound.kills.length === 0 ? (
              <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                No kill events recorded in this round.
              </p>
            ) : (
              <div className="kill-feed">
                {selectedRound.kills.map((k, kIdx) => (
                  <div key={`${k.timeInRoundMs}-${k.victimPuuid}-${kIdx}`} className="kill-feed-row">
                    <span className="mono" style={{ color: 'var(--text-muted)', width: 42 }}>
                      {formatRoundTime(k.timeInRoundMs)}
                    </span>
                    <span
                      style={{
                        color:
                          k.killerTeam.toLowerCase() === 'red'
                            ? '#ff8590'
                            : 'var(--accent-teal)',
                        fontWeight: 600,
                      }}
                    >
                      {k.killerName}
                    </span>
                    <span className="kill-weapon-pill">
                      {k.weaponName ? (
                        <>
                          <WeaponSilhouette weaponName={k.weaponName} height={15} />
                          <span className="mono">{k.weaponName}</span>
                        </>
                      ) : (
                        <>
                          <Crosshair size={11} />
                          <span className="mono">Weapon</span>
                        </>
                      )}
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>→</span>
                    <span
                      style={{
                        color:
                          k.victimTeam.toLowerCase() === 'red'
                            ? '#ff8590'
                            : 'var(--accent-teal)',
                        fontWeight: 600,
                      }}
                    >
                      {k.victimName}
                    </span>
                    {k.assistantNames.length > 0 && (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        (+{k.assistantNames.join(', ')})
                      </span>
                    )}
                    {kIdx === 0 && (
                      <span className="badge badge-amber" style={{ marginLeft: 'auto' }}>
                        FB
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Team Scoreboards */}
      <ScoreboardTable
        title="Team Blue"
        teamColor="teal"
        won={detail.winningTeam?.toLowerCase() === 'blue'}
        roundsWon={detail.blueRoundsWon}
        rows={blueRows}
        highlightPuuid={highlightPuuid}
      />

      <ScoreboardTable
        title="Team Red"
        teamColor="crimson"
        won={detail.winningTeam?.toLowerCase() === 'red'}
        roundsWon={detail.redRoundsWon}
        rows={redRows}
        highlightPuuid={highlightPuuid}
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
        <Shield size={13} />
        <span>
          DDΔ = Average Damage Delta per Round (Dealt − Received). KAST counts Kill, Assist, Survived, or Traded within 5s.
        </span>
      </div>
    </div>
  );
}
