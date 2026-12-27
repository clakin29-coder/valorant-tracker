import { describe, expect, it } from 'vitest';
import type {
  MatchDetailResponse,
  PlayerDashboardResponse,
  PlayerDeathmatchesResponse,
} from '@valtracker/shared';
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

describe('Phase 2 Dashboard & Match Detail API', () => {
  it('returns player dashboard metrics, RR history, breakdowns, and supports Act/Mode/Timeframe filters', async () => {
    const ctx = createApp({
      config: makeConfig(),
      provider: new FixtureMatchProvider(),
      enableScheduler: false,
    });

    try {
      const addRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'TaktikFuchs#EUW', isSelf: true, consentConfirmed: true },
      });
      const puuid = addRes.json().player.puuid as string;

      // Backfill older matches so E9A3 Act is also present
      await ctx.app.inject({ method: 'POST', url: `/api/sync/${puuid}/backfill` });

      const dashRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/dashboard?timeframe=all`,
      });
      expect(dashRes.statusCode).toBe(200);
      const dash = dashRes.json() as PlayerDashboardResponse;

      expect(dash.player.riotName).toBe('TaktikFuchs');
      expect(dash.player.currentTierName).toBe('Gold 3');
      expect(dash.summary.matchesPlayed).toBe(12);
      expect(dash.summary.acs).toBeGreaterThan(0);
      expect(dash.summary.adr).toBeGreaterThan(0);
      expect(dash.summary.headshotPct).not.toBeNull();
      expect(dash.summary.kastPct).not.toBeNull();
      expect(dash.mmrHistory.length).toBeGreaterThan(0);
      expect(dash.byAgent.length).toBeGreaterThan(0);
      expect(dash.byMap.length).toBeGreaterThan(0);
      expect(dash.byMode.length).toBeGreaterThan(0);
      expect(dash.filters.availableActs).toContain('E10A1');
      expect(dash.filters.availableActs).toContain('E9A3');

      // Filter by Act = E9A3 (only 2 backfilled matches)
      const actRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/dashboard?act=E9A3`,
      });
      const actDash = actRes.json() as PlayerDashboardResponse;
      expect(actDash.summary.matchesPlayed).toBe(2);
      expect(actDash.filters.availableActs).toContain('E10A1');

      // Filter by Mode = competitive (all 12 synced matches are Competitive, Deathmatch excluded!)
      const modeRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/dashboard?mode=competitive`,
      });
      const modeDash = modeRes.json() as PlayerDashboardResponse;
      expect(modeDash.summary.matchesPlayed).toBe(12);
      expect(modeDash.recentMatches.every((m) => m.queueId === 'competitive')).toBe(true);
      expect(modeDash.recentMatches.some((m) => m.matchId === 'dddd0001-0000-4000-8000-000000000001')).toBe(false);
    } finally {
      await ctx.close();
    }
  });

  it('returns full match detail with 10-player scoreboard and round timeline', async () => {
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

      const detailRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/matches/aaaa0001-0000-4000-8000-000000000001',
      });
      expect(detailRes.statusCode).toBe(200);
      const detail = detailRes.json() as MatchDetailResponse;

      expect(detail.mapName).toBe('Ascent');
      expect(detail.redRoundsWon).toBe(13);
      expect(detail.blueRoundsWon).toBe(9);
      expect(detail.scoreboard).toHaveLength(10);
      expect(detail.scoreboard.filter((p) => p.isTracked)).toHaveLength(2);
      expect(detail.scoreboard.find((p) => p.isSelf)?.riotName).toBe('TaktikFuchs');
      expect(detail.rounds).toHaveLength(22);
      expect(detail.rounds[0]?.kills.length).toBeGreaterThan(0);
      expect(detail.rounds[0]?.redAvgLoadout).toBeGreaterThan(0);

      // Unknown match ID returns 404
      const missingRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/matches/does-not-exist',
      });
      expect(missingRes.statusCode).toBe(404);
    } finally {
      await ctx.close();
    }
  });

  it('stores at most the latest 6 Deathmatches for scoreboard/ranks while keeping Ranked, Analysis, Heatmaps, and Tips strictly isolated', async () => {
    const ctx = createApp({
      config: makeConfig(),
      provider: new FixtureMatchProvider(),
      enableScheduler: false,
      disableRemoteAssetFetch: true,
    });

    try {
      const addMe = await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'TaktikFuchs#EUW', isSelf: true, consentConfirmed: true },
      });
      const puuid = addMe.json().player.puuid as string;

      // Fixture has 7 Deathmatches -> only the latest 6 must be stored!
      const dmRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/deathmatches`,
      });
      expect(dmRes.statusCode).toBe(200);
      const dmData = dmRes.json() as PlayerDeathmatchesResponse;
      expect(dmData.maxStored).toBe(6);
      expect(dmData.deathmatches).toHaveLength(6);
      // Oldest 7th Deathmatch (dddd0007) must NOT be stored
      expect(
        dmData.deathmatches.some((d) => d.matchId === 'dddd0007-0000-4000-8000-000000000007'),
      ).toBe(false);
      const firstDm = dmData.deathmatches[0]!;
      expect(firstDm.scoreboard.length).toBe(10);
      // Tracked player immediately shows live Current Rank (0 API calls), while DM bots start unresolved (Riot sends tier=0)
      const meBefore = firstDm.scoreboard.find((r) => r.puuid === puuid);
      expect(meBefore?.tierId).toBeGreaterThanOrEqual(3);
      expect(firstDm.unresolvedPlayerCount).toBe(9);
      expect(firstDm.ranksResolved).toBe(false);

      // Resolve lobby Current Ranks via MMR v3 + SQLite cache
      const resolveRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/players/${puuid}/deathmatches/${firstDm.matchId}/resolve-ranks`,
        payload: {},
      });
      expect(resolveRes.statusCode).toBe(200);
      const resolved = resolveRes.json();
      expect(resolved.resolvedCount).toBe(9);
      expect(resolved.rateLimited).toBe(false);
      expect(resolved.deathmatch.ranksResolved).toBe(true);
      expect(resolved.deathmatch.unresolvedPlayerCount).toBe(0);
      expect(resolved.deathmatch.averageTierId).toBeGreaterThanOrEqual(3);
      // Includes both ranked players (e.g. Ascendant 1) and genuinely unrated players (tierId=0)
      expect(
        resolved.deathmatch.scoreboard.some((r: { tierName: string }) => r.tierName === 'Ascendant 1'),
      ).toBe(true);
      expect(
        resolved.deathmatch.scoreboard.some((r: { tierId: number }) => r.tierId === 0),
      ).toBe(true);

      // Second resolve hits 24h SQLite cache (0 external MMR lookups)
      const resolveCached = await ctx.app.inject({
        method: 'POST',
        url: `/api/players/${puuid}/deathmatches/${firstDm.matchId}/resolve-ranks`,
        payload: {},
      });
      expect(resolveCached.statusCode).toBe(200);
      expect(resolveCached.json().resolvedCount).toBe(0);
      expect(resolveCached.json().cachedCount).toBe(10);

      // Ranked Dashboard, Analysis, Heatmaps, Tips & Stored Match Count MUST NOT include Deathmatches!
      expect(ctx.repo.countStoredMatches()).toBe(10);

      const dashRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/dashboard`,
      });
      expect(dashRes.json().summary.matchesPlayed).toBe(10);

      const analysisRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/analysis`,
      });
      expect(analysisRes.json().tilt.totalMatchesAnalyzed).toBe(10);

      const heatmapRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/heatmap?map=Ascent`,
      });
      expect(heatmapRes.json().summary.matchesMatched).toBe(3);
    } finally {
      await ctx.close();
    }
  });
});
