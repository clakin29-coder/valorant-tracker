export interface AgentAsset {
  id: string;
  name: string;
  displayIcon: string;
  roleName: string;
  roleIcon: string | null;
}

export interface WeaponAsset {
  id: string;
  name: string;
  displayIcon: string;
  category: string;
}

export interface TierAsset {
  tier: number;
  name: string;
  largeIcon: string | null;
  smallIcon: string | null;
}

export interface MapAssetSummary {
  id: string;
  name: string;
  listViewIcon: string | null;
  splash: string | null;
  displayIcon: string | null;
}

export interface ValorantAssetsCatalog {
  agents: Record<string, AgentAsset>;
  weapons: Record<string, WeaponAsset>;
  tiers: Record<number, TierAsset>;
  maps: Record<string, MapAssetSummary>;
}
