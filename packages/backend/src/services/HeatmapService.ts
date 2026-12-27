import type { DatabaseSync } from 'node:sqlite';
import {
  resolveRoundSides,
  worldToMinimapNormalized,
  type HeatmapKillPositionMode,
  type HeatmapPoint,
  type HeatmapSideFilter,
  type PlayerHeatmapResponse,
  type TimeframeFilter,
} from '@valtracker/shared';
import type { ValorantAssetsClient } from '../providers/ValorantAssetsClient.js';
import type { PlayerRepository } from './PlayerRepository.js';

interface HeatmapMatchRow {
  match_id: string;
  map_id: string;
  map_name: string;
  queue_id: string;
  started_at: string;
  team_id: string;
  agent_name: string;
}

interface HeatmapRoundRow {
  match_id: string;
  round_index: number;
  winning_team: string;
  winning_team_role: string | null;
}

interface HeatmapKillRow {
  match_id: string;
  round_index: number;
  killer_puuid: string;
  victim_puuid: string;
  weapon_name: string | null;
  victim_x: number;
  victim_y: number;
  killer_x: number | null;
  killer_y: number | null;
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

export class HeatmapService {
  private readonly db: DatabaseSync;
  private readonly repo: PlayerRepository;
  private readonly assetsClient: ValorantAssetsClient;

  constructor(db: DatabaseSync, repo: PlayerRepository, assetsClient: ValorantAssetsClient) {
    this.db = db;
    this.repo = repo;
    this.assetsClient = assetsClient;
  }

