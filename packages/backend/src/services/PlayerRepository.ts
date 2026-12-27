import type { DatabaseSync } from 'node:sqlite';
import type {
  ProviderAccount,
  ProviderMatch,
  ProviderMmrHistoryEntry,
  ProviderMmrSummary,
  StoredMatchParticipant,
  StoredMatchSummary,
  SyncRunRecord,
  TrackedPlayer,
  ValorantPlatform,
  ValorantRegion,
} from '@valtracker/shared';
import { withTransaction } from '../db/database.js';

interface PlayerRow {
  puuid: string;
  riot_name: string;
  riot_tag: string;
  is_self: number;
  region: string;
  platform: string;
  account_level: number | null;
  card_id: string | null;
  title_id: string | null;
  current_tier_id: number | null;
  current_tier_name: string | null;
  current_rr: number | null;
  current_elo: number | null;
  peak_tier_id: number | null;
  peak_tier_name: string | null;
  peak_season_short: string | null;
  consent_confirmed_at: string;
  created_at: string;
  last_synced_at: string | null;
  backfill_offset: number;
  match_count: number;
}

export interface RemovePlayerResult {
  removed: boolean;
  deletedExclusiveMatches: number;
  anonymizedSharedMatches: number;
}

export interface UpsertMatchesResult {
  added: number;
  skipped: number;
}

function mapPlayerRow(row: PlayerRow): TrackedPlayer {
  return {
    puuid: row.puuid,
    riotName: row.riot_name,
    riotTag: row.riot_tag,
    isSelf: row.is_self === 1,
    region: row.region as ValorantRegion,
    platform: row.platform as ValorantPlatform,
    accountLevel: row.account_level,
    cardId: row.card_id,
    titleId: row.title_id,
    currentTierId: row.current_tier_id,
    currentTierName: row.current_tier_name,
    currentRr: row.current_rr,
    currentElo: row.current_elo,
    peakTierId: row.peak_tier_id,
    peakTierName: row.peak_tier_name,
    peakSeasonShort: row.peak_season_short,
    consentConfirmedAt: row.consent_confirmed_at,
    createdAt: row.created_at,
    lastSyncedAt: row.last_synced_at,
    matchCount: row.match_count ?? 0,
    backfillOffset: row.backfill_offset ?? 0,
  };
}

export class PlayerRepository {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public listPlayers(): TrackedPlayer[] {
    const rows = this.db
      .prepare(
        `
        SELECT p.*,
          (SELECT COUNT(*) FROM match_players mp
           INNER JOIN matches m ON m.match_id = mp.match_id
           WHERE mp.puuid = p.puuid AND mp.is_anonymized = 0 AND LOWER(m.queue_id) != 'deathmatch') AS match_count
        FROM players p
        ORDER BY p.is_self DESC, p.created_at ASC
      `,
      )
      .all() as unknown as PlayerRow[];
    return rows.map(mapPlayerRow);
  }

  public getPlayerByPuuid(puuid: string): TrackedPlayer | null {
    const row = this.db
      .prepare(
        `
        SELECT p.*,
          (SELECT COUNT(*) FROM match_players mp
           INNER JOIN matches m ON m.match_id = mp.match_id
           WHERE mp.puuid = p.puuid AND mp.is_anonymized = 0 AND LOWER(m.queue_id) != 'deathmatch') AS match_count
        FROM players p
        WHERE p.puuid = ?
      `,
      )
      .get(puuid) as unknown as PlayerRow | undefined;
    return row ? mapPlayerRow(row) : null;
  }

  public upsertPlayer(params: {
    account: ProviderAccount;
    isSelf: boolean;
    region: ValorantRegion;
    platform: ValorantPlatform;
    consentConfirmedAt: string;
  }): TrackedPlayer {
    const now = new Date().toISOString();
    withTransaction(this.db, () => {
      if (params.isSelf) {
        this.db.prepare('UPDATE players SET is_self = 0 WHERE puuid != ?').run(params.account.puuid);
      }

      this.db
        .prepare(
          `
          INSERT INTO players (
            puuid, riot_name, riot_tag, is_self, region, platform,
            account_level, card_id, title_id, consent_confirmed_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(puuid) DO UPDATE SET
            riot_name = excluded.riot_name,
            riot_tag = excluded.riot_tag,
            is_self = excluded.is_self,
            region = excluded.region,
            platform = excluded.platform,
            account_level = excluded.account_level,
            card_id = excluded.card_id,
            title_id = excluded.title_id
        `,
        )
        .run(
          params.account.puuid,
          params.account.name,
          params.account.tag,
          params.isSelf ? 1 : 0,
          params.region,
          params.platform,
          params.account.accountLevel,
          params.account.cardId,
          params.account.titleId,
          params.consentConfirmedAt,
          now,
        );
    });

    return this.getPlayerByPuuid(params.account.puuid)!;
  }

