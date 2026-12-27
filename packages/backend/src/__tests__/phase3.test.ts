import { describe, expect, it } from 'vitest';
import type { FriendsComparisonResponse, PlayerAnalysisResponse } from '@valtracker/shared';
import type { AppConfig } from '../config/env.js';
import { createApp } from '../app.js';
import { FixtureMatchProvider } from '../providers/FixtureMatchProvider.js';

function makeConfig(): AppConfig {
  return {
    port: 0,
    host: '127.0.0.1',
    databasePath: ':memory:',
    dataProvider: 'fixture',
    henrikApiKey: '',
    defaultRegion: 'eu',
    defaultPlatform: 'pc',
    autoSyncIntervalMinutes: 30,
    geminiApiKey: '',
    geminiModel: 'gemini-3.5-flash-lite',
  };
}

describe('Phase 3 Analysis & Friends Comparison API', () => {
  it('returns trends, strengths/weaknesses, round analysis, and tilt check with configurable thresholds', async () => {
    const ctx = createApp({
      config: makeConfig(),
      provider: new FixtureMatchProvider(),
      enableScheduler: false,
    });

    try {
      const addMe = await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'TaktikFuchs#EUW', isSelf: true, consentConfirmed: true },
      });
      const puuid = addMe.json().player.puuid as string;
      await ctx.app.inject({ method: 'POST', url: `/api/sync/${puuid}/backfill` });

      // Update economy & session thresholds via Settings API
      await ctx.app.inject({
        method: 'PATCH',
        url: '/api/settings',
        payload: {
          ecoMaxCredits: 1800,
          fullBuyMinCredits: 4000,
          sessionGapMinutes: 60,
          minSampleMatches: 4,
          minSampleRounds: 8,
        },
      });

      const res = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/analysis?trendWindow=6`,
      });
      expect(res.statusCode).toBe(200);
      const data = res.json() as PlayerAnalysisResponse;

      expect(data.settings.ecoMaxCredits).toBe(1800);
      expect(data.settings.fullBuyMinCredits).toBe(4000);
      expect(data.settings.sessionGapMinutes).toBe(60);

      // 12 matches split into 6 recent vs 6 previous (>= minSample 4) -> hasEnoughData = true
      expect(data.trends.hasEnoughData).toBe(true);
      expect(data.trends.recentCount).toBe(6);
      expect(data.trends.previousCount).toBe(6);
      expect(data.trends.deltas).not.toBeNull();

      // Strengths & weaknesses
      expect(data.strengthsWeaknesses.agents.length).toBeGreaterThan(0);
      expect(data.strengthsWeaknesses.maps.length).toBeGreaterThan(0);

      // Round analysis
      expect(data.rounds.totalRoundsAnalyzed).toBeGreaterThan(200);
      expect(data.rounds.economyThresholds.ecoMaxCredits).toBe(1800);
      expect(data.rounds.economy.find((e) => e.category === 'pistol')?.rounds).toBeGreaterThan(0);
      expect(data.rounds.economy.find((e) => e.category === 'eco')?.rounds).toBeGreaterThan(0);
      expect(data.rounds.economy.find((e) => e.category === 'full_buy')?.rounds).toBeGreaterThan(0);

      // Tilt check
      expect(data.tilt.sessionGapMinutes).toBe(60);
      expect(data.tilt.totalMatchesAnalyzed).toBe(12);
      expect(data.tilt.totalSessions).toBeGreaterThan(0);
      expect(data.tilt.disclaimer.toLowerCase()).toContain('causation');
    } finally {
      await ctx.close();
    }
  });

  it('returns side-by-side Friends Comparison with same-team Duo, Trio, and Agent Combo stats', async () => {
    const ctx = createApp({
      config: makeConfig(),
      provider: new FixtureMatchProvider(),
      enableScheduler: false,
    });

    try {
      await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'TaktikFuchs#EUW', isSelf: true, consentConfirmed: true },
      });
      await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'NebelKlinge#DE1', isSelf: false, consentConfirmed: true },
      });
      await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'StahlWache#EUW', isSelf: false, consentConfirmed: true },
      });

      const res = await ctx.app.inject({
        method: 'GET',
        url: '/api/friends/comparison',
      });
      expect(res.statusCode).toBe(200);
      const data = res.json() as FriendsComparisonResponse;

      expect(data.players).toHaveLength(3);
      // Should find both Duo (TaktikFuchs + NebelKlinge) and Trio (all 3) squads
      expect(data.groups.some((g) => g.groupTypeLabel === 'Duo')).toBe(true);
      expect(data.groups.some((g) => g.groupTypeLabel === 'Trio')).toBe(true);
      expect(data.agentCombos.length).toBeGreaterThan(0);
    } finally {
      await ctx.close();
    }
  });
});
