import { describe, expect, it } from 'vitest';
import {
  normalizedToCanvasPixels,
  projectMapCallouts,
  worldToMinimapNormalized,
} from './coordinates.js';
import type { MapTransformParams } from '../types/heatmap.js';

// Verified live parameters from https://valorant-api.com/v1/maps
const ASCENT_TRANSFORM: MapTransformParams = {
  xMultiplier: 7e-5,
  yMultiplier: -7e-5,
  xScalarToAdd: 0.813895,
  yScalarToAdd: 0.573242,
};

const BIND_TRANSFORM: MapTransformParams = {
  xMultiplier: 5.9e-5,
  yMultiplier: -5.9e-5,
  xScalarToAdd: 0.576941,
  yScalarToAdd: 0.967566,
};

const HAVEN_TRANSFORM: MapTransformParams = {
  xMultiplier: 7.5e-5,
  yMultiplier: -7.5e-5,
  xScalarToAdd: 1.09345,
  yScalarToAdd: 0.642728,
};

const LOTUS_TRANSFORM: MapTransformParams = {
  xMultiplier: 7.2e-5,
  yMultiplier: -7.2e-5,
  xScalarToAdd: 0.454789,
  yScalarToAdd: 0.917752,
};

describe('worldToMinimapNormalized (Valorant swapped-axis coordinate conversion)', () => {
  it('projects real Ascent callouts accurately into [0, 1] minimap bounds', () => {
    // A Tree: (3980.9062, -5938.758)
    const aTree = worldToMinimapNormalized(3980.9062, -5938.758, ASCENT_TRANSFORM);
    expect(aTree.inBounds).toBe(true);
    expect(aTree.normX).toBeCloseTo(0.3982, 3);
    expect(aTree.normY).toBeCloseTo(0.2946, 3);

    // A Main: (5321.6206, -4710.1274)
    const aMain = worldToMinimapNormalized(5321.6206, -4710.1274, ASCENT_TRANSFORM);
    expect(aMain.inBounds).toBe(true);
    expect(aMain.normX).toBeCloseTo(0.4842, 3);
    expect(aMain.normY).toBeCloseTo(0.2007, 3);

    // A Lobby is further attacker-side (higher normX) than A Tree
    const aLobby = worldToMinimapNormalized(4489.032, -3014.0515, ASCENT_TRANSFORM);
    expect(aLobby.inBounds).toBe(true);
    expect(aLobby.normX).toBeGreaterThan(aTree.normX);
  });

  it('projects real Bind, Haven, and Lotus callouts accurately into [0, 1] bounds', () => {
    // Bind A Lobby: (6113.239, 3158.823)
    const bindLobby = worldToMinimapNormalized(6113.239, 3158.823, BIND_TRANSFORM);
    expect(bindLobby.inBounds).toBe(true);
    expect(bindLobby.normX).toBeCloseTo(0.7633, 3);
    expect(bindLobby.normY).toBeCloseTo(0.6069, 3);

    // Haven A Link: (4244.4214, -10715.68) — fails bounds check if X/Y are not swapped!
    const havenLink = worldToMinimapNormalized(4244.4214, -10715.68, HAVEN_TRANSFORM);
    expect(havenLink.inBounds).toBe(true);
    expect(havenLink.normX).toBeCloseTo(0.2898, 3);
    expect(havenLink.normY).toBeCloseTo(0.3244, 3);

    // Lotus A Site: (7735.5396, 5557.309) — fails bounds check if X/Y are not swapped!
    const lotusSite = worldToMinimapNormalized(7735.5396, 5557.309, LOTUS_TRANSFORM);
    expect(lotusSite.inBounds).toBe(true);
    expect(lotusSite.normX).toBeCloseTo(0.8549, 3);
    expect(lotusSite.normY).toBeCloseTo(0.3608, 3);
  });

  it('handles zero-multiplier maps and out-of-bounds coordinates safely', () => {
    const zeroTransform: MapTransformParams = {
      xMultiplier: 0,
      yMultiplier: 0,
      xScalarToAdd: 0,
      yScalarToAdd: 0,
    };
    expect(worldToMinimapNormalized(1000, 1000, zeroTransform).inBounds).toBe(false);

    const oob = worldToMinimapNormalized(999_999, 999_999, ASCENT_TRANSFORM);
    expect(oob.inBounds).toBe(false);
  });

  it('scales normalized coords to canvas pixels and projects valid callouts', () => {
    expect(normalizedToCanvasPixels(0.5, 0.25, 1024, 1024)).toEqual({ px: 512, py: 256 });

    const callouts = projectMapCallouts(
      [
        { regionName: 'Tree', superRegionName: 'A', worldX: 3980.9062, worldY: -5938.758 },
        { regionName: 'Invalid', superRegionName: 'X', worldX: 999_999, worldY: 999_999 },
      ],
      ASCENT_TRANSFORM,
    );
    expect(callouts).toHaveLength(1);
    expect(callouts[0]?.regionName).toBe('Tree');
  });
});
