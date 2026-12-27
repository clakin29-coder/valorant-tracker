import type { DatabaseSync } from 'node:sqlite';
import {
  aggregateMetrics,
  calculateKastForMatch,
  computeRoundAnalysis,
  computeSquadAndAgentCombos,
  computeStrengthsAndWeaknesses,
  computeTiltCheck,
  computeTrendAnalysis,
  type ChronologicalMatchSample,
  type FriendComparisonPlayerRow,
  type FriendsComparisonResponse,
  type KillEventForKast,
  type PlayerAnalysisResponse,
  type RoundAnalysisInput,
  type RoundAnalysisKill,
  type SharedMatchForFriendsInput,
  type TimeframeFilter,
} from '@valtracker/shared';
import type { PlayerRepository } from './PlayerRepository.js';
import type { SettingsService } from './SettingsService.js';

interface MatchRowForAnalysis {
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
  score: number;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  bodyshots: number;
  legshots: number;
  damage_dealt: number;
}

interface KillRow {
  match_id: string;
  round_index: number;
  time_in_round_ms: number;
  killer_puuid: string;
  killer_team: string;
  victim_puuid: string;
  victim_team: string;
  assistants_json: string;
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

function determineResult(row: {
  team_id: string;
  winning_team: string | null;
  red_rounds_won: number;
  blue_rounds_won: number;
}): 'win' | 'loss' | 'draw' {
  if (row.winning_team !== null) {
    return row.winning_team.toLowerCase() === row.team_id.toLowerCase() ? 'win' : 'loss';
  }
  const isRed = row.team_id.toLowerCase() === 'red';
  const myRounds = isRed ? row.red_rounds_won : row.blue_rounds_won;
  const enemyRounds = isRed ? row.blue_rounds_won : row.red_rounds_won;
  return myRounds > enemyRounds ? 'win' : myRounds < enemyRounds ? 'loss' : 'draw';
}

export class AnalysisService {
  private readonly db: DatabaseSync;
  private readonly repo: PlayerRepository;
  private readonly settingsService: SettingsService;

  constructor(db: DatabaseSync, repo: PlayerRepository, settingsService: SettingsService) {
    this.db = db;
    this.repo = repo;
    this.settingsService = settingsService;
  }

