import { z } from 'zod';
import type { TipInput, TipItem, TipProvider } from '@valtracker/shared';
import { ProviderError } from './MatchDataProvider.js';

const geminiTipItemSchema = z.object({
  category: z.enum([
    'first_engagements',
    'economy',
    'map',
    'agent',
    'tilt_session',
    'combat',
    'trend',
  ]),
  severity: z.enum(['warning', 'opportunity', 'strength']),
  title: z.string().min(3).max(120),
  message: z.string().min(10).max(600),
  evidence: z.object({
    metricLabel: z.string().min(2).max(80),
    metricValue: z.string().min(1).max(80),
    sampleSize: z.number().int().min(1),
    sampleUnit: z.enum(['matches', 'rounds']),
    comparisonValue: z.string().max(80).optional(),
  }),
});

const geminiResponsePayloadSchema = z.object({
  tips: z.array(geminiTipItemSchema).max(6),
});

export interface GeminiFetchResponse {
  status: number;
  text(): Promise<string>;
}

export interface GeminiTipProviderOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<GeminiFetchResponse>;
}

/**
 * Strips all identifiers and returns a strictly anonymized, aggregated statistics payload
 * safe to send to an external LLM API. Contains ZERO Riot IDs, names, tags, PUUIDs, or Match IDs.
 */
export function buildAnonymizedGeminiPayload(input: TipInput): Record<string, unknown> {
  return {
    overall: {
      matchesPlayed: input.summary.matchesPlayed,
      wins: input.summary.wins,
      losses: input.summary.losses,
      winratePct: input.summary.winratePct,
      roundsPlayed: input.summary.roundsPlayed,
      kd: input.summary.kd,
      kda: input.summary.kda,
      acs: input.summary.acs,
      adr: input.summary.adr,
      headshotPct: input.summary.headshotPct,
      kastPct: input.summary.kastPct,
    },
    trends: {
      windowSize: input.trends.windowSize,
      minSampleMatches: input.trends.minSampleMatches,
      hasEnoughData: input.trends.hasEnoughData,
      recentCount: input.trends.recentCount,
      previousCount: input.trends.previousCount,
      recent: input.trends.recent
        ? {
            winratePct: input.trends.recent.winratePct,
            kd: input.trends.recent.kd,
            acs: input.trends.recent.acs,
            adr: input.trends.recent.adr,
            headshotPct: input.trends.recent.headshotPct,
            kastPct: input.trends.recent.kastPct,
          }
        : null,
      previous: input.trends.previous
        ? {
            winratePct: input.trends.previous.winratePct,
            kd: input.trends.previous.kd,
            acs: input.trends.previous.acs,
            adr: input.trends.previous.adr,
            headshotPct: input.trends.previous.headshotPct,
            kastPct: input.trends.previous.kastPct,
          }
        : null,
      deltas: input.trends.deltas,
    },
    agents: input.strengthsWeaknesses.agents.map((a) => ({
      agent: a.label,
      matchesPlayed: a.matchesPlayed,
      wins: a.wins,
      losses: a.losses,
      winratePct: a.sampleSufficient ? a.winratePct : null,
      kd: a.sampleSufficient ? a.kd : null,
      acs: a.sampleSufficient ? a.acs : null,
      sampleSufficient: a.sampleSufficient,
      classification: a.classification,
    })),
    maps: input.strengthsWeaknesses.maps.map((m) => ({
      map: m.label,
      matchesPlayed: m.matchesPlayed,
      wins: m.wins,
      losses: m.losses,
      winratePct: m.sampleSufficient ? m.winratePct : null,
      kd: m.sampleSufficient ? m.kd : null,
      acs: m.sampleSufficient ? m.acs : null,
      sampleSufficient: m.sampleSufficient,
      classification: m.classification,
    })),
    mapFirstEngagements: input.mapFirstEngagements.map((m) => ({
      map: m.mapName,
      matchesPlayed: m.matchesPlayed,
      roundsPlayed: m.roundsPlayed,
      firstBloods: m.firstBloods,
      firstDeaths: m.firstDeaths,
      fbRatePct: m.fbRatePct,
      fdRatePct: m.fdRatePct,
    })),
    rounds: {
      totalRoundsAnalyzed: input.rounds.totalRoundsAnalyzed,
      minSampleRounds: input.rounds.minSampleRounds,
      economyThresholds: input.rounds.economyThresholds,
      firstEngagements: input.rounds.firstEngagements,
      clutches: input.rounds.clutches,
      economy: input.rounds.economy.map((e) => ({
        category: e.category,
        rounds: e.rounds,
        wins: e.wins,
        winratePct: e.sampleSufficient ? e.winratePct : null,
        sampleSufficient: e.sampleSufficient,
      })),
    },
    tiltCorrelations: {
      sessionGapMinutes: input.tilt.sessionGapMinutes,
      minSampleMatches: input.tilt.minSampleMatches,
      totalSessions: input.tilt.totalSessions,
      afterLossStreak: input.tilt.afterLossStreak.map((b) => ({
        label: b.label,
        matchesPlayed: b.matchesPlayed,
        winratePct: b.sampleSufficient ? b.winratePct : null,
        acs: b.sampleSufficient ? b.acs : null,
        sampleSufficient: b.sampleSufficient,
      })),
      bySessionPosition: input.tilt.bySessionPosition.map((b) => ({
        label: b.label,
        matchesPlayed: b.matchesPlayed,
        winratePct: b.sampleSufficient ? b.winratePct : null,
        acs: b.sampleSufficient ? b.acs : null,
        sampleSufficient: b.sampleSufficient,
      })),
      byTimeOfDay: input.tilt.byTimeOfDay.map((b) => ({
        label: b.label,
        matchesPlayed: b.matchesPlayed,
        winratePct: b.sampleSufficient ? b.winratePct : null,
        acs: b.sampleSufficient ? b.acs : null,
        sampleSufficient: b.sampleSufficient,
      })),
    },
  };
}