  public updatePlayerSettings(
    puuid: string,
    patch: { isSelf?: boolean; region?: ValorantRegion; platform?: ValorantPlatform },
  ): TrackedPlayer | null {
    const existing = this.getPlayerByPuuid(puuid);
    if (!existing) {
      return null;
    }

    withTransaction(this.db, () => {
      if (patch.isSelf === true) {
        this.db.prepare('UPDATE players SET is_self = 0 WHERE puuid != ?').run(puuid);
      }
      this.db
        .prepare('UPDATE players SET is_self = ?, region = ?, platform = ? WHERE puuid = ?')
        .run(
          patch.isSelf !== undefined ? (patch.isSelf ? 1 : 0) : existing.isSelf ? 1 : 0,
          patch.region ?? existing.region,
          patch.platform ?? existing.platform,
          puuid,
        );
    });

    return this.getPlayerByPuuid(puuid);
  }

  public updatePlayerSyncState(
    puuid: string,
    params: {
      account?: ProviderAccount;
      mmr?: ProviderMmrSummary | null;
      lastSyncedAt: string;
      backfillOffset?: number;
    },
  ): void {
    const existing = this.getPlayerByPuuid(puuid);
    if (!existing) {
      return;
    }

    this.db
      .prepare(
        `
        UPDATE players SET
          riot_name = ?,
          riot_tag = ?,
          account_level = ?,
          card_id = ?,
          title_id = ?,
          current_tier_id = ?,
          current_tier_name = ?,
          current_rr = ?,
          current_elo = ?,
          peak_tier_id = ?,
          peak_tier_name = ?,
          peak_season_short = ?,
          last_synced_at = ?,
          backfill_offset = ?
        WHERE puuid = ?
      `,
      )
      .run(
        params.account?.name ?? existing.riotName,
        params.account?.tag ?? existing.riotTag,
        params.account?.accountLevel ?? existing.accountLevel,
        params.account?.cardId ?? existing.cardId,
        params.account?.titleId ?? existing.titleId,
        params.mmr ? params.mmr.currentTierId : existing.currentTierId,
        params.mmr ? params.mmr.currentTierName : existing.currentTierName,
        params.mmr ? params.mmr.currentRr : existing.currentRr,
        params.mmr ? params.mmr.currentElo : existing.currentElo,
        params.mmr ? params.mmr.peakTierId : existing.peakTierId,
        params.mmr ? params.mmr.peakTierName : existing.peakTierName,
        params.mmr ? params.mmr.peakSeasonShort : existing.peakSeasonShort,
        params.lastSyncedAt,
        params.backfillOffset !== undefined
          ? Math.max(existing.backfillOffset, params.backfillOffset)
          : existing.backfillOffset,
        puuid,
      );
  }

