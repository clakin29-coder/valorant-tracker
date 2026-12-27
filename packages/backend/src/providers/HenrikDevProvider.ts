import type {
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
import { RateLimitedQueue, type QueueHttpResponse } from './RateLimitedQueue.js';
import {
  henrikErrorSchema,
  mapHenrikAccountV2,
  mapHenrikMatchV4Single,
  mapHenrikMatchesV4History,
  mapHenrikMmrHistoryV2,
  mapHenrikMmrV3,
  mapHenrikStoredMatchIdsV1,
  mapHenrikStoredMmrHistoryV2,
} from './henrikSchemas.js';

export interface HenrikDevProviderOptions {
  apiKey: string;
  baseUrl?: string;
  queue?: RateLimitedQueue;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<QueueHttpResponse>;
}

export class HenrikDevProvider implements MatchDataProvider {
  public readonly providerName = 'henrik' as const;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly queue: RateLimitedQueue;
  private readonly fetchImpl: (url: string, init?: RequestInit) => Promise<QueueHttpResponse>;

  constructor(options: HenrikDevProviderOptions) {
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl ?? 'https://api.henrikdev.xyz').replace(/\/$/, '');
    this.queue = options.queue ?? new RateLimitedQueue();
    this.fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  }

  public getRateLimitSnapshot(): RateLimitSnapshot {
    return this.queue.getSnapshot();
  }

  public async getAccountByRiotId(
    name: string,
    tag: string,
    force = false,
  ): Promise<ProviderAccount> {
    const query = force ? '?force=true' : '';
    const path = `/valorant/v2/account/${encodeURIComponent(name)}/${encodeURIComponent(tag)}${query}`;
    const raw = await this.requestJson(path);
    return mapHenrikAccountV2(raw);
  }

  public async getAccountByPuuid(puuid: string, force = false): Promise<ProviderAccount> {
    const query = force ? '?force=true' : '';
    const path = `/valorant/v2/by-puuid/account/${encodeURIComponent(puuid)}${query}`;
    const raw = await this.requestJson(path);
    return mapHenrikAccountV2(raw);
  }

  public async getMmrByPuuid(
    region: ValorantRegion,
    platform: ValorantPlatform,
    puuid: string,
  ): Promise<ProviderMmrSummary | null> {
    const path = `/valorant/v3/by-puuid/mmr/${encodeURIComponent(region)}/${encodeURIComponent(platform)}/${encodeURIComponent(puuid)}`;
    try {
      const raw = await this.requestJson(path);
      return mapHenrikMmrV3(raw);
    } catch (error) {
      if (
        error instanceof ProviderError &&
        (error.code === 'MMR_NOT_FOUND' ||
          error.code === 'PLAYER_NOT_FOUND' ||
          error.code === 'REGION_NOT_FOUND')
      ) {
        return null;
      }
      throw error;
    }
  }

  public async getMmrHistoryByPuuid(
    region: ValorantRegion,
    platform: ValorantPlatform,
    puuid: string,
  ): Promise<ProviderMmrHistoryEntry[]> {
    const path = `/valorant/v2/by-puuid/mmr-history/${encodeURIComponent(region)}/${encodeURIComponent(platform)}/${encodeURIComponent(puuid)}`;
    try {
      const raw = await this.requestJson(path);
      return mapHenrikMmrHistoryV2(raw);
    } catch (error) {
      if (error instanceof ProviderError && error.code === 'MMR_NOT_FOUND') {
        return [];
      }
      throw error;
    }
  }

  public async getStoredMmrHistoryByPuuid(
    region: ValorantRegion,
    platform: ValorantPlatform,
    puuid: string,
    options: { size?: number; page?: number } = {},
  ): Promise<ProviderMmrHistoryEntry[]> {
    const params = new URLSearchParams();
    if (options.size !== undefined) params.set('size', String(options.size));
    if (options.page !== undefined) params.set('page', String(options.page));
    const qs = params.toString();
    const path = `/valorant/v2/by-puuid/stored-mmr-history/${encodeURIComponent(region)}/${encodeURIComponent(platform)}/${encodeURIComponent(puuid)}${qs ? `?${qs}` : ''}`;
    try {
      const raw = await this.requestJson(path);
      return mapHenrikStoredMmrHistoryV2(raw);
    } catch (error) {
      if (
        error instanceof ProviderError &&
        (error.code === 'MMR_NOT_FOUND' || error.code === 'PLAYER_NOT_FOUND')
      ) {
        return [];
      }
      throw error;
    }
  }

  public async getStoredMatchIdsByPuuid(
    region: ValorantRegion,
    puuid: string,
    options: { mode?: string; size?: number; page?: number } = {},
  ): Promise<string[]> {
    const params = new URLSearchParams();
    if (options.mode) params.set('mode', options.mode);
    if (options.size !== undefined) params.set('size', String(options.size));
    if (options.page !== undefined) params.set('page', String(options.page));
    const qs = params.toString();
    const path = `/valorant/v1/by-puuid/stored-matches/${encodeURIComponent(region)}/${encodeURIComponent(puuid)}${qs ? `?${qs}` : ''}`;
    try {
      const raw = await this.requestJson(path);
      return mapHenrikStoredMatchIdsV1(raw);
    } catch (error) {
      if (
        error instanceof ProviderError &&
        (error.code === 'MATCH_NOT_FOUND' || error.code === 'PLAYER_NOT_FOUND')
      ) {
        return [];
      }
      throw error;
    }
  }

  public async getMatchesByPuuid(
    region: ValorantRegion,
    platform: ValorantPlatform,
    puuid: string,
    options: GetMatchesOptions = {},
  ): Promise<ProviderMatch[]> {
    const params = new URLSearchParams();
    const size = Math.min(10, Math.max(1, options.size ?? 10));
    params.set('size', String(size));
    if (options.start !== undefined && options.start > 0) {
      params.set('start', String(options.start));
    }
    if (options.mode) {
      params.set('mode', options.mode);
    }
    if (options.map) {
      params.set('map', options.map);
    }
    const path = `/valorant/v4/by-puuid/matches/${encodeURIComponent(region)}/${encodeURIComponent(platform)}/${encodeURIComponent(puuid)}?${params.toString()}`;
    const raw = await this.requestJson(path);
    return mapHenrikMatchesV4History(raw);
  }

  public async getMatchById(region: ValorantRegion, matchId: string): Promise<ProviderMatch | null> {
    const path = `/valorant/v4/match/${encodeURIComponent(region)}/${encodeURIComponent(matchId)}`;
    try {
      const raw = await this.requestJson(path);
      return mapHenrikMatchV4Single(raw);
    } catch (error) {
      if (error instanceof ProviderError && error.code === 'MATCH_NOT_FOUND') {
        return null;
      }
      throw error;
    }
  }

  private async requestJson(path: string): Promise<unknown> {
    if (!this.apiKey) {
      throw new ProviderError(
        'AUTH_MISSING',
        'HENRIK_API_KEY is missing in .env. Add your key or use DATA_PROVIDER=fixture.',
        401,
      );
    }

    const url = `${this.baseUrl}${path}`;
    return this.queue.enqueue(
      () =>
        this.fetchImpl(url, {
          method: 'GET',
          headers: {
            Authorization: this.apiKey,
            Accept: 'application/json',
          },
        }),
      async (res) => {
        const bodyText = await res.text();
        let parsedBody: unknown = null;
        if (bodyText.trim().length > 0) {
          try {
            parsedBody = JSON.parse(bodyText);
          } catch {
            parsedBody = null;
          }
        }

        if (res.status >= 200 && res.status < 300) {
          if (parsedBody === null) {
            throw new ProviderError('UPSTREAM_ERROR', 'Invalid JSON response from HenrikDev API.', 502);
          }
          return parsedBody;
        }

        throw this.mapHttpError(res.status, parsedBody);
      },
    );
  }

  private mapHttpError(status: number, body: unknown): ProviderError {
    const errParsed = henrikErrorSchema.safeParse(body);
    const firstErr = errParsed.success ? errParsed.data.errors?.[0] : undefined;
    const apiCode = firstErr?.code;
    const apiMessage = firstErr?.message;

    if (status === 401) {
      return new ProviderError(
        'AUTH_MISSING',
        'HenrikDev API key is missing. Check HENRIK_API_KEY in .env.',
        401,
      );
    }
    if (status === 403) {
      return new ProviderError(
        'AUTH_INVALID',
        'HenrikDev API key is invalid or expired.',
        403,
      );
    }
    if (status === 404) {
      if (apiCode === 22) {
        return new ProviderError(
          'PLAYER_NOT_FOUND',
          'Player not found. Please check the Riot ID (Name#Tag).',
          404,
        );
      }
      if (apiCode === 23) {
        return new ProviderError(
          'REGION_NOT_FOUND',
          'Could not determine region for this player.',
          404,
        );
      }
      if (apiCode === 25) {
        return new ProviderError(
          'MMR_NOT_FOUND',
          'No ranked/MMR data found for this player.',
          404,
        );
      }
      if (apiCode === 26) {
        return new ProviderError('MATCH_NOT_FOUND', 'Match not found.', 404);
      }
      return new ProviderError(
        'PLAYER_NOT_FOUND',
        apiMessage ?? 'Resource not found on HenrikDev API.',
        404,
      );
    }
    if (status === 400) {
      return new ProviderError(
        'BAD_REQUEST',
        apiMessage ?? 'Invalid request sent to HenrikDev API.',
        400,
      );
    }
    return new ProviderError(
      'UPSTREAM_ERROR',
      apiMessage ?? `HenrikDev API error (HTTP ${status}).`,
      status >= 500 ? 502 : status,
    );
  }
}
