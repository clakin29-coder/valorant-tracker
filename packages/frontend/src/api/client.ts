import type {
  AddPlayerRequest,
  ApiErrorResponse,
  AppSettings,
  FriendsComparisonResponse,
  GenerateAiTipsResponse,
  HeatmapKillPositionMode,
  HeatmapSideFilter,
  MatchDetailResponse,
  PlayerAnalysisResponse,
  PlayerDashboardResponse,
  PlayerDeathmatchesResponse,
  PlayerHeatmapResponse,
  PlayerTipsResponse,
  ResolveDeathmatchRanksResponse,
  StoredMatchSummary,
  SyncResultSummary,
  SyncRunRecord,
  SystemStatusResponse,
  TimeframeFilter,
  TrackedPlayer,
  UpdateSettingsRequest,
  ValorantAssetsCatalog,
  ValorantPlatform,
  ValorantRegion,
} from '@valtracker/shared';

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly retryAfterSeconds?: number;

  constructor(status: number, payload: ApiErrorResponse) {
    super(payload.message);
    this.name = 'ApiClientError';
    this.code = payload.code;
    this.status = status;
    this.retryAfterSeconds = payload.retryAfterSeconds;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let payload: ApiErrorResponse = {
      code: 'HTTP_ERROR',
      message: `Request failed (status ${response.status}).`,
    };
    try {
      const parsed = (await response.json()) as Partial<ApiErrorResponse>;
      if (parsed.message) {
        payload = {
          code: parsed.code ?? 'HTTP_ERROR',
          message: parsed.message,
          retryAfterSeconds: parsed.retryAfterSeconds,
        };
      }
    } catch {
      // Fallback payload
    }
    throw new ApiClientError(response.status, payload);
  }

  return (await response.json()) as T;
}

export interface AddPlayerResponse {
  player: TrackedPlayer;
  sync: SyncResultSummary;
}

export interface RemovePlayerResponse {
  removed: boolean;
  deletedExclusiveMatches: number;
  anonymizedSharedMatches: number;
}

