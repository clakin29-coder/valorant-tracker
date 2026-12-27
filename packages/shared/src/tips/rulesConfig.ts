import type { TipRulesConfig } from '../types/tips.js';

/**
 * Central configuration for all rule-based coaching tips and thresholds.
 * Keeping thresholds in one place makes them transparent, auditable, and easy to unit-test.
 */
export const DEFAULT_TIP_RULES_CONFIG: Readonly<TipRulesConfig> = {
  minMatches: 5,
  minRounds: 10,
  mapMinRoundsForFirstDeaths: 20,
  mapHighFirstDeathRatePct: 16,
  overallHighFirstDeathRatePct: 15,
  lowPistolWinratePct: 40,
  lowFullBuyWinratePct: 45,
  lowKastPct: 65,
  lowHeadshotPct: 15,
  weakMapMinWinrateDeltaPp: -8,
  strongAgentMinWinrateDeltaPp: 8,
  sessionDropWinratePp: 15,
  lossStreakDropWinratePp: 15,
  negativeTrendAcsDelta: -15,
};
