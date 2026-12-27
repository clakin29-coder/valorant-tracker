import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../config/env.js';
import { createApp } from '../app.js';
import { FixtureMatchProvider } from '../providers/FixtureMatchProvider.js';
import { HenrikDevProvider } from '../providers/HenrikDevProvider.js';
import { ProviderError } from '../providers/MatchDataProvider.js';
import { RateLimitedQueue, type QueueHttpResponse } from '../providers/RateLimitedQueue.js';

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

function mockResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): QueueHttpResponse {
  const h = new Headers(headers);
  const text = JSON.stringify(body);
  return {
    status,
    headers: h,
    async text() {
      return text;
    },
    async json() {
      return body;
    },
  };
}

describe('RateLimitedQueue', () => {
  it('wertet Rate-Limit-Header aus und pausiert proaktiv bei niedrigem Restbudget', async () => {
    let currentTime = 1_000_000;
    const sleeps: number[] = [];

    const queue = new RateLimitedQueue({
      minSpacingMs: 100,
      lowRemainingBuffer: 2,
      now: () => currentTime,
      sleep: async (ms) => {
        sleeps.push(ms);
        currentTime += ms;
      },
      random: () => 0,
    });

    await queue.enqueue(
      async () =>
        mockResponse(
          200,
          { ok: 1 },
          {
            'x-ratelimit-limit': '30',
            'x-ratelimit-remaining': '2',
            'x-ratelimit-reset': '12',
            'x-cache-status': 'MISS',
          },
        ),
      async (res) => res.json(),
    );

    const snapshot = queue.getSnapshot();
    expect(snapshot.limit).toBe(30);
    expect(snapshot.remaining).toBe(2);
    expect(snapshot.lastCacheStatus).toBe('MISS');
    expect(snapshot.isPaused).toBe(true);

    // Zweiter Request muss mindestens die 12s Reset-Pause abwarten
    await queue.enqueue(
      async () =>
        mockResponse(
          200,
          { ok: 2 },
          {
            'x-ratelimit-limit': '30',
            'x-ratelimit-remaining': '29',
            'x-ratelimit-reset': '60',
            'x-cache-status': 'HIT',
          },
        ),
      async (res) => res.json(),
    );

    expect(sleeps).toContain(12_000);
    expect(queue.getSnapshot().remaining).toBe(29);
    expect(queue.getSnapshot().lastCacheStatus).toBe('HIT');
  });

  it('behandelt HTTP 429 mit Retry-After und versucht erneut bis zum Erfolg', async () => {
    let currentTime = 2_000_000;
    const sleeps: number[] = [];
    let attempts = 0;

    const queue = new RateLimitedQueue({
      minSpacingMs: 0,
      maxRetries429: 2,
      now: () => currentTime,
      sleep: async (ms) => {
        sleeps.push(ms);
        currentTime += ms;
      },
      random: () => 0,
    });

    const result = await queue.enqueue(
      async () => {
        attempts += 1;
        if (attempts === 1) {
          return mockResponse(429, { errors: [{ code: 0, status: 429, message: 'Rate limit' }] }, {
            'retry-after': '5',
          });
        }
        return mockResponse(200, { success: true }, { 'x-ratelimit-remaining': '25' });
      },
      async (res) => res.json(),
    );

    expect(attempts).toBe(2);
    expect(sleeps).toEqual([5000]);
    expect(result).toEqual({ success: true });
  });

  it('wirft RATE_LIMITED nach Überschreitung der maximalen 429-Retries', async () => {
    let currentTime = 3_000_000;

    const queue = new RateLimitedQueue({
      minSpacingMs: 0,
      maxRetries429: 1,
      baseBackoffMs: 1000,
      now: () => currentTime,
      sleep: async (ms) => {
        currentTime += ms;
      },
      random: () => 0,
    });

    await expect(
      queue.enqueue(
        async () => mockResponse(429, {}, { 'x-ratelimit-reset': '3' }),
        async (res) => res.json(),
      ),
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      httpStatus: 429,
      retryAfterSeconds: 3,
    });
  });
});

describe('HenrikDevProvider', () => {
  it('sendet API-Key ausschließlich im Authorization-Header und mappt Fehlercodes sauber', async () => {
    const seenUrls: string[] = [];
    const seenHeaders: Array<HeadersInit | undefined> = [];

    const provider = new HenrikDevProvider({
      apiKey: 'HDEV-secret-test-key',
      queue: new RateLimitedQueue({ minSpacingMs: 0, sleep: async () => {} }),
      fetchImpl: async (url, init) => {
        seenUrls.push(url);
        seenHeaders.push(init?.headers);
        return mockResponse(404, {
          errors: [{ code: 22, status: 404, message: 'Account not found' }],
        });
      },
    });

    await expect(provider.getAccountByRiotId('Unbekannt', 'EUW')).rejects.toMatchObject({
      code: 'PLAYER_NOT_FOUND',
      httpStatus: 404,
    });

    expect(seenUrls[0]).toBe('https://api.henrikdev.xyz/valorant/v2/account/Unbekannt/EUW');
    expect(seenUrls[0]).not.toContain('HDEV-secret-test-key');
    expect(seenHeaders[0]).toMatchObject({ Authorization: 'HDEV-secret-test-key' });
  });

  it('meldet AUTH_MISSING wenn kein API-Key gesetzt ist', async () => {
    const provider = new HenrikDevProvider({ apiKey: '' });
    await expect(provider.getAccountByRiotId('Test', 'EUW')).rejects.toBeInstanceOf(ProviderError);
    await expect(provider.getAccountByRiotId('Test', 'EUW')).rejects.toMatchObject({
      code: 'AUTH_MISSING',
    });
  });
});

