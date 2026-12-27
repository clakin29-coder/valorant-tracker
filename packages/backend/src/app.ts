import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { z } from 'zod';
import {
  HEATMAP_KILL_POSITION_MODES,
  HEATMAP_SIDE_FILTERS,
  TIMEFRAME_FILTERS,
  VALORANT_PLATFORMS,
  VALORANT_REGIONS,
  parseRiotId,
  type ApiErrorResponse,
  type SystemStatusResponse,
} from '@valtracker/shared';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from './config/env.js';
import { openDatabase } from './db/database.js';
import { FixtureMatchProvider } from './providers/FixtureMatchProvider.js';
import { GeminiTipProvider } from './providers/GeminiTipProvider.js';
import { HenrikDevProvider } from './providers/HenrikDevProvider.js';
import { ProviderError, type MatchDataProvider } from './providers/MatchDataProvider.js';
import { ValorantAssetsClient } from './providers/ValorantAssetsClient.js';
import { AnalysisService } from './services/AnalysisService.js';
import { DashboardService } from './services/DashboardService.js';
import { HeatmapService } from './services/HeatmapService.js';
import { PlayerRepository } from './services/PlayerRepository.js';
import { SettingsService } from './services/SettingsService.js';
import { SyncService } from './services/SyncService.js';
import { TipService } from './services/TipService.js';

const addPlayerBodySchema = z.object({
  riotId: z.string().min(3),
  isSelf: z.boolean().default(false),
  consentConfirmed: z.boolean(),
  region: z.enum(VALORANT_REGIONS).optional(),
  platform: z.enum(VALORANT_PLATFORMS).optional(),
});

const patchPlayerBodySchema = z.object({
  isSelf: z.boolean().optional(),
  region: z.enum(VALORANT_REGIONS).optional(),
  platform: z.enum(VALORANT_PLATFORMS).optional(),
});

const syncBodySchema = z
  .object({
    puuid: z.string().min(1).optional(),
  })
  .optional();

const updateSettingsBodySchema = z.object({
  autoSyncIntervalMinutes: z.number().int().min(0).max(1440).optional(),
  defaultRegion: z.enum(VALORANT_REGIONS).optional(),
  defaultPlatform: z.enum(VALORANT_PLATFORMS).optional(),
  ecoMaxCredits: z.number().int().min(0).max(5000).optional(),
  fullBuyMinCredits: z.number().int().min(1000).max(9000).optional(),
  sessionGapMinutes: z.number().int().min(5).max(480).optional(),
  minSampleMatches: z.number().int().min(1).max(50).optional(),
  minSampleRounds: z.number().int().min(1).max(200).optional(),
});

export interface AppContext {
  app: FastifyInstance;
  db: DatabaseSync;
  provider: MatchDataProvider;
  repo: PlayerRepository;
  settingsService: SettingsService;
  syncService: SyncService;
  close(): Promise<void>;
}

export function createMatchDataProvider(config: AppConfig): MatchDataProvider {
  if (config.dataProvider === 'fixture') {
    return new FixtureMatchProvider();
  }
  if (config.dataProvider === 'henrik') {
    return new HenrikDevProvider({ apiKey: config.henrikApiKey });
  }
  // auto: nutzt HenrikDev sobald Key vorhanden ist, sonst Fixture-Modus
  if (config.henrikApiKey.length > 0) {
    return new HenrikDevProvider({ apiKey: config.henrikApiKey });
  }
  return new FixtureMatchProvider();
}

