import type { Migration } from './001_initial.js';

export const migration004PlayerRankCache: Migration = {
  id: 4,
  name: '004_player_rank_cache',
  sql: `
    CREATE TABLE IF NOT EXISTS player_rank_cache (
      puuid TEXT PRIMARY KEY,
      tier_id INTEGER NOT NULL DEFAULT 0,
      tier_name TEXT NOT NULL DEFAULT 'Unrated',
      fetched_at TEXT NOT NULL
    );
  `,
};
