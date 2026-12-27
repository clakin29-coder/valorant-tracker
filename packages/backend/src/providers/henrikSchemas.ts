import { z } from 'zod';
import {
  VALORANT_REGIONS,
  type ProviderAccount,
  type ProviderMatch,
  type ProviderMatchKill,
  type ProviderMatchPlayer,
  type ProviderMatchRound,
  type ProviderMatchTeam,
  type ProviderMmrHistoryEntry,
  type ProviderMmrSummary,
  type ValorantRegion,
} from '@valtracker/shared';

// === Exakte OpenAPI v4.6.0 Schemas der HenrikDev API ===

const idNameSchema = z.object({
  id: z.string(),
  name: z.string(),
});

const tierIdNameSchema = z.object({
  id: z.number(),
  name: z.string(),
});

const seasonIdShortSchema = z.object({
  id: z.string(),
  short: z.string(),
});

const roundLocationSchema = z.object({
  x: z.number(),
  y: z.number(),
});

const roundPlayerSchema = z.object({
  puuid: z.string(),
  name: z.string(),
  tag: z.string(),
  team: z.string(),
});

const roundPlayerLocationSchema = z.object({
  player: roundPlayerSchema,
  view_radians: z.number(),
  location: roundLocationSchema,
});

const weaponSchema = z.object({
  id: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
});

const armorSchema = z.object({
  id: z.string(),
  name: z.string().nullable().optional(),
});

export const henrikErrorSchema = z.object({
  status: z.number().optional(),
  errors: z
    .array(
      z.object({
        code: z.number(),
        message: z.string(),
        status: z.number(),
        details: z.unknown().optional(),
      }),
    )
    .optional(),
});

// GET /valorant/v2/account/{name}/{tag} & /valorant/v2/by-puuid/account/{puuid}
export const henrikAccountV2ResponseSchema = z.object({
  status: z.number(),
  data: z.object({
    puuid: z.string(),
    region: z.string(),
    account_level: z.number(),
    name: z.string(),
    tag: z.string(),
    card: z.string(),
    title: z.string(),
    platforms: z.array(z.string()),
    updated_at: z.string(),
  }),
});

// GET /valorant/v3/by-puuid/mmr/{affinity}/{platform}/{puuid}
export const henrikMmrV3ResponseSchema = z.object({
  status: z.number(),
  data: z.object({
    account: z.object({
      puuid: z.string(),
      name: z.string(),
      tag: z.string(),
    }),
    peak: z
      .object({
        season: seasonIdShortSchema,
        ranking_schema: z.string().nullable().optional(),
        tier: tierIdNameSchema,
        rr: z.number().nullable().optional(),
      })
      .nullable()
      .optional(),
    current: z.object({
      tier: tierIdNameSchema,
      rr: z.number().nullable().optional(),
      last_change: z.number().nullable().optional(),
      elo: z.number().nullable().optional(),
      games_needed_for_rating: z.number().nullable().optional(),
      rank_protection_shields: z.number().nullable().optional(),
      games_needed_for_leaderboard: z.number().nullable().optional(),
    }),
  }),
});

const henrikMmrHistoryEntrySchema = z.object({
  match_id: z.string(),
  tier: tierIdNameSchema,
  map: idNameSchema,
  season: seasonIdShortSchema,
  rr: z.number(),
  last_change: z.number(),
  elo: z.number(),
  refunded_rr: z.number(),
  was_derank_protected: z.boolean(),
  date: z.string(),
});

// GET /valorant/v2/by-puuid/mmr-history/{affinity}/{platform}/{puuid}
export const henrikMmrHistoryV2ResponseSchema = z.object({
  status: z.number(),
  data: z.object({
    account: z.object({
      puuid: z.string(),
      name: z.string(),
      tag: z.string(),
    }),
    history: z.array(henrikMmrHistoryEntrySchema),
  }),
});

// GET /valorant/v2/by-puuid/stored-mmr-history/{affinity}/{platform}/{puuid}
export const henrikStoredMmrHistoryV2ResponseSchema = z.object({
  status: z.number(),
  data: z.array(henrikMmrHistoryEntrySchema),
});

