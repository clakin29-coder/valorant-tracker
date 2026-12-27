import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  RuleBasedTipProvider,
  roundTo,
  type GenerateAiTipsResponse,
  type MapFirstEngagementStats,
  type PlayerTipsResponse,
  type TimeframeFilter,
  type TipInput,
  type TipItem,
  type TipProvider,
} from '@valtracker/shared';
import {
  buildAnonymizedGeminiPayload,
  type GeminiTipProvider,
} from '../providers/GeminiTipProvider.js';
import { ProviderError } from '../providers/MatchDataProvider.js';
import type { AnalysisService } from './AnalysisService.js';

function getTimeframeCutoffIso(timeframe: TimeframeFilter, nowMs: number): string | null {
  const dayMs = 24 * 60 * 60 * 1000;
  switch (timeframe) {
    case '7d':
      return new Date(nowMs - 7 * dayMs).toISOString();
    case '30d':
      return new Date(nowMs - 30 * dayMs).toISOString();
    case '90d':
      return new Date(nowMs - 90 * dayMs).toISOString();
    case 'all':
      return null;
  }
}

interface TipCacheRow {
  cache_key: string;
  provider: string;
  model_name: string | null;
  input_hash: string;
  tips_json: string;
  created_at: string;
}

export class TipService {
  private readonly db: DatabaseSync;
  private readonly analysisService: AnalysisService;
  private readonly geminiProvider: GeminiTipProvider | null;

  constructor(
    db: DatabaseSync,
    analysisService: AnalysisService,
    geminiProvider: GeminiTipProvider | null = null,
  ) {
    this.db = db;
    this.analysisService = analysisService;
    this.geminiProvider = geminiProvider;
  }

