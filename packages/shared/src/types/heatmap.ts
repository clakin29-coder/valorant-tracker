import type { TrackedPlayer } from './index.js';
import type { TimeframeFilter } from './dashboard.js';

export const HEATMAP_SIDE_FILTERS = ['all', 'attack', 'defense'] as const;
export type HeatmapSideFilter = (typeof HEATMAP_SIDE_FILTERS)[number];

export const HEATMAP_KILL_POSITION_MODES = ['killer', 'victim'] as const;
export type HeatmapKillPositionMode = (typeof HEATMAP_KILL_POSITION_MODES)[number];

export type HeatmapEventType = 'kill' | 'death';

export interface MapTransformParams {
  xMultiplier: number;
  yMultiplier: number;
  xScalarToAdd: number;
  yScalarToAdd: number;
}

export interface MapCallout {
  regionName: string;
  superRegionName: string;
  worldX: number;
  worldY: number;
  normX: number;
  normY: number;
}

export interface MapMetadata {
  mapId: string;
  displayName: string;
  displayIconUrl: string | null;
  transform: MapTransformParams;
  callouts: MapCallout[];
}

export interface HeatmapPoint {
  matchId: string;
  roundIndex: number;
  eventType: HeatmapEventType;
  side: 'Attack' | 'Defense';
  agentName: string;
  weaponName: string | null;
  worldX: number;
  worldY: number;
  normX: number;
  normY: number;
  inBounds: boolean;
}

export interface PlayerHeatmapResponse {
  player: TrackedPlayer;
  selectedMap: MapMetadata | null;
  availableMaps: Array<{ mapId: string; mapName: string; matchCount: number }>;
  availableAgents: string[];
  filters: {
    map: string;
    agent: string;
    side: HeatmapSideFilter;
    timeframe: TimeframeFilter;
    killPosition: HeatmapKillPositionMode;
  };
  summary: {
    matchesMatched: number;
    totalKills: number;
    totalDeaths: number;
    omittedWithoutCoords: number;
  };
  points: HeatmapPoint[];
}