describe('Phase 1 API & SQLite Integration (Spieler, Zustimmung, Sync, Deduplizierung, Löschung)', () => {
  it('verweigert Hinzufügen ohne Zustimmung und bei ungültiger Riot-ID', async () => {
    const ctx = createApp({
      config: makeConfig(),
      provider: new FixtureMatchProvider(),
      enableScheduler: false,
    });

    try {
      const noConsent = await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'TaktikFuchs#EUW', isSelf: true, consentConfirmed: false },
      });
      expect(noConsent.statusCode).toBe(400);
      expect(noConsent.json().code).toBe('CONSENT_REQUIRED');

      const invalidId = await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'NurEinNameOhneTag', isSelf: true, consentConfirmed: true },
      });
      expect(invalidId.statusCode).toBe(400);
      expect(invalidId.json().code).toBe('INVALID_RIOT_ID');

      const notFound = await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'GibtsNicht#999', isSelf: false, consentConfirmed: true },
      });
      expect(notFound.statusCode).toBe(404);
      expect(notFound.json().code).toBe('PLAYER_NOT_FOUND');
    } finally {
      await ctx.close();
    }
  });

  it('speichert gemeinsame Matches nur einmal, verhindert Duplikate bei Re-Sync und unterstützt Backfill', async () => {
    const ctx = createApp({
      config: makeConfig(),
      provider: new FixtureMatchProvider(),
      enableScheduler: false,
    });

    try {
      // 1. Eigenes Profil hinzufügen (lädt initiale 10 Matches)
      const addMe = await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'TaktikFuchs#EUW', isSelf: true, consentConfirmed: true },
      });
      expect(addMe.statusCode).toBe(201);
      const meBody = addMe.json();
      expect(meBody.player.isSelf).toBe(true);
      expect(meBody.sync.matchesAdded).toBe(10);
      expect(ctx.repo.countStoredMatches()).toBe(10);

      // 2. Freund hinzufügen (teilt 7 Matches mit TaktikFuchs + hat 2 eigene Solo-Matches)
      const addFriend = await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'NebelKlinge#DE1', isSelf: false, consentConfirmed: true },
      });
      expect(addFriend.statusCode).toBe(201);
      const friendBody = addFriend.json();
      // Gemeinsame Matches werden übersprungen (skipped), nur die 2 exklusiven Matches werden hinzugefügt!
      expect(friendBody.sync.matchesAdded).toBe(2);
      expect(friendBody.sync.matchesSkipped).toBe(7);
      expect(ctx.repo.countStoredMatches()).toBe(12);

      // 3. Erneuter Sync aller Spieler darf KEINE Duplikate erzeugen
      const resync = await ctx.app.inject({
        method: 'POST',
        url: '/api/sync',
        payload: {},
      });
      expect(resync.statusCode).toBe(200);
      expect(resync.json().matchesAdded).toBe(0);
      expect(resync.json().matchesSkipped).toBeGreaterThan(0);
      expect(ctx.repo.countStoredMatches()).toBe(12);

      // Backfill lädt ältere Matches (Match 11 & 12 von TaktikFuchs) nach
      const backfill = await ctx.app.inject({
        method: 'POST',
        url: `/api/sync/${meBody.player.puuid}/backfill`,
      });
      expect(backfill.statusCode).toBe(200);
      expect(backfill.json().matchesAdded).toBe(2);
      expect(ctx.repo.countStoredMatches()).toBe(14);
    } finally {
      await ctx.close();
    }
  });

  it('lädt ältere Competitive-Matches automatisch über MMR-History nach, wenn Live-History nur 1 Ranked-Match liefert (Deathmatch-Puffer)', async () => {
    const baseFixture = new FixtureMatchProvider();
    // Simuliere Riot/HenrikDev-Verhalten nach vielen Deathmatches: getMatchesByPuuid liefert nur 1 Match
    const limitedLiveProvider: FixtureMatchProvider = Object.create(baseFixture);
    limitedLiveProvider.getMatchesByPuuid = async (region, platform, puuid, options) => {
      const full = await baseFixture.getMatchesByPuuid(region, platform, puuid, options);
      return (options?.start ?? 0) === 0 ? full.slice(0, 1) : [];
    };

    const ctx = createApp({
      config: makeConfig(),
      provider: limitedLiveProvider,
      enableScheduler: false,
    });

    try {
      const addMe = await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'TaktikFuchs#EUW', isSelf: true, consentConfirmed: true },
      });
      expect(addMe.statusCode).toBe(201);
      // Obwohl Live-History nur 1 Match lieferte, wurden die fehlenden 9 Ranked-Matches aus MMR-History nachgeladen!
      expect(addMe.json().sync.matchesAdded).toBe(10);
      expect(ctx.repo.countStoredMatches()).toBe(10);

      // "Load older" lädt dann die übrigen 2 älteren Ranked-Matches nach
      const backfill = await ctx.app.inject({
        method: 'POST',
        url: `/api/sync/${addMe.json().player.puuid}/backfill`,
      });
      expect(backfill.statusCode).toBe(200);
      expect(backfill.json().matchesAdded).toBe(2);
      expect(ctx.repo.countStoredMatches()).toBe(12);
    } finally {
      await ctx.close();
    }
  });

  it('löscht beim Entfernen eines Freundes seine exklusiven Matches & MMR und anonymisiert gemeinsame Matches', async () => {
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
      const mePuuid = addMe.json().player.puuid as string;

      const addFriend = await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'NebelKlinge#DE1', isSelf: false, consentConfirmed: true },
      });
      const friendPuuid = addFriend.json().player.puuid as string;
      expect(ctx.repo.countStoredMatches()).toBe(12);

      // Freund entfernen
      const delRes = await ctx.app.inject({
        method: 'DELETE',
        url: `/api/players/${friendPuuid}`,
      });
      expect(delRes.statusCode).toBe(200);
      const delBody = delRes.json();
      expect(delBody.removed).toBe(true);
      expect(delBody.deletedExclusiveMatches).toBe(2);
      expect(delBody.anonymizedSharedMatches).toBe(7);

      // Nur die 10 Matches von TaktikFuchs bleiben erhalten
      expect(ctx.repo.countStoredMatches()).toBe(10);

      // Keine Spur mehr von NebelKlinge in players, mmr_history, match_players oder match_kills!
      const playerCount = ctx.db
        .prepare('SELECT COUNT(*) AS cnt FROM players WHERE puuid = ?')
        .get(friendPuuid) as { cnt: number };
      expect(playerCount.cnt).toBe(0);

      const mmrCount = ctx.db
        .prepare('SELECT COUNT(*) AS cnt FROM mmr_history WHERE puuid = ?')
        .get(friendPuuid) as { cnt: number };
      expect(mmrCount.cnt).toBe(0);

      const nameLeaks = ctx.db
        .prepare("SELECT COUNT(*) AS cnt FROM match_players WHERE riot_name = 'NebelKlinge' OR puuid = ?")
        .get(friendPuuid) as { cnt: number };
      expect(nameLeaks.cnt).toBe(0);

      const killLeaks = ctx.db
        .prepare(
          'SELECT COUNT(*) AS cnt FROM match_kills WHERE killer_puuid = ? OR victim_puuid = ? OR assistants_json LIKE ?',
        )
        .get(friendPuuid, friendPuuid, `%${friendPuuid}%`) as { cnt: number };
      expect(killLeaks.cnt).toBe(0);

      // Mein eigenes Profil hat weiterhin alle 10 Matches
      const remainingMe = ctx.repo.getPlayerByPuuid(mePuuid);
      expect(remainingMe?.matchCount).toBe(10);
    } finally {
      await ctx.close();
    }
  });

  it('behält Spieler, Matches und Einstellungen nach einem Neustart (Persistenz)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'valtracker-persist-'));
    const dbPath = join(dir, 'tracker.db');

    try {
      const ctx1 = createApp({
        config: makeConfig({ databasePath: dbPath }),
        provider: new FixtureMatchProvider(),
        enableScheduler: false,
      });

      await ctx1.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'TaktikFuchs#EUW', isSelf: true, consentConfirmed: true },
      });
      await ctx1.app.inject({
        method: 'PATCH',
        url: '/api/settings',
        payload: { autoSyncIntervalMinutes: 15, defaultRegion: 'na' },
      });
      await ctx1.close();

      // Neustart mit derselben SQLite-Datei
      const ctx2 = createApp({
        config: makeConfig({ databasePath: dbPath }),
        provider: new FixtureMatchProvider(),
        enableScheduler: false,
      });
      try {
        const players = ctx2.repo.listPlayers();
        expect(players).toHaveLength(1);
        expect(players[0]?.riotName).toBe('TaktikFuchs');
        expect(ctx2.repo.countStoredMatches()).toBe(10);

        const settings = ctx2.settingsService.getSettings();
        expect(settings.autoSyncIntervalMinutes).toBe(15);
        expect(settings.defaultRegion).toBe('na');
      } finally {
        await ctx2.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
