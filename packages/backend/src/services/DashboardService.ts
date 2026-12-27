import type { DatabaseSync } from 'node:sqlite';
import {
  aggregateMetrics,
  buildBreakdown,
  calculateAcs,
  calculateAdr,
  calculateHeadshotPct,
  calculateKastForMatch,
  calculateKd,
  calculateKda,
  calculateWinrate,
  resolveRoundSides,
  roundTo,
  type AccuracyBreakdown,
  type DeathmatchScoreboardRow,
  type DeathmatchSummaryItem,
  type KillEventForKast,
  type MatchDetailResponse,
  type MatchDetailRound,
  type MatchDetailRoundKill,
  type MatchDetailScoreboardRow,
  type MatchMetricSample,
  type MmrHistoryPoint,
  type PlayerDashboardResponse,
  type PlayerDeathmatchesResponse,
  type PlayerMatchListItem,
  type TimeframeFilter,
  type WeaponKillStat,
} from '@valtracker/shared';
import type { PlayerRepository } from './PlayerRepository.js';

interface PlayerMatchDbRow {
  match_id: string;
  map_name: string;
  queue_id: string;
  queue_name: string;
  season_short: string;
  started_at: string;
  game_length_ms: number;
  rounds_played: number;
  red_rounds_won: number;
  blue_rounds_won: number;
  winning_team: string | null;
  team_id: string;
  agent_name: string;
  tier_id: number;
  tier_name: string;
  score: number;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  bodyshots: number;
  legshots: number;
  damage_dealt: number;
  damage_received: number;
}

interface KillDbRow {
  match_id: string;
  round_index: number;
  time_in_round_ms: number;
  killer_puuid: string;
  killer_team: string;
  victim_puuid: string;
  victim_team: string;
  assistants_json: string;
  weapon_id: string | null;
  weapon_name: string | null;
}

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

