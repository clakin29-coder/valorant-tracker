import type { FixtureAccountHint, ValorantPlatform, ValorantRegion } from '@valtracker/shared';
import type {
  HenrikAccountV2Response,
  HenrikMatchV4Data,
  HenrikMmrHistoryV2Response,
  HenrikMmrV3Response,
} from './henrikSchemas.js';

interface FixtureProfileDef {
  puuid: string;
  name: string;
  tag: string;
  region: ValorantRegion;
  platform: ValorantPlatform;
  accountLevel: number;
  card: string;
  title: string;
  tierId: number;
  tierName: string;
  rr: number;
  elo: number;
  peakTierId: number;
  peakTierName: string;
  peakSeason: string;
  description: string;
}

export const FIXTURE_PROFILES: readonly FixtureProfileDef[] = [
  {
    puuid: '11111111-1111-4111-8111-111111111111',
    name: 'TaktikFuchs',
    tag: 'EUW',
    region: 'eu',
    platform: 'pc',
    accountLevel: 148,
    card: 'card-taktik-01',
    title: 'title-sharpshooter',
    tierId: 14,
    tierName: 'Gold 3',
    rr: 68,
    elo: 1168,
    peakTierId: 15,
    peakTierName: 'Platinum 1',
    peakSeason: 'E9A3',
    description: 'Main profile (Gold 3) – 12 matches, shares Duo & Trio matches with friends',
  },
  {
    puuid: '22222222-2222-4222-8222-222222222222',
    name: 'NebelKlinge',
    tag: 'DE1',
    region: 'eu',
    platform: 'pc',
    accountLevel: 212,
    card: 'card-nebel-02',
    title: 'title-controller',
    tierId: 15,
    tierName: 'Platinum 1',
    rr: 42,
    elo: 1242,
    peakTierId: 16,
    peakTierName: 'Platinum 2',
    peakSeason: 'E9A3',
    description: 'Friend 1 (Platinum 1) – shares matches + has solo matches',
  },
  {
    puuid: '33333333-3333-4333-8333-333333333333',
    name: 'StahlWache',
    tag: 'EUW',
    region: 'eu',
    platform: 'pc',
    accountLevel: 96,
    card: 'card-stahl-03',
    title: 'title-sentinel',
    tierId: 13,
    tierName: 'Gold 2',
    rr: 19,
    elo: 1019,
    peakTierId: 14,
    peakTierName: 'Gold 3',
    peakSeason: 'E10A1',
    description: 'Friend 2 (Gold 2) – Trio partner + solo matches',
  },
];

export const FIXTURE_ACCOUNT_HINTS: readonly FixtureAccountHint[] = FIXTURE_PROFILES.map((p) => ({
  riotId: `${p.name}#${p.tag}`,
  region: p.region,
  platform: p.platform,
  description: p.description,
}));

const MAPS = [
  { id: '7eaecc1b-4337-bbf6-6ab9-04b8f06b3319', name: 'Ascent', cx: 2400, cy: -5200 },
  { id: '2c9d57ec-4431-9c5e-2939-8f9ef6dd5cba', name: 'Bind', cx: 6100, cy: -1800 },
  { id: '2bee0dc9-4ffe-519b-1cbd-7fbe763a6047', name: 'Haven', cx: 3100, cy: -6900 },
  { id: '2fe4ed3a-450a-948b-6d6b-e89a78e680a9', name: 'Lotus', cx: 4800, cy: -2100 },
] as const;

const AGENTS = [
  { id: 'add6443a-41bd-e414-f6ad-e58d267f4e95', name: 'Jett' },
  { id: '8e253930-4c05-31dd-1b6c-968525494517', name: 'Omen' },
  { id: '1e58de9c-4950-5125-93e9-a0aee9f98746', name: 'Killjoy' },
  { id: '320b2a48-4d9b-a075-30f1-1f93a9b638fa', name: 'Sova' },
  { id: 'f94c3b30-42be-e959-889c-5aa313dba261', name: 'Raze' },
  { id: '569fdd95-4d10-43ab-ca70-79becc718b46', name: 'Sage' },
  { id: 'a3bfb853-43b2-7238-a4f1-ad90e9e46bcc', name: 'Reyna' },
  { id: '117ed9e3-49f3-6512-3ccf-0cada7e3823b', name: 'Cypher' },
  { id: '6f2a04ca-43e0-be17-7f36-b3908627744d', name: 'Skye' },
  { id: '707eab51-4836-f488-046a-cda6bf494859', name: 'Viper' },
] as const;