const SYSTEM_INSTRUCTION = `You are a strictly data-grounded Valorant coach.
You will receive a JSON object containing ONLY aggregated player statistics.
Rules you MUST follow without exception:
1. Base EVERY tip strictly on exact numbers present in the input JSON. NEVER invent, estimate, or hallucinate any stat, map, agent, or sample size.
2. Every tip's "message" MUST explicitly cite the exact numbers AND sample size (e.g., "across 12 matches" or "across 64 rounds") from the JSON.
3. NEVER draw conclusions from any entry where "sampleSufficient" is false or where rounds/matches are below the minimum sample threshold.
4. If overall matchesPlayed is below minSampleMatches, return {"tips": []}.
5. For tilt/session/time-of-day data, ALWAYS describe patterns as observed correlations — NEVER assert causation.
6. Return 3 to 5 concise, actionable coaching tips in clear English, sorted by highest impact first (warnings/opportunities before strengths).`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    tips: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          category: {
            type: 'STRING',
            enum: [
              'first_engagements',
              'economy',
              'map',
              'agent',
              'tilt_session',
              'combat',
              'trend',
            ],
          },
          severity: {
            type: 'STRING',
            enum: ['warning', 'opportunity', 'strength'],
          },
          title: { type: 'STRING' },
          message: { type: 'STRING' },
          evidence: {
            type: 'OBJECT',
            properties: {
              metricLabel: { type: 'STRING' },
              metricValue: { type: 'STRING' },
              sampleSize: { type: 'INTEGER' },
              sampleUnit: { type: 'STRING', enum: ['matches', 'rounds'] },
              comparisonValue: { type: 'STRING' },
            },
            required: ['metricLabel', 'metricValue', 'sampleSize', 'sampleUnit'],
          },
        },
        required: ['category', 'severity', 'title', 'message', 'evidence'],
      },
    },
  },
  required: ['tips'],
};

