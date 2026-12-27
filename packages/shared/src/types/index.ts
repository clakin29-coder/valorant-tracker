export const VALORANT_REGIONS = ['eu', 'na', 'ap', 'kr', 'br', 'latam'] as const;
export type ValorantRegion = (typeof VALORANT_REGIONS)[number];

export const VALORANT_PLATFORMS = ['pc', 'console'] as const;
export type ValorantPlatform = (typeof VALORANT_PLATFORMS)[number];

export type DataProviderMode = 'auto' | 'henrik' | 'fixture';
export type ActiveDataProvider = 'henrik' | 'fixture';

export interface ParsedRiotId {
  name: string;
  tag: string;
}

export function parseRiotId(input: string): ParsedRiotId | null {
  const trimmed = input.trim();
  const hashIndex = trimmed.lastIndexOf('#');
  if (hashIndex <= 0 || hashIndex === trimmed.length - 1) {
    return null;
  }
  const name = trimmed.slice(0, hashIndex).trim();
  const tag = trimmed.slice(hashIndex + 1).trim();
  if (name.length < 1 || name.length > 32 || tag.length < 1 || tag.length > 10) {
    return null;
  }
  if (tag.includes('#')) {
    return null;
  }
  return { name, tag };
}

export interface TrackedPlayer {
  puuid: string;
  riotName: string;
  riotTag: string;
  isSelf: boolean;
  region: ValorantRegion;
  platform: ValorantPlatform;
  accountLevel: number | null;
  cardId: string | null;
  titleId: string | null;
  currentTierId: number | null;
  currentTierName: string | null;
  currentRr: number | null;
  currentElo: number | null;
  peakTierId: number | null;
  peakTierName: string | null;
  peakSeasonShort: string | null;
  consentConfirmedAt: string;
  createdAt: string;
  lastSyncedAt: string | null;
  matchCount: number;
  backfillOffset: number;
}

export interface AddPlayerRequest {
  riotId: string;
  isSelf: boolean;
  consentConfirmed: boolean;
  region?: ValorantRegion;
  platform?: ValorantPlatform;
}

export interface AppSettings {
  autoSyncIntervalMinutes: number;
  defaultRegion: ValorantRegion;
  defaultPlatform: ValorantPlatform;
  ecoMaxCredits: number;
  fullBuyMinCredits: number;
  sessionGapMinutes: number;
  minSampleMatches: number;
  minSampleRounds: number;
}

export interface UpdateSettingsRequest {
  autoSyncIntervalMinutes?: number;
  defaultRegion?: ValorantRegion;
  defaultPlatform?: ValorantPlatform;
  ecoMaxCredits?: number;
  fullBuyMinCredits?: number;
  sessionGapMinutes?: number;
  minSampleMatches?: number;
  minSampleRounds?: number;
}

export interface RateLimitSnapshot {
  limit: number | null;
  remaining: number | null;
  resetAt: string | null;
  retryAfterSeconds: number | null;
  queueLength: number;
  isPaused: boolean;
  lastCacheStatus: string | null;
  totalRequestsMade: number;
}

