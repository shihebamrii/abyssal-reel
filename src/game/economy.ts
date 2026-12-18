import type { SpriteKey } from '../assets/SpriteBank';

export interface UpgradeLevels {
  depth: number;
  capacity: number;
  value: number;
  speed: number;
}

export type UpgradeKey = keyof UpgradeLevels;

export type SkyTheme = 'sunset' | 'lagoon' | 'storm' | 'aurora' | 'volcano' | 'eclipse';

export interface BoatSkin {
  id: string;
  name: string;
  destinationName: string;
  destinationDesc: string;
  skyTheme: SkyTheme;
  spriteKey: SpriteKey;
  perkLabel: string;
  startDepthMeters: number;
  valueBonus: number;
  slotBonus: number;
  lureGlow: string;
  coinCost: number;
  shardTarget: number;
}

export interface SavePayload {
  v: number;
  coins: number;
  bestDepth: number;
  bestHaul: number;
  casts: number;
  totalCaught: number;
  contractIndex: number;
  endlessUnlocked: boolean;
  upgrades: UpgradeLevels;
  discoveredIds: string[];
  codexCounts: Record<string, number>;
  unlockedSkins: string[];
  skinShards: Record<string, number>;
  equippedSkin: string;
  sfxVol: number;
  ambienceVol: number;
  muted: boolean;
}

export const STAGE_CONTRACTS: { targetDepth: number; rewardCoins: number; label: string }[] = [
  { targetDepth: 40, rewardCoins: 45, label: 'Reach 40m' },
  { targetDepth: 70, rewardCoins: 80, label: 'Reach 70m' },
  { targetDepth: 105, rewardCoins: 130, label: 'Enter Coral Atoll (105m)' },
  { targetDepth: 140, rewardCoins: 200, label: 'Reach 140m' },
  { targetDepth: 175, rewardCoins: 290, label: 'Reach 175m' },
  { targetDepth: 210, rewardCoins: 410, label: 'Enter Twilight Trench (210m)' },
  { targetDepth: 250, rewardCoins: 560, label: 'Reach 250m' },
  { targetDepth: 290, rewardCoins: 780, label: 'Reach 290m' },
  { targetDepth: 330, rewardCoins: 1100, label: 'Reach Volcanic Vents (330m)' },
  { targetDepth: 365, rewardCoins: 1650, label: 'Master Stage 1 (365m)' },
];

export const BOAT_SKINS: BoatSkin[] = [
  {
    id: 'skipper',
    name: 'Harbor Skiff',
    destinationName: 'Sunlit Harbor',
    destinationDesc: 'Calm coastal waters swarming with sunlit reef swimmers.',
    skyTheme: 'sunset',
    spriteKey: 'boat_skipper',
    perkLabel: 'Starts at 0m • Balanced Starter Vessel',
    startDepthMeters: 0,
    valueBonus: 0,
    slotBonus: 0,
    lureGlow: '#38bdf8',
    coinCost: 0,
    shardTarget: 0,
  },
  {
    id: 'coral_cat',
    name: 'Coral Outrigger',
    destinationName: 'Coral Atoll',
    destinationDesc: 'Tropical lagoon shelf packed with Lionfish & Manta Rays.',
    skyTheme: 'lagoon',
    spriteKey: 'boat_coral_cat',
    perkLabel: 'Starts at 60m • +20% Value & +1 Slot',
    startDepthMeters: 60,
    valueBonus: 0.2,
    slotBonus: 1,
    lureGlow: '#f472b6',
    coinCost: 450,
    shardTarget: 2,
  },
  {
    id: 'pirate_schooner',
    name: 'Pirate Schooner',
    destinationName: 'Armada Strait',
    destinationDesc: 'Sunken galleon waters rich with Chests, Marlins & Nautilus.',
    skyTheme: 'storm',
    spriteKey: 'boat_pirate_schooner',
    perkLabel: 'Starts at 120m • +45% Value & +2 Slots',
    startDepthMeters: 120,
    valueBonus: 0.45,
    slotBonus: 2,
    lureGlow: '#fb923c',
    coinCost: 1100,
    shardTarget: 3,
  },
  {
    id: 'neon_sub',
    name: 'Steel Bathyscaphe',
    destinationName: 'Twilight Trench',
    destinationDesc: 'Aurora-lit deep drop straight to Lantern Squid & Fangtooths.',
    skyTheme: 'aurora',
    spriteKey: 'boat_neon_sub',
    perkLabel: 'Starts at 190m • +75% Value & +2 Slots',
    startDepthMeters: 190,
    valueBonus: 0.75,
    slotBonus: 2,
    lureGlow: '#22d3ee',
    coinCost: 2400,
    shardTarget: 4,
  },
  {
    id: 'kraken_hunter',
    name: 'Kraken Hunter',
    destinationName: 'Volcanic Vents',
    destinationDesc: 'Thermal abyssal rift hunting Prism Koi & Void Krakens.',
    skyTheme: 'volcano',
    spriteKey: 'boat_kraken_hunter',
    perkLabel: 'Starts at 265m • +120% Value & +3 Slots',
    startDepthMeters: 265,
    valueBonus: 1.2,
    slotBonus: 3,
    lureGlow: '#f97316',
    coinCost: 5200,
    shardTarget: 5,
  },
  {
    id: 'leviathan_gold',
    name: 'Solar Sovereign',
    destinationName: 'Abyssal Horizon',
    destinationDesc: 'Celestial eclipse sea teaming with Solar Leviathan bosses.',
    skyTheme: 'eclipse',
    spriteKey: 'boat_leviathan_gold',
    perkLabel: 'Starts at 335m • +180% Value & +4 Slots',
    startDepthMeters: 335,
    valueBonus: 1.8,
    slotBonus: 4,
    lureGlow: '#fde047',
    coinCost: 11000,
    shardTarget: 6,
  },
];

