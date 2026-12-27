import type { Migration } from './001_initial.js';

export const migration003UnavailableMatches: Migration = {
  id: 3,
  name: '003_unavailable_matches_table',
  sql: `
    CREATE TABLE IF NOT EXISTS unavailable_matches (
      match_id TEXT PRIMARY KEY,
      checked_at TEXT NOT NULL
    );
  `,
};
