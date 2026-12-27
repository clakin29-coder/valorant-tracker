import type {
  AgentComboStat,
  ClutchSituationStats,
  EconomyCategory,
  EconomyRoundBreakdown,
  RoundAnalysisReport,
  SquadGroupStat,
  StrengthClassification,
  StrengthWeaknessItem,
  StrengthWeaknessReport,
  TiltBucket,
  TiltCheckReport,
  TrendAnalysis,
  TrendPoint,
} from '../types/analysis.js';
import {
  aggregateMetrics,
  buildBreakdown,
  calculateAcs,
  calculateKd,
  calculateWinrate,
  roundTo,
  type MatchMetricSample,
} from './metrics.js';

export interface ChronologicalMatchSample extends MatchMetricSample {
  matchId: string;
  startedAt: string;
  gameLengthMs: number;
}

export interface RoundAnalysisKill {
  timeInRoundMs: number;
  killerPuuid: string;
  killerTeam: string;
  victimPuuid: string;
  victimTeam: string;
}

export interface RoundAnalysisInput {
  matchId: string;
  queueId: string;
  roundIndex: number;
  playerPuuid: string;
  playerTeamId: string;
  winningTeam: string;
  teamPlayerPuuids: string[];
  enemyPlayerPuuids: string[];
  teamAvgLoadout: number;
  kills: RoundAnalysisKill[];
}

export interface SharedMatchParticipantInput {
  puuid: string;
  riotName: string;
  teamId: string;
  agentName: string;
  won: boolean;
}

export interface SharedMatchForFriendsInput {
  matchId: string;
  participants: SharedMatchParticipantInput[];
}

/**
 * Computes recent-window vs. previous-window performance trends.
 * Expects `matchesChronological` sorted OLDEST -> NEWEST.
 */
export function computeTrendAnalysis(
  matchesChronological: readonly ChronologicalMatchSample[],
  options: { windowSize?: number; minSampleMatches: number },
): TrendAnalysis {
  const windowSize = Math.max(1, options.windowSize ?? 20);
  const minSample = Math.max(1, options.minSampleMatches);
  const total = matchesChronological.length;

  // Rolling 5-match average series for trend visualization
  const rollingWindow = 5;
  const series: TrendPoint[] = matchesChronological.map((m, idx) => {
    const start = Math.max(0, idx - rollingWindow + 1);
    const slice = matchesChronological.slice(start, idx + 1);
    const sliceAgg = aggregateMetrics(slice);
    return {
      matchId: m.matchId,
      startedAt: m.startedAt,
      mapName: m.mapName,
      result: m.result,
      acs: calculateAcs(m.score, m.roundsPlayed),
      kd: calculateKd(m.kills, m.deaths),
      adr: m.roundsPlayed > 0 ? roundTo(m.damageDealt / m.roundsPlayed, 1) : 0,
      rollingAcs: sliceAgg.acs,
      rollingWinratePct: sliceAgg.winratePct ?? 0,
    };
  });

  // Split into recent (up to windowSize) vs. previous (up to windowSize immediately preceding)
  const recentSlice = matchesChronological.slice(Math.max(0, total - windowSize));
  const prevEnd = Math.max(0, total - windowSize);
  const prevStart = Math.max(0, prevEnd - windowSize);
  const previousSlice = matchesChronological.slice(prevStart, prevEnd);

  const recentCount = recentSlice.length;
  const previousCount = previousSlice.length;
  const hasEnoughData = recentCount >= minSample && previousCount >= minSample;

  const recent = recentCount > 0 ? aggregateMetrics(recentSlice) : null;
  const previous = previousCount > 0 ? aggregateMetrics(previousSlice) : null;

  const deltas =
    hasEnoughData && recent && previous
      ? {
          winratePct:
            recent.winratePct !== null && previous.winratePct !== null
              ? roundTo(recent.winratePct - previous.winratePct, 1)
              : null,
          kd: roundTo(recent.kd - previous.kd, 2),
          acs: roundTo(recent.acs - previous.acs, 1),
          adr: roundTo(recent.adr - previous.adr, 1),
          headshotPct:
            recent.headshotPct !== null && previous.headshotPct !== null
              ? roundTo(recent.headshotPct - previous.headshotPct, 1)
              : null,
          kastPct:
            recent.kastPct !== null && previous.kastPct !== null
              ? roundTo(recent.kastPct - previous.kastPct, 1)
              : null,
        }
      : null;

  return {
    windowSize,
    minSampleMatches: minSample,
    hasEnoughData,
    recentCount,
    previousCount,
    recent,
    previous,
    deltas,
    series,
  };
}

