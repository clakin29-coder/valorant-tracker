import type { DatabaseSync } from 'node:sqlite';
import {
  projectMapCallouts,
  type AgentAsset,
  type MapAssetSummary,
  type MapMetadata,
  type RawCalloutInput,
  type TierAsset,
  type ValorantAssetsCatalog,
  type WeaponAsset,
} from '@valtracker/shared';
import { withTransaction } from '../db/database.js';

interface ValorantApiMapRaw {
  uuid: string;
  displayName: string;
  displayIcon: string | null;
  xMultiplier: number;
  yMultiplier: number;
  xScalarToAdd: number;
  yScalarToAdd: number;
  callouts: Array<{
    regionName: string;
    superRegionName: string;
    location: { x: number; y: number; z?: number };
  }> | null;
}

interface CacheRow {
  map_id: string;
  display_name: string;
  display_icon_url: string | null;
  x_multiplier: number;
  y_multiplier: number;
  x_scalar_to_add: number;
  y_scalar_to_add: number;
  callouts_json: string;
  updated_at: string;
}

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Verified fallback catalog from https://valorant-api.com/v1/maps for offline / test safety
const BUILTIN_FALLBACK_MAPS: readonly ValorantApiMapRaw[] = [
  {
    uuid: '7eaecc1b-4337-bbf6-6ab9-04b8f06b3319',
    displayName: 'Ascent',
    displayIcon:
      'https://media.valorant-api.com/maps/7eaecc1b-4337-bbf6-6ab9-04b8f06b3319/displayicon.png',
    xMultiplier: 7e-5,
    yMultiplier: -7e-5,
    xScalarToAdd: 0.813895,
    yScalarToAdd: 0.573242,
    callouts: [
      { regionName: 'Tree', superRegionName: 'A', location: { x: 3980.9062, y: -5938.758 } },
      { regionName: 'Lobby', superRegionName: 'A', location: { x: 4489.032, y: -3014.0515 } },
      { regionName: 'Main', superRegionName: 'A', location: { x: 5321.6206, y: -4710.1274 } },
      { regionName: 'Market', superRegionName: 'Mid', location: { x: 1089.1044, y: -7363.1914 } },
      { regionName: 'Courtyard', superRegionName: 'Mid', location: { x: 1222.7029, y: -4586.6 } },
      { regionName: 'Wine', superRegionName: 'A', location: { x: 7358.7407, y: -4689.2705 } },
    ],
  },
  {
    uuid: '2c9d57ec-4431-9c5e-2939-8f9ef6dd5cba',
    displayName: 'Bind',
    displayIcon:
      'https://media.valorant-api.com/maps/2c9d57ec-4431-9c5e-2939-8f9ef6dd5cba/displayicon.png',
    xMultiplier: 5.9e-5,
    yMultiplier: -5.9e-5,
    xScalarToAdd: 0.576941,
    yScalarToAdd: 0.967566,
    callouts: [
      { regionName: 'Exit', superRegionName: 'A', location: { x: 7550.4106, y: 5874.497 } },
      { regionName: 'Link', superRegionName: 'A', location: { x: 6365.635, y: -1007.0208 } },
      { regionName: 'Lobby', superRegionName: 'A', location: { x: 6113.239, y: 3158.823 } },
    ],
  },
  {
    uuid: '2bee0dc9-4ffe-519b-1cbd-7fbe763a6047',
    displayName: 'Haven',
    displayIcon:
      'https://media.valorant-api.com/maps/2bee0dc9-4ffe-519b-1cbd-7fbe763a6047/displayicon.png',
    xMultiplier: 7.5e-5,
    yMultiplier: -7.5e-5,
    xScalarToAdd: 1.09345,
    yScalarToAdd: 0.642728,
    callouts: [
      { regionName: 'Garden', superRegionName: 'A', location: { x: 3100.261, y: -4683.6016 } },
      { regionName: 'Link', superRegionName: 'A', location: { x: 4244.4214, y: -10715.68 } },
      { regionName: 'Lobby', superRegionName: 'A', location: { x: 3438.537, y: -6260.409 } },
    ],
  },
  {
    uuid: '2fe4ed3a-450a-948b-6d6b-e89a78e680a9',
    displayName: 'Lotus',
    displayIcon:
      'https://media.valorant-api.com/maps/2fe4ed3a-450a-948b-6d6b-e89a78e680a9/displayicon.png',
    xMultiplier: 7.2e-5,
    yMultiplier: -7.2e-5,
    xScalarToAdd: 0.454789,
    yScalarToAdd: 0.917752,
    callouts: [
      { regionName: 'Top', superRegionName: 'A', location: { x: 9260.3, y: 5045.5884 } },
      { regionName: 'Drop', superRegionName: 'A', location: { x: 9516.38, y: 6092.8936 } },
      { regionName: 'Site', superRegionName: 'A', location: { x: 7735.5396, y: 5557.309 } },
    ],
  },
];

