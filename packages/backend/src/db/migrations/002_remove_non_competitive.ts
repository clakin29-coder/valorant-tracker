import type { Migration } from './001_initial.js';

export const migration002RemoveNonCompetitive: Migration = {
  id: 2,
  name: '002_remove_non_competitive_matches',
  sql: `
    DELETE FROM matches WHERE LOWER(queue_id) != 'competitive';
    UPDATE players SET backfill_offset = 0;
  `,
};
