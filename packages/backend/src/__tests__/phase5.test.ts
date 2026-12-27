import { describe, expect, it } from 'vitest';
import type { PlayerTipsResponse } from '@valtracker/shared';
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

describe('Phase 5 Rule-Based Tips API', () => {
  it('generates evidence-backed rule-based tips citing exact numbers and sample sizes', async () => {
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
      await ctx.app.inject({ method: 'POST', url: `/api/sync/${puuid}/backfill` });

      const res = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/tips`,
      });
      expect(res.statusCode).toBe(200);
      const data = res.json() as PlayerTipsResponse;

      expect(data.provider).toBe('rules');
      expect(data.providerDisplayName).toBe('Rule-Based Engine');
      expect(data.rulesConfig.mapHighFirstDeathRatePct).toBeGreaterThan(0);
      expect(data.tips.length).toBeGreaterThan(0);

      for (const tip of data.tips) {
        expect(tip.provider).toBe('rules');
        expect(tip.evidence.sampleSize).toBeGreaterThan(0);
        expect(tip.evidence.metricValue.length).toBeGreaterThan(0);
        expect(tip.message).toMatch(/\d/);
      }
    } finally {
      await ctx.close();
    }
  });
});