  public getPlayerAnalysis(
    puuid: string,
    options: {
      timeframe?: TimeframeFilter;
      act?: string;
      mode?: string;
      trendWindow?: number;
      nowMs?: number;
    } = {},
  ): PlayerAnalysisResponse | null {
    const player = this.repo.getPlayerByPuuid(puuid);
    if (!player) {
      return null;
    }

    const settings = this.settingsService.getSettings();
    const timeframe: TimeframeFilter = options.timeframe ?? 'all';
    const actFilter = (options.act ?? '').trim();
    const modeFilter = (options.mode ?? '').trim().toLowerCase();
    const nowMs = options.nowMs ?? Date.now();
    const cutoffIso = getTimeframeCutoffIso(timeframe, nowMs);

    // Fetch chronological OLDEST -> NEWEST for trend & tilt analysis
    const allRows = this.db
      .prepare(
        `
        SELECT
          m.match_id, m.map_name, m.queue_id, m.queue_name, m.season_short,
          m.started_at, m.game_length_ms, m.rounds_played,
          m.red_rounds_won, m.blue_rounds_won, m.winning_team,
          mp.team_id, mp.agent_name,
          mp.score, mp.kills, mp.deaths, mp.assists,
          mp.headshots, mp.bodyshots, mp.legshots, mp.damage_dealt
        FROM matches m
        INNER JOIN match_players mp ON mp.match_id = m.match_id
        WHERE mp.puuid = ? AND mp.is_anonymized = 0 AND LOWER(m.queue_id) != 'deathmatch'
        ORDER BY m.started_at ASC
      `,
      )
      .all(puuid) as unknown as MatchRowForAnalysis[];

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

    const matchIds = filteredRows.map((r) => r.match_id);

    // Batch-load kills, rounds, round economy, and match rosters for all filtered matches
    const killsByMatch = new Map<string, KillEventForKast[]>();
    const killsByMatchRound = new Map<string, RoundAnalysisKill[]>();
    const rostersByMatch = new Map<string, Map<string, string[]>>();
    const roundInputs: RoundAnalysisInput[] = [];

    if (matchIds.length > 0) {
      const placeholders = matchIds.map(() => '?').join(',');

      const killRows = this.db
        .prepare(
          `
          SELECT match_id, round_index, time_in_round_ms, killer_puuid, killer_team,
                 victim_puuid, victim_team, assistants_json
          FROM match_kills
          WHERE match_id IN (${placeholders})
          ORDER BY round_index ASC, time_in_round_ms ASC
        `,
        )
        .all(...matchIds) as unknown as KillRow[];

      for (const k of killRows) {
        const kastEv: KillEventForKast = {
          roundIndex: k.round_index,
          timeInRoundMs: k.time_in_round_ms,
          killerPuuid: k.killer_puuid,
          killerTeam: k.killer_team,
          victimPuuid: k.victim_puuid,
          victimTeam: k.victim_team,
          assistantPuuids: parseAssistants(k.assistants_json),
        };
        const mArr = killsByMatch.get(k.match_id);
        if (mArr) mArr.push(kastEv);
        else killsByMatch.set(k.match_id, [kastEv]);

        const mrKey = `${k.match_id}:${k.round_index}`;
        const rArr = killsByMatchRound.get(mrKey);
        const rKill: RoundAnalysisKill = {
          timeInRoundMs: k.time_in_round_ms,
          killerPuuid: k.killer_puuid,
          killerTeam: k.killer_team,
          victimPuuid: k.victim_puuid,
          victimTeam: k.victim_team,
        };
        if (rArr) rArr.push(rKill);
        else killsByMatchRound.set(mrKey, [rKill]);
      }

      const rosterRows = this.db
        .prepare(
          `
          SELECT match_id, puuid, team_id
          FROM match_players
          WHERE match_id IN (${placeholders})
        `,
        )
        .all(...matchIds) as Array<{ match_id: string; puuid: string; team_id: string }>;

      for (const rr of rosterRows) {
        let teamMap = rostersByMatch.get(rr.match_id);
        if (!teamMap) {
          teamMap = new Map<string, string[]>();
          rostersByMatch.set(rr.match_id, teamMap);
        }
        const tKey = rr.team_id.toLowerCase();
        const list = teamMap.get(tKey);
        if (list) list.push(rr.puuid);
        else teamMap.set(tKey, [rr.puuid]);
      }

      const econRows = this.db
        .prepare(
          `
          SELECT match_id, round_index, team_id, AVG(loadout_value) AS avg_loadout
          FROM match_round_player_stats
          WHERE match_id IN (${placeholders})
          GROUP BY match_id, round_index, team_id
        `,
        )
        .all(...matchIds) as Array<{
        match_id: string;
        round_index: number;
        team_id: string;
        avg_loadout: number;
      }>;

      const econMap = new Map<string, number>();
      for (const e of econRows) {
        econMap.set(`${e.match_id}:${e.round_index}:${e.team_id.toLowerCase()}`, Math.round(e.avg_loadout));
      }

      const roundRows = this.db
        .prepare(
          `
          SELECT match_id, round_index, winning_team
          FROM match_rounds
          WHERE match_id IN (${placeholders})
          ORDER BY match_id ASC, round_index ASC
        `,
        )
        .all(...matchIds) as Array<{
        match_id: string;
        round_index: number;
        winning_team: string;
      }>;

      const matchMetaMap = new Map(filteredRows.map((r) => [r.match_id, r]));

      for (const r of roundRows) {
        const meta = matchMetaMap.get(r.match_id);
        if (!meta) continue;
        const myTeamKey = meta.team_id.toLowerCase();
        const roster = rostersByMatch.get(r.match_id);
        const teamPlayerPuuids = roster?.get(myTeamKey) ?? [puuid];
        const enemyPlayerPuuids: string[] = [];
        if (roster) {
          for (const [tKey, members] of roster.entries()) {
            if (tKey !== myTeamKey) {
              enemyPlayerPuuids.push(...members);
            }
          }
        }

        const teamAvgLoadout =
          econMap.get(`${r.match_id}:${r.round_index}:${myTeamKey}`) ?? 0;

        roundInputs.push({
          matchId: r.match_id,
          queueId: meta.queue_id,
          roundIndex: r.round_index,
          playerPuuid: puuid,
          playerTeamId: meta.team_id,
          winningTeam: r.winning_team,
          teamPlayerPuuids,
          enemyPlayerPuuids,
          teamAvgLoadout,
          kills: killsByMatchRound.get(`${r.match_id}:${r.round_index}`) ?? [],
        });
      }
    }

    const chronologicalSamples: ChronologicalMatchSample[] = filteredRows.map((row) => {
      const kast = calculateKastForMatch({
        playerPuuid: puuid,
        playerTeamId: row.team_id,
        totalRounds: row.rounds_played,
        kills: killsByMatch.get(row.match_id) ?? [],
      });

      return {
        matchId: row.match_id,
        startedAt: row.started_at,
        gameLengthMs: row.game_length_ms,
        result: determineResult(row),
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
      };
    });

    const trends = computeTrendAnalysis(chronologicalSamples, {
      windowSize: options.trendWindow ?? 20,
      minSampleMatches: settings.minSampleMatches,
    });

    const strengthsWeaknesses = computeStrengthsAndWeaknesses(
      chronologicalSamples,
      settings.minSampleMatches,
    );

    const rounds = computeRoundAnalysis(roundInputs, {
      ecoMaxCredits: settings.ecoMaxCredits,
      fullBuyMinCredits: settings.fullBuyMinCredits,
      minSampleRounds: settings.minSampleRounds,
    });

    const tilt = computeTiltCheck(chronologicalSamples, {
      sessionGapMinutes: settings.sessionGapMinutes,
      minSampleMatches: settings.minSampleMatches,
    });

    return {
      player,
      filters: {
        timeframe,
        act: actFilter,
        mode: modeFilter,
        availableActs: Array.from(actSet).sort((a, b) => b.localeCompare(a)),
        availableModes: Array.from(modeMap.entries()).map(([id, name]) => ({ id, name })),
      },
      settings: {
        ecoMaxCredits: settings.ecoMaxCredits,
        fullBuyMinCredits: settings.fullBuyMinCredits,
        sessionGapMinutes: settings.sessionGapMinutes,
        minSampleMatches: settings.minSampleMatches,
        minSampleRounds: settings.minSampleRounds,
      },
      trends,
      strengthsWeaknesses,
      rounds,
      tilt,
    };
  }