  /**
   * Entfernt einen Spieler und löscht alle persönlichen Daten:
   * - Spieler-Stammdaten, MMR-Verlauf, Sync-Referenzen und Tipp-Caches werden entfernt.
   * - Exklusive Matches (kein anderer getrackter Spieler beteiligt) werden per CASCADE gelöscht.
   * - In gemeinsamen Matches mit anderen getrackten Spielern werden Name, Tag und PUUID
   *   des entfernten Spielers anonymisiert (Match bleibt für verbleibende Spieler intakt).
   */
  public removePlayerAndPersonalData(puuid: string): RemovePlayerResult {
    const existing = this.getPlayerByPuuid(puuid);
    if (!existing) {
      return { removed: false, deletedExclusiveMatches: 0, anonymizedSharedMatches: 0 };
    }

    return withTransaction(this.db, () => {
      // 1. Spieler löschen (CASCADE löscht mmr_history)
      this.db.prepare('DELETE FROM players WHERE puuid = ?').run(puuid);

      // 2. Sync-Protokolle und Tipp-Caches von persönlichen Daten bereinigen
      this.db
        .prepare("UPDATE sync_runs SET target_puuid = NULL, target_label = 'Removed Player' WHERE target_puuid = ?")
        .run(puuid);
      this.db.prepare('DELETE FROM tip_cache WHERE cache_key LIKE ?').run(`%${puuid}%`);

      // 3. Alle Matches finden, an denen der entfernte Spieler beteiligt war
      const playerMatchRows = this.db
        .prepare('SELECT DISTINCT match_id FROM match_players WHERE puuid = ?')
        .all(puuid) as Array<{ match_id: string }>;

      let deletedExclusiveMatches = 0;
      let anonymizedSharedMatches = 0;

      const checkOtherTracked = this.db.prepare(
        `
        SELECT COUNT(*) AS cnt
        FROM match_players mp
        INNER JOIN players p ON p.puuid = mp.puuid
        WHERE mp.match_id = ?
      `,
      );
      const deleteMatch = this.db.prepare('DELETE FROM matches WHERE match_id = ?');
      const anonPuuid = `removed-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      for (const { match_id: matchId } of playerMatchRows) {
        const countRow = checkOtherTracked.get(matchId) as { cnt: number };
        if (countRow.cnt === 0) {
          deleteMatch.run(matchId);
          deletedExclusiveMatches += 1;
        } else {
          // Gemeinsames Match bleibt erhalten; personenbezogene Daten werden anonymisiert
          this.db
            .prepare(
              `
              UPDATE match_players
              SET puuid = ?, riot_name = 'Removed Player', riot_tag = '0000', is_anonymized = 1
              WHERE match_id = ? AND puuid = ?
            `,
            )
            .run(anonPuuid, matchId, puuid);

          this.db
            .prepare(
              `
              UPDATE match_round_player_stats
              SET puuid = ?
              WHERE match_id = ? AND puuid = ?
            `,
            )
            .run(anonPuuid, matchId, puuid);

          this.db
            .prepare('UPDATE match_rounds SET first_blood_puuid = ? WHERE match_id = ? AND first_blood_puuid = ?')
            .run(anonPuuid, matchId, puuid);

          this.db
            .prepare('UPDATE match_kills SET killer_puuid = ? WHERE match_id = ? AND killer_puuid = ?')
            .run(anonPuuid, matchId, puuid);

          this.db
            .prepare('UPDATE match_kills SET victim_puuid = ? WHERE match_id = ? AND victim_puuid = ?')
            .run(anonPuuid, matchId, puuid);

          // Assistants JSON ebenfalls anonymisieren
          const killRows = this.db
            .prepare('SELECT id, assistants_json FROM match_kills WHERE match_id = ? AND assistants_json LIKE ?')
            .all(matchId, `%${puuid}%`) as Array<{ id: number; assistants_json: string }>;

          const updateAssistants = this.db.prepare(
            'UPDATE match_kills SET assistants_json = ? WHERE id = ?',
          );
          for (const kRow of killRows) {
            try {
              const list = JSON.parse(kRow.assistants_json) as string[];
              const replaced = list.map((id) => (id === puuid ? anonPuuid : id));
              updateAssistants.run(JSON.stringify(replaced), kRow.id);
            } catch {
              // ignore malformed JSON
            }
          }

          anonymizedSharedMatches += 1;
        }
      }

      return { removed: true, deletedExclusiveMatches, anonymizedSharedMatches };
    });
  }

  /**
   * Speichert vollständige Matches transaktional und dedupliziert strikt über match_id.
   * Bereits vorhandene Matches werden nicht dupliziert oder überschrieben.
   */
  public saveMatches(matches: ProviderMatch[]): UpsertMatchesResult {
    if (matches.length === 0) {
      return { added: 0, skipped: 0 };
    }

    const now = new Date().toISOString();

    return withTransaction(this.db, () => {
      let added = 0;
      let skipped = 0;

      const existsStmt = this.db.prepare('SELECT 1 FROM matches WHERE match_id = ?');
      const insertMatch = this.db.prepare(
        `
        INSERT INTO matches (
          match_id, map_id, map_name, queue_id, queue_name, mode_type,
          season_id, season_short, region, cluster, platform,
          started_at, game_length_ms, is_completed, rounds_played,
          red_rounds_won, blue_rounds_won, winning_team, synced_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      );
      const insertPlayer = this.db.prepare(
        `
        INSERT OR IGNORE INTO match_players (
          match_id, puuid, riot_name, riot_tag, team_id, party_id,
          agent_id, agent_name, tier_id, tier_name, score, kills, deaths, assists,
          headshots, bodyshots, legshots, damage_dealt, damage_received,
          spent_overall, spent_average, loadout_overall, loadout_average, afk_rounds, is_anonymized
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `,
      );
      const insertRound = this.db.prepare(
        `
        INSERT OR IGNORE INTO match_rounds (
          match_id, round_index, result, ceremony, winning_team, winning_team_role,
          first_blood_puuid, plant_time_ms, plant_site, plant_x, plant_y, defuse_time_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      );
      const insertRoundPlayer = this.db.prepare(
        `
        INSERT OR IGNORE INTO match_round_player_stats (
          match_id, round_index, puuid, team_id, score, kills,
          headshots, bodyshots, legshots, damage_dealt, loadout_value, credits_remaining,
          weapon_id, weapon_name, armor_id, armor_name, was_afk, stayed_in_spawn, received_penalty
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      );
      const insertKill = this.db.prepare(
        `
        INSERT INTO match_kills (
          match_id, round_index, time_in_round_ms, time_in_match_ms,
          killer_puuid, killer_team, victim_puuid, victim_team, assistants_json,
          weapon_id, weapon_name, victim_x, victim_y, killer_x, killer_y, killer_view_radians
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      );

      for (const m of matches) {
        const existing = existsStmt.get(m.matchId);
        if (existing) {
          skipped += 1;
          continue;
        }

        const redTeam = m.teams.find((t) => t.teamId.toLowerCase() === 'red');
        const blueTeam = m.teams.find((t) => t.teamId.toLowerCase() === 'blue');
        const winningTeam = m.teams.find((t) => t.won)?.teamId ?? null;
        const roundsPlayed =
          m.rounds.length > 0
            ? m.rounds.length
            : (redTeam?.roundsWon ?? 0) + (blueTeam?.roundsWon ?? 0);

        insertMatch.run(
          m.matchId,
          m.mapId,
          m.mapName,
          m.queueId,
          m.queueName,
          m.modeType,
          m.seasonId,
          m.seasonShort,
          m.region,
          m.cluster,
          m.platform,
          m.startedAt,
          m.gameLengthMs,
          m.isCompleted ? 1 : 0,
          roundsPlayed,
          redTeam?.roundsWon ?? 0,
          blueTeam?.roundsWon ?? 0,
          winningTeam,
          now,
        );

        for (const p of m.players) {
          insertPlayer.run(
            m.matchId,
            p.puuid,
            p.name,
            p.tag,
            p.teamId,
            p.partyId,
            p.agentId,
            p.agentName,
            p.tierId,
            p.tierName,
            p.score,
            p.kills,
            p.deaths,
            p.assists,
            p.headshots,
            p.bodyshots,
            p.legshots,
            p.damageDealt,
            p.damageReceived,
            p.spentOverall,
            p.spentAverage,
            p.loadoutOverall,
            p.loadoutAverage,
            p.afkRounds,
          );
        }

        for (const r of m.rounds) {
          insertRound.run(
            m.matchId,
            r.roundIndex,
            r.result,
            r.ceremony,
            r.winningTeam,
            r.winningTeamRole,
            r.firstBloodPuuid,
            r.plantTimeMs,
            r.plantSite,
            r.plantX,
            r.plantY,
            r.defuseTimeMs,
          );

          for (const ps of r.playerStats) {
            insertRoundPlayer.run(
              m.matchId,
              r.roundIndex,
              ps.puuid,
              ps.teamId,
              ps.score,
              ps.kills,
              ps.headshots,
              ps.bodyshots,
              ps.legshots,
              ps.damageDealt,
              ps.loadoutValue,
              ps.creditsRemaining,
              ps.weaponId,
              ps.weaponName,
              ps.armorId,
              ps.armorName,
              ps.wasAfk ? 1 : 0,
              ps.stayedInSpawn ? 1 : 0,
              ps.receivedPenalty ? 1 : 0,
            );
          }
        }

        for (const k of m.kills) {
          insertKill.run(
            m.matchId,
            k.roundIndex,
            k.timeInRoundMs,
            k.timeInMatchMs,
            k.killerPuuid,
            k.killerTeam,
            k.victimPuuid,
            k.victimTeam,
            JSON.stringify(k.assistantPuuids),
            k.weaponId,
            k.weaponName,
            k.victimX,
            k.victimY,
            k.killerX,
            k.killerY,
            k.killerViewRadians,
          );
        }

        added += 1;
      }

      return { added, skipped };
    });
  }

  public saveMmrHistory(puuid: string, entries: ProviderMmrHistoryEntry[]): number {
    if (entries.length === 0) {
      return 0;
    }

    return withTransaction(this.db, () => {
      let added = 0;
      const stmt = this.db.prepare(
        `
        INSERT OR IGNORE INTO mmr_history (
          puuid, match_id, tier_id, tier_name, rr, last_change, elo,
          refunded_rr, was_derank_protected, season_id, season_short,
          map_id, map_name, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      );

      for (const e of entries) {
        const res = stmt.run(
          puuid,
          e.matchId,
          e.tierId,
          e.tierName,
          e.rr,
          e.lastChange,
          e.elo,
          e.refundedRr,
          e.wasDerankProtected ? 1 : 0,
          e.seasonId,
          e.seasonShort,
          e.mapId,
          e.mapName,
          e.recordedAt,
        );
        if (Number(res.changes) > 0) {
          added += 1;
        }
      }
      return added;
    });
  }

  public countStoredMatches(): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM matches WHERE LOWER(queue_id) != 'deathmatch'")
      .get() as { cnt: number };
    return row.cnt;
  }

  /**
   * Keeps at most `maxPerPlayer` (default 6) most recent Deathmatches per tracked player
   * and deletes older Deathmatches that are no longer within the top N for any tracked player.
   */
  public pruneDeathmatches(maxPerPlayer = 6): number {
    return withTransaction(this.db, () => {
      const tracked = this.db.prepare('SELECT puuid FROM players').all() as Array<{
        puuid: string;
      }>;
      const keepIds = new Set<string>();

      const topStmt = this.db.prepare(
        `
        SELECT m.match_id
        FROM matches m
        INNER JOIN match_players mp ON mp.match_id = m.match_id
        WHERE mp.puuid = ? AND mp.is_anonymized = 0 AND LOWER(m.queue_id) = 'deathmatch'
        ORDER BY m.started_at DESC
        LIMIT ?
      `,
      );

      for (const p of tracked) {
        const rows = topStmt.all(p.puuid, maxPerPlayer) as Array<{ match_id: string }>;
        for (const r of rows) {
          keepIds.add(r.match_id);
        }
      }

      const allDmRows = this.db
        .prepare("SELECT match_id FROM matches WHERE LOWER(queue_id) = 'deathmatch'")
        .all() as Array<{ match_id: string }>;

      const delStmt = this.db.prepare('DELETE FROM matches WHERE match_id = ?');
      let deleted = 0;
      for (const r of allDmRows) {
        if (!keepIds.has(r.match_id)) {
          delStmt.run(r.match_id);
          deleted += 1;
        }
      }
      return deleted;
    });
  }

  public getKnownMmrMatchIds(puuid: string): string[] {
    const rows = this.db
      .prepare('SELECT match_id FROM mmr_history WHERE puuid = ? ORDER BY recorded_at DESC')
      .all(puuid) as Array<{ match_id: string }>;
    return rows.map((r) => r.match_id);
  }

  public findMissingMatchIds(candidateIds: readonly string[]): string[] {
    const unique = Array.from(new Set(candidateIds.filter((id) => id.trim().length > 0)));
    if (unique.length === 0) return [];

    const placeholders = unique.map(() => '?').join(',');
    const existingRows = this.db
      .prepare(`SELECT match_id FROM matches WHERE match_id IN (${placeholders})`)
      .all(...unique) as Array<{ match_id: string }>;
    const unavailableRows = this.db
      .prepare(`SELECT match_id FROM unavailable_matches WHERE match_id IN (${placeholders})`)
      .all(...unique) as Array<{ match_id: string }>;

    const known = new Set<string>([
      ...existingRows.map((r) => r.match_id),
      ...unavailableRows.map((r) => r.match_id),
    ]);

    return unique.filter((id) => !known.has(id));
  }

  public markMatchUnavailable(matchId: string): void {
    this.db
      .prepare(
        'INSERT OR REPLACE INTO unavailable_matches (match_id, checked_at) VALUES (?, ?)',
      )
      .run(matchId, new Date().toISOString());
  }

  public listStoredMatches(options: { puuid?: string; limit?: number } = {}): StoredMatchSummary[] {
    const limit = Math.min(200, Math.max(1, options.limit ?? 50));

    const matchRows = options.puuid
      ? (this.db
          .prepare(
            `
            SELECT m.*
            FROM matches m
            INNER JOIN match_players mp ON mp.match_id = m.match_id
            WHERE mp.puuid = ? AND mp.is_anonymized = 0 AND LOWER(m.queue_id) != 'deathmatch'
            ORDER BY m.started_at DESC
            LIMIT ?
          `,
          )
          .all(options.puuid, limit) as Array<{
          match_id: string;
          map_name: string;
          queue_id: string;
          queue_name: string;
          season_short: string;
          started_at: string;
          rounds_played: number;
          red_rounds_won: number;
          blue_rounds_won: number;
          winning_team: string | null;
        }>)
      : (this.db
          .prepare(
            `
            SELECT m.*
            FROM matches m
            WHERE LOWER(m.queue_id) != 'deathmatch'
            ORDER BY m.started_at DESC
            LIMIT ?
          `,
          )
          .all(limit) as Array<{
          match_id: string;
          map_name: string;
          queue_id: string;
          queue_name: string;
          season_short: string;
          started_at: string;
          rounds_played: number;
          red_rounds_won: number;
          blue_rounds_won: number;
          winning_team: string | null;
        }>);

    const participantsStmt = this.db.prepare(
      `
      SELECT mp.puuid, p.riot_name, p.riot_tag, p.is_self, mp.agent_name, mp.team_id,
             mp.kills, mp.deaths, mp.assists
      FROM match_players mp
      INNER JOIN players p ON p.puuid = mp.puuid
      WHERE mp.match_id = ? AND mp.is_anonymized = 0
      ORDER BY p.is_self DESC, p.riot_name ASC
    `,
    );

    return matchRows.map((m) => {
      const partRows = participantsStmt.all(m.match_id) as Array<{
        puuid: string;
        riot_name: string;
        riot_tag: string;
        is_self: number;
        agent_name: string;
        team_id: string;
        kills: number;
        deaths: number;
        assists: number;
      }>;

      const trackedParticipants: StoredMatchParticipant[] = partRows.map((p) => ({
        puuid: p.puuid,
        riotName: p.riot_name,
        riotTag: p.riot_tag,
        isSelf: p.is_self === 1,
        agentName: p.agent_name,
        teamId: p.team_id,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        won: m.winning_team !== null && m.winning_team === p.team_id,
      }));

      return {
        matchId: m.match_id,
        mapName: m.map_name,
        queueId: m.queue_id,
        queueName: m.queue_name,
        seasonShort: m.season_short,
        startedAt: m.started_at,
        roundsPlayed: m.rounds_played,
        redRoundsWon: m.red_rounds_won,
        blueRoundsWon: m.blue_rounds_won,
        winningTeam: m.winning_team,
        trackedParticipants,
      };
    });
  }

  public createSyncRun(params: {
    triggerType: SyncRunRecord['triggerType'];
    targetPuuid: string | null;
    targetLabel: string | null;
  }): number {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `
        INSERT INTO sync_runs (trigger_type, target_puuid, target_label, status, started_at)
        VALUES (?, ?, ?, 'running', ?)
      `,
      )
      .run(params.triggerType, params.targetPuuid, params.targetLabel, now);
    return Number(res.lastInsertRowid);
  }

