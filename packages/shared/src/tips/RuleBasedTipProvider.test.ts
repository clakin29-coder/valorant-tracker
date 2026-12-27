import { describe, expect, it } from 'vitest';
import type { TipInput } from '../types/tips.js';
import { RuleBasedTipProvider } from './RuleBasedTipProvider.js';

function makeCleanTipInput(overrides: Partial<TipInput> = {}): TipInput {
  return {
    summary: {
      matchesPlayed: 20,
      wins: 11,
      losses: 9,
      draws: 0,
      winratePct: 55,
      roundsPlayed: 420,
      kills: 340,
      deaths: 310,
      assists: 110,
      kd: 1.1,
      kda: 1.45,
      acs: 220,
      adr: 145,
      headshotPct: 24,
      kastPct: 72,
    },
    trends: {
      windowSize: 10,
      minSampleMatches: 5,
      hasEnoughData: true,
      recentCount: 10,
      previousCount: 10,
      recent: {
        matchesPlayed: 10,
        wins: 6,
        losses: 4,
        draws: 0,
        winratePct: 60,
        roundsPlayed: 210,
        kills: 180,
        deaths: 150,
        assists: 55,
        kd: 1.2,
        kda: 1.57,
        acs: 225,
        adr: 148,
        headshotPct: 25,
        kastPct: 74,
      },
      previous: {
        matchesPlayed: 10,
        wins: 5,
        losses: 5,
        draws: 0,
        winratePct: 50,
        roundsPlayed: 210,
        kills: 160,
        deaths: 160,
        assists: 55,
        kd: 1.0,
        kda: 1.34,
        acs: 215,
        adr: 142,
        headshotPct: 23,
        kastPct: 70,
      },
      deltas: {
        winratePct: 10,
        kd: 0.2,
        acs: 10,
        adr: 6,
        headshotPct: 2,
        kastPct: 4,
      },
      series: [],
    },
    strengthsWeaknesses: {
      minSampleMatches: 5,
      baseline: {
        matchesPlayed: 20,
        wins: 11,
        losses: 9,
        draws: 0,
        winratePct: 55,
        roundsPlayed: 420,
        kills: 340,
        deaths: 310,
        assists: 110,
        kd: 1.1,
        kda: 1.45,
        acs: 220,
        adr: 145,
        headshotPct: 24,
        kastPct: 72,
      },
      agents: [],
      maps: [],
    },
    rounds: {
      minSampleRounds: 10,
      totalRoundsAnalyzed: 420,
      economyThresholds: { ecoMaxCredits: 1999, fullBuyMinCredits: 3900 },
      firstEngagements: {
        firstBloods: 45,
        firstDeaths: 40,
        fbRatePct: 10.7,
        fdRatePct: 9.5,
        fkFdRatio: 1.13,
        fbRoundWins: 32,
        fdRoundWins: 12,
        roundWinrateAfterFbPct: 71.1,
        roundWinrateAfterFdPct: 30,
        fbSampleSufficient: true,
        fdSampleSufficient: true,
      },
      clutches: { totalAttempts: 10, totalWins: 3, overallWinratePct: 30, bySituation: [] },
      economy: [
        {
          category: 'pistol',
          label: 'Pistol Rounds',
          thresholdDescription: 'Round 1 & 13',
          rounds: 40,
          wins: 22,
          winratePct: 55,
          sampleSufficient: true,
        },
        {
          category: 'full_buy',
          label: 'Full Buy Rounds',
          thresholdDescription: '>= 3,900 cr',
          rounds: 250,
          wins: 135,
          winratePct: 54,
          sampleSufficient: true,
        },
      ],
    },
    tilt: {
      sessionGapMinutes: 45,
      minSampleMatches: 5,
      totalMatchesAnalyzed: 20,
      totalSessions: 8,
      disclaimer: 'Correlation only.',
      afterLossStreak: [
        {
          key: '0',
          label: 'After Win / Neutral (0L)',
          matchesPlayed: 10,
          wins: 6,
          losses: 4,
          winratePct: 60,
          kd: 1.15,
          acs: 225,
          adr: 145,
          sampleSufficient: true,
        },
      ],
      byTimeOfDay: [],
      bySessionPosition: [
        {
          key: '1',
          label: 'Match 1 of Session',
          matchesPlayed: 8,
          wins: 5,
          losses: 3,
          winratePct: 62.5,
          kd: 1.2,
          acs: 230,
          adr: 150,
          sampleSufficient: true,
        },
      ],
    },
    mapFirstEngagements: [],
    ...overrides,
  };
}