// GET /valorant/v1/by-puuid/stored-matches/{affinity}/{puuid}
export const henrikStoredMatchesV1ResponseSchema = z.object({
  status: z.number(),
  data: z.array(
    z.object({
      meta: z.object({
        id: z.string(),
        mode: z.string().nullable().optional(),
        started_at: z.string().nullable().optional(),
      }),
    }),
  ),
});

// GET /valorant/v4/by-puuid/matches/{affinity}/{platform}/{puuid}
export const henrikMatchV4DataSchema = z.object({
  metadata: z.object({
    match_id: z.string(),
    map: idNameSchema,
    game_version: z.string(),
    game_length_in_ms: z.number(),
    started_at: z.string(),
    is_completed: z.boolean(),
    queue: z.object({
      id: z.string(),
      name: z.string().nullable().optional(),
      mode_type: z.string().nullable().optional(),
    }),
    season: seasonIdShortSchema,
    platform: z.string(),
    region: z.string().nullable().optional(),
    cluster: z.string().nullable().optional(),
  }),
  teams: z.array(
    z.object({
      team_id: z.string(),
      rounds: z.object({
        won: z.number(),
        lost: z.number(),
      }),
      won: z.boolean(),
    }),
  ),
  players: z.array(
    z.object({
      puuid: z.string(),
      name: z.string(),
      tag: z.string(),
      team_id: z.string(),
      platform: z.string(),
      party_id: z.string(),
      agent: idNameSchema,
      tier: tierIdNameSchema,
      stats: z.object({
        score: z.number(),
        kills: z.number(),
        deaths: z.number(),
        assists: z.number(),
        headshots: z.number(),
        bodyshots: z.number(),
        legshots: z.number(),
        damage: z.object({
          dealt: z.number(),
          received: z.number(),
        }),
      }),
      economy: z.object({
        spent: z.object({
          overall: z.number(),
          average: z.number(),
        }),
        loadout_value: z.object({
          overall: z.number(),
          average: z.number(),
        }),
      }),
      behavior: z.object({
        afk_rounds: z.number(),
        rounds_in_spawn: z.number(),
      }),
    }),
  ),
  rounds: z.array(
    z.object({
      id: z.number(),
      result: z.string(),
      ceremony: z.string(),
      winning_team: z.string(),
      winning_team_role: z.string().nullable().optional(),
      first_blood: roundPlayerSchema.nullable().optional(),
      plant: z
        .object({
          round_time_in_ms: z.number(),
          site: z.string(),
          location: roundLocationSchema,
          player: roundPlayerSchema,
          player_locations: z.array(roundPlayerLocationSchema),
        })
        .nullable()
        .optional(),
      defuse: z
        .object({
          round_time_in_ms: z.number(),
          location: roundLocationSchema,
          player: roundPlayerSchema,
          player_locations: z.array(roundPlayerLocationSchema),
        })
        .nullable()
        .optional(),
      stats: z.array(
        z.object({
          player: roundPlayerSchema,
          stats: z.object({
            score: z.number(),
            kills: z.number(),
            headshots: z.number(),
            bodyshots: z.number(),
            legshots: z.number(),
          }),
          damage_events: z.array(
            z.object({
              player: roundPlayerSchema,
              bodyshots: z.number(),
              headshots: z.number(),
              legshots: z.number(),
              damage: z.number(),
            }),
          ),
          economy: z.object({
            loadout_value: z.number(),
            remaining: z.number(),
            weapon: weaponSchema.nullable().optional(),
            armor: armorSchema.nullable().optional(),
          }),
          was_afk: z.boolean(),
          received_penalty: z.boolean(),
          stayed_in_spawn: z.boolean(),
        }),
      ),
    }),
  ),
  kills: z.array(
    z.object({
      round: z.number(),
      time_in_round_in_ms: z.number(),
      time_in_match_in_ms: z.number(),
      killer: roundPlayerSchema,
      victim: roundPlayerSchema,
      assistants: z.array(roundPlayerSchema),
      location: roundLocationSchema,
      weapon: weaponSchema,
      secondary_fire_mode: z.boolean(),
      player_locations: z.array(roundPlayerLocationSchema),
    }),
  ),
});

export const henrikMatchesV4HistoryResponseSchema = z.object({
  status: z.number(),
  data: z.array(henrikMatchV4DataSchema),
});

export const henrikMatchV4ResponseSchema = z.object({
  status: z.number(),
  data: henrikMatchV4DataSchema,
});