  public finishSyncRun(
    runId: number,
    params: {
      status: 'success' | 'partial' | 'error';
      matchesAdded: number;
      matchesSkipped: number;
      mmrEntriesAdded: number;
      errorCode?: string | null;
      errorMessage?: string | null;
    },
  ): void {
    this.db
      .prepare(
        `
        UPDATE sync_runs SET
          status = ?,
          matches_added = ?,
          matches_skipped = ?,
          mmr_entries_added = ?,
          error_code = ?,
          error_message = ?,
          finished_at = ?
        WHERE id = ?
      `,
      )
      .run(
        params.status,
        params.matchesAdded,
        params.matchesSkipped,
        params.mmrEntriesAdded,
        params.errorCode ?? null,
        params.errorMessage ?? null,
        new Date().toISOString(),
        runId,
      );
  }

  public listSyncRuns(limit = 20): SyncRunRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT ?')
      .all(Math.min(100, Math.max(1, limit))) as Array<{
      id: number;
      trigger_type: SyncRunRecord['triggerType'];
      target_puuid: string | null;
      target_label: string | null;
      status: SyncRunRecord['status'];
      matches_added: number;
      matches_skipped: number;
      mmr_entries_added: number;
      error_code: string | null;
      error_message: string | null;
      started_at: string;
      finished_at: string | null;
    }>;