interface MatchSeed {
  id: string;
  mapIndex: number;
  queueId: string;
  queueName: string;
  seasonId: string;
  seasonShort: string;
  startedAt: string;
  redScore: number;
  blueScore: number;
  participants: Array<{
    profileIndex: number;
    team: 'Red' | 'Blue';
    agentIndex: number;
    partyId: string;
  }>;
}

const MATCH_SEEDS: readonly MatchSeed[] = [
  {
    id: 'aaaa0001-0000-4000-8000-000000000001',
    mapIndex: 0,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-26T20:15:00Z',
    redScore: 13,
    blueScore: 9,
    participants: [
      { profileIndex: 0, team: 'Red', agentIndex: 0, partyId: 'party-duo-1' },
      { profileIndex: 1, team: 'Red', agentIndex: 1, partyId: 'party-duo-1' },
    ],
  },
  {
    id: 'aaaa0002-0000-4000-8000-000000000002',
    mapIndex: 1,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-26T19:10:00Z',
    redScore: 10,
    blueScore: 13,
    participants: [
      { profileIndex: 0, team: 'Red', agentIndex: 3, partyId: 'party-trio-1' },
      { profileIndex: 1, team: 'Red', agentIndex: 1, partyId: 'party-trio-1' },
      { profileIndex: 2, team: 'Red', agentIndex: 2, partyId: 'party-trio-1' },
    ],
  },
  {
    id: 'aaaa0003-0000-4000-8000-000000000003',
    mapIndex: 2,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-26T18:05:00Z',
    redScore: 13,
    blueScore: 7,
    participants: [
      { profileIndex: 0, team: 'Red', agentIndex: 0, partyId: 'party-trio-1' },
      { profileIndex: 1, team: 'Red', agentIndex: 1, partyId: 'party-trio-1' },
      { profileIndex: 2, team: 'Red', agentIndex: 7, partyId: 'party-trio-1' },
    ],
  },
  {
    id: 'aaaa0004-0000-4000-8000-000000000004',
    mapIndex: 0,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-25T22:30:00Z',
    redScore: 8,
    blueScore: 13,
    participants: [{ profileIndex: 0, team: 'Red', agentIndex: 4, partyId: 'party-solo-fuchs-1' }],
  },
  {
    id: 'aaaa0005-0000-4000-8000-000000000005',
    mapIndex: 3,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-25T21:20:00Z',
    redScore: 13,
    blueScore: 11,
    participants: [
      { profileIndex: 0, team: 'Blue', agentIndex: 3, partyId: 'party-duo-2' },
      { profileIndex: 1, team: 'Blue', agentIndex: 9, partyId: 'party-duo-2' },
    ],
  },
  {
    id: 'aaaa0006-0000-4000-8000-000000000006',
    mapIndex: 1,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-24T17:45:00Z',
    redScore: 13,
    blueScore: 6,
    participants: [
      { profileIndex: 0, team: 'Red', agentIndex: 0, partyId: 'party-trio-2' },
      { profileIndex: 1, team: 'Red', agentIndex: 8, partyId: 'party-trio-2' },
      { profileIndex: 2, team: 'Red', agentIndex: 2, partyId: 'party-trio-2' },
    ],
  },
  {
    id: 'aaaa0007-0000-4000-8000-000000000007',
    mapIndex: 2,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-23T21:00:00Z',
    redScore: 14,
    blueScore: 12,
    participants: [{ profileIndex: 0, team: 'Red', agentIndex: 0, partyId: 'party-solo-fuchs-2' }],
  },
  {
    id: 'aaaa0008-0000-4000-8000-000000000008',
    mapIndex: 0,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-23T20:20:00Z',
    redScore: 13,
    blueScore: 9,
    participants: [
      { profileIndex: 0, team: 'Red', agentIndex: 6, partyId: 'party-duo-3' },
      { profileIndex: 1, team: 'Red', agentIndex: 1, partyId: 'party-duo-3' },
    ],
  },
  // 7 Deathmatch warmups (to verify latest-6 retention cap & strict isolation from Ranked!)
  ...Array.from({ length: 7 }, (_, idx) => ({
    id: `dddd000${idx + 1}-0000-4000-8000-00000000000${idx + 1}`,
    mapIndex: idx % 4,
    queueId: 'deathmatch',
    queueName: 'Deathmatch',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: `2026-12-${String(26 - idx).padStart(2, '0')}T17:30:00Z`,
    redScore: 1,
    blueScore: 0,
    participants: [{ profileIndex: 0, team: 'Red' as const, agentIndex: idx % 8, partyId: `party-dm-${idx + 1}` }],
  })),
  {
    id: 'aaaa0009-0000-4000-8000-000000000009',
    mapIndex: 3,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-22T19:40:00Z',
    redScore: 9,
    blueScore: 13,
    participants: [{ profileIndex: 0, team: 'Red', agentIndex: 3, partyId: 'party-solo-fuchs-3' }],
  },
  {
    id: 'aaaa0010-0000-4000-8000-000000000010',
    mapIndex: 1,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-21T20:10:00Z',
    redScore: 13,
    blueScore: 10,
    participants: [
      { profileIndex: 0, team: 'Red', agentIndex: 0, partyId: 'party-duo-4' },
      { profileIndex: 1, team: 'Red', agentIndex: 1, partyId: 'party-duo-4' },
    ],
  },
  // Ältere Matches (für Backfill-Button start=10)
  {
    id: 'aaaa0011-0000-4000-8000-000000000011',
    mapIndex: 0,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e9a3',
    seasonShort: 'E9A3',
    startedAt: '2026-12-18T19:00:00Z',
    redScore: 13,
    blueScore: 8,
    participants: [{ profileIndex: 0, team: 'Red', agentIndex: 0, partyId: 'party-solo-fuchs-4' }],
  },
  {
    id: 'aaaa0012-0000-4000-8000-000000000012',
    mapIndex: 2,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e9a3',
    seasonShort: 'E9A3',
    startedAt: '2026-12-17T21:15:00Z',
    redScore: 7,
    blueScore: 13,
    participants: [
      { profileIndex: 0, team: 'Red', agentIndex: 3, partyId: 'party-duo-5' },
      { profileIndex: 2, team: 'Red', agentIndex: 2, partyId: 'party-duo-5' },
    ],
  },
  // Solo-Matches nur für Freunde (wichtig für Datenschutz-/Lösch-Tests!)
  {
    id: 'bbbb0001-0000-4000-8000-000000000001',
    mapIndex: 0,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-26T15:30:00Z',
    redScore: 13,
    blueScore: 5,
    participants: [{ profileIndex: 1, team: 'Red', agentIndex: 1, partyId: 'party-solo-nebel-1' }],
  },
  {
    id: 'bbbb0002-0000-4000-8000-000000000002',
    mapIndex: 3,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-25T16:10:00Z',
    redScore: 11,
    blueScore: 13,
    participants: [{ profileIndex: 1, team: 'Red', agentIndex: 9, partyId: 'party-solo-nebel-2' }],
  },
  {
    id: 'cccc0001-0000-4000-8000-000000000001',
    mapIndex: 1,
    queueId: 'competitive',
    queueName: 'Competitive',
    seasonId: 'season-e10a1',
    seasonShort: 'E10A1',
    startedAt: '2026-12-25T14:00:00Z',
    redScore: 13,
    blueScore: 9,
    participants: [{ profileIndex: 2, team: 'Red', agentIndex: 2, partyId: 'party-solo-stahl-1' }],
  },
];

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildHenrikMatchV4(seed: MatchSeed): HenrikMatchV4Data {
  const map = MAPS[seed.mapIndex] ?? MAPS[0];
  const totalRounds = seed.redScore + seed.blueScore;
  const baseHash = deterministicHash(seed.id);

  type BuiltPlayer = {
    puuid: string;
    name: string;
    tag: string;
    team_id: 'Red' | 'Blue';
    party_id: string;
    agent: { id: string; name: string };
    tier: { id: number; name: string };
  };

  const redPlayers: BuiltPlayer[] = [];
  const bluePlayers: BuiltPlayer[] = [];

  const isDeathmatch = seed.queueId === 'deathmatch';

  for (const part of seed.participants) {
    const profile = FIXTURE_PROFILES[part.profileIndex];
    const agent = AGENTS[part.agentIndex] ?? AGENTS[0];
    if (!profile) continue;
    const entry: BuiltPlayer = {
      puuid: profile.puuid,
      name: profile.name,
      tag: profile.tag,
      team_id: part.team,
      party_id: part.partyId,
      agent: { id: agent.id, name: agent.name },
      // Real Riot Deathmatch payloads always return tier=0 ("Unrated") for all players
      tier: isDeathmatch ? { id: 0, name: 'Unrated' } : { id: profile.tierId, name: profile.tierName },
    };
    if (part.team === 'Red') {
      redPlayers.push(entry);
    } else {
      bluePlayers.push(entry);
    }
  }

  let botCounter = 1;
  while (redPlayers.length < 5) {
    const agent = AGENTS[(redPlayers.length + baseHash) % AGENTS.length] ?? AGENTS[0];
    redPlayers.push({
      puuid: `bot-${seed.id.slice(0, 8)}-red-${botCounter}`,
      name: `AllyBot${botCounter}`,
      tag: 'EU1',
      team_id: 'Red',
      party_id: `party-bot-red-${botCounter}`,
      agent: { id: agent.id, name: agent.name },
      tier: isDeathmatch ? { id: 0, name: 'Unrated' } : { id: 13, name: 'Gold 2' },
    });
    botCounter += 1;
  }

  let enemyCounter = 1;
  while (bluePlayers.length < 5) {
    const agent = AGENTS[(bluePlayers.length + 5 + baseHash) % AGENTS.length] ?? AGENTS[0];
    bluePlayers.push({
      puuid: `bot-${seed.id.slice(0, 8)}-blue-${enemyCounter}`,
      name: `Rival${enemyCounter}`,
      tag: 'EU2',
      team_id: 'Blue',
      party_id: `party-bot-blue-${enemyCounter}`,
      agent: { id: agent.id, name: agent.name },
      tier: isDeathmatch ? { id: 0, name: 'Unrated' } : { id: 14, name: 'Gold 3' },
    });
    enemyCounter += 1;
  }

  const allPlayers = [...redPlayers, ...bluePlayers];

  // Aggregatoren pro Spieler
  const totals = new Map<
    string,
    {
      score: number;
      kills: number;
      deaths: number;
      assists: number;
      headshots: number;
      bodyshots: number;
      legshots: number;
      damageDealt: number;
      damageReceived: number;
      spentOverall: number;
      loadoutOverall: number;
    }
  >();

  for (const p of allPlayers) {
    totals.set(p.puuid, {
      score: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      headshots: 0,
      bodyshots: 0,
      legshots: 0,
      damageDealt: 0,
      damageReceived: 0,
      spentOverall: 0,
      loadoutOverall: 0,
    });
  }

  const rounds: HenrikMatchV4Data['rounds'] = [];
  const kills: HenrikMatchV4Data['kills'] = [];

  let redWinsRemaining = seed.redScore;
  let blueWinsRemaining = seed.blueScore;

  for (let r = 0; r < totalRounds; r += 1) {
    const roundHash = deterministicHash(`${seed.id}-r-${r}`);
    let winner: 'Red' | 'Blue';
    if (redWinsRemaining === 0) {
      winner = 'Blue';
    } else if (blueWinsRemaining === 0) {
      winner = 'Red';
    } else {
      winner = (roundHash + r) % 2 === 0 ? 'Red' : 'Blue';
    }
    if (winner === 'Red') {
      redWinsRemaining -= 1;
    } else {
      blueWinsRemaining -= 1;
    }

    const winners = winner === 'Red' ? redPlayers : bluePlayers;
    const losers = winner === 'Red' ? bluePlayers : redPlayers;

    // Eco / Pistol / Full-Buy pro Runde
    const isPistol =
      seed.queueId === 'swiftplay' ? r === 0 || r === 5 : r === 0 || r === 12;
    const isEcoRed = !isPistol && r % 5 === 1;
    const isEcoBlue = !isPistol && r % 5 === 2;

    const roundKillsCount = 5; // Alle 5 Verlierer sterben + 1-3 Gewinner sterben
    const winnerDeaths = (roundHash % 3) + 1;
    let firstBloodPlayer: { puuid: string; name: string; tag: string; team: string } | null = null;

    const roundPlayerScore = new Map<string, number>();
    const roundPlayerKills = new Map<string, number>();
    const roundPlayerHs = new Map<string, number>();
    const roundPlayerBs = new Map<string, number>();
    const roundPlayerLs = new Map<string, number>();
    const roundDamageByAttacker = new Map<
      string,
      Array<{
        player: { puuid: string; name: string; tag: string; team: string };
        headshots: number;
        bodyshots: number;
        legshots: number;
        damage: number;
      }>
    >();

    const recordKill = (
      killer: BuiltPlayer,
      victim: BuiltPlayer,
      assistant: BuiltPlayer | null,
      timeInRoundMs: number,
      killIdx: number,
    ) => {
      const kTot = totals.get(killer.puuid)!;
      const vTot = totals.get(victim.puuid)!;
      const isHs = (roundHash + killIdx) % 3 === 0;
      const hs = isHs ? 1 : 0;
      const bs = isHs ? 1 : 3;
      const ls = (roundHash + killIdx) % 5 === 0 ? 1 : 0;
      const dmg = 150;

      kTot.kills += 1;
      kTot.score += 210;
      kTot.headshots += hs;
      kTot.bodyshots += bs;
      kTot.legshots += ls;
      kTot.damageDealt += dmg;

      vTot.deaths += 1;
      vTot.damageReceived += dmg;

      if (assistant && assistant.puuid !== killer.puuid) {
        const aTot = totals.get(assistant.puuid)!;
        aTot.assists += 1;
        aTot.score += 50;
      }

      roundPlayerKills.set(killer.puuid, (roundPlayerKills.get(killer.puuid) ?? 0) + 1);
      roundPlayerScore.set(killer.puuid, (roundPlayerScore.get(killer.puuid) ?? 0) + 210);
      roundPlayerHs.set(killer.puuid, (roundPlayerHs.get(killer.puuid) ?? 0) + hs);
      roundPlayerBs.set(killer.puuid, (roundPlayerBs.get(killer.puuid) ?? 0) + bs);
      roundPlayerLs.set(killer.puuid, (roundPlayerLs.get(killer.puuid) ?? 0) + ls);

      const dmgList = roundDamageByAttacker.get(killer.puuid) ?? [];
      dmgList.push({
        player: {
          puuid: victim.puuid,
          name: victim.name,
          tag: victim.tag,
          team: victim.team_id,
        },
        headshots: hs,
        bodyshots: bs,
        legshots: ls,
        damage: dmg,
      });
      roundDamageByAttacker.set(killer.puuid, dmgList);

      const offsetX = (((roundHash + killIdx * 97) % 5000) - 2500);
      const offsetY = (((roundHash + killIdx * 131) % 4400) - 2200);
      const victimX = Math.round(map.cx + offsetX);
      const victimY = Math.round(map.cy + offsetY);
      const killerX = Math.round(victimX + ((killIdx % 2 === 0 ? 1 : -1) * 650));
      const killerY = Math.round(victimY + ((killIdx % 3 === 0 ? 1 : -1) * 520));

      const killerObj = {
        puuid: killer.puuid,
        name: killer.name,
        tag: killer.tag,
        team: killer.team_id,
      };
      const victimObj = {
        puuid: victim.puuid,
        name: victim.name,
        tag: victim.tag,
        team: victim.team_id,
      };

      if (!firstBloodPlayer) {
        firstBloodPlayer = killerObj;
      }

      kills.push({
        round: r,
        time_in_round_in_ms: timeInRoundMs,
        time_in_match_in_ms: r * 95_000 + timeInRoundMs,
        killer: killerObj,
        victim: victimObj,
        assistants:
          assistant && assistant.puuid !== killer.puuid
            ? [
                {
                  puuid: assistant.puuid,
                  name: assistant.name,
                  tag: assistant.tag,
                  team: assistant.team_id,
                },
              ]
            : [],
        location: { x: victimX, y: victimY },
        weapon: {
          id: isPistol ? '29a0cfab-485b-f5d5-779a-b59f85e204a8' : '9c82e19d-4575-0200-1a81-3eacf00cf872',
          name: isPistol ? 'Classic' : 'Vandal',
          type: 'Weapon',
        },
        secondary_fire_mode: false,
        player_locations: [
          {
            player: killerObj,
            view_radians: 1.25,
            location: { x: killerX, y: killerY },
          },
          {
            player: victimObj,
            view_radians: 4.1,
            location: { x: victimX, y: victimY },
          },
        ],
      });
    };

    // Erzeuge realistische Kill-Reihenfolge (inkl. Trade- & Clutch-Szenarien)
    let killTime = 16_000;
    for (let i = 0; i < roundKillsCount; i += 1) {
      const killer = winners[(roundHash + i) % winners.length]!;
      const victim = losers[i]!;
      const assistant = i % 2 === 0 ? winners[(roundHash + i + 1) % winners.length]! : null;
      recordKill(killer, victim, assistant, killTime, i);
      killTime += 4_200;

      if (i < winnerDeaths) {
        const counterKiller = losers[(i + 1) % losers.length]!;
        const counterVictim = winners[i % winners.length]!;
        recordKill(counterKiller, counterVictim, null, killTime - 1_500, i + 10);
      }
    }

    const redIsAttack = r < 12 || (r >= 24 && r % 2 === 0);
    const winningRole =
      (winner === 'Red' && redIsAttack) || (winner === 'Blue' && !redIsAttack)
        ? 'Attack'
        : 'Defense';

    const roundStats: HenrikMatchV4Data['rounds'][number]['stats'] = allPlayers.map((p) => {
      const isRed = p.team_id === 'Red';
      const loadout = isPistol
        ? 800
        : (isRed ? isEcoRed : isEcoBlue)
          ? 1450
          : 4300;
      const spent = isPistol ? 800 : loadout - 400;
      const pTot = totals.get(p.puuid)!;
      pTot.loadoutOverall += loadout;
      pTot.spentOverall += spent;

      return {
        player: {
          puuid: p.puuid,
          name: p.name,
          tag: p.tag,
          team: p.team_id,
        },
        stats: {
          score: roundPlayerScore.get(p.puuid) ?? 40,
          kills: roundPlayerKills.get(p.puuid) ?? 0,
          headshots: roundPlayerHs.get(p.puuid) ?? 0,
          bodyshots: roundPlayerBs.get(p.puuid) ?? 0,
          legshots: roundPlayerLs.get(p.puuid) ?? 0,
        },
        damage_events: roundDamageByAttacker.get(p.puuid) ?? [],
        economy: {
          loadout_value: loadout,
          remaining: isPistol ? 0 : 1200,
          weapon: {
            id: isPistol ? '29a0cfab-485b-f5d5-779a-b59f85e204a8' : '9c82e19d-4575-0200-1a81-3eacf00cf872',
            name: isPistol ? 'Classic' : loadout < 2000 ? 'Sheriff' : 'Vandal',
            type: 'Weapon',
          },
          armor: {
            id: loadout >= 3900 ? 'armor-heavy' : 'armor-light',
            name: loadout >= 3900 ? 'Heavy Shields' : 'Light Shields',
          },
        },
        was_afk: false,
        received_penalty: false,
        stayed_in_spawn: false,
      };
    });

    const didPlant = r % 2 === 0;
    const planter = (redIsAttack ? redPlayers : bluePlayers)[0]!;

    rounds.push({
      id: r,
      result: didPlant && winningRole === 'Defense' ? 'Bomb defused' : 'Eliminated',
      ceremony: r === totalRounds - 1 ? 'CeremonyCloser' : 'CeremonyDefault',
      winning_team: winner,
      winning_team_role: winningRole,
      first_blood: firstBloodPlayer,
      plant: didPlant
        ? {
            round_time_in_ms: 34_000,
            site: r % 4 === 0 ? 'A' : 'B',
            location: { x: map.cx + 400, y: map.cy - 300 },
            player: {
              puuid: planter.puuid,
              name: planter.name,
              tag: planter.tag,
              team: planter.team_id,
            },
            player_locations: [],
          }
        : null,
      defuse:
        didPlant && winningRole === 'Defense'
          ? {
              round_time_in_ms: 56_000,
              location: { x: map.cx + 400, y: map.cy - 300 },
              player: {
                puuid: winners[0]!.puuid,
                name: winners[0]!.name,
                tag: winners[0]!.tag,
                team: winners[0]!.team_id,
              },
              player_locations: [],
            }
          : null,
      stats: roundStats,
    });
  }

  return {
    metadata: {
      match_id: seed.id,
      map: { id: map.id, name: map.name },
      game_version: 'release-10.01-shipping-14-3512345',
      game_length_in_ms: totalRounds * 98_000,
      started_at: seed.startedAt,
      is_completed: true,
      queue: {
        id: seed.queueId,
        name: seed.queueName,
        mode_type: seed.queueId === 'swiftplay' ? 'Swiftplay' : 'Standard',
      },
      season: { id: seed.seasonId, short: seed.seasonShort },
      platform: 'PC',
      region: 'eu',
      cluster: 'Frankfurt',
    },
    teams: [
      {
        team_id: 'Red',
        rounds: { won: seed.redScore, lost: seed.blueScore },
        won: seed.redScore > seed.blueScore,
      },
      {
        team_id: 'Blue',
        rounds: { won: seed.blueScore, lost: seed.redScore },
        won: seed.blueScore > seed.redScore,
      },
    ],
    players: allPlayers.map((p) => {
      const t = totals.get(p.puuid)!;
      return {
        puuid: p.puuid,
        name: p.name,
        tag: p.tag,
        team_id: p.team_id,
        platform: 'PC',
        party_id: p.party_id,
        agent: p.agent,
        tier: p.tier,
        stats: {
          score: t.score,
          kills: t.kills,
          deaths: t.deaths,
          assists: t.assists,
          headshots: t.headshots,
          bodyshots: t.bodyshots,
          legshots: t.legshots,
          damage: {
            dealt: t.damageDealt,
            received: t.damageReceived,
          },
        },
        economy: {
          spent: {
            overall: t.spentOverall,
            average: Math.round(t.spentOverall / totalRounds),
          },
          loadout_value: {
            overall: t.loadoutOverall,
            average: Math.round(t.loadoutOverall / totalRounds),
          },
        },
        behavior: {
          afk_rounds: 0,
          rounds_in_spawn: 0,
        },
      };
    }),
    rounds,
    kills,
  };
}

