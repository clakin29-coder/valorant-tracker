import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type {
  AgentAsset,
  MapAssetSummary,
  TierAsset,
  ValorantAssetsCatalog,
  WeaponAsset,
} from '@valtracker/shared';
import { api } from '../api/client.js';

const EMPTY_CATALOG: ValorantAssetsCatalog = {
  agents: {},
  weapons: {},
  tiers: {},
  maps: {},
};

const AssetsContext = createContext<ValorantAssetsCatalog>(EMPTY_CATALOG);

export function AssetsProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<ValorantAssetsCatalog>(EMPTY_CATALOG);

  useEffect(() => {
    let active = true;
    api
      .getAssets()
      .then((res) => {
        if (active) setCatalog(res);
      })
      .catch(() => {
        // Keep graceful empty catalog if offline
      });
    return () => {
      active = false;
    };
  }, []);

  return <AssetsContext.Provider value={catalog}>{children}</AssetsContext.Provider>;
}

export function useValorantAssets() {
  const catalog = useContext(AssetsContext);

  const getAgent = (nameOrId: string | null | undefined): AgentAsset | null => {
    if (!nameOrId) return null;
    return catalog.agents[nameOrId.toLowerCase()] ?? null;
  };

  const getWeapon = (nameOrId: string | null | undefined): WeaponAsset | null => {
    if (!nameOrId) return null;
    return catalog.weapons[nameOrId.toLowerCase()] ?? null;
  };

  const getTier = (tierId: number | null | undefined): TierAsset | null => {
    if (tierId === null || tierId === undefined) return null;
    return catalog.tiers[tierId] ?? null;
  };

  const getMap = (nameOrId: string | null | undefined): MapAssetSummary | null => {
    if (!nameOrId) return null;
    return catalog.maps[nameOrId.toLowerCase()] ?? null;
  };

  const getPlayerCardUrls = (cardId: string | null | undefined) => {
    if (!cardId || !/^[0-9a-f-]{32,36}$/i.test(cardId)) {
      return { smallArt: null, wideArt: null };
    }
    return {
      smallArt: `https://media.valorant-api.com/playercards/${cardId}/smallart.png`,
      wideArt: `https://media.valorant-api.com/playercards/${cardId}/wideart.png`,
    };
  };

  return { catalog, getAgent, getWeapon, getTier, getMap, getPlayerCardUrls };
}

export function AgentPortrait({
  agentName,
  size = 36,
}: {
  agentName: string;
  size?: number;
}) {
  const { getAgent } = useValorantAssets();
  const [failed, setFailed] = useState(false);
  const asset = getAgent(agentName);

  if (!asset?.displayIcon || failed) {
    return (
      <span
        className="agent-portrait-fallback"
        style={{ width: size, height: size, fontSize: Math.max(11, Math.floor(size * 0.36)) }}
        title={agentName}
      >
        {agentName.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={asset.displayIcon}
      alt={agentName}
      title={agentName}
      width={size}
      height={size}
      className="agent-portrait"
      style={{ width: size, height: size }}
      onError={() => setFailed(true)}
    />
  );
}

export function RankIcon({
  tierId,
  tierName,
  size = 28,
}: {
  tierId: number | null | undefined;
  tierName?: string | null;
  size?: number;
}) {
  const { getTier } = useValorantAssets();
  const [failed, setFailed] = useState(false);
  const tier = getTier(tierId);
  const src = tier?.largeIcon ?? tier?.smallIcon ?? null;

  if (!src || failed || !tierId || tierId < 3) {
    return (
      <span
        className="rank-icon-unrated mono"
        style={{ width: size, height: size, fontSize: Math.max(11, Math.floor(size * 0.48)) }}
        title={tierName ?? 'Unrated'}
      >
        ?
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={tierName ?? tier?.name ?? 'Rank'}
      title={tierName ?? tier?.name ?? 'Rank'}
      width={size}
      height={size}
      className="rank-icon"
      style={{ width: size, height: size }}
      onError={() => setFailed(true)}
    />
  );
}

export function WeaponSilhouette({
  weaponName,
  height = 24,
}: {
  weaponName: string;
  height?: number;
}) {
  const { getWeapon } = useValorantAssets();
  const [failed, setFailed] = useState(false);
  const weapon = getWeapon(weaponName);

  if (!weapon?.displayIcon || failed) {
    return null;
  }

  return (
    <img
      src={weapon.displayIcon}
      alt={weaponName}
      title={weaponName}
      className="weapon-silhouette"
      style={{ height }}
      onError={() => setFailed(true)}
    />
  );
}