    return rows.map((r) => ({
      id: r.id,
      triggerType: r.trigger_type,
      targetPuuid: r.target_puuid,
      targetLabel: r.target_label,
      status: r.status,
      matchesAdded: r.matches_added,
      matchesSkipped: r.matches_skipped,
      mmrEntriesAdded: r.mmr_entries_added,
      errorCode: r.error_code,
      errorMessage: r.error_message,
      startedAt: r.started_at,
      finishedAt: r.finished_at,
    }));
  }

  public getCachedPlayerRanks(
    puuids: string[],
    maxAgeHours = 24,
  ): Map<string, { tierId: number; tierName: string; fetchedAt: string }> {
    const result = new Map<string, { tierId: number; tierName: string; fetchedAt: string }>();
    if (puuids.length === 0) {
      return result;
    }

    const unique = Array.from(new Set(puuids));
    const cutoffIso = new Date(Date.now() - maxAgeHours * 3_600_000).toISOString();
    const placeholders = unique.map(() => '?').join(',');
    const rows = this.db
      .prepare(
        `
        SELECT puuid, tier_id, tier_name, fetched_at
        FROM player_rank_cache
        WHERE puuid IN (${placeholders}) AND fetched_at >= ?
      `,
      )
      .all(...unique, cutoffIso) as Array<{
      puuid: string;
      tier_id: number;
      tier_name: string;
      fetched_at: string;
    }>;

    for (const r of rows) {
      result.set(r.puuid, {
        tierId: r.tier_id,
        tierName: r.tier_name,
        fetchedAt: r.fetched_at,
      });
    }
    return result;
  }

  public upsertCachedPlayerRank(puuid: string, tierId: number, tierName: string): void {
    this.db
      .prepare(
        `
        INSERT INTO player_rank_cache (puuid, tier_id, tier_name, fetched_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(puuid) DO UPDATE SET
          tier_id = excluded.tier_id,
          tier_name = excluded.tier_name,
          fetched_at = excluded.fetched_at
      `,
      )
      .run(puuid, tierId, tierName, new Date().toISOString());
  }

  /**
   * Updates a player's displayed Current Rank across stored Deathmatch scoreboards only
   * (never alters historical Match Ranks in Competitive matches).
   */
  public updateDeathmatchPlayerRank(puuid: string, tierId: number, tierName: string): void {
    this.db
      .prepare(
        `
        UPDATE match_players
        SET tier_id = ?, tier_name = ?
        WHERE puuid = ?
          AND match_id IN (SELECT match_id FROM matches WHERE LOWER(queue_id) = 'deathmatch')
      `,
      )
      .run(tierId, tierName, puuid);
  }

  public getDeathmatchLobbyMeta(matchId: string): {
    matchId: string;
    region: string | null;
    platform: string;
    players: Array<{ puuid: string; tierId: number; tierName: string; isAnonymized: number }>;
  } | null {
    const match = this.db
      .prepare(
        `
        SELECT match_id, region, platform
        FROM matches
        WHERE match_id = ? AND LOWER(queue_id) = 'deathmatch'
      `,
      )
      .get(matchId) as { match_id: string; region: string | null; platform: string } | undefined;

    if (!match) {
      return null;
    }

    const players = this.db
      .prepare(
        `
        SELECT puuid, tier_id, tier_name, is_anonymized
        FROM match_players
        WHERE match_id = ?
        ORDER BY score DESC, kills DESC
      `,
      )
      .all(matchId) as Array<{
      puuid: string;
      tier_id: number;
      tier_name: string;
      is_anonymized: number;
    }>;

    return {
      matchId: match.match_id,
      region: match.region,
      platform: match.platform,
      players: players.map((p) => ({
        puuid: p.puuid,
        tierId: p.tier_id,
        tierName: p.tier_name,
        isAnonymized: p.is_anonymized,
      })),
    };
  }
}