  public getFriendsComparison(
    options: {
      timeframe?: TimeframeFilter;
      act?: string;
      mode?: string;
      nowMs?: number;
    } = {},
  ): FriendsComparisonResponse {
    const settings = this.settingsService.getSettings();
    const timeframe: TimeframeFilter = options.timeframe ?? 'all';
    const actFilter = (options.act ?? '').trim();
    const modeFilter = (options.mode ?? '').trim().toLowerCase();
    const nowMs = options.nowMs ?? Date.now();
    const cutoffIso = getTimeframeCutoffIso(timeframe, nowMs);

    const trackedPlayers = this.repo.listPlayers();

    // Collect available Acts & Modes across all stored matches
    const filterMetaRows = this.db
      .prepare("SELECT DISTINCT season_short, queue_id, queue_name FROM matches WHERE LOWER(queue_id) != 'deathmatch'")
      .all() as Array<{ season_short: string; queue_id: string; queue_name: string }>;

    const actSet = new Set<string>();
    const modeMap = new Map<string, string>();
    for (const r of filterMetaRows) {
      if (r.season_short) actSet.add(r.season_short);
      if (r.queue_id) modeMap.set(r.queue_id.toLowerCase(), r.queue_name || r.queue_id);
    }

    // Fetch all tracked player participations
    const rows = this.db
      .prepare(
        `
        SELECT
          m.match_id, m.map_name, m.queue_id, m.queue_name, m.season_short,
          m.started_at, m.game_length_ms, m.rounds_played,
          m.red_rounds_won, m.blue_rounds_won, m.winning_team,
          mp.puuid, p.riot_name, mp.team_id, mp.agent_name,
          mp.score, mp.kills, mp.deaths, mp.assists,
          mp.headshots, mp.bodyshots, mp.legshots, mp.damage_dealt
        FROM matches m
        INNER JOIN match_players mp ON mp.match_id = m.match_id
        INNER JOIN players p ON p.puuid = mp.puuid
        WHERE mp.is_anonymized = 0 AND LOWER(m.queue_id) != 'deathmatch'
        ORDER BY m.started_at DESC
      `,
      )
      .all() as unknown as Array<MatchRowForAnalysis & { puuid: string; riot_name: string }>;

    const filteredRows = rows.filter((row) => {
      if (cutoffIso && row.started_at < cutoffIso) return false;
      if (actFilter && row.season_short !== actFilter) return false;
      if (modeFilter && row.queue_id.toLowerCase() !== modeFilter) return false;
      return true;
    });

    const uniqueMatchIds = Array.from(new Set(filteredRows.map((r) => r.match_id)));
    const killsByMatch = new Map<string, KillEventForKast[]>();

    if (uniqueMatchIds.length > 0) {
      const placeholders = uniqueMatchIds.map(() => '?').join(',');
      const killRows = this.db
        .prepare(
          `
          SELECT match_id, round_index, time_in_round_ms, killer_puuid, killer_team,
                 victim_puuid, victim_team, assistants_json
          FROM match_kills
          WHERE match_id IN (${placeholders})
          ORDER BY round_index ASC, time_in_round_ms ASC
        `,
        )
        .all(...uniqueMatchIds) as unknown as KillRow[];

      for (const k of killRows) {
        const ev: KillEventForKast = {
          roundIndex: k.round_index,
          timeInRoundMs: k.time_in_round_ms,
          killerPuuid: k.killer_puuid,
          killerTeam: k.killer_team,
          victimPuuid: k.victim_puuid,
          victimTeam: k.victim_team,
          assistantPuuids: parseAssistants(k.assistants_json),
        };
        const arr = killsByMatch.get(k.match_id);
        if (arr) arr.push(ev);
        else killsByMatch.set(k.match_id, [ev]);
      }
    }

    const samplesByPuuid = new Map<string, ChronologicalMatchSample[]>();
    const sharedByMatch = new Map<string, SharedMatchForFriendsInput>();

    for (const row of filteredRows) {
      const result = determineResult(row);
      const kast = calculateKastForMatch({
        playerPuuid: row.puuid,
        playerTeamId: row.team_id,
        totalRounds: row.rounds_played,
        kills: killsByMatch.get(row.match_id) ?? [],
      });

      const sample: ChronologicalMatchSample = {
        matchId: row.match_id,
        startedAt: row.started_at,
        gameLengthMs: row.game_length_ms,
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
      };
      const pList = samplesByPuuid.get(row.puuid);
      if (pList) pList.push(sample);
      else samplesByPuuid.set(row.puuid, [sample]);

      let shared = sharedByMatch.get(row.match_id);
      if (!shared) {
        shared = { matchId: row.match_id, participants: [] };
        sharedByMatch.set(row.match_id, shared);
      }
      shared.participants.push({
        puuid: row.puuid,
        riotName: row.riot_name,
        teamId: row.team_id,
        agentName: row.agent_name,
        won: result === 'win',
      });
    }

    const players: FriendComparisonPlayerRow[] = trackedPlayers.map((p) => ({
      puuid: p.puuid,
      riotName: p.riotName,
      riotTag: p.riotTag,
      isSelf: p.isSelf,
      currentTierName: p.currentTierName,
      currentRr: p.currentRr,
      metrics: aggregateMetrics(samplesByPuuid.get(p.puuid) ?? []),
    }));

    const { groups, agentCombos } = computeSquadAndAgentCombos(
      Array.from(sharedByMatch.values()),
      settings.minSampleMatches,
    );

    return {
      filters: {
        timeframe,
        act: actFilter,
        mode: modeFilter,
        availableActs: Array.from(actSet).sort((a, b) => b.localeCompare(a)),
        availableModes: Array.from(modeMap.entries()).map(([id, name]) => ({ id, name })),
      },
      minSampleMatches: settings.minSampleMatches,
      players,
      groups,
      agentCombos,
    };
  }
}
