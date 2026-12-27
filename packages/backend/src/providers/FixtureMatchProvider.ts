import type {
  FixtureAccountHint,
  ProviderAccount,
  ProviderMatch,
  ProviderMmrHistoryEntry,
  ProviderMmrSummary,
  RateLimitSnapshot,
  ValorantPlatform,
  ValorantRegion,
} from '@valtracker/shared';
import {
  ProviderError,
  type GetMatchesOptions,
  type MatchDataProvider,
} from './MatchDataProvider.js';
import { FIXTURE_ACCOUNT_HINTS, getFixtureDataset } from './fixtureData.js';
import {
  mapHenrikAccountV2,
  mapHenrikMatchV4Single,
  mapHenrikMatchesV4History,
  mapHenrikMmrHistoryV2,
  mapHenrikMmrV3,
} from './henrikSchemas.js';

/**
 * Fixture-Provider für Rate-Limit-freie lokale Entwicklung & Tests.
 * Alle Beispielantworten liegen im exakten HenrikDev-v4-Format vor und
 * laufen durch dieselben Zod-Parser wie der Live-Provider.
 */
export class FixtureMatchProvider implements MatchDataProvider {
  public readonly providerName = 'fixture' as const;
  private totalRequestsMade = 0;

  public getFixtureAccounts(): FixtureAccountHint[] {
    return [...FIXTURE_ACCOUNT_HINTS];
  }

  public getRateLimitSnapshot(): RateLimitSnapshot {
    return {
      limit: 30,
      remaining: 30,
      resetAt: null,
      retryAfterSeconds: null,
      queueLength: 0,
      isPaused: false,
      lastCacheStatus: 'FIXTURE',
      totalRequestsMade: this.totalRequestsMade,
    };
  }

  public async getAccountByRiotId(name: string, tag: string): Promise<ProviderAccount> {
    this.totalRequestsMade += 1;
    const dataset = getFixtureDataset();
    const targetName = name.trim().toLowerCase();
    const targetTag = tag.trim().toLowerCase();

    for (const raw of dataset.accounts.values()) {
      if (
        raw.data.name.toLowerCase() === targetName &&
        raw.data.tag.toLowerCase() === targetTag
      ) {
        return mapHenrikAccountV2(raw);
      }
    }

    throw new ProviderError(
      'PLAYER_NOT_FOUND',
      `Player "${name}#${tag}" was not found in fixture data. Available demo IDs: ${FIXTURE_ACCOUNT_HINTS.map((h) => h.riotId).join(', ')}.`,
      404,
    );
  }

  public async getAccountByPuuid(puuid: string): Promise<ProviderAccount> {
    this.totalRequestsMade += 1;
    const dataset = getFixtureDataset();
    const raw = dataset.accounts.get(puuid);
    if (!raw) {
      throw new ProviderError('PLAYER_NOT_FOUND', 'Player PUUID not found.', 404);
    }
    return mapHenrikAccountV2(raw);
  }

  public async getMmrByPuuid(
    _region: ValorantRegion,
    _platform: ValorantPlatform,
    puuid: string,
  ): Promise<ProviderMmrSummary | null> {
    this.totalRequestsMade += 1;
    const dataset = getFixtureDataset();
    const raw = dataset.mmr.get(puuid);
    if (!raw) {
      return null;
    }
    return mapHenrikMmrV3(raw);
  }

  public async getMmrHistoryByPuuid(
    _region: ValorantRegion,
    _platform: ValorantPlatform,
    puuid: string,
  ): Promise<ProviderMmrHistoryEntry[]> {
    this.totalRequestsMade += 1;
    const dataset = getFixtureDataset();
    const raw = dataset.mmrHistory.get(puuid);
    if (!raw) {
      return [];
    }
    return mapHenrikMmrHistoryV2(raw);
  }

  public async getStoredMmrHistoryByPuuid(
    region: ValorantRegion,
    platform: ValorantPlatform,
    puuid: string,
    options: { size?: number; page?: number } = {},
  ): Promise<ProviderMmrHistoryEntry[]> {
    const all = await this.getMmrHistoryByPuuid(region, platform, puuid);
    const size = options.size ?? 25;
    const page = Math.max(1, options.page ?? 1);
    const start = (page - 1) * size;
    return all.slice(start, start + size);
  }

  public async getStoredMatchIdsByPuuid(
    _region: ValorantRegion,
    puuid: string,
    options: { mode?: string; size?: number; page?: number } = {},
  ): Promise<string[]> {
    this.totalRequestsMade += 1;
    const dataset = getFixtureDataset();
    let list = dataset.matchesByPuuid.get(puuid) ?? [];
    if (options.mode) {
      const targetMode = options.mode.trim().toLowerCase();
      list = list.filter((m) => m.metadata.queue.id.toLowerCase() === targetMode);
    }
    const size = options.size ?? 25;
    const page = Math.max(1, options.page ?? 1);
    const start = (page - 1) * size;
    return list.slice(start, start + size).map((m) => m.metadata.match_id);
  }

  public async getMatchesByPuuid(
    _region: ValorantRegion,
    _platform: ValorantPlatform,
    puuid: string,
    options: GetMatchesOptions = {},
  ): Promise<ProviderMatch[]> {
    this.totalRequestsMade += 1;
    const dataset = getFixtureDataset();
    let list = dataset.matchesByPuuid.get(puuid) ?? [];
    if (options.mode) {
      const targetMode = options.mode.trim().toLowerCase();
      list = list.filter((m) => m.metadata.queue.id.toLowerCase() === targetMode);
    }
    if (options.map) {
      const targetMap = options.map.trim().toLowerCase();
      list = list.filter((m) => m.metadata.map.name.toLowerCase() === targetMap);
    }
    const start = Math.max(0, options.start ?? 0);
    const size = Math.min(10, Math.max(1, options.size ?? 10));
    const sliced = list.slice(start, start + size);
    return mapHenrikMatchesV4History({ status: 200, data: sliced });
  }

  public async getMatchById(_region: ValorantRegion, matchId: string): Promise<ProviderMatch | null> {
    this.totalRequestsMade += 1;
    const dataset = getFixtureDataset();
    const match = dataset.matchesById.get(matchId);
    if (!match) {
      return null;
    }
    return mapHenrikMatchV4Single({ status: 200, data: match });
  }
}