function parseAssistants(json: string): string[] {
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export class DashboardService {
  private readonly db: DatabaseSync;
  private readonly repo: PlayerRepository;

  constructor(db: DatabaseSync, repo: PlayerRepository) {
    this.db = db;
    this.repo = repo;
  }

  public getPlayerDashboard(
    puuid: string,
    options: {
      timeframe?: TimeframeFilter;
      act?: string;
      mode?: string;
      nowMs?: number;
    } = {},
  ): PlayerDashboardResponse | null {
    const player = this.repo.getPlayerByPuuid(puuid);
    if (!player) {
      return null;
    }

    const timeframe: TimeframeFilter = options.timeframe ?? 'all';
    const actFilter = (options.act ?? '').trim();
    const modeFilter = (options.mode ?? '').trim().toLowerCase();
    const nowMs = options.nowMs ?? Date.now();
    const cutoffIso = getTimeframeCutoffIso(timeframe, nowMs);

    const allRows = this.db
      .prepare(
        `
        SELECT
          m.match_id, m.map_name, m.queue_id, m.queue_name, m.season_short,
          m.started_at, m.game_length_ms, m.rounds_played,
          m.red_rounds_won, m.blue_rounds_won, m.winning_team,
          mp.team_id, mp.agent_name, mp.tier_id, mp.tier_name,
          mp.score, mp.kills, mp.deaths, mp.assists,
          mp.headshots, mp.bodyshots, mp.legshots, mp.damage_dealt, mp.damage_received
        FROM matches m
        INNER JOIN match_players mp ON mp.match_id = m.match_id
        WHERE mp.puuid = ? AND mp.is_anonymized = 0 AND LOWER(m.queue_id) != 'deathmatch'
        ORDER BY m.started_at DESC
      `,
      )
      .all(puuid) as unknown as PlayerMatchDbRow[];

    // Collect available filter values from ALL stored matches for this player
    const actSet = new Set<string>();
    const modeMap = new Map<string, string>();
    for (const row of allRows) {
      if (row.season_short) actSet.add(row.season_short);
      if (row.queue_id) {
        modeMap.set(row.queue_id.toLowerCase(), row.queue_name || row.queue_id);
      }
    }

    const filteredRows = allRows.filter((row) => {
      if (cutoffIso && row.started_at < cutoffIso) return false;
      if (actFilter && row.season_short !== actFilter) return false;
      if (modeFilter && row.queue_id.toLowerCase() !== modeFilter) return false;
      return true;
    });

    // Fetch kills for all filtered matches in one batch
    const killsByMatch = new Map<string, KillEventForKast[]>();
    const weaponKills = new Map<string, { weaponId: string | null; weaponName: string; kills: number }>();
    let totalWeaponKills = 0;

    if (filteredRows.length > 0) {
      const placeholders = filteredRows.map(() => '?').join(',');
      const matchIds = filteredRows.map((r) => r.match_id);
      const killRows = this.db
        .prepare(
          `
          SELECT match_id, round_index, time_in_round_ms, killer_puuid, killer_team,
                 victim_puuid, victim_team, assistants_json, weapon_id, weapon_name
          FROM match_kills
          WHERE match_id IN (${placeholders})
          ORDER BY round_index ASC, time_in_round_ms ASC
        `,
        )
        .all(...matchIds) as unknown as KillDbRow[];

      for (const k of killRows) {
        if (k.killer_puuid === puuid && k.weapon_name) {
          const wKey = k.weapon_name.toLowerCase();
          const cur = weaponKills.get(wKey) ?? {
            weaponId: k.weapon_id,
            weaponName: k.weapon_name,
            kills: 0,
          };
          cur.kills += 1;
          weaponKills.set(wKey, cur);
          totalWeaponKills += 1;
        }
        const event: KillEventForKast = {
          roundIndex: k.round_index,
          timeInRoundMs: k.time_in_round_ms,
          killerPuuid: k.killer_puuid,
          killerTeam: k.killer_team,
          victimPuuid: k.victim_puuid,
          victimTeam: k.victim_team,
          assistantPuuids: parseAssistants(k.assistants_json),
        };
        const arr = killsByMatch.get(k.match_id);
        if (arr) {
          arr.push(event);
        } else {
          killsByMatch.set(k.match_id, [event]);
        }
      }
    }

    // Fetch MMR history for RR chart and match RR delta lookup
    const mmrRows = this.db
      .prepare(
        `
        SELECT match_id, tier_id, tier_name, rr, last_change, elo,
               season_short, map_name, recorded_at
        FROM mmr_history
        WHERE puuid = ?
        ORDER BY recorded_at ASC
      `,
      )
      .all(puuid) as Array<{
      match_id: string;
      tier_id: number;
      tier_name: string;
      rr: number;
      last_change: number;
      elo: number;
      season_short: string;
      map_name: string;
      recorded_at: string;
    }>;

    const rrChangeByMatch = new Map<string, number>();
    const mmrHistory: MmrHistoryPoint[] = [];
    for (const m of mmrRows) {
      rrChangeByMatch.set(m.match_id, m.last_change);
      if (cutoffIso && m.recorded_at < cutoffIso) continue;
      if (actFilter && m.season_short !== actFilter) continue;
      mmrHistory.push({
        matchId: m.match_id,
        recordedAt: m.recorded_at,
        tierId: m.tier_id,
        tierName: m.tier_name,
        rr: m.rr,
        lastChange: m.last_change,
        elo: m.elo,
        mapName: m.map_name,
        seasonShort: m.season_short,
      });
    }

    const metricSamples: MatchMetricSample[] = [];
    const recentMatches: PlayerMatchListItem[] = [];

    for (const row of filteredRows) {
      const isRed = row.team_id.toLowerCase() === 'red';
      const teamRoundsWon = isRed ? row.red_rounds_won : row.blue_rounds_won;
      const enemyRoundsWon = isRed ? row.blue_rounds_won : row.red_rounds_won;
      const result: 'win' | 'loss' | 'draw' =
        row.winning_team === null
          ? teamRoundsWon > enemyRoundsWon
            ? 'win'
            : teamRoundsWon < enemyRoundsWon
              ? 'loss'
              : 'draw'
          : row.winning_team === row.team_id
            ? 'win'
            : 'loss';

      const matchKills = killsByMatch.get(row.match_id) ?? [];
      const kast = calculateKastForMatch({
        playerPuuid: puuid,
        playerTeamId: row.team_id,
        totalRounds: row.rounds_played,
        kills: matchKills,
      });

      metricSamples.push({
        result,
        roundsPlayed: row.rounds_played,
        score: row.score,
        kills: row.kills,
        deaths: row.deaths,
        assists: row.assists,
        headshots: row.headshots,
        bodyshots: row.bodyshots,
        legshots: row.legshots,
        damageDealt: row.damage_dealt,
        kastRounds: kast.kastRounds,
        kastTotalRounds: kast.totalRounds,
        agentName: row.agent_name,
        mapName: row.map_name,
        queueId: row.queue_id,
        queueName: row.queue_name,
      });

      recentMatches.push({
        matchId: row.match_id,
        mapName: row.map_name,
        queueId: row.queue_id,
        queueName: row.queue_name,
        seasonShort: row.season_short,
        startedAt: row.started_at,
        gameLengthMs: row.game_length_ms,
        roundsPlayed: row.rounds_played,
        teamId: row.team_id,
        teamRoundsWon,
        enemyRoundsWon,
        result,
        agentName: row.agent_name,
        tierId: row.tier_id,
        tierName: row.tier_name,
        kills: row.kills,
        deaths: row.deaths,
        assists: row.assists,
        kd: calculateKd(row.kills, row.deaths),
        kda: calculateKda(row.kills, row.deaths, row.assists),
        acs: calculateAcs(row.score, row.rounds_played),
        adr: calculateAdr(row.damage_dealt, row.rounds_played),
        damageDeltaPerRound:
          row.rounds_played > 0
            ? Math.round((row.damage_dealt - row.damage_received) / row.rounds_played)
            : 0,
        headshotPct: calculateHeadshotPct(row.headshots, row.bodyshots, row.legshots),
        kastPct: kast.kastPct,
        rrChange: rrChangeByMatch.get(row.match_id) ?? null,
      });
    }

    const summary = aggregateMetrics(metricSamples);

    // Hitbox accuracy breakdown (head / body / leg)
    let totalHead = 0;
    let totalBody = 0;
    let totalLeg = 0;
    for (const s of metricSamples) {
      totalHead += s.headshots;
      totalBody += s.bodyshots;
      totalLeg += s.legshots;
    }
    const totalHits = totalHead + totalBody + totalLeg;
    const accuracy: AccuracyBreakdown = {
      headshots: totalHead,
      bodyshots: totalBody,
      legshots: totalLeg,
      headshotPct: totalHits > 0 ? roundTo((totalHead / totalHits) * 100, 1) : null,
      bodyshotPct: totalHits > 0 ? roundTo((totalBody / totalHits) * 100, 1) : null,
      legshotPct: totalHits > 0 ? roundTo((totalLeg / totalHits) * 100, 1) : null,
    };

    const topWeapons: WeaponKillStat[] = Array.from(weaponKills.values())
      .sort((a, b) => b.kills - a.kills)
      .slice(0, 6)
      .map((w) => ({
        weaponId: w.weaponId,
        weaponName: w.weaponName,
        kills: w.kills,
        pctOfKills: totalWeaponKills > 0 ? roundTo((w.kills / totalWeaponKills) * 100, 1) : 0,
      }));

    // Best map per agent
    const agentMapStats = new Map<string, Map<string, { wins: number; games: number }>>();
    for (const s of metricSamples) {
      let mMap = agentMapStats.get(s.agentName);
      if (!mMap) {
        mMap = new Map();
        agentMapStats.set(s.agentName, mMap);
      }
      const cur = mMap.get(s.mapName) ?? { wins: 0, games: 0 };
      cur.games += 1;
      if (s.result === 'win') cur.wins += 1;
      mMap.set(s.mapName, cur);
    }

    const byAgent = buildBreakdown(metricSamples, (s) => ({
      key: s.agentName,
      label: s.agentName,
    })).map((row) => {
      const mMap = agentMapStats.get(row.label);
      let bestMapName: string | null = null;
      let bestMapWinratePct: number | null = null;
      if (mMap) {
        const sortedMaps = Array.from(mMap.entries()).sort((a, b) => {
          const wrA = a[1].wins / a[1].games;
          const wrB = b[1].wins / b[1].games;
          if (wrB !== wrA) return wrB - wrA;
          return b[1].games - a[1].games;
        });
        const top = sortedMaps[0];
        if (top) {
          bestMapName = top[0];
          bestMapWinratePct = calculateWinrate(top[1].wins, top[1].games);
        }
      }
      return { ...row, bestMapName, bestMapWinratePct };
    });

    const byMap = buildBreakdown(metricSamples, (s) => ({
      key: s.mapName,
      label: s.mapName,
    }));
    const byMode = buildBreakdown(metricSamples, (s) => ({
      key: s.queueId,
      label: s.queueName,
    }));

    return {
      player,
      filters: {
        timeframe,
        act: actFilter,
        mode: modeFilter,
        availableActs: Array.from(actSet).sort((a, b) => b.localeCompare(a)),
        availableModes: Array.from(modeMap.entries()).map(([id, name]) => ({ id, name })),
      },
      summary,
      accuracy,
      topWeapons,
      mmrHistory,
      byAgent,
      byMap,
      byMode,
      recentMatches,
    };
  }

  public getMatchDetail(matchId: string): MatchDetailResponse | null {
    const match = this.db
      .prepare('SELECT * FROM matches WHERE match_id = ?')
      .get(matchId) as
      | {
          match_id: string;
          map_id: string;
          map_name: string;
          queue_id: string;
          queue_name: string;
          season_short: string;
          started_at: string;
          game_length_ms: number;
          rounds_played: number;
          red_rounds_won: number;
          blue_rounds_won: number;
          winning_team: string | null;
        }
      | undefined;

    if (!match) {
      return null;
    }

    const trackedPlayers = this.repo.listPlayers();
    const trackedMap = new Map(trackedPlayers.map((p) => [p.puuid, p]));

    const playerRows = this.db
      .prepare('SELECT * FROM match_players WHERE match_id = ?')
      .all(matchId) as Array<{
      puuid: string;
      riot_name: string;
      riot_tag: string;
      team_id: string;
      party_id: string;
      agent_name: string;
      tier_id: number;
      tier_name: string;
      score: number;
      kills: number;
      deaths: number;
      assists: number;
      headshots: number;
      bodyshots: number;
      legshots: number;
      damage_dealt: number;
      damage_received: number;
      loadout_average: number;
      spent_average: number;
      is_anonymized: number;
    }>;

    const killRows = this.db
      .prepare(
        `
        SELECT match_id, round_index, time_in_round_ms, killer_puuid, killer_team,
               victim_puuid, victim_team, assistants_json, weapon_id, weapon_name
        FROM match_kills
        WHERE match_id = ?
        ORDER BY round_index ASC, time_in_round_ms ASC
      `,
      )
      .all(matchId) as unknown as KillDbRow[];

    const firstKillsMap = new Map<string, number>();
    const firstDeathsMap = new Map<string, number>();
    const seenFbRounds = new Set<number>();
    for (const k of killRows) {
      if (seenFbRounds.has(k.round_index)) continue;
      seenFbRounds.add(k.round_index);
      firstKillsMap.set(k.killer_puuid, (firstKillsMap.get(k.killer_puuid) ?? 0) + 1);
      firstDeathsMap.set(k.victim_puuid, (firstDeathsMap.get(k.victim_puuid) ?? 0) + 1);
    }

    const killsForKast: KillEventForKast[] = killRows.map((k) => ({
      roundIndex: k.round_index,
      timeInRoundMs: k.time_in_round_ms,
      killerPuuid: k.killer_puuid,
      killerTeam: k.killer_team,
      victimPuuid: k.victim_puuid,
      victimTeam: k.victim_team,
      assistantPuuids: parseAssistants(k.assistants_json),
    }));

    const nameByPuuid = new Map<string, string>();
    for (const p of playerRows) {
      nameByPuuid.set(p.puuid, p.is_anonymized === 1 ? 'Removed Player' : p.riot_name);
    }

    const scoreboard: MatchDetailScoreboardRow[] = playerRows.map((p) => {
      const tracked = trackedMap.get(p.puuid);
      const kast = calculateKastForMatch({
        playerPuuid: p.puuid,
        playerTeamId: p.team_id,
        totalRounds: match.rounds_played,
        kills: killsForKast,
      });

      return {
        puuid: p.puuid,
        riotName: p.is_anonymized === 1 ? 'Removed Player' : p.riot_name,
        riotTag: p.is_anonymized === 1 ? '0000' : p.riot_tag,
        isTracked: Boolean(tracked),
        isSelf: tracked?.isSelf ?? false,
        isAnonymized: p.is_anonymized === 1,
        teamId: p.team_id,
        partyId: p.party_id,
        agentName: p.agent_name,
        tierId: p.tier_id,
        tierName: p.tier_name,
        score: p.score,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        kdDiff: p.kills - p.deaths,
        kd: calculateKd(p.kills, p.deaths),
        kda: calculateKda(p.kills, p.deaths, p.assists),
        acs: calculateAcs(p.score, match.rounds_played),
        adr: calculateAdr(p.damage_dealt, match.rounds_played),
        damageDeltaPerRound:
          match.rounds_played > 0
            ? Math.round((p.damage_dealt - p.damage_received) / match.rounds_played)
            : 0,
        headshotPct: calculateHeadshotPct(p.headshots, p.bodyshots, p.legshots),
        kastPct: kast.kastPct,
        firstKills: firstKillsMap.get(p.puuid) ?? 0,
        firstDeaths: firstDeathsMap.get(p.puuid) ?? 0,
        loadoutAverage: Math.round(p.loadout_average),
        spentAverage: Math.round(p.spent_average),
      };
    });

    scoreboard.sort((a, b) => {
      if (a.teamId !== b.teamId) return a.teamId.localeCompare(b.teamId);
      return b.acs - a.acs;
    });

    const roundRows = this.db
      .prepare('SELECT * FROM match_rounds WHERE match_id = ? ORDER BY round_index ASC')
      .all(matchId) as Array<{
      round_index: number;
      result: string;
      ceremony: string;
      winning_team: string;
      winning_team_role: string | null;
      first_blood_puuid: string | null;
      plant_time_ms: number | null;
      plant_site: string | null;
      defuse_time_ms: number | null;
    }>;

    const roundEconRows = this.db
      .prepare(
        `
        SELECT round_index, team_id, AVG(loadout_value) AS avg_loadout
        FROM match_round_player_stats
        WHERE match_id = ?
        GROUP BY round_index, team_id
      `,
      )
      .all(matchId) as Array<{
      round_index: number;
      team_id: string;
      avg_loadout: number;
    }>;

    const econByRound = new Map<number, { red: number; blue: number }>();
    for (const row of roundEconRows) {
      const entry = econByRound.get(row.round_index) ?? { red: 0, blue: 0 };
      if (row.team_id.toLowerCase() === 'red') {
        entry.red = Math.round(row.avg_loadout);
      } else {
        entry.blue = Math.round(row.avg_loadout);
      }
      econByRound.set(row.round_index, entry);
    }

    const roundKillsMap = new Map<number, MatchDetailRoundKill[]>();
    for (const k of killRows) {
      const assistants = parseAssistants(k.assistants_json).map(
        (id) => nameByPuuid.get(id) ?? 'Unknown',
      );
      const killEntry: MatchDetailRoundKill = {
        timeInRoundMs: k.time_in_round_ms,
        killerPuuid: k.killer_puuid,
        killerName: nameByPuuid.get(k.killer_puuid) ?? 'Unknown',
        killerTeam: k.killer_team,
        victimPuuid: k.victim_puuid,
        victimName: nameByPuuid.get(k.victim_puuid) ?? 'Unknown',
        victimTeam: k.victim_team,
        assistantNames: assistants,
        weaponName: k.weapon_name,
      };
      const arr = roundKillsMap.get(k.round_index);
      if (arr) {
        arr.push(killEntry);
      } else {
        roundKillsMap.set(k.round_index, [killEntry]);
      }
    }

    const rounds: MatchDetailRound[] = roundRows.map((r) => {
      const sides = resolveRoundSides({
        roundIndex: r.round_index,
        winningTeam: r.winning_team,
        winningTeamRole: r.winning_team_role,
        queueId: match.queue_id,
      });
      const econ = econByRound.get(r.round_index) ?? { red: 0, blue: 0 };
      const kills = roundKillsMap.get(r.round_index) ?? [];
      const firstBloodPuuid = r.first_blood_puuid ?? kills[0]?.killerPuuid ?? null;

      return {
        roundIndex: r.round_index,
        result: r.result,
        ceremony: r.ceremony,
        winningTeam: r.winning_team,
        winningTeamRole: r.winning_team_role,
        redSide: sides.redSide,
        blueSide: sides.blueSide,
        firstBloodPuuid,
        firstBloodName: firstBloodPuuid ? (nameByPuuid.get(firstBloodPuuid) ?? null) : null,
        plantSite: r.plant_site,
        plantTimeMs: r.plant_time_ms,
        defuseTimeMs: r.defuse_time_ms,
        redAvgLoadout: econ.red,
        blueAvgLoadout: econ.blue,
        kills,
      };
    });

    return {
      matchId: match.match_id,
      mapId: match.map_id,
      mapName: match.map_name,
      queueId: match.queue_id,
      queueName: match.queue_name,
      seasonShort: match.season_short,
      startedAt: match.started_at,
      gameLengthMs: match.game_length_ms,
      roundsPlayed: match.rounds_played,
      redRoundsWon: match.red_rounds_won,
      blueRoundsWon: match.blue_rounds_won,
      winningTeam: match.winning_team,
      scoreboard,
      rounds,
    };
  }

  public getPlayerDeathmatches(
    puuid: string,
    maxStored = 6,
  ): PlayerDeathmatchesResponse | null {
    const player = this.repo.getPlayerByPuuid(puuid);
    if (!player) {
      return null;
    }

    const trackedPlayers = this.repo.listPlayers();
    const trackedMap = new Map(trackedPlayers.map((p) => [p.puuid, p]));

    const dmMatches = this.db
      .prepare(
        `
        SELECT m.match_id, m.map_name, m.started_at, m.game_length_ms
        FROM matches m
        INNER JOIN match_players mp ON mp.match_id = m.match_id
        WHERE mp.puuid = ? AND mp.is_anonymized = 0 AND LOWER(m.queue_id) = 'deathmatch'
        ORDER BY m.started_at DESC
        LIMIT ?
      `,
      )
      .all(puuid, maxStored) as Array<{
      match_id: string;
      map_name: string;
      started_at: string;
      game_length_ms: number;
    }>;

    const playersStmt = this.db.prepare(
      `
      SELECT puuid, riot_name, riot_tag, agent_name, tier_id, tier_name,
             score, kills, deaths, assists, is_anonymized
      FROM match_players
      WHERE match_id = ?
      ORDER BY score DESC, kills DESC, deaths ASC
    `,
    );

    const deathmatches: DeathmatchSummaryItem[] = dmMatches.map((m) => {
      const rows = playersStmt.all(m.match_id) as Array<{
        puuid: string;
        riot_name: string;
        riot_tag: string;
        agent_name: string;
        tier_id: number;
        tier_name: string;
        score: number;
        kills: number;
        deaths: number;
        assists: number;
        is_anonymized: number;
      }>;

      const rankCache = this.repo.getCachedPlayerRanks(
        rows.map((r) => r.puuid),
        24,
      );

      let unresolvedPlayerCount = 0;

      const scoreboard: DeathmatchScoreboardRow[] = rows.map((p, idx) => {
        const tracked = trackedMap.get(p.puuid);
        const cached = rankCache.get(p.puuid);

        let effectiveTierId = p.tier_id;
        let effectiveTierName = p.tier_name;

        // Riot returns tier=0 ("Unrated") in Deathmatch payloads; overlay tracked player's live rank or cached Current Rank
        if (tracked && tracked.currentTierId !== null && tracked.currentTierId >= 3) {
          effectiveTierId = tracked.currentTierId;
          effectiveTierName = tracked.currentTierName ?? tierIdToName(tracked.currentTierId);
        } else if (cached) {
          effectiveTierId = cached.tierId;
          effectiveTierName = cached.tierName;
        } else if (p.is_anonymized === 0 && effectiveTierId < 3) {
          unresolvedPlayerCount += 1;
        }

        return {
          placement: idx + 1,
          puuid: p.puuid,
          riotName: p.is_anonymized === 1 ? 'Removed Player' : p.riot_name,
          riotTag: p.is_anonymized === 1 ? '0000' : p.riot_tag,
          isTracked: Boolean(tracked),
          isSelf: tracked?.isSelf ?? false,
          isAnonymized: p.is_anonymized === 1,
          agentName: p.agent_name,
          tierId: effectiveTierId,
          tierName: effectiveTierName,
          score: p.score,
          kills: p.kills,
          deaths: p.deaths,
          assists: p.assists,
          kdDiff: p.kills - p.deaths,
          kd: calculateKd(p.kills, p.deaths),
        };
      });

      // Compute average lobby rank from ranked players (tier_id >= 3)
      const rankedTiers = scoreboard.filter((r) => r.tierId >= 3).map((r) => r.tierId);
      const averageTierId =
        rankedTiers.length > 0
          ? Math.round(rankedTiers.reduce((sum, t) => sum + t, 0) / rankedTiers.length)
          : null;
      const averageTierName = averageTierId !== null ? tierIdToName(averageTierId) : null;

      const me = scoreboard.find((r) => r.puuid === puuid);

      return {
        matchId: m.match_id,
        mapName: m.map_name,
        startedAt: m.started_at,
        gameLengthMs: m.game_length_ms,
        averageTierId,
        averageTierName,
        ranksResolved: unresolvedPlayerCount === 0,
        unresolvedPlayerCount,
        playerPlacement: me?.placement ?? 0,
        playerAgentName: me?.agentName ?? 'Unknown',
        playerTierId: me?.tierId ?? 0,
        playerTierName: me?.tierName ?? 'Unrated',
        playerScore: me?.score ?? 0,
        playerKills: me?.kills ?? 0,
        playerDeaths: me?.deaths ?? 0,
        playerAssists: me?.assists ?? 0,
        playerKd: me?.kd ?? 0,
        scoreboard,
      };
    });

    return {
      player,
      maxStored,
      deathmatches,
    };
  }
}

const TIER_NAMES: Record<number, string> = {
  0: 'Unrated',
  3: 'Iron 1',
  4: 'Iron 2',
  5: 'Iron 3',
  6: 'Bronze 1',
  7: 'Bronze 2',
  8: 'Bronze 3',
  9: 'Silver 1',
  10: 'Silver 2',
  11: 'Silver 3',
  12: 'Gold 1',
  13: 'Gold 2',
  14: 'Gold 3',
  15: 'Platinum 1',
  16: 'Platinum 2',
  17: 'Platinum 3',
  18: 'Diamond 1',
  19: 'Diamond 2',
  20: 'Diamond 3',
  21: 'Ascendant 1',
  22: 'Ascendant 2',
  23: 'Ascendant 3',
  24: 'Immortal 1',
  25: 'Immortal 2',
  26: 'Immortal 3',
  27: 'Radiant',
};

function tierIdToName(tierId: number): string {
  return TIER_NAMES[tierId] ?? `Tier ${tierId}`;
}
