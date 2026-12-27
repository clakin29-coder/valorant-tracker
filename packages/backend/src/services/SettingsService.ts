import type { DatabaseSync } from 'node:sqlite';
import {
  VALORANT_PLATFORMS,
  VALORANT_REGIONS,
  type AppSettings,
  type UpdateSettingsRequest,
  type ValorantPlatform,
  type ValorantRegion,
} from '@valtracker/shared';
import type { AppConfig } from '../config/env.js';

export class SettingsService {
  private readonly db: DatabaseSync;
  private readonly defaults: AppSettings;

  constructor(db: DatabaseSync, config: Pick<AppConfig, 'autoSyncIntervalMinutes' | 'defaultRegion' | 'defaultPlatform'>) {
    this.db = db;
    this.defaults = {
      autoSyncIntervalMinutes: config.autoSyncIntervalMinutes,
      defaultRegion: config.defaultRegion,
      defaultPlatform: config.defaultPlatform,
      ecoMaxCredits: 1999,
      fullBuyMinCredits: 3900,
      sessionGapMinutes: 45,
      minSampleMatches: 5,
      minSampleRounds: 10,
    };
  }

  public getSettings(): AppSettings {
    const rows = this.db.prepare('SELECT key, value_json FROM app_settings').all() as Array<{
      key: string;
      value_json: string;
    }>;

    const result: AppSettings = { ...this.defaults };
    for (const row of rows) {
      try {
        const value: unknown = JSON.parse(row.value_json);
        switch (row.key) {
          case 'autoSyncIntervalMinutes':
            if (typeof value === 'number' && value >= 0 && value <= 1440) {
              result.autoSyncIntervalMinutes = Math.floor(value);
            }
            break;
          case 'defaultRegion':
            if (typeof value === 'string' && (VALORANT_REGIONS as readonly string[]).includes(value)) {
              result.defaultRegion = value as ValorantRegion;
            }
            break;
          case 'defaultPlatform':
            if (typeof value === 'string' && (VALORANT_PLATFORMS as readonly string[]).includes(value)) {
              result.defaultPlatform = value as ValorantPlatform;
            }
            break;
          case 'ecoMaxCredits':
            if (typeof value === 'number' && value >= 0 && value <= 5000) {
              result.ecoMaxCredits = Math.floor(value);
            }
            break;
          case 'fullBuyMinCredits':
            if (typeof value === 'number' && value >= 1000 && value <= 9000) {
              result.fullBuyMinCredits = Math.floor(value);
            }
            break;
          case 'sessionGapMinutes':
            if (typeof value === 'number' && value >= 5 && value <= 480) {
              result.sessionGapMinutes = Math.floor(value);
            }
            break;
          case 'minSampleMatches':
            if (typeof value === 'number' && value >= 1 && value <= 50) {
              result.minSampleMatches = Math.floor(value);
            }
            break;
          case 'minSampleRounds':
            if (typeof value === 'number' && value >= 1 && value <= 200) {
              result.minSampleRounds = Math.floor(value);
            }
            break;
          default:
            break;
        }
      } catch {
        // Ignore malformed setting value and keep default
      }
    }
    return result;
  }

  public updateSettings(patch: UpdateSettingsRequest): AppSettings {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      'INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at',
    );

    const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
    for (const [key, value] of entries) {
      stmt.run(key, JSON.stringify(value), now);
    }
    return this.getSettings();
  }
}
