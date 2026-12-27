import type { TrackedPlayer } from './index.js';

export const TIMEFRAME_FILTERS = ['all', '90d', '30d', '7d'] as const;
export type TimeframeFilter = (typeof TIMEFRAME_FILTERS)[number];

export interface AggregatedMetrics {
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  winratePct: number | null;
  roundsPlayed: number;
  kills: number;
  deaths: number;
  assists: number;
  kd: number;
  kda: number;
  acs: number;
  adr: number;
  headshotPct: number | null;
  kastPct: number | null;
}

export interface BreakdownRow extends AggregatedMetrics {
  key: string;
  label: string;
  bestMapName?: string | null;
  bestMapWinratePct?: number | null;
}

export interface AccuracyBreakdown {
  headshots: number;
  bodyshots: number;
  legshots: number;
  headshotPct: number | null;
  bodyshotPct: number | null;
  legshotPct: number | null;
}

export interface WeaponKillStat {
  weaponId: string | null;
  weaponName: string;
  kills: number;
  pctOfKills: number;
}

export interface MmrHistoryPoint {
  matchId: string;
  recordedAt: string;
  tierId: number;
  tierName: string;
  rr: number;
  lastChange: number;
  elo: number;
  mapName: string;
  seasonShort: string;
}

export interface PlayerMatchListItem {
  matchId: string;
  mapName: string;
  queueId: string;
  queueName: string;
  seasonShort: string;
  startedAt: string;
  gameLengthMs: number;
  roundsPlayed: number;
  teamId: string;
  teamRoundsWon: number;
  enemyRoundsWon: number;
  result: 'win' | 'loss' | 'draw';
  agentName: string;
  tierId: number;
  tierName: string;
  kills: number;
  deaths: number;
  assists: number;
  kd: number;
  kda: number;
  acs: number;
  adr: number;
  damageDeltaPerRound: number;
  headshotPct: number | null;
  kastPct: number | null;
  rrChange: number | null;
}

export interface PlayerDashboardResponse {
  player: TrackedPlayer;
  filters: {
    timeframe: TimeframeFilter;
    act: string;
    mode: string;
    availableActs: string[];
    availableModes: Array<{ id: string; name: string }>;
  };
  summary: AggregatedMetrics;
  accuracy: AccuracyBreakdown;
  topWeapons: WeaponKillStat[];
  mmrHistory: MmrHistoryPoint[];
  byAgent: BreakdownRow[];
  byMap: BreakdownRow[];
  byMode: BreakdownRow[];
  recentMatches: PlayerMatchListItem[];
}

export interface MatchDetailScoreboardRow {
  puuid: string;
  riotName: string;
  riotTag: string;
  isTracked: boolean;
  isSelf: boolean;
  isAnonymized: boolean;
  teamId: string;
  partyId: string;
  agentName: string;
  tierId: number;
  tierName: string;
  score: number;
  kills: number;
  deaths: number;
  assists: number;
  kdDiff: number;
  kd: number;
  kda: number;
  acs: number;
  adr: number;
  damageDeltaPerRound: number;
  headshotPct: number | null;
  kastPct: number | null;
  firstKills: number;
  firstDeaths: number;
  loadoutAverage: number;
  spentAverage: number;
}

export interface MatchDetailRoundKill {
  timeInRoundMs: number;
  killerPuuid: string;
  killerName: string;
  killerTeam: string;
  victimPuuid: string;
  victimName: string;
  victimTeam: string;
  assistantNames: string[];
  weaponName: string | null;
}

export interface MatchDetailRound {
  roundIndex: number;
  result: string;
  ceremony: string;
  winningTeam: string;
  winningTeamRole: string | null;
  redSide: 'Attack' | 'Defense';
  blueSide: 'Attack' | 'Defense';
  firstBloodPuuid: string | null;
  firstBloodName: string | null;
  plantSite: string | null;
  plantTimeMs: number | null;
  defuseTimeMs: number | null;
  redAvgLoadout: number;
  blueAvgLoadout: number;
  kills: MatchDetailRoundKill[];
}

export interface MatchDetailResponse {
  matchId: string;
  mapId: string;
  mapName: string;
  queueId: string;
  queueName: string;
  seasonShort: string;
  startedAt: string;
  gameLengthMs: number;
  roundsPlayed: number;
  redRoundsWon: number;
  blueRoundsWon: number;
  winningTeam: string | null;
  scoreboard: MatchDetailScoreboardRow[];
  rounds: MatchDetailRound[];
}

export interface DeathmatchScoreboardRow {
  placement: number;
  puuid: string;
  riotName: string;
  riotTag: string;
  isTracked: boolean;
  isSelf: boolean;
  isAnonymized: boolean;
  agentName: string;
  tierId: number;
  tierName: string;
  score: number;
  kills: number;
  deaths: number;
  assists: number;
  kdDiff: number;
  kd: number;
}

export interface DeathmatchSummaryItem {
  matchId: string;
  mapName: string;
  startedAt: string;
  gameLengthMs: number;
  averageTierId: number | null;
  averageTierName: string | null;
  ranksResolved: boolean;
  unresolvedPlayerCount: number;
  playerPlacement: number;
  playerAgentName: string;
  playerTierId: number;
  playerTierName: string;
  playerScore: number;
  playerKills: number;
  playerDeaths: number;
  playerAssists: number;
  playerKd: number;
  scoreboard: DeathmatchScoreboardRow[];
}

export interface PlayerDeathmatchesResponse {
  player: TrackedPlayer;
  maxStored: number;
  deathmatches: DeathmatchSummaryItem[];
}

export interface ResolveDeathmatchRanksResponse {
  matchId: string;
  resolvedCount: number;
  cachedCount: number;
  failedCount: number;
  rateLimited: boolean;
  retryAfterSeconds?: number;
  deathmatch: DeathmatchSummaryItem;
}
