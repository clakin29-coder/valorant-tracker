import type { TrackedPlayer } from './index.js';
import type { AggregatedMetrics, TimeframeFilter } from './dashboard.js';
import type {
  RoundAnalysisReport,
  StrengthWeaknessReport,
  TiltCheckReport,
  TrendAnalysis,
} from './analysis.js';

export type TipProviderId = 'rules' | 'gemini';
export type TipSeverity = 'warning' | 'opportunity' | 'strength';
export type TipCategory =
  | 'first_engagements'
  | 'economy'
  | 'map'
  | 'agent'
  | 'tilt_session'
  | 'combat'
  | 'trend';

export interface TipEvidence {
  metricLabel: string;
  metricValue: string;
  sampleSize: number;
  sampleUnit: 'matches' | 'rounds';
  comparisonValue?: string;
}

export interface TipItem {
  id: string;
  ruleId: string;
  category: TipCategory;
  severity: TipSeverity;
  title: string;
  message: string;
  evidence: TipEvidence;
  provider: TipProviderId;
}

export interface MapFirstEngagementStats {
  mapName: string;
  matchesPlayed: number;
  roundsPlayed: number;
  firstBloods: number;
  firstDeaths: number;
  fbRatePct: number | null;
  fdRatePct: number | null;
}

/**
 * Strictly anonymized, aggregated input passed to any TipProvider implementation
 * (both rule-based and future optional LLM providers). Contains NO Riot IDs, names, or PUUIDs.
 */
export interface TipInput {
  summary: AggregatedMetrics;
  trends: TrendAnalysis;
  strengthsWeaknesses: StrengthWeaknessReport;
  rounds: RoundAnalysisReport;
  tilt: TiltCheckReport;
  mapFirstEngagements: MapFirstEngagementStats[];
}

export interface TipRulesConfig {
  minMatches: number;
  minRounds: number;
  mapMinRoundsForFirstDeaths: number;
  mapHighFirstDeathRatePct: number;
  overallHighFirstDeathRatePct: number;
  lowPistolWinratePct: number;
  lowFullBuyWinratePct: number;
  lowKastPct: number;
  lowHeadshotPct: number;
  weakMapMinWinrateDeltaPp: number;
  strongAgentMinWinrateDeltaPp: number;
  sessionDropWinratePp: number;
  lossStreakDropWinratePp: number;
  negativeTrendAcsDelta: number;
}

export interface TipProvider {
  readonly providerId: TipProviderId;
  readonly displayName: string;
  generateTips(input: TipInput): Promise<TipItem[]> | TipItem[];
}

export interface AiTipsStatus {
  configured: boolean;
  model: string;
  cachedTips: TipItem[] | null;
  cachedAt: string | null;
  isStale: boolean;
}

export interface PlayerTipsResponse {
  player: TrackedPlayer;
  provider: TipProviderId;
  providerDisplayName: string;
  filters: {
    timeframe: TimeframeFilter;
    act: string;
    mode: string;
    availableActs: string[];
    availableModes: Array<{ id: string; name: string }>;
  };
  rulesConfig: TipRulesConfig;
  tips: TipItem[];
  ai: AiTipsStatus;
  generatedAt: string;
}

export interface GenerateAiTipsResponse {
  provider: 'gemini';
  model: string;
  tips: TipItem[];
  generatedAt: string;
  fromCache: boolean;
}