function rowToMetadata(row: CacheRow): MapMetadata {
  const transform = {
    xMultiplier: row.x_multiplier,
    yMultiplier: row.y_multiplier,
    xScalarToAdd: row.x_scalar_to_add,
    yScalarToAdd: row.y_scalar_to_add,
  };

  let rawCallouts: RawCalloutInput[] = [];
  try {
    const parsed = JSON.parse(row.callouts_json) as unknown;
    if (Array.isArray(parsed)) {
      rawCallouts = parsed as RawCalloutInput[];
    }
  } catch {
    rawCallouts = [];
  }

  return {
    mapId: row.map_id,
    displayName: row.display_name,
    displayIconUrl: row.display_icon_url,
    transform,
    callouts: projectMapCallouts(rawCallouts, transform),
  };
}

export class ValorantAssetsClient {
  private readonly db: DatabaseSync;
  private readonly disableRemoteFetch: boolean;
  private refreshPromise: Promise<void> | null = null;
  private catalogCache: ValorantAssetsCatalog | null = null;
  private catalogPromise: Promise<ValorantAssetsCatalog> | null = null;

  constructor(db: DatabaseSync, options: { disableRemoteFetch?: boolean } = {}) {
    this.db = db;
    this.disableRemoteFetch = options.disableRemoteFetch ?? false;
  }

  public async getAssetsCatalog(): Promise<ValorantAssetsCatalog> {
    if (this.catalogCache) {
      return this.catalogCache;
    }

    // Check SQLite cache in app_settings (7-day TTL)
    const cachedRow = this.db
      .prepare("SELECT value_json, updated_at FROM app_settings WHERE key = 'valorant_assets_catalog_v1'")
      .get() as { value_json: string; updated_at: string } | undefined;

    if (cachedRow && Date.now() - Date.parse(cachedRow.updated_at) < CACHE_TTL_MS) {
      try {
        const parsed = JSON.parse(cachedRow.value_json) as ValorantAssetsCatalog;
        if (parsed && parsed.agents && parsed.weapons && parsed.tiers && parsed.maps) {
          this.catalogCache = parsed;
          return parsed;
        }
      } catch {
        // Fall through and refetch
      }
    }

    if (this.catalogPromise) {
      return this.catalogPromise;
    }

    this.catalogPromise = this.fetchAndPersistCatalog().finally(() => {
      this.catalogPromise = null;
    });
    return this.catalogPromise;
  }

  private async fetchAndPersistCatalog(): Promise<ValorantAssetsCatalog> {
    const empty: ValorantAssetsCatalog = { agents: {}, weapons: {}, tiers: {}, maps: {} };

    if (this.disableRemoteFetch) {
      this.catalogCache = empty;
      return empty;
    }

    try {
      const [agentsRes, weaponsRes, tiersRes, mapsRes] = await Promise.all([
        fetch('https://valorant-api.com/v1/agents?isPlayableCharacter=true', {
          signal: AbortSignal.timeout(8000),
        }),
        fetch('https://valorant-api.com/v1/weapons', { signal: AbortSignal.timeout(8000) }),
        fetch('https://valorant-api.com/v1/competitivetiers', { signal: AbortSignal.timeout(8000) }),
        fetch('https://valorant-api.com/v1/maps', { signal: AbortSignal.timeout(8000) }),
      ]);

      const catalog: ValorantAssetsCatalog = { agents: {}, weapons: {}, tiers: {}, maps: {} };

      if (agentsRes.ok) {
        const json = (await agentsRes.json()) as {
          data?: Array<{
            uuid: string;
            displayName: string;
            displayIcon: string | null;
            role: { displayName: string; displayIcon: string | null } | null;
          }>;
        };
        for (const a of json.data ?? []) {
          if (!a.displayName || !a.displayIcon) continue;
          const entry: AgentAsset = {
            id: a.uuid,
            name: a.displayName,
            displayIcon: a.displayIcon,
            roleName: a.role?.displayName ?? 'Unknown',
            roleIcon: a.role?.displayIcon ?? null,
          };
          catalog.agents[a.displayName.toLowerCase()] = entry;
          catalog.agents[a.uuid.toLowerCase()] = entry;
        }
      }

      if (weaponsRes.ok) {
        const json = (await weaponsRes.json()) as {
          data?: Array<{
            uuid: string;
            displayName: string;
            displayIcon: string | null;
            shopData: { categoryText?: string | null } | null;
          }>;
        };
        for (const w of json.data ?? []) {
          if (!w.displayName || !w.displayIcon) continue;
          const entry: WeaponAsset = {
            id: w.uuid,
            name: w.displayName,
            displayIcon: w.displayIcon,
            category: w.shopData?.categoryText ?? 'Weapon',
          };
          catalog.weapons[w.displayName.toLowerCase()] = entry;
          catalog.weapons[w.uuid.toLowerCase()] = entry;
        }
      }

      if (tiersRes.ok) {
        const json = (await tiersRes.json()) as {
          data?: Array<{
            tiers: Array<{
              tier: number;
              tierName: string;
              largeIcon: string | null;
              smallIcon: string | null;
            }>;
          }>;
        };
        const latest = json.data?.[json.data.length - 1];
        for (const t of latest?.tiers ?? []) {
          const entry: TierAsset = {
            tier: t.tier,
            name: t.tierName,
            largeIcon: t.largeIcon,
            smallIcon: t.smallIcon,
          };
          catalog.tiers[t.tier] = entry;
        }
      }

      if (mapsRes.ok) {
        const json = (await mapsRes.json()) as {
          data?: Array<{
            uuid: string;
            displayName: string;
            listViewIcon: string | null;
            splash: string | null;
            displayIcon: string | null;
          }>;
        };
        for (const m of json.data ?? []) {
          if (!m.displayName) continue;
          const entry: MapAssetSummary = {
            id: m.uuid,
            name: m.displayName,
            listViewIcon: m.listViewIcon,
            splash: m.splash,
            displayIcon: m.displayIcon,
          };
          catalog.maps[m.displayName.toLowerCase()] = entry;
          catalog.maps[m.uuid.toLowerCase()] = entry;
        }
      }

      this.db
        .prepare(
          `
          INSERT INTO app_settings (key, value_json, updated_at)
          VALUES ('valorant_assets_catalog_v1', ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
        `,
        )
        .run(JSON.stringify(catalog), new Date().toISOString());

      this.catalogCache = catalog;
      return catalog;
    } catch {
      return empty;
    }
  }

