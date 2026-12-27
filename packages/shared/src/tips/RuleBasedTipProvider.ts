import type {
  TipInput,
  TipItem,
  TipProvider,
  TipRulesConfig,
  TipSeverity,
} from '../types/tips.js';
import { DEFAULT_TIP_RULES_CONFIG } from './rulesConfig.js';

const SEVERITY_ORDER: Record<TipSeverity, number> = {
  warning: 0,
  opportunity: 1,
  strength: 2,
};

/**
 * Deterministic, LLM-free TipProvider implementation using centralized rules.
 * Every emitted tip cites concrete numbers and the exact sample size it is based on.
 */
export class RuleBasedTipProvider implements TipProvider {
  public readonly providerId = 'rules' as const;
  public readonly displayName = 'Rule-Based Engine';
  public readonly config: TipRulesConfig;

  constructor(overrides: Partial<TipRulesConfig> = {}) {
    this.config = {
      ...DEFAULT_TIP_RULES_CONFIG,
      ...overrides,
    };
  }

  public generateTips(input: TipInput): TipItem[] {
    const tips: TipItem[] = [];
    const cfg = this.config;

    // Global guard: avoid making coaching claims when total filtered sample is too small
    if (input.summary.matchesPlayed < cfg.minMatches) {
      return [];
    }

    // 1. Map-specific high First Deaths (e.g., "many First Deaths on Ascent")
    const mapFdCandidates = input.mapFirstEngagements
      .filter(
        (m) =>
          m.matchesPlayed >= 2 &&
          m.roundsPlayed >= cfg.mapMinRoundsForFirstDeaths &&
          m.fdRatePct !== null &&
          m.fdRatePct >= cfg.mapHighFirstDeathRatePct &&
          m.firstDeaths > m.firstBloods,
      )
      .sort((a, b) => (b.fdRatePct ?? 0) - (a.fdRatePct ?? 0));

    for (const m of mapFdCandidates.slice(0, 2)) {
      const matchWord = m.matchesPlayed === 1 ? 'match' : 'matches';
      tips.push({
        id: `map_high_fd_${m.mapName.toLowerCase()}`,
        ruleId: 'map_high_first_deaths',
        category: 'first_engagements',
        severity: 'warning',
        title: `High First Death rate on ${m.mapName}`,
        message: `On ${m.mapName}, you suffered the First Death in ${m.fdRatePct}% of rounds (${m.firstDeaths} First Deaths vs. ${m.firstBloods} First Bloods across ${m.roundsPlayed} rounds in ${m.matchesPlayed} ${matchWord}). Consider playing slightly more passive early angles or using utility before taking opening peeks.`,
        evidence: {
          metricLabel: `First Death Rate (${m.mapName})`,
          metricValue: `${m.fdRatePct}% (${m.firstDeaths} FD / ${m.firstBloods} FB)`,
          sampleSize: m.roundsPlayed,
          sampleUnit: 'rounds',
          comparisonValue: `Threshold ≥ ${cfg.mapHighFirstDeathRatePct}%`,
        },
        provider: 'rules',
      });
    }

    // 2. Overall high First Death rate (fallback when no map-specific FD rule fired)
    if (
      mapFdCandidates.length === 0 &&
      input.rounds.totalRoundsAnalyzed >= cfg.minRounds &&
      input.rounds.firstEngagements.fdRatePct !== null &&
      input.rounds.firstEngagements.fdRatePct >= cfg.overallHighFirstDeathRatePct &&
      input.rounds.firstEngagements.firstDeaths > input.rounds.firstEngagements.firstBloods
    ) {
      const fe = input.rounds.firstEngagements;
      tips.push({
        id: 'overall_high_fd',
        ruleId: 'overall_high_first_deaths',
        category: 'first_engagements',
        severity: 'warning',
        title: 'Elevated opening First Death rate',
        message: `You died first in ${fe.fdRatePct}% of rounds (${fe.firstDeaths} First Deaths vs. ${fe.firstBloods} First Bloods across ${input.rounds.totalRoundsAnalyzed} rounds). Waiting for teammate trade setup or utility before dry-peeking can reduce early round disadvantages.`,
        evidence: {
          metricLabel: 'Overall First Death Rate',
          metricValue: `${fe.fdRatePct}% (${fe.firstDeaths} FD)`,
          sampleSize: input.rounds.totalRoundsAnalyzed,
          sampleUnit: 'rounds',
          comparisonValue: `Threshold ≥ ${cfg.overallHighFirstDeathRatePct}%`,
        },
        provider: 'rules',
      });
    }

    // 3. Low Pistol Round Winrate
    const pistol = input.rounds.economy.find((e) => e.category === 'pistol');
    if (
      pistol &&
      pistol.rounds >= cfg.minRounds &&
      pistol.winratePct !== null &&
      pistol.winratePct <= cfg.lowPistolWinratePct
    ) {
      tips.push({
        id: 'low_pistol_winrate',
        ruleId: 'low_pistol_winrate',
        category: 'economy',
        severity: 'opportunity',
        title: 'Pistol round conversion is below target',
        message: `Your team won ${pistol.winratePct}% of Pistol rounds (${pistol.wins} of ${pistol.rounds} rounds). Because pistol rounds heavily influence the following anti-eco economy, reviewing pistol buys and default utility setups can pay off quickly.`,
        evidence: {
          metricLabel: 'Pistol Round Winrate',
          metricValue: `${pistol.winratePct}% (${pistol.wins}/${pistol.rounds})`,
          sampleSize: pistol.rounds,
          sampleUnit: 'rounds',
          comparisonValue: `Threshold ≤ ${cfg.lowPistolWinratePct}%`,
        },
        provider: 'rules',
      });
    }

    // 4. Low Full-Buy Round Winrate
    const fullBuy = input.rounds.economy.find((e) => e.category === 'full_buy');
    if (
      fullBuy &&
      fullBuy.rounds >= cfg.minRounds &&
      fullBuy.winratePct !== null &&
      fullBuy.winratePct <= cfg.lowFullBuyWinratePct
    ) {
      tips.push({
        id: 'low_full_buy_winrate',
        ruleId: 'low_full_buy_winrate',
        category: 'economy',
        severity: 'warning',
        title: 'Low Full-Buy round winrate',
        message: `In Full-Buy rounds (team avg ≥ ${input.rounds.economyThresholds.fullBuyMinCredits.toLocaleString('en-US')} cr), your round winrate is ${fullBuy.winratePct}% (${fullBuy.wins} of ${fullBuy.rounds} rounds). Focus on mid-round trading and coordinated site executes/retakes during rifle rounds.`,
        evidence: {
          metricLabel: 'Full-Buy Winrate',
          metricValue: `${fullBuy.winratePct}% (${fullBuy.wins}/${fullBuy.rounds})`,
          sampleSize: fullBuy.rounds,
          sampleUnit: 'rounds',
          comparisonValue: `Threshold ≤ ${cfg.lowFullBuyWinratePct}%`,
        },
        provider: 'rules',
      });
    }

    // 5. Weakest Map below baseline
    const weakMap = input.strengthsWeaknesses.maps
      .filter(
        (m) =>
          m.sampleSufficient &&
          m.matchesPlayed >= cfg.minMatches &&
          m.classification === 'weakness' &&
          m.deltas.winratePct !== null &&
          m.deltas.winratePct <= cfg.weakMapMinWinrateDeltaPp,
      )
      .sort((a, b) => (a.deltas.winratePct ?? 0) - (b.deltas.winratePct ?? 0))[0];

    if (weakMap && weakMap.winratePct !== null) {
      tips.push({
        id: `weak_map_${weakMap.label.toLowerCase()}`,
        ruleId: 'weak_map',
        category: 'map',
        severity: 'warning',
        title: `Struggling on ${weakMap.label}`,
        message: `Your winrate on ${weakMap.label} is ${weakMap.winratePct}% (${weakMap.wins}W–${weakMap.losses}L across ${weakMap.matchesPlayed} matches, ACS ${weakMap.acs}), which is ${Math.abs(weakMap.deltas.winratePct ?? 0).toFixed(1)} pp below your overall ${input.strengthsWeaknesses.baseline.winratePct ?? 0}% baseline. Check your ${weakMap.label} death heatmap to spot repeated risky angles.`,
        evidence: {
          metricLabel: `${weakMap.label} Winrate`,
          metricValue: `${weakMap.winratePct}% (${weakMap.wins}W–${weakMap.losses}L)`,
          sampleSize: weakMap.matchesPlayed,
          sampleUnit: 'matches',
          comparisonValue: `Baseline ${input.strengthsWeaknesses.baseline.winratePct ?? '–'}%`,
        },
        provider: 'rules',
      });
    }

    // 6. Strongest Agent above baseline
    const strongAgent = input.strengthsWeaknesses.agents
      .filter(
        (a) =>
          a.sampleSufficient &&
          a.matchesPlayed >= cfg.minMatches &&
          a.classification === 'strength' &&
          a.deltas.winratePct !== null &&
          a.deltas.winratePct >= cfg.strongAgentMinWinrateDeltaPp,
      )
      .sort((a, b) => (b.deltas.winratePct ?? 0) - (a.deltas.winratePct ?? 0))[0];

    if (strongAgent && strongAgent.winratePct !== null) {
      tips.push({
        id: `strong_agent_${strongAgent.label.toLowerCase()}`,
        ruleId: 'strong_agent',
        category: 'agent',
        severity: 'strength',
        title: `Strong impact on ${strongAgent.label}`,
        message: `On ${strongAgent.label}, you hold a ${strongAgent.winratePct}% winrate (${strongAgent.wins}W–${strongAgent.losses}L across ${strongAgent.matchesPlayed} matches) with ${strongAgent.acs} ACS and ${strongAgent.kd.toFixed(2)} K/D — +${(strongAgent.deltas.winratePct ?? 0).toFixed(1)} pp above your overall baseline.`,
        evidence: {
          metricLabel: `${strongAgent.label} Winrate`,
          metricValue: `${strongAgent.winratePct}% · ${strongAgent.acs} ACS`,
          sampleSize: strongAgent.matchesPlayed,
          sampleUnit: 'matches',
          comparisonValue: `Baseline ${input.strengthsWeaknesses.baseline.winratePct ?? '–'}%`,
        },
        provider: 'rules',
      });
    }

    // 7. Low KAST% (low round involvement)
    if (
      input.summary.matchesPlayed >= cfg.minMatches &&
      input.summary.roundsPlayed >= cfg.minRounds &&
      input.summary.kastPct !== null &&
      input.summary.kastPct < cfg.lowKastPct
    ) {
      tips.push({
        id: 'low_kast',
        ruleId: 'low_kast',
        category: 'combat',
        severity: 'opportunity',
        title: 'Low KAST round participation',
        message: `Your KAST is ${input.summary.kastPct}% across ${input.summary.roundsPlayed} rounds (${input.summary.matchesPlayed} matches). Staying closer to teammates so deaths are traded or contributing assists with utility directly lifts KAST.`,
        evidence: {
          metricLabel: 'KAST %',
          metricValue: `${input.summary.kastPct}%`,
          sampleSize: input.summary.roundsPlayed,
          sampleUnit: 'rounds',
          comparisonValue: `Threshold < ${cfg.lowKastPct}%`,
        },
        provider: 'rules',
      });
    }

    // 8. Low Headshot %
    if (
      input.summary.matchesPlayed >= cfg.minMatches &&
      input.summary.headshotPct !== null &&
      input.summary.headshotPct < cfg.lowHeadshotPct
    ) {
      tips.push({
        id: 'low_headshot_pct',
        ruleId: 'low_headshot_pct',
        category: 'combat',
        severity: 'opportunity',
        title: 'Crosshair placement & headshot rate opportunity',
        message: `Your headshot rate is ${input.summary.headshotPct}% over ${input.summary.matchesPlayed} matches (${input.summary.roundsPlayed} rounds). Pre-aiming head-level references on common angles typically improves first-bullet conversion.`,
        evidence: {
          metricLabel: 'Headshot %',
          metricValue: `${input.summary.headshotPct}%`,
          sampleSize: input.summary.matchesPlayed,
          sampleUnit: 'matches',
          comparisonValue: `Threshold < ${cfg.lowHeadshotPct}%`,
        },
        provider: 'rules',
      });
    }

    // 9. Session fatigue correlation (non-causal!)
    const match1 = input.tilt.bySessionPosition.find((b) => b.key === '1');
    const lateSession = input.tilt.bySessionPosition
      .filter((b) => (b.key === '3' || b.key === '4+') && b.sampleSufficient && b.winratePct !== null)
      .sort((a, b) => (a.winratePct ?? 100) - (b.winratePct ?? 100))[0];

    if (
      match1 &&
      match1.sampleSufficient &&
      match1.winratePct !== null &&
      lateSession &&
      lateSession.winratePct !== null
    ) {
      const drop = match1.winratePct - lateSession.winratePct;
      if (drop >= cfg.sessionDropWinratePp) {
        tips.push({
          id: `session_drop_${lateSession.key}`,
          ruleId: 'session_fatigue_correlation',
          category: 'tilt_session',
          severity: 'opportunity',
          title: `Lower winrate observed in ${lateSession.label}`,
          message: `In your stored history, ${lateSession.label} shows a ${lateSession.winratePct}% winrate (${lateSession.matchesPlayed} matches) compared to ${match1.winratePct}% in Match 1 (${match1.matchesPlayed} matches, session break > ${input.tilt.sessionGapMinutes} min). This is an observed correlation — taking a short break after 2–3 games may be worth testing.`,
          evidence: {
            metricLabel: `${lateSession.label} Winrate`,
            metricValue: `${lateSession.winratePct}% vs. ${match1.winratePct}% (Match 1)`,
            sampleSize: lateSession.matchesPlayed,
            sampleUnit: 'matches',
            comparisonValue: `Drop -${drop.toFixed(1)} pp`,
          },
          provider: 'rules',
        });
      }
    }

    // 10. Loss-streak correlation (non-causal!)
    const streak0 = input.tilt.afterLossStreak.find((b) => b.key === '0');
    const streakLate = input.tilt.afterLossStreak
      .filter((b) => (b.key === '2' || b.key === '3+') && b.sampleSufficient && b.winratePct !== null)
      .sort((a, b) => (a.winratePct ?? 100) - (b.winratePct ?? 100))[0];

    if (
      streak0 &&
      streak0.sampleSufficient &&
      streak0.winratePct !== null &&
      streakLate &&
      streakLate.winratePct !== null
    ) {
      const drop = streak0.winratePct - streakLate.winratePct;
      if (drop >= cfg.lossStreakDropWinratePp) {
        tips.push({
          id: `loss_streak_${streakLate.key}`,
          ruleId: 'loss_streak_correlation',
          category: 'tilt_session',
          severity: 'opportunity',
          title: `Lower winrate observed ${streakLate.label.toLowerCase()}`,
          message: `In your data, matches played ${streakLate.label.toLowerCase()} have a ${streakLate.winratePct}% winrate (${streakLate.matchesPlayed} matches) versus ${streak0.winratePct}% after a win/neutral (${streak0.matchesPlayed} matches). Observed pattern only — pausing queue after consecutive losses could help reset focus.`,
          evidence: {
            metricLabel: `${streakLate.label} Winrate`,
            metricValue: `${streakLate.winratePct}% vs. ${streak0.winratePct}% (0L)`,
            sampleSize: streakLate.matchesPlayed,
            sampleUnit: 'matches',
            comparisonValue: `Drop -${drop.toFixed(1)} pp`,
          },
          provider: 'rules',
        });
      }
    }

    // 11. Negative ACS trend
    if (
      input.trends.hasEnoughData &&
      input.trends.recent &&
      input.trends.previous &&
      input.trends.deltas &&
      input.trends.deltas.acs <= cfg.negativeTrendAcsDelta
    ) {
      tips.push({
        id: 'negative_acs_trend',
        ruleId: 'negative_acs_trend',
        category: 'trend',
        severity: 'warning',
        title: 'Recent ACS dip compared to previous stretch',
        message: `Over your last ${input.trends.recentCount} matches, your ACS averaged ${input.trends.recent.acs} compared to ${input.trends.previous.acs} in the prior ${input.trends.previousCount} matches (${input.trends.deltas.acs.toFixed(1)} ACS). Review recent agents and opening duels to see what changed.`,
        evidence: {
          metricLabel: 'Recent vs. Previous ACS',
          metricValue: `${input.trends.recent.acs} vs. ${input.trends.previous.acs}`,
          sampleSize: input.trends.recentCount,
          sampleUnit: 'matches',
          comparisonValue: `${input.trends.deltas.acs.toFixed(1)} ACS`,
        },
        provider: 'rules',
      });
    }

    tips.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
    return tips;
  }
}