  public async getPlayerHeatmap(
    puuid: string,
    options: {
      map?: string;
      agent?: string;
      side?: HeatmapSideFilter;
      timeframe?: TimeframeFilter;
      killPosition?: HeatmapKillPositionMode;
      nowMs?: number;
    } = {},
  ): Promise<PlayerHeatmapResponse | null> {
    const player = this.repo.getPlayerByPuuid(puuid);
    if (!player) {
      return null;
    }

    const timeframe: TimeframeFilter = options.timeframe ?? 'all';
    const sideFilter: HeatmapSideFilter = options.side ?? 'all';
    const agentFilter = (options.agent ?? '').trim();
    const requestedMap = (options.map ?? '').trim();
    const killPosition: HeatmapKillPositionMode = options.killPosition ?? 'killer';
    const cutoffIso = getTimeframeCutoffIso(timeframe, options.nowMs ?? Date.now());

    const allMatches = this.db
      .prepare(
        `
        SELECT m.match_id, m.map_id, m.map_name, m.queue_id, m.started_at,
               mp.team_id, mp.agent_name
        FROM matches m
        INNER JOIN match_players mp ON mp.match_id = m.match_id
        WHERE mp.puuid = ? AND mp.is_anonymized = 0 AND LOWER(m.queue_id) != 'deathmatch'
        ORDER BY m.started_at DESC
      `,
      )
      .all(puuid) as unknown as HeatmapMatchRow[];

    const timeFiltered = allMatches.filter((m) => !cutoffIso || m.started_at >= cutoffIso);

    // Build available maps & agents across the active timeframe
    const mapCounts = new Map<string, { mapId: string; mapName: string; matchCount: number }>();
    const agentSet = new Set<string>();
    for (const m of timeFiltered) {
      agentSet.add(m.agent_name);
      const key = m.map_name.toLowerCase();
      const entry = mapCounts.get(key);
      if (entry) entry.matchCount += 1;
      else mapCounts.set(key, { mapId: m.map_id, mapName: m.map_name, matchCount: 1 });
    }

    const availableMaps = Array.from(mapCounts.values()).sort(
      (a, b) => b.matchCount - a.matchCount || a.mapName.localeCompare(b.mapName),
    );
    const availableAgents = Array.from(agentSet).sort((a, b) => a.localeCompare(b));

    const chosenMapInfo = requestedMap
      ? availableMaps.find(
          (m) =>
            m.mapName.toLowerCase() === requestedMap.toLowerCase() ||
            m.mapId.toLowerCase() === requestedMap.toLowerCase(),
        ) ?? availableMaps[0]
      : availableMaps[0];

    if (!chosenMapInfo) {
      return {
        player,
        selectedMap: null,
        availableMaps,
        availableAgents,
        filters: {
          map: requestedMap,
          agent: agentFilter,
          side: sideFilter,
          timeframe,
          killPosition,
        },
        summary: {
          matchesMatched: 0,
          totalKills: 0,
          totalDeaths: 0,
          omittedWithoutCoords: 0,
        },
        points: [],
      };
    }

    const selectedMap = await this.assetsClient.getMapMetadata({
      mapId: chosenMapInfo.mapId,
      mapName: chosenMapInfo.mapName,
    });

    const filteredMatches = timeFiltered.filter((m) => {
      if (m.map_name.toLowerCase() !== chosenMapInfo.mapName.toLowerCase()) return false;
      if (agentFilter && m.agent_name.toLowerCase() !== agentFilter.toLowerCase()) return false;
      return true;
    });

    if (filteredMatches.length === 0 || !selectedMap) {
      return {
        player,
        selectedMap,
        availableMaps,
        availableAgents,
        filters: {
          map: chosenMapInfo.mapName,
          agent: agentFilter,
          side: sideFilter,
          timeframe,
          killPosition,
        },
        summary: {
          matchesMatched: filteredMatches.length,
          totalKills: 0,
          totalDeaths: 0,
          omittedWithoutCoords: 0,
        },
        points: [],
      };
    }

    const matchIds = filteredMatches.map((m) => m.match_id);
    const matchMap = new Map(filteredMatches.map((m) => [m.match_id, m]));
    const placeholders = matchIds.map(() => '?').join(',');

    const roundRows = this.db
      .prepare(
        `
        SELECT match_id, round_index, winning_team, winning_team_role
        FROM match_rounds
        WHERE match_id IN (${placeholders})
      `,
      )
      .all(...matchIds) as unknown as HeatmapRoundRow[];

    const sideByMatchRound = new Map<string, 'Attack' | 'Defense'>();
    for (const r of roundRows) {
      const meta = matchMap.get(r.match_id);
      if (!meta) continue;
      const sides = resolveRoundSides({
        roundIndex: r.round_index,
        winningTeam: r.winning_team,
        winningTeamRole: r.winning_team_role,
        queueId: meta.queue_id,
      });
      const playerSide = meta.team_id.toLowerCase() === 'red' ? sides.redSide : sides.blueSide;
      sideByMatchRound.set(`${r.match_id}:${r.round_index}`, playerSide);
    }

    const killRows = this.db
      .prepare(
        `
        SELECT match_id, round_index, killer_puuid, victim_puuid,
               weapon_name, victim_x, victim_y, killer_x, killer_y
        FROM match_kills
        WHERE match_id IN (${placeholders})
          AND (killer_puuid = ? OR victim_puuid = ?)
      `,
      )
      .all(...matchIds, puuid, puuid) as unknown as HeatmapKillRow[];

    const points: HeatmapPoint[] = [];
    let totalKills = 0;
    let totalDeaths = 0;
    let omittedWithoutCoords = 0;

    for (const k of killRows) {
      const meta = matchMap.get(k.match_id);
      if (!meta) continue;

      const playerSide =
        sideByMatchRound.get(`${k.match_id}:${k.round_index}`) ??
        (k.round_index < 12 ? (meta.team_id.toLowerCase() === 'red' ? 'Attack' : 'Defense') : meta.team_id.toLowerCase() === 'red' ? 'Defense' : 'Attack');

      if (sideFilter === 'attack' && playerSide !== 'Attack') continue;
      if (sideFilter === 'defense' && playerSide !== 'Defense') continue;

      if (k.killer_puuid === puuid) {
        const useKillerCoords =
          killPosition === 'killer' && k.killer_x !== null && k.killer_y !== null;
        const worldX = useKillerCoords ? k.killer_x! : k.victim_x;
        const worldY = useKillerCoords ? k.killer_y! : k.victim_y;

        if (worldX === 0 && worldY === 0) {
          omittedWithoutCoords += 1;
        } else {
          const projected = worldToMinimapNormalized(worldX, worldY, selectedMap.transform);
          points.push({
            matchId: k.match_id,
            roundIndex: k.round_index,
            eventType: 'kill',
            side: playerSide,
            agentName: meta.agent_name,
            weaponName: k.weapon_name,
            worldX,
            worldY,
            normX: projected.normX,
            normY: projected.normY,
            inBounds: projected.inBounds,
          });
          totalKills += 1;
        }
      }

      if (k.victim_puuid === puuid) {
        if (k.victim_x === 0 && k.victim_y === 0) {
          omittedWithoutCoords += 1;
        } else {
          const projected = worldToMinimapNormalized(k.victim_x, k.victim_y, selectedMap.transform);
          points.push({
            matchId: k.match_id,
            roundIndex: k.round_index,
            eventType: 'death',
            side: playerSide,
            agentName: meta.agent_name,
            weaponName: k.weapon_name,
            worldX: k.victim_x,
            worldY: k.victim_y,
            normX: projected.normX,
            normY: projected.normY,
            inBounds: projected.inBounds,
          });
          totalDeaths += 1;
        }
      }
    }

    return {
      player,
      selectedMap,
      availableMaps,
      availableAgents,
      filters: {
        map: chosenMapInfo.mapName,
        agent: agentFilter,
        side: sideFilter,
        timeframe,
        killPosition,
      },
      summary: {
        matchesMatched: filteredMatches.length,
        totalKills,
        totalDeaths,
        omittedWithoutCoords,
      },
      points,
    };
  }
}