export interface FixtureDataset {
  accounts: Map<string, HenrikAccountV2Response>;
  mmr: Map<string, HenrikMmrV3Response>;
  mmrHistory: Map<string, HenrikMmrHistoryV2Response>;
  matchesById: Map<string, HenrikMatchV4Data>;
  matchesByPuuid: Map<string, HenrikMatchV4Data[]>;
}

let cachedDataset: FixtureDataset | null = null;

export function getFixtureDataset(): FixtureDataset {
  if (cachedDataset) {
    return cachedDataset;
  }

  const accounts = new Map<string, HenrikAccountV2Response>();
  const mmr = new Map<string, HenrikMmrV3Response>();
  const mmrHistory = new Map<string, HenrikMmrHistoryV2Response>();
  const matchesById = new Map<string, HenrikMatchV4Data>();
  const matchesByPuuid = new Map<string, HenrikMatchV4Data[]>();

  for (const profile of FIXTURE_PROFILES) {
    matchesByPuuid.set(profile.puuid, []);
    accounts.set(profile.puuid, {
      status: 200,
      data: {
        puuid: profile.puuid,
        region: profile.region,
        account_level: profile.accountLevel,
        name: profile.name,
        tag: profile.tag,
        card: profile.card,
        title: profile.title,
        platforms: [profile.platform],
        updated_at: '2026-12-27T12:00:00Z',
      },
    });
    mmr.set(profile.puuid, {
      status: 200,
      data: {
        account: { puuid: profile.puuid, name: profile.name, tag: profile.tag },
        peak: {
          season: { id: `season-${profile.peakSeason.toLowerCase()}`, short: profile.peakSeason },
          ranking_schema: 'v3',
          tier: { id: profile.peakTierId, name: profile.peakTierName },
          rr: 85,
        },
        current: {
          tier: { id: profile.tierId, name: profile.tierName },
          rr: profile.rr,
          last_change: 19,
          elo: profile.elo,
          games_needed_for_rating: 0,
          rank_protection_shields: 2,
          games_needed_for_leaderboard: 0,
        },
      },
    });
  }

  const dmBotRanks: Array<{ id: number; name: string; elo: number }> = [
    { id: 21, name: 'Ascendant 1', elo: 1850 },
    { id: 19, name: 'Diamond 2', elo: 1640 },
    { id: 18, name: 'Diamond 1', elo: 1520 },
    { id: 17, name: 'Platinum 3', elo: 1470 },
    { id: 16, name: 'Platinum 2', elo: 1340 },
    { id: 14, name: 'Gold 3', elo: 1180 },
    { id: 12, name: 'Gold 1', elo: 950 },
    { id: 10, name: 'Silver 2', elo: 740 },
    { id: 0, name: 'Unrated', elo: 0 }, // Genuinely unrated player (exercises `?` icon)
  ];

  for (const seed of MATCH_SEEDS) {
    const match = buildHenrikMatchV4(seed);
    matchesById.set(match.metadata.match_id, match);
    for (const part of seed.participants) {
      const profile = FIXTURE_PROFILES[part.profileIndex];
      if (!profile) continue;
      matchesByPuuid.get(profile.puuid)?.push(match);
    }

    // Populate live MMR entries for Deathmatch lobby bots so Current Rank resolution can be tested end-to-end
    if (seed.queueId === 'deathmatch') {
      let botRankIdx = 0;
      for (const p of match.players) {
        if (mmr.has(p.puuid)) continue;
        const rank = dmBotRanks[botRankIdx % dmBotRanks.length]!;
        botRankIdx += 1;
        mmr.set(p.puuid, {
          status: 200,
          data: {
            account: { puuid: p.puuid, name: p.name, tag: p.tag },
            peak:
              rank.id >= 3
                ? {
                    season: { id: 'season-e9a3', short: 'e9a3' },
                    ranking_schema: 'v3',
                    tier: { id: rank.id, name: rank.name },
                    rr: 50,
                  }
                : null,
            current: {
              tier: { id: rank.id, name: rank.name },
              rr: rank.id >= 3 ? 45 : 0,
              last_change: 0,
              elo: rank.elo,
              games_needed_for_rating: rank.id >= 3 ? 0 : 5,
              rank_protection_shields: 0,
              games_needed_for_leaderboard: 0,
            },
          },
        });
      }
    }
  }

  // Sortiere Matches je Spieler absteigend nach started_at und erzeuge MMR-Verlauf
  for (const profile of FIXTURE_PROFILES) {
    const playerMatches = matchesByPuuid.get(profile.puuid) ?? [];
    playerMatches.sort((a, b) =>
      b.metadata.started_at.localeCompare(a.metadata.started_at),
    );

    const compMatches = playerMatches.filter((m) => m.metadata.queue.id === 'competitive');
    let runningElo = profile.elo;
    const history: HenrikMmrHistoryV2Response['data']['history'] = [];

    for (const m of compMatches) {
      const me = m.players.find((p) => p.puuid === profile.puuid);
      const myTeam = m.teams.find((t) => t.team_id === me?.team_id);
      const won = myTeam?.won ?? false;
      const change = won ? 21 : -16;
      const rr = ((runningElo % 100) + 100) % 100;

      history.push({
        match_id: m.metadata.match_id,
        tier: { id: profile.tierId, name: profile.tierName },
        map: m.metadata.map,
        season: m.metadata.season,
        rr,
        last_change: change,
        elo: runningElo,
        refunded_rr: 0,
        was_derank_protected: false,
        date: m.metadata.started_at,
      });

      runningElo -= change;
    }

    mmrHistory.set(profile.puuid, {
      status: 200,
      data: {
        account: { puuid: profile.puuid, name: profile.name, tag: profile.tag },
        history,
      },
    });
  }

  cachedDataset = { accounts, mmr, mmrHistory, matchesById, matchesByPuuid };
  return cachedDataset;
}
