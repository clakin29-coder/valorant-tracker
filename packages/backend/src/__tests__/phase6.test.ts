import { describe, expect, it } from 'vitest';
import type { GenerateAiTipsResponse, PlayerTipsResponse } from '@valtracker/shared';
import type { AppConfig } from '../config/env.js';
import { createApp } from '../app.js';
import { FixtureMatchProvider } from '../providers/FixtureMatchProvider.js';
import { GeminiTipProvider } from '../providers/GeminiTipProvider.js';

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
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
    ...overrides,
  };
}

describe('Phase 6 Gemini AI Tips (optional, privacy-safe, on-demand + cached)', () => {
  it('works completely without a Gemini API key and returns a clean 400 when AI generation is requested', async () => {
    const ctx = createApp({
      config: makeConfig({ geminiApiKey: '' }),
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

      const tipsRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/tips`,
      });
      expect(tipsRes.statusCode).toBe(200);
      const data = tipsRes.json() as PlayerTipsResponse;
      expect(data.tips.length).toBeGreaterThan(0);
      expect(data.ai.configured).toBe(false);
      expect(data.ai.cachedTips).toBeNull();

      const aiRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/players/${puuid}/tips/ai`,
        payload: {},
      });
      expect(aiRes.statusCode).toBe(400);
      expect(aiRes.json().code).toBe('AUTH_MISSING');
    } finally {
      await ctx.close();
    }
  });

  it('sends strictly anonymized aggregates (NO Riot IDs, names, PUUIDs, or match IDs), caches responses, and supports forceRefresh', async () => {
    let fetchCalls = 0;
    let capturedUrl = '';
    let capturedHeaders: HeadersInit | undefined;
    let capturedBody = '';

    const mockGemini = new GeminiTipProvider({
      apiKey: 'AIza-secret-test-key',
      model: 'gemini-3.5-flash-lite',
      fetchImpl: async (url, init) => {
        fetchCalls += 1;
        capturedUrl = url;
        capturedHeaders = init?.headers;
        capturedBody = String(init?.body ?? '');

        const innerJson = JSON.stringify({
          tips: [
            {
              category: 'first_engagements',
              severity: 'warning',
              title: 'Reduce opening deaths on Ascent',
              message:
                'Across 66 rounds on Haven you had a 48.5% First Death rate (32 FD vs 7 FB). Play with teammate utility before peeking.',
              evidence: {
                metricLabel: 'Haven First Death Rate',
                metricValue: '48.5% (32 FD)',
                sampleSize: 66,
                sampleUnit: 'rounds',
                comparisonValue: 'vs 7 First Bloods',
              },
            },
          ],
        });

        return {
          status: 200,
          async text() {
            return JSON.stringify({
              candidates: [{ content: { parts: [{ text: innerJson }] } }],
            });
          },
        };
      },
    });

    const ctx = createApp({
      config: makeConfig({ geminiApiKey: 'AIza-secret-test-key' }),
      provider: new FixtureMatchProvider(),
      geminiProvider: mockGemini,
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

      // GET /tips MUST NOT call Gemini automatically (on-demand only!)
      const initialTips = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/tips`,
      });
      expect(initialTips.statusCode).toBe(200);
      expect(initialTips.json().ai.configured).toBe(true);
      expect(initialTips.json().ai.cachedTips).toBeNull();
      expect(fetchCalls).toBe(0);

      // First on-demand generation calls Gemini once
      const gen1 = await ctx.app.inject({
        method: 'POST',
        url: `/api/players/${puuid}/tips/ai`,
        payload: { timeframe: 'all' },
      });
      expect(gen1.statusCode).toBe(200);
      const gen1Body = gen1.json() as GenerateAiTipsResponse;
      expect(gen1Body.fromCache).toBe(false);
      expect(gen1Body.provider).toBe('gemini');
      expect(gen1Body.model).toBe('gemini-3.5-flash-lite');
      expect(gen1Body.tips).toHaveLength(1);
      expect(fetchCalls).toBe(1);

      // PRIVACY CHECK: API key is only in header (not URL), and ZERO PII in payload!
      expect(capturedUrl).toContain('/models/gemini-3.5-flash-lite:generateContent');
      expect(capturedUrl).not.toContain('AIza-secret-test-key');
      expect(capturedHeaders).toMatchObject({ 'x-goog-api-key': 'AIza-secret-test-key' });
      expect(capturedBody).not.toContain('TaktikFuchs');
      expect(capturedBody).not.toContain('EUW');
      expect(capturedBody).not.toContain(puuid);
      expect(capturedBody).not.toContain('aaaa0001');

      // Second call without forceRefresh hits SQLite cache (0 new Gemini calls!)
      const gen2 = await ctx.app.inject({
        method: 'POST',
        url: `/api/players/${puuid}/tips/ai`,
        payload: { timeframe: 'all' },
      });
      expect(gen2.statusCode).toBe(200);
      expect(gen2.json().fromCache).toBe(true);
      expect(fetchCalls).toBe(1);

      // GET /tips now surfaces the cached AI tips cleanly
      const afterTips = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/tips`,
      });
      expect(afterTips.json().ai.cachedTips).toHaveLength(1);
      expect(afterTips.json().ai.isStale).toBe(false);

      // forceRefresh regenerates via Gemini
      const gen3 = await ctx.app.inject({
        method: 'POST',
        url: `/api/players/${puuid}/tips/ai`,
        payload: { timeframe: 'all', forceRefresh: true },
      });
      expect(gen3.statusCode).toBe(200);
      expect(gen3.json().fromCache).toBe(false);
      expect(fetchCalls).toBe(2);
    } finally {
      await ctx.close();
    }
  });

  it('handles Gemini HTTP 429 rate-limit responses cleanly', async () => {
    const rateLimitedGemini = new GeminiTipProvider({
      apiKey: 'AIza-test',
      model: 'gemini-3.5-flash-lite',
      fetchImpl: async () => ({
        status: 429,
        async text() {
          return JSON.stringify({ error: { message: 'Quota exceeded' } });
        },
      }),
    });

    const ctx = createApp({
      config: makeConfig({ geminiApiKey: 'AIza-test' }),
      provider: new FixtureMatchProvider(),
      geminiProvider: rateLimitedGemini,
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

      const res = await ctx.app.inject({
        method: 'POST',
        url: `/api/players/${puuid}/tips/ai`,
        payload: {},
      });
      expect(res.statusCode).toBe(429);
      expect(res.json().code).toBe('RATE_LIMITED');
    } finally {
      await ctx.close();
    }
  });
});
