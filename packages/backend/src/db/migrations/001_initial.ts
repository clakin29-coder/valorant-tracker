export interface Migration {
  id: number;
  name: string;
  sql: string;
}

export const migration001Initial: Migration = {
  id: 1,
  name: '001_initial_schema',
  sql: `
    CREATE TABLE IF NOT EXISTS players (
      puuid TEXT PRIMARY KEY,
      riot_name TEXT NOT NULL,
      riot_tag TEXT NOT NULL,
      is_self INTEGER NOT NULL DEFAULT 0,
      region TEXT NOT NULL DEFAULT 'eu',
      platform TEXT NOT NULL DEFAULT 'pc',
      account_level INTEGER,
      card_id TEXT,
      title_id TEXT,
      current_tier_id INTEGER,
      current_tier_name TEXT,
      current_rr INTEGER,
      current_elo INTEGER,
      peak_tier_id INTEGER,
      peak_tier_name TEXT,
      peak_season_short TEXT,
      consent_confirmed_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_synced_at TEXT,
      backfill_offset INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS matches (
      match_id TEXT PRIMARY KEY,
      map_id TEXT NOT NULL,
      map_name TEXT NOT NULL,
      queue_id TEXT NOT NULL,
      queue_name TEXT NOT NULL,
      mode_type TEXT,
      season_id TEXT NOT NULL,
      season_short TEXT NOT NULL,
      region TEXT,
      cluster TEXT,
      platform TEXT NOT NULL,
      started_at TEXT NOT NULL,
      game_length_ms INTEGER NOT NULL,
      is_completed INTEGER NOT NULL DEFAULT 1,
      rounds_played INTEGER NOT NULL,
      red_rounds_won INTEGER NOT NULL DEFAULT 0,
      blue_rounds_won INTEGER NOT NULL DEFAULT 0,
      winning_team TEXT,
      synced_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS match_players (
      match_id TEXT NOT NULL,
      puuid TEXT NOT NULL,
      riot_name TEXT NOT NULL,
      riot_tag TEXT NOT NULL,
      team_id TEXT NOT NULL,
      party_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      tier_id INTEGER NOT NULL DEFAULT 0,
      tier_name TEXT NOT NULL DEFAULT 'Unrated',
      score INTEGER NOT NULL DEFAULT 0,
      kills INTEGER NOT NULL DEFAULT 0,
      deaths INTEGER NOT NULL DEFAULT 0,
      assists INTEGER NOT NULL DEFAULT 0,
      headshots INTEGER NOT NULL DEFAULT 0,
      bodyshots INTEGER NOT NULL DEFAULT 0,
      legshots INTEGER NOT NULL DEFAULT 0,
      damage_dealt INTEGER NOT NULL DEFAULT 0,
      damage_received INTEGER NOT NULL DEFAULT 0,
      spent_overall INTEGER NOT NULL DEFAULT 0,
      spent_average REAL NOT NULL DEFAULT 0,
      loadout_overall INTEGER NOT NULL DEFAULT 0,
      loadout_average REAL NOT NULL DEFAULT 0,
      afk_rounds REAL NOT NULL DEFAULT 0,
      is_anonymized INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (match_id, puuid),
      FOREIGN KEY (match_id) REFERENCES matches(match_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS match_rounds (
      match_id TEXT NOT NULL,
      round_index INTEGER NOT NULL,
      result TEXT NOT NULL,
      ceremony TEXT NOT NULL,
      winning_team TEXT NOT NULL,
      winning_team_role TEXT,
      first_blood_puuid TEXT,
      plant_time_ms INTEGER,
      plant_site TEXT,
      plant_x INTEGER,
      plant_y INTEGER,
      defuse_time_ms INTEGER,
      PRIMARY KEY (match_id, round_index),
      FOREIGN KEY (match_id) REFERENCES matches(match_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS match_round_player_stats (
      match_id TEXT NOT NULL,
      round_index INTEGER NOT NULL,
      puuid TEXT NOT NULL,
      team_id TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      kills INTEGER NOT NULL DEFAULT 0,
      headshots INTEGER NOT NULL DEFAULT 0,
      bodyshots INTEGER NOT NULL DEFAULT 0,
      legshots INTEGER NOT NULL DEFAULT 0,
      damage_dealt INTEGER NOT NULL DEFAULT 0,
      loadout_value INTEGER NOT NULL DEFAULT 0,
      credits_remaining INTEGER NOT NULL DEFAULT 0,
      weapon_id TEXT,
      weapon_name TEXT,
      armor_id TEXT,
      armor_name TEXT,
      was_afk INTEGER NOT NULL DEFAULT 0,
      stayed_in_spawn INTEGER NOT NULL DEFAULT 0,
      received_penalty INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (match_id, round_index, puuid),
      FOREIGN KEY (match_id, round_index) REFERENCES match_rounds(match_id, round_index) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS match_kills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL,
      round_index INTEGER NOT NULL,
      time_in_round_ms INTEGER NOT NULL,
      time_in_match_ms INTEGER NOT NULL,
      killer_puuid TEXT NOT NULL,
      killer_team TEXT NOT NULL,
      victim_puuid TEXT NOT NULL,
      victim_team TEXT NOT NULL,
      assistants_json TEXT NOT NULL DEFAULT '[]',
      weapon_id TEXT,
      weapon_name TEXT,
      victim_x INTEGER NOT NULL,
      victim_y INTEGER NOT NULL,
      killer_x INTEGER,
      killer_y INTEGER,
      killer_view_radians REAL,
      FOREIGN KEY (match_id) REFERENCES matches(match_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS mmr_history (
      puuid TEXT NOT NULL,
      match_id TEXT NOT NULL,
      tier_id INTEGER NOT NULL,
      tier_name TEXT NOT NULL,
      rr INTEGER NOT NULL,
      last_change INTEGER NOT NULL,
      elo INTEGER NOT NULL,
      refunded_rr INTEGER NOT NULL DEFAULT 0,
      was_derank_protected INTEGER NOT NULL DEFAULT 0,
      season_id TEXT NOT NULL,
      season_short TEXT NOT NULL,
      map_id TEXT NOT NULL,
      map_name TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (puuid, match_id),
      FOREIGN KEY (puuid) REFERENCES players(puuid) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS map_metadata_cache (
      map_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      display_icon_url TEXT,
      x_multiplier REAL NOT NULL,
      y_multiplier REAL NOT NULL,
      x_scalar_to_add REAL NOT NULL,
      y_scalar_to_add REAL NOT NULL,
      callouts_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trigger_type TEXT NOT NULL,
      target_puuid TEXT,
      target_label TEXT,
      status TEXT NOT NULL,
      matches_added INTEGER NOT NULL DEFAULT 0,
      matches_skipped INTEGER NOT NULL DEFAULT 0,
      mmr_entries_added INTEGER NOT NULL DEFAULT 0,
      error_code TEXT,
      error_message TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT
    );

    CREATE TABLE IF NOT EXISTS tip_cache (
      cache_key TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      model_name TEXT,
      input_hash TEXT NOT NULL,
      tips_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_matches_started_at ON matches(started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_matches_map_queue_season ON matches(map_name, queue_id, season_short);
    CREATE INDEX IF NOT EXISTS idx_match_players_puuid ON match_players(puuid, match_id);
    CREATE INDEX IF NOT EXISTS idx_match_kills_match_round ON match_kills(match_id, round_index);
    CREATE INDEX IF NOT EXISTS idx_mmr_history_puuid_date ON mmr_history(puuid, recorded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sync_runs_started ON sync_runs(started_at DESC);
  `,
};