export function createDefaultSave(): SavePayload {
  return {
    v: 1,
    coins: 0,
    bestDepth: 0,
    bestHaul: 0,
    casts: 0,
    totalCaught: 0,
    contractIndex: 0,
    endlessUnlocked: false,
    upgrades: {
      depth: 1,
      capacity: 1,
      value: 1,
      speed: 1,
    },
    discoveredIds: [],
    codexCounts: {},
    unlockedSkins: ['skipper'],
    skinShards: {},
    equippedSkin: 'skipper',
    sfxVol: 80,
    ambienceVol: 55,
    muted: false,
  };
}

export function parseSavePayload(raw: string): SavePayload {
  const base = createDefaultSave();
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as Partial<SavePayload>;
    const upgrades = parsed.upgrades ?? base.upgrades;
    return {
      v: 1,
      coins: Math.max(0, Math.floor(Number(parsed.coins) || 0)),
      bestDepth: Math.max(0, Math.floor(Number(parsed.bestDepth) || 0)),
      bestHaul: Math.max(0, Math.floor(Number(parsed.bestHaul) || 0)),
      casts: Math.max(0, Math.floor(Number(parsed.casts) || 0)),
      totalCaught: Math.max(0, Math.floor(Number(parsed.totalCaught) || 0)),
      contractIndex: Math.min(
        STAGE_CONTRACTS.length,
        Math.max(0, Math.floor(Number(parsed.contractIndex) || 0)),
      ),
      endlessUnlocked: Boolean(parsed.endlessUnlocked),
      upgrades: {
        depth: Math.max(1, Math.floor(Number(upgrades.depth) || 1)),
        capacity: Math.max(1, Math.floor(Number(upgrades.capacity) || 1)),
        value: Math.max(1, Math.floor(Number(upgrades.value) || 1)),
        speed: Math.max(1, Math.floor(Number(upgrades.speed) || 1)),
      },
      discoveredIds: Array.isArray(parsed.discoveredIds)
        ? [...new Set(parsed.discoveredIds.filter((x): x is string => typeof x === 'string'))]
        : [],
      codexCounts:
        parsed.codexCounts && typeof parsed.codexCounts === 'object'
          ? { ...parsed.codexCounts }
          : {},
      unlockedSkins: Array.isArray(parsed.unlockedSkins)
        ? [
            ...new Set([
              'skipper',
              ...parsed.unlockedSkins.filter((x): x is string => typeof x === 'string'),
            ]),
          ]
        : ['skipper'],
      skinShards:
        parsed.skinShards && typeof parsed.skinShards === 'object'
          ? { ...parsed.skinShards }
          : {},
      equippedSkin:
        typeof parsed.equippedSkin === 'string' && BOAT_SKINS.some((s) => s.id === parsed.equippedSkin)
          ? parsed.equippedSkin
          : 'skipper',
      sfxVol: clampInt(parsed.sfxVol, 0, 100, 80),
      ambienceVol: clampInt(parsed.ambienceVol, 0, 100, 55),
      muted: Boolean(parsed.muted),
    };
  } catch {
    return base;
  }
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function getLineReachMeters(depthLevel: number): number {
  return 45 + (depthLevel - 1) * 36;
}

/** Total effective depth = Destination starting depth + Line length */
export function getMaxDepthMeters(depthLevel: number, skinId = 'skipper'): number {
  const skin = getSkinById(skinId);
  return skin.startDepthMeters + getLineReachMeters(depthLevel);
}

export function getHookCapacity(capacityLevel: number, skinId = 'skipper'): number {
  const skin = getSkinById(skinId);
  return 4 + (capacityLevel - 1) * 2 + skin.slotBonus;
}

export function getValueMultiplier(valueLevel: number, skinId = 'skipper'): number {
  const skin = getSkinById(skinId);
  return Number((1 + (valueLevel - 1) * 0.24 + skin.valueBonus).toFixed(2));
}

export function getDiveSpeedMps(speedLevel: number): number {
  return 26 + (speedLevel - 1) * 4.5;
}

export function getUpgradeCost(key: UpgradeKey, currentLevel: number): number {
  const lvl = Math.max(1, currentLevel);
  switch (key) {
    case 'depth':
      return Math.round(35 * Math.pow(1.48, lvl - 1));
    case 'capacity':
      return Math.round(45 * Math.pow(1.55, lvl - 1));
    case 'value':
      return Math.round(55 * Math.pow(1.56, lvl - 1));
    case 'speed':
      return Math.round(40 * Math.pow(1.42, lvl - 1));
  }
}

export function getDepthScaleMultiplier(depthMeters: number): number {
  if (depthMeters <= 320) return 1;
  return 1 + Math.floor((depthMeters - 320) / 80) * 0.25;
}

export function getAquariumCrewBonus(discoveredCount: number): number {
  return Math.round(discoveredCount * 6);
}

export function getSkinById(id: string): BoatSkin {
  return BOAT_SKINS.find((s) => s.id === id) ?? BOAT_SKINS[0];
}