export function createApp(options: {
  config: AppConfig;
  provider?: MatchDataProvider;
  geminiProvider?: GeminiTipProvider;
  enableScheduler?: boolean;
  disableRemoteAssetFetch?: boolean;
}): AppContext {
  const { config } = options;
  const db = openDatabase(config.databasePath);
  const provider = options.provider ?? createMatchDataProvider(config);
  const geminiProvider =
    options.geminiProvider ??
    new GeminiTipProvider({
      apiKey: config.geminiApiKey,
      model: config.geminiModel,
    });
  const repo = new PlayerRepository(db);
  const settingsService = new SettingsService(db, config);
  const syncService = new SyncService(repo, provider, settingsService);
  const dashboardService = new DashboardService(db, repo);
  const analysisService = new AnalysisService(db, repo, settingsService);
  const assetsClient = new ValorantAssetsClient(db, {
    disableRemoteFetch: options.disableRemoteAssetFetch ?? false,
  });
  const heatmapService = new HeatmapService(db, repo, assetsClient);
  const tipService = new TipService(db, analysisService, geminiProvider);

  const app = Fastify({ logger: false });

  void app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ProviderError) {
      const payload: ApiErrorResponse = {
        code: error.code,
        message: error.message,
        retryAfterSeconds: error.retryAfterSeconds,
      };
      return reply.status(error.httpStatus).send(payload);
    }

    if (error instanceof z.ZodError) {
      const payload: ApiErrorResponse = {
        code: 'VALIDATION_ERROR',
        message: error.issues[0]?.message ?? 'Invalid request input.',
      };
      return reply.status(400).send(payload);
    }

    const payload: ApiErrorResponse = {
      code: 'INTERNAL_ERROR',
      message: error instanceof Error ? error.message : 'Internal server error.',
    };
    return reply.status(500).send(payload);
  });

  app.get('/api/health', async () => ({ ok: true }));

  app.get('/api/assets', async () => {
    return assetsClient.getAssetsCatalog();
  });

  app.get('/api/status', async (): Promise<SystemStatusResponse> => {
    const settings = settingsService.getSettings();
    return {
      activeProvider: provider.providerName,
      configuredProvider: config.dataProvider,
      hasHenrikApiKey: config.henrikApiKey.length > 0,
      hasGeminiApiKey: geminiProvider.isConfigured(),
      geminiModel: geminiProvider.model,
      autoSyncEnabled: settings.autoSyncIntervalMinutes > 0,
      autoSyncIntervalMinutes: settings.autoSyncIntervalMinutes,
      nextAutoSyncAt: syncService.getNextAutoSyncAt(),
      isSyncing: syncService.isSyncing(),
      rateLimit: provider.getRateLimitSnapshot(),
      totalMatchesStored: repo.countStoredMatches(),
      totalTrackedPlayers: repo.listPlayers().length,
      fixtureAccounts: provider.getFixtureAccounts ? provider.getFixtureAccounts() : [],
    };
  });

  app.get('/api/players', async () => {
    return repo.listPlayers();
  });

  app.post('/api/players', async (request, reply) => {
    const body = addPlayerBodySchema.parse(request.body);

    if (!body.consentConfirmed) {
      return reply.status(400).send({
        code: 'CONSENT_REQUIRED',
        message:
          'Please confirm that this person has consented to tracking their Valorant match data.',
      } satisfies ApiErrorResponse);
    }

    const parsedId = parseRiotId(body.riotId);
    if (!parsedId) {
      return reply.status(400).send({
        code: 'INVALID_RIOT_ID',
        message: 'Please enter a valid Riot ID in Name#Tag format (e.g. TaktikFuchs#EUW).',
      } satisfies ApiErrorResponse);
    }

    const account = await provider.getAccountByRiotId(parsedId.name, parsedId.tag);
    const existing = repo.getPlayerByPuuid(account.puuid);
    if (existing) {
      return reply.status(409).send({
        code: 'PLAYER_ALREADY_EXISTS',
        message: `${existing.riotName}#${existing.riotTag} is already in your list.`,
      } satisfies ApiErrorResponse);
    }

    const settings = settingsService.getSettings();
    const region = body.region ?? account.region ?? settings.defaultRegion;
    const platform = body.platform ?? settings.defaultPlatform;

    repo.upsertPlayer({
      account,
      isSelf: body.isSelf,
      region,
      platform,
      consentConfirmedAt: new Date().toISOString(),
    });

    const syncResult = await syncService.syncPlayer(account.puuid, 'player_add');
    const updatedPlayer = repo.getPlayerByPuuid(account.puuid);

    return reply.status(201).send({
      player: updatedPlayer,
      sync: syncResult,
    });
  });

  app.patch('/api/players/:puuid', async (request, reply) => {
    const { puuid } = z.object({ puuid: z.string().min(1) }).parse(request.params);
    const body = patchPlayerBodySchema.parse(request.body);
    const updated = repo.updatePlayerSettings(puuid, body);
    if (!updated) {
      return reply.status(404).send({
        code: 'PLAYER_NOT_FOUND',
        message: 'Player not found.',
      } satisfies ApiErrorResponse);
    }
    return updated;
  });

  app.delete('/api/players/:puuid', async (request, reply) => {
    const { puuid } = z.object({ puuid: z.string().min(1) }).parse(request.params);
    const result = repo.removePlayerAndPersonalData(puuid);
    if (!result.removed) {
      return reply.status(404).send({
        code: 'PLAYER_NOT_FOUND',
        message: 'Player not found.',
      } satisfies ApiErrorResponse);
    }
    return result;
  });

  app.post('/api/sync', async (request) => {
    const body = syncBodySchema.parse(request.body);
    if (body?.puuid) {
      return syncService.syncPlayer(body.puuid, 'manual');
    }
    return syncService.syncAll('manual');
  });

  app.post('/api/sync/:puuid/backfill', async (request) => {
    const { puuid } = z.object({ puuid: z.string().min(1) }).parse(request.params);
    return syncService.syncPlayer(puuid, 'backfill', { backfill: true });
  });

  app.get('/api/sync/runs', async (request) => {
    const query = z
      .object({ limit: z.coerce.number().int().min(1).max(100).optional() })
      .parse(request.query);
    return repo.listSyncRuns(query.limit ?? 20);
  });

  app.get('/api/matches', async (request) => {
    const query = z
      .object({
        puuid: z.string().min(1).optional(),
        limit: z.coerce.number().int().min(1).max(200).optional(),
      })
      .parse(request.query);
    return repo.listStoredMatches({ puuid: query.puuid, limit: query.limit });
  });

  app.get('/api/players/:puuid/dashboard', async (request, reply) => {
    const { puuid } = z.object({ puuid: z.string().min(1) }).parse(request.params);
    const query = z
      .object({
        timeframe: z.enum(TIMEFRAME_FILTERS).optional(),
        act: z.string().optional(),
        mode: z.string().optional(),
      })
      .parse(request.query);

    const dashboard = dashboardService.getPlayerDashboard(puuid, {
      timeframe: query.timeframe ?? 'all',
      act: query.act ?? '',
      mode: query.mode ?? '',
    });

    if (!dashboard) {
      return reply.status(404).send({
        code: 'PLAYER_NOT_FOUND',
        message: 'Player not found.',
      } satisfies ApiErrorResponse);
    }

    return dashboard;
  });

  app.get('/api/players/:puuid/deathmatches', async (request, reply) => {
    const { puuid } = z.object({ puuid: z.string().min(1) }).parse(request.params);
    const res = dashboardService.getPlayerDeathmatches(puuid, 6);
    if (!res) {
      return reply.status(404).send({
        code: 'PLAYER_NOT_FOUND',
        message: 'Player not found.',
      } satisfies ApiErrorResponse);
    }
    return res;
  });

  app.post('/api/players/:puuid/deathmatches/:matchId/resolve-ranks', async (request, reply) => {
    const { puuid, matchId } = z
      .object({ puuid: z.string().min(1), matchId: z.string().min(1) })
      .parse(request.params);
    const body = z
      .object({ force: z.boolean().optional() })
      .optional()
      .parse(request.body ?? {});

    const resolution = await syncService.resolveDeathmatchRanks(matchId, {
      force: body?.force === true,
    });
    const updatedList = dashboardService.getPlayerDeathmatches(puuid, 6);
    if (!updatedList) {
      return reply.status(404).send({
        code: 'PLAYER_NOT_FOUND',
        message: 'Player not found.',
      } satisfies ApiErrorResponse);
    }
    const deathmatch = updatedList.deathmatches.find((m) => m.matchId === matchId);
    if (!deathmatch) {
      return reply.status(404).send({
        code: 'MATCH_NOT_FOUND',
        message: 'Deathmatch not found for this player.',
      } satisfies ApiErrorResponse);
    }

    return {
      matchId,
      ...resolution,
      deathmatch,
    };
  });

  app.get('/api/matches/:matchId', async (request, reply) => {
    const { matchId } = z.object({ matchId: z.string().min(1) }).parse(request.params);
    const detail = dashboardService.getMatchDetail(matchId);
    if (!detail) {
      return reply.status(404).send({
        code: 'MATCH_NOT_FOUND',
        message: 'Match not found in local database.',
      } satisfies ApiErrorResponse);
    }
    return detail;
  });

  app.get('/api/players/:puuid/analysis', async (request, reply) => {
    const { puuid } = z.object({ puuid: z.string().min(1) }).parse(request.params);
    const query = z
      .object({
        timeframe: z.enum(TIMEFRAME_FILTERS).optional(),
        act: z.string().optional(),
        mode: z.string().optional(),
        trendWindow: z.coerce.number().int().min(2).max(100).optional(),
      })
      .parse(request.query);

    const analysis = analysisService.getPlayerAnalysis(puuid, {
      timeframe: query.timeframe ?? 'all',
      act: query.act ?? '',
      mode: query.mode ?? '',
      trendWindow: query.trendWindow ?? 20,
    });

    if (!analysis) {
      return reply.status(404).send({
        code: 'PLAYER_NOT_FOUND',
        message: 'Player not found.',
      } satisfies ApiErrorResponse);
    }

    return analysis;
  });

  app.get('/api/friends/comparison', async (request) => {
    const query = z
      .object({
        timeframe: z.enum(TIMEFRAME_FILTERS).optional(),
        act: z.string().optional(),
        mode: z.string().optional(),
      })
      .parse(request.query);

    return analysisService.getFriendsComparison({
      timeframe: query.timeframe ?? 'all',
      act: query.act ?? '',
      mode: query.mode ?? '',
    });
  });

  app.get('/api/players/:puuid/heatmap', async (request, reply) => {
    const { puuid } = z.object({ puuid: z.string().min(1) }).parse(request.params);
    const query = z
      .object({
        map: z.string().optional(),
        agent: z.string().optional(),
        side: z.enum(HEATMAP_SIDE_FILTERS).optional(),
        timeframe: z.enum(TIMEFRAME_FILTERS).optional(),
        killPosition: z.enum(HEATMAP_KILL_POSITION_MODES).optional(),
      })
      .parse(request.query);

    const heatmap = await heatmapService.getPlayerHeatmap(puuid, {
      map: query.map ?? '',
      agent: query.agent ?? '',
      side: query.side ?? 'all',
      timeframe: query.timeframe ?? 'all',
      killPosition: query.killPosition ?? 'killer',
    });

    if (!heatmap) {
      return reply.status(404).send({
        code: 'PLAYER_NOT_FOUND',
        message: 'Player not found.',
      } satisfies ApiErrorResponse);
    }

    return heatmap;
  });

  app.get('/api/players/:puuid/tips', async (request, reply) => {
    const { puuid } = z.object({ puuid: z.string().min(1) }).parse(request.params);
    const query = z
      .object({
        timeframe: z.enum(TIMEFRAME_FILTERS).optional(),
        act: z.string().optional(),
        mode: z.string().optional(),
      })
      .parse(request.query);

    const tips = await tipService.getPlayerRuleTips(puuid, {
      timeframe: query.timeframe ?? 'all',
      act: query.act ?? '',
      mode: query.mode ?? '',
    });

    if (!tips) {
      return reply.status(404).send({
        code: 'PLAYER_NOT_FOUND',
        message: 'Player not found.',
      } satisfies ApiErrorResponse);
    }

    return tips;
  });

  app.post('/api/players/:puuid/tips/ai', async (request, reply) => {
    const { puuid } = z.object({ puuid: z.string().min(1) }).parse(request.params);
    const body = z
      .object({
        timeframe: z.enum(TIMEFRAME_FILTERS).optional(),
        act: z.string().optional(),
        mode: z.string().optional(),
        forceRefresh: z.boolean().optional(),
      })
      .optional()
      .parse(request.body);

    const result = await tipService.generateAiTipsOnDemand(puuid, {
      timeframe: body?.timeframe ?? 'all',
      act: body?.act ?? '',
      mode: body?.mode ?? '',
      forceRefresh: body?.forceRefresh ?? false,
    });

    if (!result) {
      return reply.status(404).send({
        code: 'PLAYER_NOT_FOUND',
        message: 'Player not found.',
      } satisfies ApiErrorResponse);
    }

    return result;
  });

  app.get('/api/settings', async () => {
    return settingsService.getSettings();
  });

  app.patch('/api/settings', async (request, reply) => {
    const body = updateSettingsBodySchema.parse(request.body);
    const current = settingsService.getSettings();
    const nextEco = body.ecoMaxCredits ?? current.ecoMaxCredits;
    const nextFullBuy = body.fullBuyMinCredits ?? current.fullBuyMinCredits;

    if (nextEco >= nextFullBuy) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Eco threshold must be lower than the Full-Buy threshold.',
      } satisfies ApiErrorResponse);
    }

    const updated = settingsService.updateSettings(body);
    if (options.enableScheduler !== false) {
      syncService.startScheduler();
    }
    return updated;
  });

  if (options.enableScheduler !== false) {
    syncService.startScheduler();
  }

  return {
    app,
    db,
    provider,
    repo,
    settingsService,
    syncService,
    async close() {
      syncService.stopScheduler();
      await app.close();
      db.close();
    },
  };
}