/**
 * Classifies Agents and Maps as Strength / Weakness / Neutral relative to the player's
 * own baseline. Strictly returns `insufficient_sample` when matchesPlayed < minSampleMatches.
 */
export function computeStrengthsAndWeaknesses(
  samples: readonly MatchMetricSample[],
  minSampleMatches: number,
): StrengthWeaknessReport {
  const minSample = Math.max(1, minSampleMatches);
  const baseline = aggregateMetrics(samples);

  const classifyRow = (row: ReturnType<typeof buildBreakdown>[number]): StrengthWeaknessItem => {
    const sampleSufficient = row.matchesPlayed >= minSample;
    const wrDelta =
      row.winratePct !== null && baseline.winratePct !== null
        ? roundTo(row.winratePct - baseline.winratePct, 1)
        : null;
    const acsDelta = roundTo(row.acs - baseline.acs, 1);
    const kdDelta = roundTo(row.kd - baseline.kd, 2);

    let classification: StrengthClassification;
    if (!sampleSufficient) {
      classification = 'insufficient_sample';
    } else if (
      (wrDelta !== null && wrDelta >= 5) ||
      ((wrDelta === null || wrDelta >= 0) && (acsDelta >= 15 || kdDelta >= 0.15))
    ) {
      classification = 'strength';
    } else if (
      (wrDelta !== null && wrDelta <= -5) ||
      ((wrDelta === null || wrDelta <= 0) && (acsDelta <= -15 || kdDelta <= -0.15))
    ) {
      classification = 'weakness';
    } else {
      classification = 'neutral';
    }

    return {
      key: row.key,
      label: row.label,
      matchesPlayed: row.matchesPlayed,
      wins: row.wins,
      losses: row.losses,
      winratePct: row.winratePct,
      kd: row.kd,
      acs: row.acs,
      adr: row.adr,
      headshotPct: row.headshotPct,
      kastPct: row.kastPct,
      sampleSufficient,
      classification,
      deltas: {
        winratePct: wrDelta,
        acs: acsDelta,
        kd: kdDelta,
      },
    };
  };

  const agents = buildBreakdown(samples, (s) => ({
    key: s.agentName,
    label: s.agentName,
  })).map(classifyRow);

  const maps = buildBreakdown(samples, (s) => ({
    key: s.mapName,
    label: s.mapName,
  })).map(classifyRow);

  return {
    minSampleMatches: minSample,
    baseline,
    agents,
    maps,
  };
}

/**
 * Classifies a single round's economy category using transparent, configurable thresholds.
 */
export function classifyRoundEconomy(params: {
  queueId: string;
  roundIndex: number;
  teamAvgLoadout: number;
  ecoMaxCredits: number;
  fullBuyMinCredits: number;
}): EconomyCategory {
  const { queueId, roundIndex, teamAvgLoadout, ecoMaxCredits, fullBuyMinCredits } = params;
  const q = queueId.toLowerCase();
  const isPistol =
    q === 'swiftplay'
      ? roundIndex === 0 || roundIndex === 4
      : roundIndex === 0 || roundIndex === 12;

  if (isPistol) return 'pistol';
  if (teamAvgLoadout <= ecoMaxCredits) return 'eco';
  if (teamAvgLoadout >= fullBuyMinCredits) return 'full_buy';
  return 'half_buy';
}

/**
 * Detects whether a player entered a 1vX clutch situation in a round by replaying
 * chronological kills and tracking alive counts on both teams.
 * Returns the enemies alive X (1..5) at the exact moment the player became the last alive
 * teammate, or `null` if the player was never in a 1vX clutch.
 */
