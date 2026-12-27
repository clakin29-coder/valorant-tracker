import { describe, expect, it } from 'vitest';
import {
  aggregateMetrics,
  buildBreakdown,
  calculateAcs,
  calculateAdr,
  calculateHeadshotPct,
  calculateKastForMatch,
  calculateKd,
  calculateKda,
  calculateWinrate,
  resolveRoundSides,
  type KillEventForKast,
  type MatchMetricSample,
} from './metrics.js';

describe('Phase 2 core metric calculations (pure functions)', () => {
  it('computes K/D, KDA, ACS, ADR, HS%, and Winrate accurately including zero-guards', () => {
    expect(calculateKd(20, 10)).toBe(2);
    expect(calculateKd(15, 0)).toBe(15);
    expect(calculateKda(18, 12, 6)).toBe(2);
    expect(calculateKda(5, 0, 4)).toBe(9);
    expect(calculateAcs(4600, 20)).toBe(230);
    expect(calculateAcs(100, 0)).toBe(0);
    expect(calculateAdr(3150, 20)).toBe(157.5);
    expect(calculateHeadshotPct(12, 30, 8)).toBe(24);
    expect(calculateHeadshotPct(0, 0, 0)).toBeNull();
    expect(calculateWinrate(7, 10)).toBe(70);
    expect(calculateWinrate(0, 0)).toBeNull();
  });

  it('calculates KAST correctly for Kill, Assist, Survived, Traded, and Untraded Death rounds', () => {
    const kills: KillEventForKast[] = [
      // Round 0: Player gets a Kill and later dies untraded -> counts (K)
      {
        roundIndex: 0,
        timeInRoundMs: 10_000,
        killerPuuid: 'me',
        killerTeam: 'Red',
        victimPuuid: 'e1',
        victimTeam: 'Blue',
        assistantPuuids: [],
      },
      {
        roundIndex: 0,
        timeInRoundMs: 25_000,
        killerPuuid: 'e2',
        killerTeam: 'Blue',
        victimPuuid: 'me',
        victimTeam: 'Red',
        assistantPuuids: [],
      },
      // Round 1: Player gets an Assist and dies untraded -> counts (A)
      {
        roundIndex: 1,
        timeInRoundMs: 12_000,
        killerPuuid: 'ally1',
        killerTeam: 'Red',
        victimPuuid: 'e1',
        victimTeam: 'Blue',
        assistantPuuids: ['me'],
      },
      {
        roundIndex: 1,
        timeInRoundMs: 18_000,
        killerPuuid: 'e2',
        killerTeam: 'Blue',
        victimPuuid: 'me',
        victimTeam: 'Red',
        assistantPuuids: [],
      },
      // Round 2: No kills/deaths for player -> counts (S - Survived)
      // Round 3: Player dies and teammate kills killer within 3000ms -> counts (T - Traded)
      {
        roundIndex: 3,
        timeInRoundMs: 15_000,
        killerPuuid: 'e3',
        killerTeam: 'Blue',
        victimPuuid: 'me',
        victimTeam: 'Red',
        assistantPuuids: [],
      },
      {
        roundIndex: 3,
        timeInRoundMs: 18_000,
        killerPuuid: 'ally2',
        killerTeam: 'Red',
        victimPuuid: 'e3',
        victimTeam: 'Blue',
        assistantPuuids: [],
      },
      // Round 4: Player dies and killer dies 9000ms later (> 5000ms trade window) -> does NOT count
      {
        roundIndex: 4,
        timeInRoundMs: 10_000,
        killerPuuid: 'e4',
        killerTeam: 'Blue',
        victimPuuid: 'me',
        victimTeam: 'Red',
        assistantPuuids: [],
      },
      {
        roundIndex: 4,
        timeInRoundMs: 19_000,
        killerPuuid: 'ally1',
        killerTeam: 'Red',
        victimPuuid: 'e4',
        victimTeam: 'Blue',
        assistantPuuids: [],
      },
    ];

    const res = calculateKastForMatch({
      playerPuuid: 'me',
      playerTeamId: 'Red',
      totalRounds: 5,
      kills,
    });

    expect(res.kastRounds).toBe(4);
    expect(res.totalRounds).toBe(5);
    expect(res.kastPct).toBe(80);
  });

  it('aggregates metrics and builds Agent / Map / Mode breakdowns sorted by match count', () => {
    const samples: MatchMetricSample[] = [
      {
        result: 'win',
        roundsPlayed: 20,
        score: 5000,
        kills: 20,
        deaths: 10,
        assists: 5,
        headshots: 10,
        bodyshots: 30,
        legshots: 10,
        damageDealt: 3200,
        kastRounds: 16,
        kastTotalRounds: 20,
        agentName: 'Jett',
        mapName: 'Ascent',
        queueId: 'competitive',
        queueName: 'Competitive',
      },
      {
        result: 'loss',
        roundsPlayed: 20,
        score: 3000,
        kills: 10,
        deaths: 15,
        assists: 5,
        headshots: 15,
        bodyshots: 25,
        legshots: 10,
        damageDealt: 2000,
        kastRounds: 12,
        kastTotalRounds: 20,
        agentName: 'Jett',
        mapName: 'Bind',
        queueId: 'competitive',
        queueName: 'Competitive',
      },
      {
        result: 'win',
        roundsPlayed: 10,
        score: 2500,
        kills: 10,
        deaths: 5,
        assists: 2,
        headshots: 5,
        bodyshots: 15,
        legshots: 0,
        damageDealt: 1800,
        kastRounds: 8,
        kastTotalRounds: 10,
        agentName: 'Sova',
        mapName: 'Ascent',
        queueId: 'unrated',
        queueName: 'Unrated',
      },
    ];

    const agg = aggregateMetrics(samples);
    expect(agg.matchesPlayed).toBe(3);
    expect(agg.wins).toBe(2);
    expect(agg.losses).toBe(1);
    expect(agg.winratePct).toBe(66.7);
    expect(agg.roundsPlayed).toBe(50);
    expect(agg.acs).toBe(210);
    expect(agg.adr).toBe(140);
    expect(agg.kd).toBe(1.33);
    expect(agg.kda).toBe(1.73);
    expect(agg.headshotPct).toBe(25);
    expect(agg.kastPct).toBe(72);

    const byAgent = buildBreakdown(samples, (s) => ({ key: s.agentName, label: s.agentName }));
    expect(byAgent[0]?.label).toBe('Jett');
    expect(byAgent[0]?.matchesPlayed).toBe(2);
    expect(byAgent[1]?.label).toBe('Sova');
    expect(byAgent[1]?.matchesPlayed).toBe(1);
  });

  it('resolves round sides using winning_team_role and standard halftime fallback', () => {
    expect(
      resolveRoundSides({
        roundIndex: 0,
        winningTeam: 'Red',
        winningTeamRole: 'Attack',
        queueId: 'competitive',
      }),
    ).toEqual({ redSide: 'Attack', blueSide: 'Defense' });

    expect(
      resolveRoundSides({
        roundIndex: 13,
        winningTeam: 'Blue',
        winningTeamRole: 'Attack',
        queueId: 'competitive',
      }),
    ).toEqual({ redSide: 'Defense', blueSide: 'Attack' });

    // Fallback when winningTeamRole is null
    expect(
      resolveRoundSides({
        roundIndex: 12,
        winningTeam: 'Blue',
        winningTeamRole: null,
        queueId: 'competitive',
      }),
    ).toEqual({ redSide: 'Defense', blueSide: 'Attack' });
  });
});
