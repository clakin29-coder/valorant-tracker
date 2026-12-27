import {
  VALORANT_REGIONS,
  type SyncResultSummary,
  type SyncRunRecord,
  type TrackedPlayer,
  type ValorantPlatform,
  type ValorantRegion,
} from '@valtracker/shared';
import { ProviderError, type MatchDataProvider } from '../providers/MatchDataProvider.js';
import type { PlayerRepository } from './PlayerRepository.js';
import type { SettingsService } from './SettingsService.js';

export class SyncService {
  private readonly repo: PlayerRepository;
  private readonly provider: MatchDataProvider;
  private readonly settingsService: SettingsService;

  private syncing = false;
  private readonly resolvingMatchPromises = new Map<
    string,
    Promise<{
      resolvedCount: number;
      cachedCount: number;
      failedCount: number;
      rateLimited: boolean;
      retryAfterSeconds?: number;
    }>
  >();
  private timer: NodeJS.Timeout | null = null;
  private nextAutoSyncAtMs: number | null = null;

  constructor(
    repo: PlayerRepository,
    provider: MatchDataProvider,
    settingsService: SettingsService,
  ) {
    this.repo = repo;
    this.provider = provider;
    this.settingsService = settingsService;
  }

  public isSyncing(): boolean {
    return this.syncing;
  }

  public getNextAutoSyncAt(): string | null {
    return this.nextAutoSyncAtMs !== null ? new Date(this.nextAutoSyncAtMs).toISOString() : null;
  }

  public startScheduler(): void {
    this.stopScheduler();
    const { autoSyncIntervalMinutes } = this.settingsService.getSettings();
    if (autoSyncIntervalMinutes <= 0) {
      this.nextAutoSyncAtMs = null;
      return;
    }

    const intervalMs = autoSyncIntervalMinutes * 60 * 1000;
    this.nextAutoSyncAtMs = Date.now() + intervalMs;
    this.timer = setInterval(() => {
      this.nextAutoSyncAtMs = Date.now() + intervalMs;
      if (!this.syncing && this.repo.listPlayers().length > 0) {
        void this.syncAll('auto').catch(() => {
          // Errors are logged in sync_runs
        });
      }
    }, intervalMs);
    this.timer.unref();
  }

  public stopScheduler(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.nextAutoSyncAtMs = null;
  }

  public async syncAll(
    triggerType: SyncRunRecord['triggerType'] = 'manual',
  ): Promise<SyncResultSummary> {
    if (this.syncing) {
      throw new ProviderError(
        'BAD_REQUEST',
        'A sync is already in progress. Please wait a moment.',
        409,
      );
    }

    const players = this.repo.listPlayers();
    const runId = this.repo.createSyncRun({
      triggerType,
      targetPuuid: null,
      targetLabel: `All Players (${players.length})`,
    });

    if (players.length === 0) {
      this.repo.finishSyncRun(runId, {
        status: 'success',
        matchesAdded: 0,
        matchesSkipped: 0,
        mmrEntriesAdded: 0,
      });
      return {
        runId,
        status: 'success',
        matchesAdded: 0,
        matchesSkipped: 0,
        mmrEntriesAdded: 0,
        playersSynced: 0,
        errors: [],
      };
    }

    this.syncing = true;
    let totalMatchesAdded = 0;
    let totalMatchesSkipped = 0;
    let totalMmrAdded = 0;
    let playersSynced = 0;
    const errors: SyncResultSummary['errors'] = [];

    try {
      for (const player of players) {
        try {
          const single = await this.syncPlayerInternal(player, { start: 0, size: 10 });
          totalMatchesAdded += single.matchesAdded;
          totalMatchesSkipped += single.matchesSkipped;
          totalMmrAdded += single.mmrEntriesAdded;
          playersSynced += 1;
        } catch (err) {
          const mapped = this.extractError(err);
          errors.push({
            puuid: player.puuid,
            riotId: `${player.riotName}#${player.riotTag}`,
            ...mapped,
          });
          // Bei Rate-Limit sofort abbrechen, um das Limit nicht weiter zu belasten
          if (mapped.code === 'RATE_LIMITED') {
            break;
          }
        }
      }

      const status: SyncResultSummary['status'] =
        errors.length === 0 ? 'success' : playersSynced > 0 ? 'partial' : 'error';

      this.repo.finishSyncRun(runId, {
        status,
        matchesAdded: totalMatchesAdded,
        matchesSkipped: totalMatchesSkipped,
        mmrEntriesAdded: totalMmrAdded,
        errorCode: errors[0]?.code ?? null,
        errorMessage: errors.map((e) => `${e.riotId ?? 'Sync'}: ${e.message}`).join(' | ') || null,
      });

      return {
        runId,
        status,
        matchesAdded: totalMatchesAdded,
        matchesSkipped: totalMatchesSkipped,
        mmrEntriesAdded: totalMmrAdded,
        playersSynced,
        errors,
      };
    } finally {
      this.syncing = false;
    }
  }