export function detectClutchSituation(params: {
  playerPuuid: string;
  teamPlayerPuuids: readonly string[];
  enemyPlayerPuuids: readonly string[];
  kills: readonly RoundAnalysisKill[];
}): (1 | 2 | 3 | 4 | 5) | null {
  const { playerPuuid, teamPlayerPuuids, enemyPlayerPuuids, kills } = params;
  if (!teamPlayerPuuids.includes(playerPuuid)) {
    return null;
  }

  const aliveTeam = new Set(teamPlayerPuuids);
  const aliveEnemies = new Set(enemyPlayerPuuids);

  const sortedKills = [...kills].sort((a, b) => a.timeInRoundMs - b.timeInRoundMs);

  // Edge case: team started round with only 1 player
  if (aliveTeam.size === 1 && aliveEnemies.size >= 1) {
    return Math.min(5, aliveEnemies.size) as 1 | 2 | 3 | 4 | 5;
  }

  for (const k of sortedKills) {
    aliveTeam.delete(k.victimPuuid);
    aliveEnemies.delete(k.victimPuuid);

    // If player died before becoming last alive, no clutch attempt
    if (!aliveTeam.has(playerPuuid)) {
      return null;
    }

    // Moment player becomes the sole survivor on their team while >= 1 enemy is alive
    if (aliveTeam.size === 1 && aliveEnemies.size >= 1) {
      return Math.min(5, aliveEnemies.size) as 1 | 2 | 3 | 4 | 5;
    }
  }

  return null;
}

/**
 * Computes Round Analysis: First Bloods / First Deaths, 1vX Clutches, and Economy Winrates.
 */
