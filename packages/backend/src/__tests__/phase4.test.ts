import { describe, expect, it } from 'vitest';
import type { PlayerHeatmapResponse } from '@valtracker/shared';
import type { AppConfig } from '../config/env.js';
import { createApp } from '../app.js';
import { FixtureMatchProvider } from '../providers/FixtureMatchProvider.js';

function makeConfig(): AppConfig {
  return {
    port: 0,
    host: '127.0.0.1',
    databasePath: ':memory:',
    dataProvider: 'fixture',
    henrikApiKey: '',
    defaultRegion: 'eu',
    defaultPlatform: 'pc',
    autoSyncIntervalMinutes: 30,
    geminiApiKey: '',
    geminiModel: 'gemini-3.5-flash-lite',
  };
}

describe('Phase 4 Heatmap API & Coordinate Projection', () => {
  it('returns projected kill & death coordinates on a map and supports Agent, Side, and KillPosition filters', async () => {
    const ctx = createApp({
      config: makeConfig(),
      provider: new FixtureMatchProvider(),
      enableScheduler: false,
      disableRemoteAssetFetch: true,
    });

    try {
      const addMe = await ctx.app.inject({
        method: 'POST',
        url: '/api/players',
        payload: { riotId: 'TaktikFuchs#EUW', isSelf: true, consentConfirmed: true },
      });
      const puuid = addMe.json().player.puuid as string;

      const res = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/heatmap?map=Ascent`,
      });
      expect(res.statusCode).toBe(200);
      const data = res.json() as PlayerHeatmapResponse;

      expect(data.selectedMap?.displayName).toBe('Ascent');
      expect(data.selectedMap?.displayIconUrl).toContain('displayicon.png');
      expect(data.selectedMap?.callouts.length).toBeGreaterThan(0);
      expect(data.summary.totalKills).toBeGreaterThan(0);
      expect(data.summary.totalDeaths).toBeGreaterThan(0);
      expect(data.points.every((p) => p.inBounds)).toBe(true);

      // Filter by side = attack
      const atkRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/heatmap?map=Ascent&side=attack`,
      });
      const atkData = atkRes.json() as PlayerHeatmapResponse;
      expect(atkData.points.length).toBeGreaterThan(0);
      expect(atkData.points.every((p) => p.side === 'Attack')).toBe(true);

      // Filter by side = defense
      const defRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/heatmap?map=Ascent&side=defense`,
      });
      const defData = defRes.json() as PlayerHeatmapResponse;
      expect(defData.points.length).toBeGreaterThan(0);
      expect(defData.points.every((p) => p.side === 'Defense')).toBe(true);
      expect(atkData.points.length + defData.points.length).toBe(data.points.length);

      // Filter by Agent = Jett
      const agentRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/heatmap?map=Ascent&agent=Jett`,
      });
      const agentData = agentRes.json() as PlayerHeatmapResponse;
      expect(agentData.points.length).toBeGreaterThan(0);
      expect(agentData.points.every((p) => p.agentName === 'Jett')).toBe(true);

      // Toggle killPosition=victim vs killer yields different kill world coords
      const victimPosRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/players/${puuid}/heatmap?map=Ascent&killPosition=victim`,
      });
      const victimPosData = victimPosRes.json() as PlayerHeatmapResponse;
      const firstKillerKill = data.points.find((p) => p.eventType === 'kill');
      const firstVictimKill = victimPosData.points.find((p) => p.eventType === 'kill');
      expect(firstKillerKill?.worldX).not.toBe(firstVictimKill?.worldX);
    } finally {
      await ctx.close();
    }
  });
});