describe('RuleBasedTipProvider', () => {
  it('emits 0 tips when all metrics are healthy and within thresholds', () => {
    const provider = new RuleBasedTipProvider();
    const tips = provider.generateTips(makeCleanTipInput());
    expect(tips).toHaveLength(0);
  });

  it('triggers map-specific First Deaths tip (e.g. Ascent) with numbers and sample size, and ignores small samples', () => {
    const provider = new RuleBasedTipProvider();
    const tips = provider.generateTips(
      makeCleanTipInput({
        mapFirstEngagements: [
          // Sufficient sample (80 rounds) & 22.5% FD -> triggers!
          {
            mapName: 'Ascent',
            matchesPlayed: 4,
            roundsPlayed: 80,
            firstBloods: 6,
            firstDeaths: 18,
            fbRatePct: 7.5,
            fdRatePct: 22.5,
          },
          // Single match even with 22 rounds -> must NOT trigger (requires >= 2 matches on map)!
          {
            mapName: 'Bind',
            matchesPlayed: 1,
            roundsPlayed: 22,
            firstBloods: 0,
            firstDeaths: 8,
            fbRatePct: 0,
            fdRatePct: 36.4,
          },
        ],
      }),
    );

    expect(tips).toHaveLength(1);
    const tip = tips[0]!;
    expect(tip.ruleId).toBe('map_high_first_deaths');
    expect(tip.title).toContain('Ascent');
    expect(tip.message).toContain('22.5%');
    expect(tip.message).toContain('80 rounds');
    expect(tip.evidence.sampleSize).toBe(80);
    expect(tip.evidence.sampleUnit).toBe('rounds');
  });

  it('triggers economy, weak map, strong agent, combat, tilt correlation, and negative trend tips with evidence', () => {
    const provider = new RuleBasedTipProvider();
    const base = makeCleanTipInput();

    const tips = provider.generateTips({
      ...base,
      summary: { ...base.summary, kastPct: 58.2, headshotPct: 11.4 },
      trends: {
        ...base.trends,
        recent: { ...base.trends.recent!, acs: 190 },
        previous: { ...base.trends.previous!, acs: 220 },
        deltas: { ...base.trends.deltas!, acs: -30 },
      },
      strengthsWeaknesses: {
        ...base.strengthsWeaknesses,
        maps: [
          {
            key: 'Lotus',
            label: 'Lotus',
            matchesPlayed: 6,
            wins: 2,
            losses: 4,
            winratePct: 33.3,
            kd: 0.85,
            acs: 185,
            adr: 120,
            headshotPct: 18,
            kastPct: 62,
            sampleSufficient: true,
            classification: 'weakness',
            deltas: { winratePct: -21.7, acs: -35, kd: -0.25 },
          },
        ],
        agents: [
          {
            key: 'Iso',
            label: 'Iso',
            matchesPlayed: 8,
            wins: 6,
            losses: 2,
            winratePct: 75,
            kd: 1.35,
            acs: 255,
            adr: 165,
            headshotPct: 32,
            kastPct: 78,
            sampleSufficient: true,
            classification: 'strength',
            deltas: { winratePct: 20, acs: 35, kd: 0.25 },
          },
        ],
      },
      rounds: {
        ...base.rounds,
        economy: [
          {
            category: 'pistol',
            label: 'Pistol Rounds',
            thresholdDescription: 'Round 1 & 13',
            rounds: 24,
            wins: 8,
            winratePct: 33.3,
            sampleSufficient: true,
          },
          {
            category: 'full_buy',
            label: 'Full Buy Rounds',
            thresholdDescription: '>= 3,900 cr',
            rounds: 120,
            wins: 48,
            winratePct: 40,
            sampleSufficient: true,
          },
        ],
      },
      tilt: {
        ...base.tilt,
        bySessionPosition: [
          ...base.tilt.bySessionPosition,
          {
            key: '3',
            label: 'Match 3 of Session',
            matchesPlayed: 6,
            wins: 2,
            losses: 4,
            winratePct: 33.3,
            kd: 0.9,
            acs: 195,
            adr: 130,
            sampleSufficient: true,
          },
        ],
        afterLossStreak: [
          ...base.tilt.afterLossStreak,
          {
            key: '2',
            label: 'After 2 Losses',
            matchesPlayed: 5,
            wins: 2,
            losses: 3,
            winratePct: 40,
            kd: 0.92,
            acs: 198,
            adr: 132,
            sampleSufficient: true,
          },
        ],
      },
    });

    const ruleIds = tips.map((t) => t.ruleId);
    expect(ruleIds).toContain('low_pistol_winrate');
    expect(ruleIds).toContain('low_full_buy_winrate');
    expect(ruleIds).toContain('weak_map');
    expect(ruleIds).toContain('strong_agent');
    expect(ruleIds).toContain('low_kast');
    expect(ruleIds).toContain('low_headshot_pct');
    expect(ruleIds).toContain('session_fatigue_correlation');
    expect(ruleIds).toContain('loss_streak_correlation');
    expect(ruleIds).toContain('negative_acs_trend');

    // Every single tip must cite sample size > 0 and provider = 'rules'
    for (const tip of tips) {
      expect(tip.provider).toBe('rules');
      expect(tip.evidence.sampleSize).toBeGreaterThan(0);
      expect(tip.message).toMatch(/\d/);
    }
  });

  it('refuses to generate tips when total matches and rounds are below minimum sample thresholds', () => {
    const provider = new RuleBasedTipProvider({ minMatches: 5, minRounds: 10 });
    const base = makeCleanTipInput();
    const tiny = provider.generateTips({
      ...base,
      summary: { ...base.summary, matchesPlayed: 2, roundsPlayed: 8, kastPct: 20, headshotPct: 5 },
      trends: { ...base.trends, hasEnoughData: false, deltas: null },
      rounds: {
        ...base.rounds,
        totalRoundsAnalyzed: 8,
        firstEngagements: {
          ...base.rounds.firstEngagements,
          firstDeaths: 6,
          fdRatePct: 75,
        },
        economy: [
          {
            category: 'pistol',
            label: 'Pistol Rounds',
            thresholdDescription: 'Round 1 & 13',
            rounds: 4,
            wins: 0,
            winratePct: 0,
            sampleSufficient: false,
          },
        ],
      },
    });
    expect(tiny).toHaveLength(0);
  });
});