export type HenrikAccountV2Response = z.infer<typeof henrikAccountV2ResponseSchema>;
export type HenrikMmrV3Response = z.infer<typeof henrikMmrV3ResponseSchema>;
export type HenrikMmrHistoryV2Response = z.infer<typeof henrikMmrHistoryV2ResponseSchema>;
export type HenrikMatchV4Data = z.infer<typeof henrikMatchV4DataSchema>;
export type HenrikMatchesV4HistoryResponse = z.infer<typeof henrikMatchesV4HistoryResponseSchema>;

function normalizeRegion(raw: string): ValorantRegion {
  const lower = raw.toLowerCase();
  return (VALORANT_REGIONS as readonly string[]).includes(lower)
    ? (lower as ValorantRegion)
    : 'eu';
}

export function mapHenrikAccountV2(raw: unknown): ProviderAccount {
  const parsed = henrikAccountV2ResponseSchema.parse(raw);
  const d = parsed.data;
  return {
    puuid: d.puuid,
    name: d.name,
    tag: d.tag,
    region: normalizeRegion(d.region),
    accountLevel: d.account_level,
    cardId: d.card,
    titleId: d.title,
    platforms: d.platforms,
    updatedAt: d.updated_at,
  };
}

export function mapHenrikMmrV3(raw: unknown): ProviderMmrSummary {
  const parsed = henrikMmrV3ResponseSchema.parse(raw);
  const d = parsed.data;
  return {
    currentTierId: d.current.tier.id,
    currentTierName: d.current.tier.name,
    currentRr: d.current.rr ?? 0,
    currentElo: d.current.elo ?? 0,
    lastChange: d.current.last_change ?? 0,
    peakTierId: d.peak?.tier.id ?? null,
    peakTierName: d.peak?.tier.name ?? null,
    peakSeasonShort: d.peak?.season.short ?? null,
  };
}

export function mapHenrikMmrHistoryV2(raw: unknown): ProviderMmrHistoryEntry[] {
  const parsed = henrikMmrHistoryV2ResponseSchema.parse(raw);
  return parsed.data.history.map((entry) => ({
    matchId: entry.match_id,
    tierId: entry.tier.id,
    tierName: entry.tier.name,
    rr: entry.rr,
    lastChange: entry.last_change,
    elo: entry.elo,
    refundedRr: entry.refunded_rr,
    wasDerankProtected: entry.was_derank_protected,
    seasonId: entry.season.id,
    seasonShort: entry.season.short,
    mapId: entry.map.id,
    mapName: entry.map.name,
    recordedAt: entry.date,
  }));
}

export function mapHenrikStoredMmrHistoryV2(raw: unknown): ProviderMmrHistoryEntry[] {
  const parsed = henrikStoredMmrHistoryV2ResponseSchema.parse(raw);
  return parsed.data.map((entry) => ({
    matchId: entry.match_id,
    tierId: entry.tier.id,
    tierName: entry.tier.name,
    rr: entry.rr,
    lastChange: entry.last_change,
    elo: entry.elo,
    refundedRr: entry.refunded_rr,
    wasDerankProtected: entry.was_derank_protected,
    seasonId: entry.season.id,
    seasonShort: entry.season.short,
    mapId: entry.map.id,
    mapName: entry.map.name,
    recordedAt: entry.date,
  }));
}

export function mapHenrikStoredMatchIdsV1(raw: unknown): string[] {
  const parsed = henrikStoredMatchesV1ResponseSchema.parse(raw);
  return parsed.data.map((entry) => entry.meta.id);
}