  public async getPlayerRuleTips(
    puuid: string,
    options: {
      timeframe?: TimeframeFilter;
      act?: string;
      mode?: string;
      nowMs?: number;
    } = {},
  ): Promise<PlayerTipsResponse | null> {
    const built = this.buildTipContext(puuid, options);
    if (!built) {
      return null;
    }

    const ruleProvider = new RuleBasedTipProvider({
      minMatches: built.analysis.settings.minSampleMatches,
      minRounds: built.analysis.settings.minSampleRounds,
    });
    const provider: TipProvider = ruleProvider;
    const tips = await provider.generateTips(built.input);

    const cacheKey = this.makeCacheKey(puuid, built.filterKey);
    const cached = this.readCache(cacheKey);
    const isConfigured = Boolean(this.geminiProvider?.isConfigured());
    const activeModel = this.geminiProvider?.model ?? '';

    let cachedTips: TipItem[] | null = null;
    let cachedAt: string | null = null;
    let isStale = false;

    if (cached) {
      try {
        cachedTips = JSON.parse(cached.tips_json) as TipItem[];
        cachedAt = cached.created_at;
        isStale = cached.input_hash !== built.inputHash || cached.model_name !== activeModel;
      } catch {
        cachedTips = null;
      }
    }

    return {
      player: built.analysis.player,
      provider: provider.providerId,
      providerDisplayName: provider.displayName,
      filters: built.analysis.filters,
      rulesConfig: ruleProvider.config,
      tips,
      ai: {
        configured: isConfigured,
        model: activeModel,
        cachedTips,
        cachedAt,
        isStale,
      },
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Generates AI tips strictly on-demand via GeminiTipProvider and caches them in SQLite.
   * Returns cached tips immediately if the anonymized stats hash matches and forceRefresh is false.
   */
  public async generateAiTipsOnDemand(
    puuid: string,
    options: {
      timeframe?: TimeframeFilter;
      act?: string;
      mode?: string;
      forceRefresh?: boolean;
      nowMs?: number;
    } = {},
  ): Promise<GenerateAiTipsResponse | null> {
    if (!this.geminiProvider || !this.geminiProvider.isConfigured()) {
      throw new ProviderError(
        'AUTH_MISSING',
        'GEMINI_API_KEY is not set in .env. Add your key to enable optional AI tips.',
        400,
      );
    }

    const built = this.buildTipContext(puuid, options);
    if (!built) {
      return null;
    }

    const cacheKey = this.makeCacheKey(puuid, built.filterKey);
    const existing = this.readCache(cacheKey);

    if (
      !options.forceRefresh &&
      existing &&
      existing.input_hash === built.inputHash &&
      existing.model_name === this.geminiProvider.model
    ) {
      try {
        const cachedTips = JSON.parse(existing.tips_json) as TipItem[];
        return {
          provider: 'gemini',
          model: this.geminiProvider.model,
          tips: cachedTips,
          generatedAt: existing.created_at,
          fromCache: true,
        };
      } catch {
        // Cache corrupted, regenerate below
      }
    }

    const provider: TipProvider = this.geminiProvider;
    const tips = await provider.generateTips(built.input);
    const now = new Date().toISOString();

    this.db
      .prepare(
        `
        INSERT INTO tip_cache (cache_key, provider, model_name, input_hash, tips_json, created_at)
        VALUES (?, 'gemini', ?, ?, ?, ?)
        ON CONFLICT(cache_key) DO UPDATE SET
          model_name = excluded.model_name,
          input_hash = excluded.input_hash,
          tips_json = excluded.tips_json,
          created_at = excluded.created_at
      `,
      )
      .run(cacheKey, this.geminiProvider.model, built.inputHash, JSON.stringify(tips), now);

    return {
      provider: 'gemini',
      model: this.geminiProvider.model,
      tips,
      generatedAt: now,
      fromCache: false,
    };
  }

  private buildTipContext(
    puuid: string,
    options: { timeframe?: TimeframeFilter; act?: string; mode?: string; nowMs?: number },
  ) {
    const analysis = this.analysisService.getPlayerAnalysis(puuid, options);
    if (!analysis) {
      return null;
    }

    const timeframe = options.timeframe ?? 'all';
    const act = (options.act ?? '').trim();
    const mode = (options.mode ?? '').trim().toLowerCase();

    const mapFirstEngagements = this.computeMapFirstEngagements(puuid, {
      timeframe,
      act,
      mode,
      nowMs: options.nowMs ?? Date.now(),
    });

    const input: TipInput = {
      summary: analysis.strengthsWeaknesses.baseline,
      trends: analysis.trends,
      strengthsWeaknesses: analysis.strengthsWeaknesses,
      rounds: analysis.rounds,
      tilt: analysis.tilt,
      mapFirstEngagements,
    };

    const anonymized = buildAnonymizedGeminiPayload(input);
    const inputHash = createHash('sha256').update(JSON.stringify(anonymized)).digest('hex');

    return {
      analysis,
      input,
      inputHash,
      filterKey: `${timeframe}:${act}:${mode}`,
    };
  }

  private makeCacheKey(puuid: string, filterKey: string): string {
    return `gemini:${puuid}:${filterKey}`;
  }

  private readCache(cacheKey: string): TipCacheRow | null {
    const row = this.db
      .prepare('SELECT * FROM tip_cache WHERE cache_key = ?')
      .get(cacheKey) as unknown as TipCacheRow | undefined;
    return row ?? null;
  }

  private computeMapFirstEngagements(
    puuid: string,
    opts: { timeframe: TimeframeFilter; act: string; mode: string; nowMs: number },
  ): MapFirstEngagementStats[] {
    const cutoffIso = getTimeframeCutoffIso(opts.timeframe, opts.nowMs);
    const actFilter = opts.act.trim();
    const modeFilter = opts.mode.trim().toLowerCase();

    const matches = this.db
      .prepare(
        `
        SELECT m.match_id, m.map_name, m.queue_id, m.season_short, m.started_at, m.rounds_played
        FROM matches m
        INNER JOIN match_players mp ON mp.match_id = m.match_id
        WHERE mp.puuid = ? AND mp.is_anonymized = 0 AND LOWER(m.queue_id) != 'deathmatch'
      `,
      )
      .all(puuid) as Array<{
      match_id: string;
      map_name: string;
      queue_id: string;
      season_short: string;
      started_at: string;
      rounds_played: number;
    }>;

    const filtered = matches.filter((m) => {
      if (cutoffIso && m.started_at < cutoffIso) return false;
      if (actFilter && m.season_short !== actFilter) return false;
      if (modeFilter && m.queue_id.toLowerCase() !== modeFilter) return false;
      return true;
    });

    if (filtered.length === 0) {
      return [];
    }

    const matchToMap = new Map<string, string>();
    const mapStats = new Map<
      string,
      { matchesPlayed: number; roundsPlayed: number; firstBloods: number; firstDeaths: number }
    >();

    for (const m of filtered) {
      matchToMap.set(m.match_id, m.map_name);
      const cur = mapStats.get(m.map_name) ?? {
        matchesPlayed: 0,
        roundsPlayed: 0,
        firstBloods: 0,
        firstDeaths: 0,
      };
      cur.matchesPlayed += 1;
      cur.roundsPlayed += m.rounds_played;
      mapStats.set(m.map_name, cur);
    }

    const matchIds = filtered.map((m) => m.match_id);
    const placeholders = matchIds.map(() => '?').join(',');

    const killRows = this.db
      .prepare(
        `
        SELECT match_id, round_index, time_in_round_ms, killer_puuid, victim_puuid
        FROM match_kills
        WHERE match_id IN (${placeholders})
        ORDER BY match_id ASC, round_index ASC, time_in_round_ms ASC
      `,
      )
      .all(...matchIds) as Array<{
      match_id: string;
      round_index: number;
      time_in_round_ms: number;
      killer_puuid: string;
      victim_puuid: string;
    }>;

    const seenRound = new Set<string>();
    for (const k of killRows) {
      const key = `${k.match_id}:${k.round_index}`;
      if (seenRound.has(key)) continue;
      seenRound.add(key);

      const mapName = matchToMap.get(k.match_id);
      if (!mapName) continue;
      const entry = mapStats.get(mapName);
      if (!entry) continue;

      if (k.killer_puuid === puuid) entry.firstBloods += 1;
      else if (k.victim_puuid === puuid) entry.firstDeaths += 1;
    }

    return Array.from(mapStats.entries())
      .map(([mapName, s]) => ({
        mapName,
        matchesPlayed: s.matchesPlayed,
        roundsPlayed: s.roundsPlayed,
        firstBloods: s.firstBloods,
        firstDeaths: s.firstDeaths,
        fbRatePct: s.roundsPlayed > 0 ? roundTo((s.firstBloods / s.roundsPlayed) * 100, 1) : null,
        fdRatePct: s.roundsPlayed > 0 ? roundTo((s.firstDeaths / s.roundsPlayed) * 100, 1) : null,
      }))
      .sort((a, b) => b.roundsPlayed - a.roundsPlayed);
  }
}