  public async syncPlayer(
    puuid: string,
    triggerType: SyncRunRecord['triggerType'] = 'manual',
    options: { backfill?: boolean } = {},
  ): Promise<SyncResultSummary> {
    if (this.syncing) {
      throw new ProviderError(
        'BAD_REQUEST',
        'A sync is already in progress. Please wait a moment.',
        409,
      );
    }

    const player = this.repo.getPlayerByPuuid(puuid);
    if (!player) {
      throw new ProviderError('PLAYER_NOT_FOUND', 'Player not found in your tracked list.', 404);
    }

    const start = options.backfill ? Math.max(10, player.backfillOffset) : 0;
    const size = 10;
    const runId = this.repo.createSyncRun({
      triggerType: options.backfill ? 'backfill' : triggerType,
      targetPuuid: player.puuid,
      targetLabel: `${player.riotName}#${player.riotTag}`,
    });

    this.syncing = true;
    try {
      const res = await this.syncPlayerInternal(player, {
        start,
        size,
        skipMmr: options.backfill === true,
      });

      this.repo.finishSyncRun(runId, {
        status: 'success',
        matchesAdded: res.matchesAdded,
        matchesSkipped: res.matchesSkipped,
        mmrEntriesAdded: res.mmrEntriesAdded,
      });

      return {
        runId,
        status: 'success',
        matchesAdded: res.matchesAdded,
        matchesSkipped: res.matchesSkipped,
        mmrEntriesAdded: res.mmrEntriesAdded,
        playersSynced: 1,
        errors: [],
      };
    } catch (err) {
      const mapped = this.extractError(err);
      this.repo.finishSyncRun(runId, {
        status: 'error',
        matchesAdded: 0,
        matchesSkipped: 0,
        mmrEntriesAdded: 0,
        errorCode: mapped.code,
        errorMessage: mapped.message,
      });

      return {
        runId,
        status: 'error',
        matchesAdded: 0,
        matchesSkipped: 0,
        mmrEntriesAdded: 0,
        playersSynced: 0,
        errors: [
          {
            puuid: player.puuid,
            riotId: `${player.riotName}#${player.riotTag}`,
            ...mapped,
          },
        ],
      };
    } finally {
      this.syncing = false;
    }
  }