export const api = {
  getAssets: () => request<ValorantAssetsCatalog>('/api/assets'),
  getStatus: () => request<SystemStatusResponse>('/api/status'),
  getPlayers: () => request<TrackedPlayer[]>('/api/players'),
  addPlayer: (body: AddPlayerRequest) =>
    request<AddPlayerResponse>('/api/players', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updatePlayer: (
    puuid: string,
    patch: { isSelf?: boolean; region?: ValorantRegion; platform?: ValorantPlatform },
  ) =>
    request<TrackedPlayer>(`/api/players/${encodeURIComponent(puuid)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  removePlayer: (puuid: string) =>
    request<RemovePlayerResponse>(`/api/players/${encodeURIComponent(puuid)}`, {
      method: 'DELETE',
    }),
  syncAll: () =>
    request<SyncResultSummary>('/api/sync', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  syncPlayer: (puuid: string) =>
    request<SyncResultSummary>('/api/sync', {
      method: 'POST',
      body: JSON.stringify({ puuid }),
    }),
  backfillPlayer: (puuid: string) =>
    request<SyncResultSummary>(`/api/sync/${encodeURIComponent(puuid)}/backfill`, {
      method: 'POST',
    }),
  getSyncRuns: (limit = 20) => request<SyncRunRecord[]>(`/api/sync/runs?limit=${limit}`),
  getStoredMatches: (puuid?: string, limit = 50) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (puuid) {
      params.set('puuid', puuid);
    }
    return request<StoredMatchSummary[]>(`/api/matches?${params.toString()}`);
  },
  getPlayerDashboard: (
    puuid: string,
    filters: { timeframe?: TimeframeFilter; act?: string; mode?: string } = {},
  ) => {
    const params = new URLSearchParams();
    if (filters.timeframe) params.set('timeframe', filters.timeframe);
    if (filters.act) params.set('act', filters.act);
    if (filters.mode) params.set('mode', filters.mode);
    const qs = params.toString();
    return request<PlayerDashboardResponse>(
      `/api/players/${encodeURIComponent(puuid)}/dashboard${qs ? `?${qs}` : ''}`,
    );
  },
  getPlayerDeathmatches: (puuid: string) =>
    request<PlayerDeathmatchesResponse>(
      `/api/players/${encodeURIComponent(puuid)}/deathmatches`,
    ),
  resolveDeathmatchRanks: (puuid: string, matchId: string, force = false) =>
    request<ResolveDeathmatchRanksResponse>(
      `/api/players/${encodeURIComponent(puuid)}/deathmatches/${encodeURIComponent(matchId)}/resolve-ranks`,
      {
        method: 'POST',
        body: JSON.stringify({ force }),
      },
    ),
  getMatchDetail: (matchId: string) =>
    request<MatchDetailResponse>(`/api/matches/${encodeURIComponent(matchId)}`),
  getPlayerAnalysis: (
    puuid: string,
    filters: {
      timeframe?: TimeframeFilter;
      act?: string;
      mode?: string;
      trendWindow?: number;
    } = {},
  ) => {
    const params = new URLSearchParams();
    if (filters.timeframe) params.set('timeframe', filters.timeframe);
    if (filters.act) params.set('act', filters.act);
    if (filters.mode) params.set('mode', filters.mode);
    if (filters.trendWindow) params.set('trendWindow', String(filters.trendWindow));
    const qs = params.toString();
    return request<PlayerAnalysisResponse>(
      `/api/players/${encodeURIComponent(puuid)}/analysis${qs ? `?${qs}` : ''}`,
    );
  },
  getFriendsComparison: (
    filters: { timeframe?: TimeframeFilter; act?: string; mode?: string } = {},
  ) => {
    const params = new URLSearchParams();
    if (filters.timeframe) params.set('timeframe', filters.timeframe);
    if (filters.act) params.set('act', filters.act);
    if (filters.mode) params.set('mode', filters.mode);
    const qs = params.toString();
    return request<FriendsComparisonResponse>(`/api/friends/comparison${qs ? `?${qs}` : ''}`);
  },
  getPlayerHeatmap: (
    puuid: string,
    filters: {
      map?: string;
      agent?: string;
      side?: HeatmapSideFilter;
      timeframe?: TimeframeFilter;
      killPosition?: HeatmapKillPositionMode;
    } = {},
  ) => {
    const params = new URLSearchParams();
    if (filters.map) params.set('map', filters.map);
    if (filters.agent) params.set('agent', filters.agent);
    if (filters.side) params.set('side', filters.side);
    if (filters.timeframe) params.set('timeframe', filters.timeframe);
    if (filters.killPosition) params.set('killPosition', filters.killPosition);
    const qs = params.toString();
    return request<PlayerHeatmapResponse>(
      `/api/players/${encodeURIComponent(puuid)}/heatmap${qs ? `?${qs}` : ''}`,
    );
  },
  getPlayerTips: (
    puuid: string,
    filters: { timeframe?: TimeframeFilter; act?: string; mode?: string } = {},
  ) => {
    const params = new URLSearchParams();
    if (filters.timeframe) params.set('timeframe', filters.timeframe);
    if (filters.act) params.set('act', filters.act);
    if (filters.mode) params.set('mode', filters.mode);
    const qs = params.toString();
    return request<PlayerTipsResponse>(
      `/api/players/${encodeURIComponent(puuid)}/tips${qs ? `?${qs}` : ''}`,
    );
  },
  generateAiTips: (
    puuid: string,
    body: { timeframe?: TimeframeFilter; act?: string; mode?: string; forceRefresh?: boolean } = {},
  ) =>
    request<GenerateAiTipsResponse>(`/api/players/${encodeURIComponent(puuid)}/tips/ai`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getSettings: () => request<AppSettings>('/api/settings'),
  updateSettings: (patch: UpdateSettingsRequest) =>
    request<AppSettings>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
};