export function computeRoundAnalysis(
  rounds: readonly RoundAnalysisInput[],
  options: {
    ecoMaxCredits: number;
    fullBuyMinCredits: number;
    minSampleRounds: number;
  },
): RoundAnalysisReport {
  const minSample = Math.max(1, options.minSampleRounds);
  const totalRounds = rounds.length;

  let firstBloods = 0;
  let firstDeaths = 0;
  let fbRoundWins = 0;
  let fdRoundWins = 0;

  const clutchMap = new Map<1 | 2 | 3 | 4 | 5, { attempts: number; wins: number }>([
    [1, { attempts: 0, wins: 0 }],
    [2, { attempts: 0, wins: 0 }],
    [3, { attempts: 0, wins: 0 }],
    [4, { attempts: 0, wins: 0 }],
    [5, { attempts: 0, wins: 0 }],
  ]);

  const econMap = new Map<EconomyCategory, { rounds: number; wins: number }>([
    ['pistol', { rounds: 0, wins: 0 }],
    ['eco', { rounds: 0, wins: 0 }],
    ['half_buy', { rounds: 0, wins: 0 }],
    ['full_buy', { rounds: 0, wins: 0 }],
  ]);

  for (const r of rounds) {
    const playerWonRound = r.winningTeam.toLowerCase() === r.playerTeamId.toLowerCase();

    // 1. First Blood / First Death
    if (r.kills.length > 0) {
      const sorted = [...r.kills].sort((a, b) => a.timeInRoundMs - b.timeInRoundMs);
      const firstKill = sorted[0]!;
      if (firstKill.killerPuuid === r.playerPuuid) {
        firstBloods += 1;
        if (playerWonRound) fbRoundWins += 1;
      } else if (firstKill.victimPuuid === r.playerPuuid) {
        firstDeaths += 1;
        if (playerWonRound) fdRoundWins += 1;
      }
    }

    // 2. Clutches (1vX)
    const clutchX = detectClutchSituation({
      playerPuuid: r.playerPuuid,
      teamPlayerPuuids: r.teamPlayerPuuids,
      enemyPlayerPuuids: r.enemyPlayerPuuids,
      kills: r.kills,
    });
    if (clutchX !== null) {
      const entry = clutchMap.get(clutchX)!;
      entry.attempts += 1;
      if (playerWonRound) entry.wins += 1;
    }

    // 3. Economy category
    const cat = classifyRoundEconomy({
      queueId: r.queueId,
      roundIndex: r.roundIndex,
      teamAvgLoadout: r.teamAvgLoadout,
      ecoMaxCredits: options.ecoMaxCredits,
      fullBuyMinCredits: options.fullBuyMinCredits,
    });
    const econEntry = econMap.get(cat)!;
    econEntry.rounds += 1;
    if (playerWonRound) econEntry.wins += 1;
  }

  let totalClutchAttempts = 0;
  let totalClutchWins = 0;
  const bySituation: ClutchSituationStats[] = ([1, 2, 3, 4, 5] as const).map((x) => {
    const e = clutchMap.get(x)!;
    totalClutchAttempts += e.attempts;
    totalClutchWins += e.wins;
    return {
      enemiesAlive: x,
      label: `1v${x}`,
      attempts: e.attempts,
      wins: e.wins,
      winratePct: calculateWinrate(e.wins, e.attempts),
    };
  });

  const econMeta: Array<{ cat: EconomyCategory; label: string; desc: string }> = [
    { cat: 'pistol', label: 'Pistol Rounds', desc: 'Round 1 & 13 (Swiftplay: 1 & 5)' },
    {
      cat: 'eco',
      label: 'Eco Rounds',
      desc: `Team avg loadout ≤ ${options.ecoMaxCredits.toLocaleString('en-US')} cr`,
    },
    {
      cat: 'half_buy',
      label: 'Half / Force Buy',
      desc: `${(options.ecoMaxCredits + 1).toLocaleString('en-US')} – ${(options.fullBuyMinCredits - 1).toLocaleString('en-US')} cr`,
    },
    {
      cat: 'full_buy',
      label: 'Full Buy Rounds',
      desc: `Team avg loadout ≥ ${options.fullBuyMinCredits.toLocaleString('en-US')} cr`,
    },
  ];

  const economy: EconomyRoundBreakdown[] = econMeta.map(({ cat, label, desc }) => {
    const e = econMap.get(cat)!;
    return {
      category: cat,
      label,
      thresholdDescription: desc,
      rounds: e.rounds,
      wins: e.wins,
      winratePct: calculateWinrate(e.wins, e.rounds),
      sampleSufficient: e.rounds >= minSample,
    };
  });

  return {
    minSampleRounds: minSample,
    totalRoundsAnalyzed: totalRounds,
    economyThresholds: {
      ecoMaxCredits: options.ecoMaxCredits,
      fullBuyMinCredits: options.fullBuyMinCredits,
    },
    firstEngagements: {
      firstBloods,
      firstDeaths,
      fbRatePct: totalRounds > 0 ? roundTo((firstBloods / totalRounds) * 100, 1) : null,
      fdRatePct: totalRounds > 0 ? roundTo((firstDeaths / totalRounds) * 100, 1) : null,
      fkFdRatio:
        firstBloods + firstDeaths > 0
          ? roundTo(firstBloods / Math.max(1, firstDeaths), 2)
          : null,
      fbRoundWins,
      fdRoundWins,
      roundWinrateAfterFbPct: calculateWinrate(fbRoundWins, firstBloods),
      roundWinrateAfterFdPct: calculateWinrate(fdRoundWins, firstDeaths),
      fbSampleSufficient: firstBloods >= minSample,
      fdSampleSufficient: firstDeaths >= minSample,
    },
    clutches: {
      totalAttempts: totalClutchAttempts,
      totalWins: totalClutchWins,
      overallWinratePct: calculateWinrate(totalClutchWins, totalClutchAttempts),
      bySituation,
    },
    economy,
  };
}

/**
 * Computes Tilt Check correlations:
 * - Performance entering a match after 0, 1, 2, or 3+ consecutive losses
 * - Performance by time-of-day bucket
 * - Performance by match position within a session (split when gap > sessionGapMinutes)
 * Expects `matchesChronological` sorted OLDEST -> NEWEST.
 */