  public async getMapMetadata(params: {
    mapId?: string;
    mapName?: string;
  }): Promise<MapMetadata | null> {
    await this.ensureCachePopulated();

    if (params.mapId) {
      const byId = this.db
        .prepare('SELECT * FROM map_metadata_cache WHERE map_id = ?')
        .get(params.mapId) as unknown as CacheRow | undefined;
      if (byId) return rowToMetadata(byId);
    }

    if (params.mapName) {
      const byName = this.db
        .prepare('SELECT * FROM map_metadata_cache WHERE LOWER(display_name) = LOWER(?)')
        .get(params.mapName) as unknown as CacheRow | undefined;
      if (byName) return rowToMetadata(byName);
    }

    return null;
  }

  private async ensureCachePopulated(): Promise<void> {
    const meta = this.db
      .prepare('SELECT COUNT(*) AS cnt, MAX(updated_at) AS newest FROM map_metadata_cache')
      .get() as { cnt: number; newest: string | null };

    const isFresh =
      meta.cnt > 0 &&
      meta.newest !== null &&
      Date.now() - Date.parse(meta.newest) < CACHE_TTL_MS;

    if (isFresh) {
      return;
    }

    if (this.refreshPromise) {
      await this.refreshPromise;
      return;
    }

    this.refreshPromise = this.refreshCache().finally(() => {
      this.refreshPromise = null;
    });
    await this.refreshPromise;
  }

  private async refreshCache(): Promise<void> {
    if (!this.disableRemoteFetch) {
      try {
        const res = await fetch('https://valorant-api.com/v1/maps', {
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const json = (await res.json()) as { data?: ValorantApiMapRaw[] };
          if (Array.isArray(json.data) && json.data.length > 0) {
            this.persistMaps(json.data);
            return;
          }
        }
      } catch {
        // Fallback to built-in catalog when offline or valorant-api.com is unavailable
      }
    }

    const existing = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM map_metadata_cache')
      .get() as { cnt: number };
    if (existing.cnt === 0) {
      this.persistMaps(BUILTIN_FALLBACK_MAPS);
    }
  }

  private persistMaps(maps: readonly ValorantApiMapRaw[]): void {
    const now = new Date().toISOString();
    withTransaction(this.db, () => {
      const stmt = this.db.prepare(
        `
        INSERT INTO map_metadata_cache (
          map_id, display_name, display_icon_url,
          x_multiplier, y_multiplier, x_scalar_to_add, y_scalar_to_add,
          callouts_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(map_id) DO UPDATE SET
          display_name = excluded.display_name,
          display_icon_url = excluded.display_icon_url,
          x_multiplier = excluded.x_multiplier,
          y_multiplier = excluded.y_multiplier,
          x_scalar_to_add = excluded.x_scalar_to_add,
          y_scalar_to_add = excluded.y_scalar_to_add,
          callouts_json = excluded.callouts_json,
          updated_at = excluded.updated_at
      `,
      );

      for (const m of maps) {
        if (!m.uuid || !m.displayName) continue;
        // Skip maps without minimap transforms (e.g. practice/ability draft)
        if (m.xMultiplier === 0 || m.yMultiplier === 0) continue;

        const callouts: RawCalloutInput[] = (m.callouts ?? []).map((c) => ({
          regionName: c.regionName,
          superRegionName: c.superRegionName,
          worldX: c.location.x,
          worldY: c.location.y,
        }));

        stmt.run(
          m.uuid,
          m.displayName,
          m.displayIcon,
          m.xMultiplier,
          m.yMultiplier,
          m.xScalarToAdd,
          m.yScalarToAdd,
          JSON.stringify(callouts),
          now,
        );
      }
    });
  }
}
