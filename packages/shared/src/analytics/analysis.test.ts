import { describe, expect, it } from 'vitest';
import {
  classifyRoundEconomy,
  computeRoundAnalysis,
  computeSquadAndAgentCombos,
  computeStrengthsAndWeaknesses,
  computeTiltCheck,
  computeTrendAnalysis,
  detectClutchSituation,
  type ChronologicalMatchSample,
  type RoundAnalysisInput,
} from './analysis.js';

function makeMatch(overrides: Partial<ChronologicalMatchSample> & { matchId: string }): ChronologicalMatchSample {
  return {
    startedAt: '2026-12-20T18:00:00Z',
    gameLengthMs: 30 * 60_000,
    result: 'win',
    roundsPlayed: 20,
    score: 4200,
    kills: 18,
    deaths: 12,
    assists: 4,
    headshots: 10,
    bodyshots: 30,
    legshots: 0,
    damageDealt: 2800,
    kastRounds: 15,
    kastTotalRounds: 20,
    agentName: 'Jett',
    mapName: 'Ascent',
    queueId: 'competitive',
    queueName: 'Competitive',
    ...overrides,
  };
}

describe('Phase 3 pure analysis functions', () => {
  it('computes trends comparing recent window vs previous window and respects minimum sample size', () => {
    const small = [
      makeMatch({ matchId: 'm1', score: 3000, result: 'loss' }),
      makeMatch({ matchId: 'm2', score: 5000, result: 'win' }),
    ];
    const smallTrend = computeTrendAnalysis(small, { windowSize: 5, minSampleMatches: 5 });
    expect(smallTrend.hasEnoughData).toBe(false);
    expect(smallTrend.deltas).toBeNull();

    // 10 matches: first 5 weaker (ACS 150, 40% WR), last 5 stronger (ACS 250, 80% WR)
    const ten: ChronologicalMatchSample[] = [];
    for (let i = 0; i < 5; i += 1) {
      ten.push(
        makeMatch({
          matchId: `old-${i}`,
          result: i < 2 ? 'win' : 'loss',
          score: 3000, // ACS 150
          kills: 12,
          deaths: 15,
        }),
      );
    }
    for (let i = 0; i < 5; i += 1) {
      ten.push(
        makeMatch({
          matchId: `new-${i}`,
          result: i < 4 ? 'win' : 'loss',
          score: 5000, // ACS 250
          kills: 24,
          deaths: 12,
        }),
      );
    }

    const trend = computeTrendAnalysis(ten, { windowSize: 5, minSampleMatches: 5 });
    expect(trend.hasEnoughData).toBe(true);
    expect(trend.deltas?.acs).toBe(100);
    expect(trend.deltas?.winratePct).toBe(40);
    expect(trend.deltas?.kd).toBe(1.2);
    expect(trend.series).toHaveLength(10);
  });

  it('classifies Agent & Map strengths/weaknesses and refuses verdict below minSampleMatches', () => {
    const matches: ChronologicalMatchSample[] = [
      // 5 strong Jett/Ascent matches (80% WR, 260 ACS)
      ...Array.from({ length: 5 }, (_, i) =>
        makeMatch({
          matchId: `a-${i}`,
          agentName: 'Jett',
          mapName: 'Ascent',
          result: i < 4 ? 'win' : 'loss',
          score: 5200,
        }),
      ),
      // 5 weak Omen/Bind matches (20% WR, 150 ACS)
      ...Array.from({ length: 5 }, (_, i) =>
        makeMatch({
          matchId: `b-${i}`,
          agentName: 'Omen',
          mapName: 'Bind',
          result: i === 0 ? 'win' : 'loss',
          score: 3000,
        }),
      ),
      // 2 Sova/Haven matches (below minSample=5 -> insufficient_sample!)
      makeMatch({ matchId: 'c-1', agentName: 'Sova', mapName: 'Haven', result: 'win', score: 6000 }),
      makeMatch({ matchId: 'c-2', agentName: 'Sova', mapName: 'Haven', result: 'win', score: 6000 }),
    ];

    const report = computeStrengthsAndWeaknesses(matches, 5);
    expect(report.agents.find((a) => a.label === 'Jett')?.classification).toBe('strength');
    expect(report.agents.find((a) => a.label === 'Omen')?.classification).toBe('weakness');
    expect(report.agents.find((a) => a.label === 'Sova')?.classification).toBe('insufficient_sample');
    expect(report.agents.find((a) => a.label === 'Sova')?.sampleSufficient).toBe(false);
    expect(report.maps.find((m) => m.label === 'Ascent')?.classification).toBe('strength');
    expect(report.maps.find((m) => m.label === 'Bind')?.classification).toBe('weakness');
    expect(report.maps.find((m) => m.label === 'Haven')?.classification).toBe('insufficient_sample');
  });

  it('detects 1vX clutches, First Blood/First Death, and configurable Eco/Full-Buy thresholds', () => {
    // Clutch detection: 3v3 -> two teammates die -> player is 1v2!
    const clutch1v2 = detectClutchSituation({
      playerPuuid: 'me',
      teamPlayerPuuids: ['me', 'a1', 'a2'],
      enemyPlayerPuuids: ['e1', 'e2', 'e3'],
      kills: [
        { timeInRoundMs: 1000, killerPuuid: 'a1', killerTeam: 'Red', victimPuuid: 'e1', victimTeam: 'Blue' },
        { timeInRoundMs: 2000, killerPuuid: 'e2', killerTeam: 'Blue', victimPuuid: 'a1', victimTeam: 'Red' },
        { timeInRoundMs: 3000, killerPuuid: 'e3', killerTeam: 'Blue', victimPuuid: 'a2', victimTeam: 'Red' },
        { timeInRoundMs: 5000, killerPuuid: 'me', killerTeam: 'Red', victimPuuid: 'e2', victimTeam: 'Blue' },
        { timeInRoundMs: 7000, killerPuuid: 'me', killerTeam: 'Red', victimPuuid: 'e3', victimTeam: 'Blue' },
      ],
    });
    expect(clutch1v2).toBe(2);

    // Economy thresholds
    expect(
      classifyRoundEconomy({
        queueId: 'competitive',
        roundIndex: 0,
        teamAvgLoadout: 800,
        ecoMaxCredits: 1999,
        fullBuyMinCredits: 3900,
      }),
    ).toBe('pistol');
    expect(
      classifyRoundEconomy({
        queueId: 'competitive',
        roundIndex: 2,
        teamAvgLoadout: 1800,
        ecoMaxCredits: 1999,
        fullBuyMinCredits: 3900,
      }),
    ).toBe('eco');
    expect(
      classifyRoundEconomy({
        queueId: 'competitive',
        roundIndex: 2,
        teamAvgLoadout: 2500,
        ecoMaxCredits: 1999,
        fullBuyMinCredits: 3900,
      }),
    ).toBe('half_buy');
    expect(
      classifyRoundEconomy({
        queueId: 'competitive',
        roundIndex: 3,
        teamAvgLoadout: 4100,
        ecoMaxCredits: 1999,
        fullBuyMinCredits: 3900,
      }),
    ).toBe('full_buy');

    const rounds: RoundAnalysisInput[] = [
      // Pistol round, player gets First Blood and wins 1v2 clutch
      {
        matchId: 'm1',
        queueId: 'competitive',
        roundIndex: 0,
        playerPuuid: 'me',
        playerTeamId: 'Red',
        winningTeam: 'Red',
        teamPlayerPuuids: ['me', 'a1'],
        enemyPlayerPuuids: ['e1', 'e2'],
        teamAvgLoadout: 800,
        kills: [
          { timeInRoundMs: 1000, killerPuuid: 'me', killerTeam: 'Red', victimPuuid: 'e1', victimTeam: 'Blue' },
          { timeInRoundMs: 2000, killerPuuid: 'e2', killerTeam: 'Blue', victimPuuid: 'a1', victimTeam: 'Red' },
          { timeInRoundMs: 4000, killerPuuid: 'me', killerTeam: 'Red', victimPuuid: 'e2', victimTeam: 'Blue' },
        ],
      },
      // Eco round, player suffers First Death and loses round
      {
        matchId: 'm1',
        queueId: 'competitive',
        roundIndex: 1,
        playerPuuid: 'me',
        playerTeamId: 'Red',
        winningTeam: 'Blue',
        teamPlayerPuuids: ['me', 'a1'],
        enemyPlayerPuuids: ['e1', 'e2'],
        teamAvgLoadout: 1500,
        kills: [
          { timeInRoundMs: 1000, killerPuuid: 'e1', killerTeam: 'Blue', victimPuuid: 'me', victimTeam: 'Red' },
        ],
      },
    ];

    const report = computeRoundAnalysis(rounds, {
      ecoMaxCredits: 1999,
      fullBuyMinCredits: 3900,
      minSampleRounds: 5,
    });

    expect(report.firstEngagements.firstBloods).toBe(1);
    expect(report.firstEngagements.firstDeaths).toBe(1);
    expect(report.firstEngagements.roundWinrateAfterFbPct).toBe(100);
    expect(report.firstEngagements.roundWinrateAfterFdPct).toBe(0);
    expect(report.clutches.totalAttempts).toBe(1);
    expect(report.clutches.totalWins).toBe(1);
    expect(report.clutches.bySituation.find((s) => s.enemiesAlive === 1)?.wins).toBe(1);
    expect(report.economy.find((e) => e.category === 'pistol')?.winratePct).toBe(100);
    expect(report.economy.find((e) => e.category === 'eco')?.winratePct).toBe(0);
    expect(report.economy.find((e) => e.category === 'eco')?.sampleSufficient).toBe(false);
  });

  it('computes Tilt Check sessions, loss streaks, and time-of-day buckets cleanly', () => {
    // Session 1: 3 matches 10 mins apart (all losses -> next match enters on 3L streak!)
    // Session 2: 2 hours later (> 45 min gap) -> Match 1 of Session 2, enters on 3+ loss streak, wins
    const matches: ChronologicalMatchSample[] = [
      makeMatch({
        matchId: 't1',
        startedAt: '2026-12-20T19:00:00Z',
        gameLengthMs: 30 * 60_000,
        result: 'loss',
      }),
      makeMatch({
        matchId: 't2',
        startedAt: '2026-12-20T19:40:00Z', // 10 min after t1 end -> same session
        gameLengthMs: 30 * 60_000,
        result: 'loss',
      }),
      makeMatch({
        matchId: 't3',
        startedAt: '2026-12-20T20:20:00Z', // 10 min after t2 end -> same session
        gameLengthMs: 30 * 60_000,
        result: 'loss',
      }),
      makeMatch({
        matchId: 't4',
        startedAt: '2026-12-20T22:30:00Z', // 100 min after t3 end -> NEW session!
        gameLengthMs: 30 * 60_000,
        result: 'win',
      }),
    ];

    const tilt = computeTiltCheck(matches, {
      sessionGapMinutes: 45,
      minSampleMatches: 2,
      timezoneOffsetMinutes: 0,
    });

    expect(tilt.totalSessions).toBe(2);
    expect(tilt.afterLossStreak.find((b) => b.key === '0')?.matchesPlayed).toBe(1);
    expect(tilt.afterLossStreak.find((b) => b.key === '1')?.matchesPlayed).toBe(1);
    expect(tilt.afterLossStreak.find((b) => b.key === '2')?.matchesPlayed).toBe(1);
    expect(tilt.afterLossStreak.find((b) => b.key === '3+')?.matchesPlayed).toBe(1);
    expect(tilt.afterLossStreak.find((b) => b.key === '3+')?.winratePct).toBe(100);
    expect(tilt.bySessionPosition.find((b) => b.key === '1')?.matchesPlayed).toBe(2);
    expect(tilt.bySessionPosition.find((b) => b.key === '1')?.sampleSufficient).toBe(true);
    expect(tilt.byTimeOfDay.find((b) => b.key === 'evening')?.matchesPlayed).toBe(4);
  });

  it('computes Squad & Agent Combo winrates strictly for same-team matches (excludes opposite teams)', () => {
    const result = computeSquadAndAgentCombos(
      [
        // Same team Duo win (Jett + Omen)
        {
          matchId: 'm1',
          participants: [
            { puuid: 'p1', riotName: 'Alice', teamId: 'Red', agentName: 'Jett', won: true },
            { puuid: 'p2', riotName: 'Bob', teamId: 'Red', agentName: 'Omen', won: true },
          ],
        },
        // Opposite teams -> MUST NOT count as Duo!
        {
          matchId: 'm2',
          participants: [
            { puuid: 'p1', riotName: 'Alice', teamId: 'Red', agentName: 'Jett', won: true },
            { puuid: 'p2', riotName: 'Bob', teamId: 'Blue', agentName: 'Omen', won: false },
          ],
        },
        // Same team Trio loss (Jett + Omen + Sova)
        {
          matchId: 'm3',
          participants: [
            { puuid: 'p1', riotName: 'Alice', teamId: 'Blue', agentName: 'Jett', won: false },
            { puuid: 'p2', riotName: 'Bob', teamId: 'Blue', agentName: 'Omen', won: false },
            { puuid: 'p3', riotName: 'Cara', teamId: 'Blue', agentName: 'Sova', won: false },
          ],
        },
      ],
      2,
    );

    const duo = result.groups.find((g) => g.groupTypeLabel === 'Duo');
    expect(duo?.matchesPlayed).toBe(1); // m2 was excluded!
    expect(duo?.winratePct).toBe(100);
    expect(duo?.sampleSufficient).toBe(false);

    const trio = result.groups.find((g) => g.groupTypeLabel === 'Trio');
    expect(trio?.matchesPlayed).toBe(1);
    expect(trio?.winratePct).toBe(0);

    expect(result.agentCombos.find((c) => c.comboLabel === 'Jett + Omen')?.matchesPlayed).toBe(1);
    expect(
      result.agentCombos.find((c) => c.comboLabel === 'Jett + Omen + Sova')?.matchesPlayed,
    ).toBe(1);
  });
});