export function mapHenrikMatchV4Data(d: HenrikMatchV4Data): ProviderMatch {
  const teams: ProviderMatchTeam[] = d.teams.map((t) => ({
    teamId: t.team_id,
    roundsWon: t.rounds.won,
    roundsLost: t.rounds.lost,
    won: t.won,
  }));

  const players: ProviderMatchPlayer[] = d.players.map((p) => ({
    puuid: p.puuid,
    name: p.name,
    tag: p.tag,
    teamId: p.team_id,
    partyId: p.party_id,
    agentId: p.agent.id,
    agentName: p.agent.name,
    tierId: p.tier.id,
    tierName: p.tier.name,
    score: p.stats.score,
    kills: p.stats.kills,
    deaths: p.stats.deaths,
    assists: p.stats.assists,
    headshots: p.stats.headshots,
    bodyshots: p.stats.bodyshots,
    legshots: p.stats.legshots,
    damageDealt: p.stats.damage.dealt,
    damageReceived: p.stats.damage.received,
    spentOverall: p.economy.spent.overall,
    spentAverage: p.economy.spent.average,
    loadoutOverall: p.economy.loadout_value.overall,
    loadoutAverage: p.economy.loadout_value.average,
    afkRounds: p.behavior.afk_rounds,
  }));

  const rounds: ProviderMatchRound[] = d.rounds.map((r) => ({
    roundIndex: r.id,
    result: r.result,
    ceremony: r.ceremony,
    winningTeam: r.winning_team,
    winningTeamRole: r.winning_team_role ?? null,
    firstBloodPuuid: r.first_blood?.puuid ?? null,
    plantTimeMs: r.plant?.round_time_in_ms ?? null,
    plantSite: r.plant?.site ?? null,
    plantX: r.plant?.location.x ?? null,
    plantY: r.plant?.location.y ?? null,
    defuseTimeMs: r.defuse?.round_time_in_ms ?? null,
    playerStats: r.stats.map((ps) => {
      const damageDealt = ps.damage_events.reduce((sum, ev) => sum + ev.damage, 0);
      return {
        puuid: ps.player.puuid,
        teamId: ps.player.team,
        score: ps.stats.score,
        kills: ps.stats.kills,
        headshots: ps.stats.headshots,
        bodyshots: ps.stats.bodyshots,
        legshots: ps.stats.legshots,
        damageDealt,
        loadoutValue: ps.economy.loadout_value,
        creditsRemaining: ps.economy.remaining,
        weaponId: ps.economy.weapon?.id ?? null,
        weaponName: ps.economy.weapon?.name ?? null,
        armorId: ps.economy.armor?.id ?? null,
        armorName: ps.economy.armor?.name ?? null,
        wasAfk: ps.was_afk,
        stayedInSpawn: ps.stayed_in_spawn,
        receivedPenalty: ps.received_penalty,
      };
    }),
  }));

  const kills: ProviderMatchKill[] = d.kills.map((k) => {
    const killerLocation = k.player_locations.find((pl) => pl.player.puuid === k.killer.puuid);
    return {
      roundIndex: k.round,
      timeInRoundMs: k.time_in_round_in_ms,
      timeInMatchMs: k.time_in_match_in_ms,
      killerPuuid: k.killer.puuid,
      killerTeam: k.killer.team,
      victimPuuid: k.victim.puuid,
      victimTeam: k.victim.team,
      assistantPuuids: k.assistants.map((a) => a.puuid),
      weaponId: k.weapon.id ?? null,
      weaponName: k.weapon.name ?? null,
      victimX: k.location.x,
      victimY: k.location.y,
      killerX: killerLocation?.location.x ?? null,
      killerY: killerLocation?.location.y ?? null,
      killerViewRadians: killerLocation?.view_radians ?? null,
    };
  });

  return {
    matchId: d.metadata.match_id,
    mapId: d.metadata.map.id,
    mapName: d.metadata.map.name,
    queueId: d.metadata.queue.id,
    queueName: d.metadata.queue.name ?? d.metadata.queue.id,
    modeType: d.metadata.queue.mode_type ?? null,
    seasonId: d.metadata.season.id,
    seasonShort: d.metadata.season.short,
    region: d.metadata.region ?? null,
    cluster: d.metadata.cluster ?? null,
    platform: d.metadata.platform,
    startedAt: d.metadata.started_at,
    gameLengthMs: d.metadata.game_length_in_ms,
    isCompleted: d.metadata.is_completed,
    teams,
    players,
    rounds,
    kills,
  };
}

export function mapHenrikMatchesV4History(raw: unknown): ProviderMatch[] {
  const parsed = henrikMatchesV4HistoryResponseSchema.parse(raw);
  return parsed.data.map(mapHenrikMatchV4Data);
}

export function mapHenrikMatchV4Single(raw: unknown): ProviderMatch {
  const parsed = henrikMatchV4ResponseSchema.parse(raw);
  return mapHenrikMatchV4Data(parsed.data);
}