export function computeTiltCheck(
  matchesChronological: readonly ChronologicalMatchSample[],
  options: {
    sessionGapMinutes: number;
    minSampleMatches: number;
    timezoneOffsetMinutes?: number;
  },
): TiltCheckReport {
  const minSample = Math.max(1, options.minSampleMatches);
  const gapMs = Math.max(1, options.sessionGapMinutes) * 60 * 1000;

  const lossBuckets = new Map<string, ChronologicalMatchSample[]>([
    ['0', []],
    ['1', []],
    ['2', []],
    ['3+', []],
  ]);

  const timeBuckets = new Map<string, ChronologicalMatchSample[]>([
    ['night', []],
    ['morning', []],
    ['afternoon', []],
    ['evening', []],
  ]);

  const sessionBuckets = new Map<string, ChronologicalMatchSample[]>([
    ['1', []],
    ['2', []],
    ['3', []],
    ['4+', []],
  ]);

  let currentLossStreak = 0;
  let lastMatchEndMs: number | null = null;
  let sessionPosition = 0;
  let totalSessions = 0;

  for (const m of matchesChronological) {
    // 1. Entering loss-streak bucket
    const streakKey = currentLossStreak >= 3 ? '3+' : String(currentLossStreak);
    lossBuckets.get(streakKey)!.push(m);

    if (m.result === 'loss') {
      currentLossStreak += 1;
    } else if (m.result === 'win') {
      currentLossStreak = 0;
    }

    // 2. Time-of-day bucket
    const startMs = Date.parse(m.startedAt);
    const localHour =
      options.timezoneOffsetMinutes !== undefined
        ? new Date(startMs + options.timezoneOffsetMinutes * 60_000).getUTCHours()
        : new Date(startMs).getHours();

    const timeKey =
      localHour < 6
        ? 'night'
        : localHour < 12
          ? 'morning'
          : localHour < 18
            ? 'afternoon'
            : 'evening';
    timeBuckets.get(timeKey)!.push(m);

    // 3. Session position bucket
    if (lastMatchEndMs === null || startMs - lastMatchEndMs > gapMs) {
      sessionPosition = 1;
      totalSessions += 1;
    } else {
      sessionPosition += 1;
    }
    const posKey = sessionPosition >= 4 ? '4+' : String(sessionPosition);
    sessionBuckets.get(posKey)!.push(m);

    lastMatchEndMs = startMs + Math.max(0, m.gameLengthMs);
  }

  const toBucket = (key: string, label: string, items: readonly ChronologicalMatchSample[]): TiltBucket => {
    const agg = aggregateMetrics(items);
    return {
      key,
      label,
      matchesPlayed: agg.matchesPlayed,
      wins: agg.wins,
      losses: agg.losses,
      winratePct: agg.winratePct,
      kd: agg.kd,
      acs: agg.acs,
      adr: agg.adr,
      sampleSufficient: agg.matchesPlayed >= minSample,
    };
  };

  return {
    sessionGapMinutes: options.sessionGapMinutes,
    minSampleMatches: minSample,
    totalMatchesAnalyzed: matchesChronological.length,
    totalSessions,
    disclaimer:
      'Observed correlations in your stored match history only. Patterns do not imply causation.',
    afterLossStreak: [
      toBucket('0', 'After Win / Neutral (0L)', lossBuckets.get('0')!),
      toBucket('1', 'After 1 Loss', lossBuckets.get('1')!),
      toBucket('2', 'After 2 Losses', lossBuckets.get('2')!),
      toBucket('3+', 'After 3+ Losses', lossBuckets.get('3+')!),
    ],
    byTimeOfDay: [
      toBucket('morning', 'Morning (06:00–11:59)', timeBuckets.get('morning')!),
      toBucket('afternoon', 'Afternoon (12:00–17:59)', timeBuckets.get('afternoon')!),
      toBucket('evening', 'Evening (18:00–23:59)', timeBuckets.get('evening')!),
      toBucket('night', 'Late Night (00:00–05:59)', timeBuckets.get('night')!),
    ],
    bySessionPosition: [
      toBucket('1', 'Match 1 of Session', sessionBuckets.get('1')!),
      toBucket('2', 'Match 2 of Session', sessionBuckets.get('2')!),
      toBucket('3', 'Match 3 of Session', sessionBuckets.get('3')!),
      toBucket('4+', 'Match 4+ of Session', sessionBuckets.get('4+')!),
    ],
  };
}

function getGroupTypeLabel(size: number): 'Duo' | 'Trio' | '4-Stack' | '5-Stack' {
  if (size <= 2) return 'Duo';
  if (size === 3) return 'Trio';
  if (size === 4) return '4-Stack';
  return '5-Stack';
}

/**
 * Computes Squad (Duo, Trio, 4-Stack, 5-Stack) and Agent Combination winrates
 * strictly from matches where the tracked players played on the SAME team_id.
 */
