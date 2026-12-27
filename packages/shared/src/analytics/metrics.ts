import type { AggregatedMetrics, BreakdownRow } from '../types/dashboard.js';

export const DEFAULT_TRADE_WINDOW_MS = 5000;

export interface KillEventForKast {
  roundIndex: number;
  timeInRoundMs: number;
  killerPuuid: string;
  killerTeam: string;
  victimPuuid: string;
  victimTeam: string;
  assistantPuuids: string[];
}

export interface KastResult {
  kastRounds: number;
  totalRounds: number;
  kastPct: number | null;
}

export interface MatchMetricSample {
  result: 'win' | 'loss' | 'draw';
  roundsPlayed: number;
  score: number;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  bodyshots: number;
  legshots: number;
  damageDealt: number;
  kastRounds: number;
  kastTotalRounds: number;
  agentName: string;
  mapName: string;
  queueId: string;
  queueName: string;
}

export function roundTo(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function calculateKd(kills: number, deaths: number): number {
  return roundTo(kills / Math.max(1, deaths), 2);
}

export function calculateKda(kills: number, deaths: number, assists: number): number {
  return roundTo((kills + assists) / Math.max(1, deaths), 2);
}

export function calculateAcs(totalScore: number, roundsPlayed: number): number {
  if (roundsPlayed <= 0) return 0;
  return roundTo(totalScore / roundsPlayed, 1);
}

export function calculateAdr(totalDamageDealt: number, roundsPlayed: number): number {
  if (roundsPlayed <= 0) return 0;
  return roundTo(totalDamageDealt / roundsPlayed, 1);
}

export function calculateHeadshotPct(
  headshots: number,
  bodyshots: number,
  legshots: number,
): number | null {
  const totalShots = headshots + bodyshots + legshots;
  if (totalShots <= 0) return null;
  return roundTo((headshots / totalShots) * 100, 1);
}

export function calculateWinrate(wins: number, games: number): number | null {
  if (games <= 0) return null;
  return roundTo((wins / games) * 100, 1);
}

/**
 * Calculates KAST (Kill, Assist, Survived, or Traded) across all rounds of a match.
 * A death counts as Traded if a teammate kills the player's killer in the same round
 * within `tradeWindowMs` (default 5000 ms) after the player died.
 */
export function calculateKastForMatch(
  params: {
    playerPuuid: string;
    playerTeamId: string;
    totalRounds: number;
    kills: readonly KillEventForKast[];
  },
  tradeWindowMs = DEFAULT_TRADE_WINDOW_MS,
): KastResult {
  const { playerPuuid, playerTeamId, totalRounds, kills } = params;
  if (totalRounds <= 0) {
    return { kastRounds: 0, totalRounds: 0, kastPct: null };
  }

  const killsByRound = new Map<number, KillEventForKast[]>();
  for (const k of kills) {
    const arr = killsByRound.get(k.roundIndex);
    if (arr) {
      arr.push(k);
    } else {
      killsByRound.set(k.roundIndex, [k]);
    }
  }

  let kastRounds = 0;
  for (let roundIndex = 0; roundIndex < totalRounds; roundIndex += 1) {
    const roundKills = killsByRound.get(roundIndex) ?? [];

    let gotKill = false;
    let gotAssist = false;
    const deaths: KillEventForKast[] = [];

    for (const k of roundKills) {
      if (k.killerPuuid === playerPuuid) {
        gotKill = true;
      }
      if (k.assistantPuuids.includes(playerPuuid)) {
        gotAssist = true;
      }
      if (k.victimPuuid === playerPuuid) {
        deaths.push(k);
      }
    }

    const survived = deaths.length === 0;
    let traded = false;

    if (!survived && !gotKill && !gotAssist) {
      for (const death of deaths) {
        const wasTraded = roundKills.some(
          (k) =>
            k.victimPuuid === death.killerPuuid &&
            k.killerTeam === playerTeamId &&
            k.timeInRoundMs >= death.timeInRoundMs &&
            k.timeInRoundMs - death.timeInRoundMs <= tradeWindowMs,
        );
        if (wasTraded) {
          traded = true;
          break;
        }
      }
    }

    if (gotKill || gotAssist || survived || traded) {
      kastRounds += 1;
    }
  }

  return {
    kastRounds,
    totalRounds,
    kastPct: roundTo((kastRounds / totalRounds) * 100, 1),
  };
}

export function aggregateMetrics(samples: readonly MatchMetricSample[]): AggregatedMetrics {
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let roundsPlayed = 0;
  let score = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let headshots = 0;
  let bodyshots = 0;
  let legshots = 0;
  let damageDealt = 0;
  let kastRounds = 0;
  let kastTotalRounds = 0;

  for (const s of samples) {
    if (s.result === 'win') wins += 1;
    else if (s.result === 'loss') losses += 1;
    else draws += 1;

    roundsPlayed += s.roundsPlayed;
    score += s.score;
    kills += s.kills;
    deaths += s.deaths;
    assists += s.assists;
    headshots += s.headshots;
    bodyshots += s.bodyshots;
    legshots += s.legshots;
    damageDealt += s.damageDealt;
    kastRounds += s.kastRounds;
    kastTotalRounds += s.kastTotalRounds;
  }

  const matchesPlayed = samples.length;
  const decidedMatches = wins + losses;

  return {
    matchesPlayed,
    wins,
    losses,
    draws,
    winratePct: calculateWinrate(wins, decidedMatches > 0 ? decidedMatches : matchesPlayed),
    roundsPlayed,
    kills,
    deaths,
    assists,
    kd: calculateKd(kills, deaths),
    kda: calculateKda(kills, deaths, assists),
    acs: calculateAcs(score, roundsPlayed),
    adr: calculateAdr(damageDealt, roundsPlayed),
    headshotPct: calculateHeadshotPct(headshots, bodyshots, legshots),
    kastPct:
      kastTotalRounds > 0 ? roundTo((kastRounds / kastTotalRounds) * 100, 1) : null,
  };
}

export function buildBreakdown(
  samples: readonly MatchMetricSample[],
  getKeyAndLabel: (sample: MatchMetricSample) => { key: string; label: string },
): BreakdownRow[] {
  const groups = new Map<string, { label: string; items: MatchMetricSample[] }>();

  for (const s of samples) {
    const { key, label } = getKeyAndLabel(s);
    const existing = groups.get(key);
    if (existing) {
      existing.items.push(s);
    } else {
      groups.set(key, { label, items: [s] });
    }
  }

  const rows: BreakdownRow[] = [];
  for (const [key, group] of groups.entries()) {
    rows.push({
      key,
      label: group.label,
      ...aggregateMetrics(group.items),
    });
  }

  rows.sort((a, b) => {
    if (b.matchesPlayed !== a.matchesPlayed) return b.matchesPlayed - a.matchesPlayed;
    return (b.winratePct ?? 0) - (a.winratePct ?? 0);
  });

  return rows;
}

/**
 * Determines which side (Attack/Defense) Red and Blue played on a given 0-based round.
 * Uses winning_team_role when present from the API, with standard Valorant half-swap fallback.
 */
export function resolveRoundSides(params: {
  roundIndex: number;
  winningTeam: string;
  winningTeamRole: string | null;
  queueId: string;
}): { redSide: 'Attack' | 'Defense'; blueSide: 'Attack' | 'Defense' } {
  const { roundIndex, winningTeam, winningTeamRole, queueId } = params;

  if (winningTeamRole) {
    const roleLower = winningTeamRole.toLowerCase();
    const winnerIsAttack = roleLower.includes('attack');
    const winnerIsRed = winningTeam.toLowerCase() === 'red';
    const redIsAttack = winnerIsRed ? winnerIsAttack : !winnerIsAttack;
    return {
      redSide: redIsAttack ? 'Attack' : 'Defense',
      blueSide: redIsAttack ? 'Defense' : 'Attack',
    };
  }

  // Standard fallback: Red starts Attack, Blue starts Defense; swap at halftime
  const halfRounds = queueId.toLowerCase() === 'swiftplay' ? 4 : 12;
  let redIsAttack: boolean;
  if (roundIndex < halfRounds) {
    redIsAttack = true;
  } else if (roundIndex < halfRounds * 2) {
    redIsAttack = false;
  } else {
    // Overtime alternates every round
    redIsAttack = (roundIndex - halfRounds * 2) % 2 === 0;
  }

  return {
    redSide: redIsAttack ? 'Attack' : 'Defense',
    blueSide: redIsAttack ? 'Defense' : 'Attack',
  };
}
