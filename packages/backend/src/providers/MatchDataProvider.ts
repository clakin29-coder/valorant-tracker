import type {
  ActiveDataProvider,
  FixtureAccountHint,
  ProviderAccount,
  ProviderMatch,
  ProviderMmrHistoryEntry,
  ProviderMmrSummary,
  RateLimitSnapshot,
  ValorantPlatform,
  ValorantRegion,
} from '@valtracker/shared';

export type ProviderErrorCode =
  | 'PLAYER_NOT_FOUND'
  | 'REGION_NOT_FOUND'
  | 'MMR_NOT_FOUND'
  | 'MATCH_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'AUTH_MISSING'
  | 'AUTH_INVALID'
  | 'BAD_REQUEST'
  | 'UPSTREAM_ERROR'
  | 'NETWORK_ERROR';

export class ProviderError extends Error {
  public readonly code: ProviderErrorCode;
  public readonly httpStatus: number;
  public readonly retryAfterSeconds?: number;

  constructor(
    code: ProviderErrorCode,
    message: string,
    httpStatus = 500,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface GetMatchesOptions {
  size?: number;
  start?: number;
  mode?: string;
  map?: string;
}

/**
 * Provider-agnostisches Interface für Valorant-Match- und Spielerdaten.
 * Ermöglicht den späteren Austausch von HenrikDev gegen die offizielle Riot-API,
 * ohne Services, Datenbank oder Frontend anzupassen.
 */
export interface MatchDataProvider {
  readonly providerName: ActiveDataProvider;

  getAccountByRiotId(name: string, tag: string, force?: boolean): Promise<ProviderAccount>;

  getAccountByPuuid(puuid: string, force?: boolean): Promise<ProviderAccount>;

  getMmrByPuuid(
    region: ValorantRegion,
    platform: ValorantPlatform,
    puuid: string,
  ): Promise<ProviderMmrSummary | null>;

  getMmrHistoryByPuuid(
    region: ValorantRegion,
    platform: ValorantPlatform,
    puuid: string,
  ): Promise<ProviderMmrHistoryEntry[]>;

  getStoredMmrHistoryByPuuid?(
    region: ValorantRegion,
    platform: ValorantPlatform,
    puuid: string,
    options?: { size?: number; page?: number },
  ): Promise<ProviderMmrHistoryEntry[]>;

  getStoredMatchIdsByPuuid?(
    region: ValorantRegion,
    puuid: string,
    options?: { mode?: string; size?: number; page?: number },
  ): Promise<string[]>;

  getMatchesByPuuid(
    region: ValorantRegion,
    platform: ValorantPlatform,
    puuid: string,
    options?: GetMatchesOptions,
  ): Promise<ProviderMatch[]>;

  getMatchById(region: ValorantRegion, matchId: string): Promise<ProviderMatch | null>;

  getRateLimitSnapshot(): RateLimitSnapshot;

  getFixtureAccounts?(): FixtureAccountHint[];
}