  private async syncPlayerInternal(
    player: TrackedPlayer,
    opts: { start: number; size: number; skipMmr?: boolean },
  ): Promise<{ matchesAdded: number; matchesSkipped: number; mmrEntriesAdded: number }> {
    const account = opts.skipMmr
      ? undefined
      : await this.provider.getAccountByPuuid(player.puuid);
    const mmr = opts.skipMmr
      ? undefined
      : await this.provider.getMmrByPuuid(player.region, player.platform, player.puuid);
    const liveMmrHistory = opts.skipMmr
      ? []
      : await this.provider.getMmrHistoryByPuuid(player.region, player.platform, player.puuid);

    // Fetch stored MMR history too so older Competitive match_ids (from before recent Deathmatches) are discovered
    let storedMmrHistory = [] as typeof liveMmrHistory;
    if (this.provider.getStoredMmrHistoryByPuuid) {
      const page = opts.skipMmr ? Math.max(1, Math.floor(opts.start / 50) + 1) : 1;
      const size = opts.skipMmr ? 50 : 25;
      try {
        storedMmrHistory = await this.provider.getStoredMmrHistoryByPuuid(
          player.region,
          player.platform,
          player.puuid,
          { size, page },
        );
      } catch (err) {
        if (err instanceof ProviderError && err.code === 'RATE_LIMITED') throw err;
        // Non-fatal: continue with live MMR history
      }
    }

    const mmrEntriesAdded =
      this.repo.saveMmrHistory(player.puuid, liveMmrHistory) +
      this.repo.saveMmrHistory(player.puuid, storedMmrHistory);

    // 1. Live Competitive matches endpoint
    const rawMatches = await this.provider.getMatchesByPuuid(
      player.region,
      player.platform,
      player.puuid,
      { start: opts.start, size: opts.size, mode: 'competitive' },
    );

    const liveCompetitive = rawMatches.filter((m) => m.queueId.toLowerCase() === 'competitive');
    const liveStats = this.repo.saveMatches(liveCompetitive);

    let matchesAdded = liveStats.added;
    let matchesSkipped = liveStats.skipped;

    // 2. Discover older Competitive match_ids from MMR history & HenrikDev stored-matches
    //    (crucial when recent Riot match-history slots are filled by Deathmatches!)
    const targetBatchCap = 10;
    const remainingBudget = opts.skipMmr
      ? Math.max(0, targetBatchCap - matchesAdded)
      : Math.max(0, targetBatchCap - liveCompetitive.length);

    if (remainingBudget > 0) {
      let storedIds: string[] = [];
      if (this.provider.getStoredMatchIdsByPuuid) {
        const storedPage = opts.skipMmr ? Math.max(1, Math.floor(opts.start / 50) + 1) : 1;
        try {
          storedIds = await this.provider.getStoredMatchIdsByPuuid(player.region, player.puuid, {
            mode: 'competitive',
            size: opts.skipMmr ? 50 : 25,
            page: storedPage,
          });
        } catch (err) {
          if (err instanceof ProviderError && err.code === 'RATE_LIMITED') throw err;
        }
      }

      const candidateIds: string[] = [
        ...liveMmrHistory.map((e) => e.matchId),
        ...storedMmrHistory.map((e) => e.matchId),
        ...this.repo.getKnownMmrMatchIds(player.puuid),
        ...storedIds,
      ];

      const missingIds = this.repo.findMissingMatchIds(candidateIds);
      let fetchedCount = 0;

      for (const matchId of missingIds) {
        if (fetchedCount >= remainingBudget) {
          break;
        }
        const detail = await this.provider.getMatchById(player.region, matchId);
        if (!detail) {
          this.repo.markMatchUnavailable(matchId);
          continue;
        }
        if (detail.queueId.toLowerCase() !== 'competitive') {
          this.repo.markMatchUnavailable(matchId);
          continue;
        }
        const saved = this.repo.saveMatches([detail]);
        matchesAdded += saved.added;
        matchesSkipped += saved.skipped;
        fetchedCount += 1;
      }
    }

    // 3. Also sync the latest 6 Deathmatches (scoreboard + lobby ranks only; completely isolated from Ranked/Analysis/Heatmaps/Tips)
    if (!opts.skipMmr) {
      try {
        const rawDm = await this.provider.getMatchesByPuuid(
          player.region,
          player.platform,
          player.puuid,
          { start: 0, size: 6, mode: 'deathmatch' },
        );
        const deathmatches = rawDm
          .filter((m) => m.queueId.toLowerCase() === 'deathmatch')
          .slice(0, 6)
          .map((m) => ({
            ...m,
            rounds: [],
            kills: [],
          }));
        if (deathmatches.length > 0) {
          this.repo.saveMatches(deathmatches);
          this.repo.pruneDeathmatches(6);
        }
      } catch (err) {
        if (err instanceof ProviderError && err.code === 'RATE_LIMITED') {
          // Do not discard already-saved Competitive matches; surface cleanly only if needed
        }
        // Non-fatal: Deathmatch sync never blocks Competitive tracking
      }
    }

    const nextOffset =
      rawMatches.length > 0
        ? opts.start + rawMatches.length
        : Math.max(player.backfillOffset, opts.start + 10);

    this.repo.updatePlayerSyncState(player.puuid, {
      account,
      mmr,
      lastSyncedAt: new Date().toISOString(),
      backfillOffset: nextOffset,
    });

    return {
      matchesAdded,
      matchesSkipped,
      mmrEntriesAdded,
    };
  }

