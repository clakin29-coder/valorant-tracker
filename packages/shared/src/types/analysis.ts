import type { AppSettings, TrackedPlayer } from './index.js';
import type { AggregatedMetrics, TimeframeFilter } from './dashboard.js';

export interface TrendPoint {
  matchId: string;
  startedAt: string;
  mapName: string;
  result: 'win' | 'loss' | 'draw';
  acs: number;
  kd: number;
  adr: number;
  rollingAcs: number;
  rollingWinratePct: number;
}

export interface TrendAnalysis {
  windowSize: number;
  minSampleMatches: number;
  hasEnoughData: boolean;
  recentCount: number;
  previousCount: number;
  recent: AggregatedMetrics | null;
  previous: AggregatedMetrics | null;
  deltas: {
    winratePct: number | null;
    kd: number;
    acs: number;
    adr: number;
    headshotPct: number | null;
    kastPct: number | null;
  } | null;
  series: TrendPoint[];
}

export type StrengthClassification =
  | 'strength'
  | 'weakness'
  | 'neutral'
  | 'insufficient_sample';

export interface StrengthWeaknessItem {
  key: string;
  label: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  winratePct: number | null;
  kd: number;
  acs: number;
  adr: number;
  headshotPct: number | null;
  kastPct: number | null;
  sampleSufficient: boolean;
  classification: StrengthClassification;
  deltas: {
    winratePct: number | null;
    acs: number;
    kd: number;
  };
}

export interface StrengthWeaknessReport {
  minSampleMatches: number;
  baseline: AggregatedMetrics;
  agents: StrengthWeaknessItem[];
  maps: StrengthWeaknessItem[];
}

export type EconomyCategory = 'pistol' | 'eco' | 'half_buy' | 'full_buy';

export interface EconomyRoundBreakdown {
  category: EconomyCategory;
  label: string;
  thresholdDescription: string;
  rounds: number;
  wins: number;
  winratePct: number | null;
  sampleSufficient: boolean;
}

export interface ClutchSituationStats {
  enemiesAlive: 1 | 2 | 3 | 4 | 5;
  label: string;
  attempts: number;
  wins: number;
  winratePct: number | null;
}

export interface RoundAnalysisReport {
  minSampleRounds: number;
  totalRoundsAnalyzed: number;
  economyThresholds: {
    ecoMaxCredits: number;
    fullBuyMinCredits: number;
  };
  firstEngagements: {
    firstBloods: number;
    firstDeaths: number;
    fbRatePct: number | null;
    fdRatePct: number | null;
    fkFdRatio: number | null;
    fbRoundWins: number;
    fdRoundWins: number;
    roundWinrateAfterFbPct: number | null;
    roundWinrateAfterFdPct: number | null;
    fbSampleSufficient: boolean;
    fdSampleSufficient: boolean;
  };
  clutches: {
    totalAttempts: number;
    totalWins: number;
    overallWinratePct: number | null;
    bySituation: ClutchSituationStats[];
  };
  economy: EconomyRoundBreakdown[];
}

export interface TiltBucket {
  key: string;
  label: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  winratePct: number | null;
  kd: number;
  acs: number;
  adr: number;
  sampleSufficient: boolean;
}

export interface TiltCheckReport {
  sessionGapMinutes: number;
  minSampleMatches: number;
  totalMatchesAnalyzed: number;
  totalSessions: number;
  disclaimer: string;
  afterLossStreak: TiltBucket[];
  byTimeOfDay: TiltBucket[];
  bySessionPosition: TiltBucket[];
}

export interface PlayerAnalysisResponse {
  player: TrackedPlayer;
  filters: {
    timeframe: TimeframeFilter;
    act: string;
    mode: string;
    availableActs: string[];
    availableModes: Array<{ id: string; name: string }>;
  };
  settings: Pick<
    AppSettings,
    | 'ecoMaxCredits'
    | 'fullBuyMinCredits'
    | 'sessionGapMinutes'
    | 'minSampleMatches'
    | 'minSampleRounds'
  >;
  trends: TrendAnalysis;
  strengthsWeaknesses: StrengthWeaknessReport;
  rounds: RoundAnalysisReport;
  tilt: TiltCheckReport;
}

export interface FriendComparisonPlayerRow {
  puuid: string;
  riotName: string;
  riotTag: string;
  isSelf: boolean;
  currentTierName: string | null;
  currentRr: number | null;
  metrics: AggregatedMetrics;
}

export interface SquadGroupStat {
  key: string;
  groupSize: number;
  groupTypeLabel: 'Duo' | 'Trio' | '4-Stack' | '5-Stack';
  memberPuuids: string[];
  memberNames: string[];
  matchesPlayed: number;
  wins: number;
  losses: number;
  winratePct: number | null;
  sampleSufficient: boolean;
}

export interface AgentComboStat {
  key: string;
  groupSize: number;
  comboLabel: string;
  agents: string[];
  memberNames: string[];
  matchesPlayed: number;
  wins: number;
  losses: number;
  winratePct: number | null;
  sampleSufficient: boolean;
}

export interface FriendsComparisonResponse {
  filters: {
    timeframe: TimeframeFilter;
    act: string;
    mode: string;
    availableActs: string[];
    availableModes: Array<{ id: string; name: string }>;
  };
  minSampleMatches: number;
  players: FriendComparisonPlayerRow[];
  groups: SquadGroupStat[];
  agentCombos: AgentComboStat[];
}