/**
 * Second implementation of TipProvider backed by Google's Gemini Developer API (Free Tier).
 * Uses structured JSON output and sends strictly anonymized aggregate statistics only.
 */
export class GeminiTipProvider implements TipProvider {
  public readonly providerId = 'gemini' as const;
  public readonly displayName = 'Gemini AI Coach';

  private readonly apiKey: string;
  public readonly model: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: (url: string, init?: RequestInit) => Promise<GeminiFetchResponse>;

  constructor(options: GeminiTipProviderOptions) {
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim() || 'gemini-3.5-flash-lite';
    this.baseUrl = (options.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(
      /\/$/,
      '',
    );
    this.fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  }

  public isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  public async generateTips(input: TipInput): Promise<TipItem[]> {
    if (!this.apiKey) {
      throw new ProviderError(
        'AUTH_MISSING',
        'GEMINI_API_KEY is not configured in .env. Rule-based tips remain fully available.',
        400,
      );
    }

    const minSample = input.strengthsWeaknesses.minSampleMatches;
    if (input.summary.matchesPlayed < minSample) {
      return [];
    }

    const anonymizedPayload = buildAnonymizedGeminiPayload(input);
    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;

    const requestBody = {
      systemInstruction: {
        parts: [{ text: SYSTEM_INSTRUCTION }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Analyze these aggregated Valorant statistics and generate grounded coaching tips:\n${JSON.stringify(anonymizedPayload)}`,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
      },
    };

    let response: GeminiFetchResponse;
    try {
      response = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify(requestBody),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown network error';
      throw new ProviderError('NETWORK_ERROR', `Failed to reach Gemini API: ${msg}`, 503);
    }

    const rawText = await response.text();
    if (response.status === 429) {
      throw new ProviderError(
        'RATE_LIMITED',
        'Gemini Free Tier rate limit reached. Please try again in a minute.',
        429,
        60,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new ProviderError(
        'AUTH_INVALID',
        'Gemini API key was rejected. Please verify GEMINI_API_KEY in .env.',
        403,
      );
    }
    if (response.status === 404) {
      throw new ProviderError(
        'BAD_REQUEST',
        `Gemini model "${this.model}" was not found. Update GEMINI_MODEL in .env to a currently supported Free Tier model (e.g. gemini-3.5-flash-lite or gemini-3.8-flash).`,
        400,
      );
    }
    if (response.status < 200 || response.status >= 300) {
      throw new ProviderError(
        'UPSTREAM_ERROR',
        `Gemini API returned HTTP ${response.status}.`,
        502,
      );
    }

    let jsonEnvelope: unknown;
    try {
      jsonEnvelope = JSON.parse(rawText);
    } catch {
      throw new ProviderError('UPSTREAM_ERROR', 'Invalid JSON envelope from Gemini API.', 502);
    }

    const textPart = (
      jsonEnvelope as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      }
    )?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!textPart) {
      throw new ProviderError('UPSTREAM_ERROR', 'Gemini API returned an empty response.', 502);
    }

    let parsedInner: unknown;
    try {
      parsedInner = JSON.parse(textPart);
    } catch {
      throw new ProviderError('UPSTREAM_ERROR', 'Gemini response was not valid JSON.', 502);
    }

    const validated = geminiResponsePayloadSchema.safeParse(parsedInner);
    if (!validated.success) {
      throw new ProviderError(
        'UPSTREAM_ERROR',
        'Gemini response did not match the expected tip schema.',
        502,
      );
    }

    return validated.data.tips.map((tip, idx) => ({
      id: `gemini_${idx + 1}_${tip.category}`,
      ruleId: `gemini:${this.model}`,
      category: tip.category,
      severity: tip.severity,
      title: tip.title,
      message: tip.message,
      evidence: tip.evidence,
      provider: 'gemini',
    }));
  }
}