  /**
   * Resolves Current Competitive Ranks for players in a stored Deathmatch lobby.
   * Riot sets tier=0 ("Unrated") in Deathmatch match payloads, so we query MMR v3
   * per lobby player, cache results for 24h in SQLite, and persist them onto DM rows.
   */
  public async resolveDeathmatchRanks(
    matchId: string,
    options: { force?: boolean } = {},
  ): Promise<{
    resolvedCount: number;
    cachedCount: number;
    failedCount: number;
    rateLimited: boolean;
    retryAfterSeconds?: number;
  }> {
    const existingPromise = this.resolvingMatchPromises.get(matchId);
    if (existingPromise) {
      return existingPromise;
    }

    const work = this.resolveDeathmatchRanksInternal(matchId, options).finally(() => {
      this.resolvingMatchPromises.delete(matchId);
    });
    this.resolvingMatchPromises.set(matchId, work);
    return work;
  }

  private async resolveDeathmatchRanksInternal(
    matchId: string,
    options: { force?: boolean },
  ): Promise<{
    resolvedCount: number;
    cachedCount: number;
    failedCount: number;
    rateLimited: boolean;
    retryAfterSeconds?: number;
  }> {
    const lobby = this.repo.getDeathmatchLobbyMeta(matchId);
    if (!lobby) {
      throw new ProviderError('MATCH_NOT_FOUND', 'Deathmatch not found in local database.', 404);
    }

    const settings = this.settingsService.getSettings();
    const rawRegion = (lobby.region ?? settings.defaultRegion).toLowerCase();
    const region: ValorantRegion = (VALORANT_REGIONS as readonly string[]).includes(rawRegion)
      ? (rawRegion as ValorantRegion)
      : settings.defaultRegion;
    const platform: ValorantPlatform =
      lobby.platform.toLowerCase() === 'console' ? 'console' : 'pc';

    const trackedPlayers = new Map(this.repo.listPlayers().map((p) => [p.puuid, p]));
    const cachedRanks = options.force
      ? new Map<string, { tierId: number; tierName: string; fetchedAt: string }>()
      : this.repo.getCachedPlayerRanks(
          lobby.players.map((p) => p.puuid),
          24,
        );

    let resolvedCount = 0;
    let cachedCount = 0;
    let failedCount = 0;
    let rateLimited = false;
    let retryAfterSeconds: number | undefined;

    for (const p of lobby.players) {
      if (p.isAnonymized === 1) {
        continue;
      }

      // 1. Tracked players already have their live Current Rank in the players table (0 API calls)
      const tracked = trackedPlayers.get(p.puuid);
      if (tracked && tracked.currentTierId !== null && tracked.currentTierId >= 3) {
        const tierName = tracked.currentTierName ?? 'Unrated';
        this.repo.upsertCachedPlayerRank(p.puuid, tracked.currentTierId, tierName);
        this.repo.updateDeathmatchPlayerRank(p.puuid, tracked.currentTierId, tierName);
        cachedCount += 1;
        continue;
      }

      // 2. Fresh SQLite rank cache hit (0 API calls)
      const cached = cachedRanks.get(p.puuid);
      if (cached) {
        this.repo.updateDeathmatchPlayerRank(p.puuid, cached.tierId, cached.tierName);
        cachedCount += 1;
        continue;
      }

      // 3. Query HenrikDev MMR v3 via rate-limited queue
      try {
        const mmr = await this.provider.getMmrByPuuid(region, platform, p.puuid);
        const tierId = mmr?.currentTierId ?? 0;
        const tierName = mmr?.currentTierName ?? 'Unrated';
        this.repo.upsertCachedPlayerRank(p.puuid, tierId, tierName);
        this.repo.updateDeathmatchPlayerRank(p.puuid, tierId, tierName);
        resolvedCount += 1;
      } catch (err) {
        if (err instanceof ProviderError && err.code === 'RATE_LIMITED') {
          rateLimited = true;
          retryAfterSeconds = err.retryAfterSeconds;
          break;
        }
        failedCount += 1;
      }
    }

    return {
      resolvedCount,
      cachedCount,
      failedCount,
      rateLimited,
      retryAfterSeconds,
    };
  }

  private extractError(err: unknown): {
    code: string;
    message: string;
    retryAfterSeconds?: number;
  } {
    if (err instanceof ProviderError) {
      return {
        code: err.code,
        message: err.message,
        retryAfterSeconds: err.retryAfterSeconds,
      };
    }
    return {
      code: 'UPSTREAM_ERROR',
      message: err instanceof Error ? err.message : 'Unknown error during sync.',
    };
  }
}