export function computeSquadAndAgentCombos(
  matches: readonly SharedMatchForFriendsInput[],
  minSampleMatches: number,
): { groups: SquadGroupStat[]; agentCombos: AgentComboStat[] } {
  const minSample = Math.max(1, minSampleMatches);

  const groupAgg = new Map<
    string,
    {
      memberPuuids: string[];
      memberNames: string[];
      matchesPlayed: number;
      wins: number;
      losses: number;
    }
  >();

  const comboAgg = new Map<
    string,
    {
      groupSize: number;
      agents: string[];
      memberNames: string[];
      matchesPlayed: number;
      wins: number;
      losses: number;
    }
  >();

  for (const m of matches) {
    // Group tracked participants strictly by team_id!
    const byTeam = new Map<string, SharedMatchParticipantInput[]>();
    for (const p of m.participants) {
      const teamKey = p.teamId.toLowerCase();
      const arr = byTeam.get(teamKey);
      if (arr) arr.push(p);
      else byTeam.set(teamKey, [p]);
    }

    for (const teamMembers of byTeam.values()) {
      if (teamMembers.length < 2) {
        continue; // Only count Duo (2), Trio (3), or larger same-team squads
      }

      const sortedMembers = [...teamMembers].sort((a, b) => a.puuid.localeCompare(b.puuid));
      const won = sortedMembers[0]!.won;

      // Exact squad present together on the same team
      const groupKey = sortedMembers.map((x) => x.puuid).join('|');
      const existingGroup = groupAgg.get(groupKey);
      if (existingGroup) {
        existingGroup.matchesPlayed += 1;
        if (won) existingGroup.wins += 1;
        else existingGroup.losses += 1;
      } else {
        groupAgg.set(groupKey, {
          memberPuuids: sortedMembers.map((x) => x.puuid),
          memberNames: sortedMembers.map((x) => x.riotName),
          matchesPlayed: 1,
          wins: won ? 1 : 0,
          losses: won ? 0 : 1,
        });
      }

      // Agent combination (sorted alphabetically so Jett+Omen === Omen+Jett)
      const sortedAgents = sortedMembers.map((x) => x.agentName).sort((a, b) => a.localeCompare(b));
      const comboKey = `${sortedMembers.length}:${sortedAgents.join('+')}`;
      const existingCombo = comboAgg.get(comboKey);
      if (existingCombo) {
        existingCombo.matchesPlayed += 1;
        if (won) existingCombo.wins += 1;
        else existingCombo.losses += 1;
      } else {
        comboAgg.set(comboKey, {
          groupSize: sortedMembers.length,
          agents: sortedAgents,
          memberNames: sortedMembers.map((x) => x.riotName),
          matchesPlayed: 1,
          wins: won ? 1 : 0,
          losses: won ? 0 : 1,
        });
      }
    }
  }

  const groups: SquadGroupStat[] = Array.from(groupAgg.entries())
    .map(([key, g]) => ({
      key,
      groupSize: g.memberPuuids.length,
      groupTypeLabel: getGroupTypeLabel(g.memberPuuids.length),
      memberPuuids: g.memberPuuids,
      memberNames: g.memberNames,
      matchesPlayed: g.matchesPlayed,
      wins: g.wins,
      losses: g.losses,
      winratePct: calculateWinrate(g.wins, g.matchesPlayed),
      sampleSufficient: g.matchesPlayed >= minSample,
    }))
    .sort((a, b) => {
      if (b.matchesPlayed !== a.matchesPlayed) return b.matchesPlayed - a.matchesPlayed;
      return (b.winratePct ?? 0) - (a.winratePct ?? 0);
    });

  const agentCombos: AgentComboStat[] = Array.from(comboAgg.entries())
    .map(([key, c]) => ({
      key,
      groupSize: c.groupSize,
      comboLabel: c.agents.join(' + '),
      agents: c.agents,
      memberNames: c.memberNames,
      matchesPlayed: c.matchesPlayed,
      wins: c.wins,
      losses: c.losses,
      winratePct: calculateWinrate(c.wins, c.matchesPlayed),
      sampleSufficient: c.matchesPlayed >= minSample,
    }))
    .sort((a, b) => {
      if (b.matchesPlayed !== a.matchesPlayed) return b.matchesPlayed - a.matchesPlayed;
      return (b.winratePct ?? 0) - (a.winratePct ?? 0);
    });

  return { groups, agentCombos };
}
