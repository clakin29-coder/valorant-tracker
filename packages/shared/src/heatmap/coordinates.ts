import type { MapCallout, MapTransformParams } from '../types/heatmap.js';

export interface NormalizedMinimapCoord {
  normX: number;
  normY: number;
  inBounds: boolean;
}

export interface RawCalloutInput {
  regionName: string;
  superRegionName: string;
  worldX: number;
  worldY: number;
}

/**
 * Converts Valorant in-game 2D world coordinates (worldX, worldY) to normalized [0, 1]
 * coordinates on the official valorant-api.com minimap image (`displayIcon`).
 *
 * IMPORTANT: Valorant's Unreal Engine world axes are swapped relative to the 2D minimap:
 *   normX = worldY * xMultiplier + xScalarToAdd
 *   normY = worldX * yMultiplier + yScalarToAdd
 */
export function worldToMinimapNormalized(
  worldX: number,
  worldY: number,
  transform: MapTransformParams,
): NormalizedMinimapCoord {
  if (
    !Number.isFinite(worldX) ||
    !Number.isFinite(worldY) ||
    transform.xMultiplier === 0 ||
    transform.yMultiplier === 0
  ) {
    return { normX: 0, normY: 0, inBounds: false };
  }

  const normX = worldY * transform.xMultiplier + transform.xScalarToAdd;
  const normY = worldX * transform.yMultiplier + transform.yScalarToAdd;
  const inBounds = normX >= 0 && normX <= 1 && normY >= 0 && normY <= 1;

  return { normX, normY, inBounds };
}

export function normalizedToCanvasPixels(
  normX: number,
  normY: number,
  canvasWidth: number,
  canvasHeight: number,
): { px: number; py: number } {
  return {
    px: normX * canvasWidth,
    py: normY * canvasHeight,
  };
}

export function projectMapCallouts(
  callouts: readonly RawCalloutInput[],
  transform: MapTransformParams,
): MapCallout[] {
  const projected: MapCallout[] = [];
  for (const c of callouts) {
    const coord = worldToMinimapNormalized(c.worldX, c.worldY, transform);
    if (!coord.inBounds) continue;
    projected.push({
      regionName: c.regionName,
      superRegionName: c.superRegionName,
      worldX: c.worldX,
      worldY: c.worldY,
      normX: coord.normX,
      normY: coord.normY,
    });
  }
  return projected;
}
