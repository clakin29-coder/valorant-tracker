import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import {
  VALORANT_PLATFORMS,
  VALORANT_REGIONS,
  type DataProviderMode,
  type ValorantPlatform,
  type ValorantRegion,
} from '@valtracker/shared';

// Load .env from project root (two levels up from packages/backend) or current cwd
dotenv.config({ path: resolve(process.cwd(), '.env') });
dotenv.config({ path: resolve(process.cwd(), '../../.env') });

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().min(1).default('127.0.0.1'),
  DATABASE_PATH: z.string().min(1).default('./data/valorant-tracker.db'),
  DATA_PROVIDER: z.enum(['auto', 'henrik', 'fixture']).default('auto'),
  HENRIK_API_KEY: z.string().optional().default(''),
  DEFAULT_REGION: z.enum(VALORANT_REGIONS).default('eu'),
  DEFAULT_PLATFORM: z.enum(VALORANT_PLATFORMS).default('pc'),
  AUTO_SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(0).max(1440).default(30),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default('gemini-3.5-flash-lite'),
});

export interface AppConfig {
  port: number;
  host: string;
  databasePath: string;
  dataProvider: DataProviderMode;
  henrikApiKey: string;
  defaultRegion: ValorantRegion;
  defaultPlatform: ValorantPlatform;
  autoSyncIntervalMinutes: number;
  geminiApiKey: string;
  geminiModel: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);
  const projectRoot = resolve(process.cwd().endsWith('backend') ? resolve(process.cwd(), '../..') : process.cwd());
  const dbPath =
    parsed.DATABASE_PATH === ':memory:'
      ? ':memory:'
      : resolve(projectRoot, parsed.DATABASE_PATH);

  return {
    port: parsed.PORT,
    host: parsed.HOST,
    databasePath: dbPath,
    dataProvider: parsed.DATA_PROVIDER,
    henrikApiKey: parsed.HENRIK_API_KEY.trim(),
    defaultRegion: parsed.DEFAULT_REGION,
    defaultPlatform: parsed.DEFAULT_PLATFORM,
    autoSyncIntervalMinutes: parsed.AUTO_SYNC_INTERVAL_MINUTES,
    geminiApiKey: parsed.GEMINI_API_KEY.trim(),
    geminiModel: parsed.GEMINI_MODEL.trim(),
  };
}