export interface SyncRunRecord {
  id: number;
  triggerType: 'manual' | 'auto' | 'backfill' | 'player_add';
  targetPuuid: string | null;
  targetLabel: string | null;
  status: 'running' | 'success' | 'partial' | 'error';
  matchesAdded: number;
  matchesSkipped: number;
  mmrEntriesAdded: number;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface FixtureAccountHint {
  riotId: string;
  region: ValorantRegion;
  platform: ValorantPlatform;
  description: string;
}

export interface SystemStatusResponse {
  activeProvider: ActiveDataProvider;
  configuredProvider: DataProviderMode;
  hasHenrikApiKey: boolean;
  hasGeminiApiKey: boolean;
  geminiModel: string;
  autoSyncEnabled: boolean;
  autoSyncIntervalMinutes: number;
  nextAutoSyncAt: string | null;
  isSyncing: boolean;
  rateLimit: RateLimitSnapshot;
  totalMatchesStored: number;
  totalTrackedPlayers: number;
  fixtureAccounts: FixtureAccountHint[];
}

export interface StoredMatchParticipant {
  puuid: string;
  riotName: string;
  riotTag: string;
  isSelf: boolean;
  agentName: string;
  teamId: string;
  kills: number;
  deaths: number;
  assists: number;
  won: boolean;
}

export interface StoredMatchSummary {
  matchId: string;
  mapName: string;
  queueId: string;
  queueName: string;
  seasonShort: string;
  startedAt: string;
  roundsPlayed: number;
  redRoundsWon: number;
  blueRoundsWon: number;
  winningTeam: string | null;
  trackedParticipants: StoredMatchParticipant[];
}

export interface SyncResultSummary {
  runId: number;
  status: 'success' | 'partial' | 'error';
  matchesAdded: number;
  matchesSkipped: number;
  mmrEntriesAdded: number;
  playersSynced: number;
  errors: Array<{
    puuid: string | null;
    riotId: string | null;
    code: string;
    message: string;
    retryAfterSeconds?: number;
  }>;
}

export interface ApiErrorResponse {
  code: string;
  message: string;
  retryAfterSeconds?: number;
}

// === Canonical MatchDataProvider DTOs (provider-agnostic for future Riot API swap) ===

export interface ProviderAccount {
  puuid: string;
  name: string;
  tag: string;
  region: ValorantRegion;
  accountLevel: number;
  cardId: string;
  titleId: string;
  platforms: string[];
  updatedAt: string;
}

export interface ProviderMmrSummary {
  currentTierId: number;
  currentTierName: string;
  currentRr: number;
  currentElo: number;
  lastChange: number;
  peakTierId: number | null;
  peakTierName: string | null;
  peakSeasonShort: string | null;
}

export interface ProviderMmrHistoryEntry {
  matchId: string;
  tierId: number;
  tierName: string;
  rr: number;
  lastChange: number;
  elo: number;
  refundedRr: number;
  wasDerankProtected: boolean;
  seasonId: string;
  seasonShort: string;
  mapId: string;
  mapName: string;
  recordedAt: string;
}

export interface ProviderMatchTeam {
  teamId: string;
  roundsWon: number;
  roundsLost: number;
  won: boolean;
}

export interface ProviderMatchPlayer {
  puuid: string;
  name: string;
  tag: string;
  teamId: string;
  partyId: string;
  agentId: string;
  agentName: string;
  tierId: number;
  tierName: string;
  score: number;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  bodyshots: number;
  legshots: number;
  damageDealt: number;
  damageReceived: number;
  spentOverall: number;
  spentAverage: number;
  loadoutOverall: number;
  loadoutAverage: number;
  afkRounds: number;
}

export interface ProviderMatchRoundPlayerStats {
  puuid: string;
  teamId: string;
  score: number;
  kills: number;
  headshots: number;
  bodyshots: number;
  legshots: number;
  damageDealt: number;
  loadoutValue: number;
  creditsRemaining: number;
  weaponId: string | null;
  weaponName: string | null;
  armorId: string | null;
  armorName: string | null;
  wasAfk: boolean;
  stayedInSpawn: boolean;
  receivedPenalty: boolean;
}

export interface ProviderMatchRound {
  roundIndex: number;
  result: string;
  ceremony: string;
  winningTeam: string;
  winningTeamRole: string | null;
  firstBloodPuuid: string | null;
  plantTimeMs: number | null;
  plantSite: string | null;
  plantX: number | null;
  plantY: number | null;
  defuseTimeMs: number | null;
  playerStats: ProviderMatchRoundPlayerStats[];
}

export interface ProviderMatchKill {
  roundIndex: number;
  timeInRoundMs: number;
  timeInMatchMs: number;
  killerPuuid: string;
  killerTeam: string;
  victimPuuid: string;
  victimTeam: string;
  assistantPuuids: string[];
  weaponId: string | null;
  weaponName: string | null;
  victimX: number;
  victimY: number;
  killerX: number | null;
  killerY: number | null;
  killerViewRadians: number | null;
}

export interface ProviderMatch {
  matchId: string;
  mapId: string;
  mapName: string;
  queueId: string;
  queueName: string;
  modeType: string | null;
  seasonId: string;
  seasonShort: string;
  region: string | null;
  cluster: string | null;
  platform: string;
  startedAt: string;
  gameLengthMs: number;
  isCompleted: boolean;
  teams: ProviderMatchTeam[];
  players: ProviderMatchPlayer[];
  rounds: ProviderMatchRound[];
  kills: ProviderMatchKill[];
}
