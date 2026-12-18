import type { SpriteKey } from '../assets/SpriteBank';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'abyssal';
export type BiomeId = 'shallows' | 'reef' | 'twilight' | 'abyss';

export interface FishSpecies {
  id: string;
  name: string;
  rarity: Rarity;
  biome: BiomeId;
  spriteKey: SpriteKey;
  displaySize: number;
  minDepth: number;
  maxDepth: number;
  baseValue: number;
  speed: number;
  radius: number;
  weight: number;
  accentColor: string;
  tagline: string;
}

export type HazardKind = 'puffer' | 'jelly' | 'mine' | 'shark';

export interface HazardSpec {
  kind: HazardKind;
  name: string;
  spriteKey: SpriteKey;
  displaySize: number;
  minDepth: number;
  maxDepth: number;
  radius: number;
  speed: number;
  snapsLine: boolean;
  glowColor: string;
}

export interface BiomeTheme {
  id: BiomeId;
  label: string;
  startDepth: number;
  topColor: string;
  bottomColor: string;
  causticAlpha: number;
}

export const BIOMES: BiomeTheme[] = [
  {
    id: 'shallows',
    label: 'Coral Cove',
    startDepth: 0,
    topColor: '#0e8bc4',
    bottomColor: '#0a5e96',
    causticAlpha: 0.24,
  },
  {
    id: 'reef',
    label: 'Sunken Armada',
    startDepth: 95,
    topColor: '#0a5e96',
    bottomColor: '#0b396d',
    causticAlpha: 0.14,
  },
  {
    id: 'twilight',
    label: 'Bioluminescent Trench',
    startDepth: 200,
    topColor: '#0b396d',
    bottomColor: '#091b44',
    causticAlpha: 0.06,
  },
  {
    id: 'abyss',
    label: 'Endless Abyss',
    startDepth: 325,
    topColor: '#091b44',
    bottomColor: '#030716',
    causticAlpha: 0.02,
  },
];

export const FISH_SPECIES: FishSpecies[] = [
  // Coral Cove (0 - 95m)
  {
    id: 'chromis',
    name: 'Azure Chromis',
    rarity: 'common',
    biome: 'shallows',
    spriteKey: 'fish_chromis',
    displaySize: 44,
    minDepth: 8,
    maxDepth: 95,
    baseValue: 14,
    speed: 68,
    radius: 17,
    weight: 30,
    accentColor: '#38bdf8',
    tagline: 'Zippy sunlit swimmer found along turquoise reefs.',
  },
  {
    id: 'tang',
    name: 'Clown Tang',
    rarity: 'common',
    biome: 'shallows',
    spriteKey: 'fish_tang',
    displaySize: 46,
    minDepth: 14,
    maxDepth: 105,
    baseValue: 20,
    speed: 78,
    radius: 18,
    weight: 26,
    accentColor: '#fb923c',
    tagline: 'Vibrant striped reef dart with fearless curiosity.',
  },
  {
    id: 'mackerel',
    name: 'Silver Mackerel',
    rarity: 'common',
    biome: 'shallows',
    spriteKey: 'fish_mackerel',
    displaySize: 42,
    minDepth: 20,
    maxDepth: 120,
    baseValue: 25,
    speed: 105,
    radius: 17,
    weight: 22,
    accentColor: '#cbd5e1',
    tagline: 'Streamlined cruiser riding fast tidal currents.',
  },
  {
    id: 'pearl_oyster',
    name: 'Pearl Scallop',
    rarity: 'uncommon',
    biome: 'shallows',
    spriteKey: 'prop_pearl',
    displaySize: 48,
    minDepth: 30,
    maxDepth: 140,
    baseValue: 55,
    speed: 18,
    radius: 19,
    weight: 9,
    accentColor: '#f472b6',
    tagline: 'Luminous giant shell gleaming on coral shelves.',
  },

  // Sunken Armada (80 - 210m)
  {
    id: 'parrotfish',
    name: 'Emerald Parrotfish',
    rarity: 'uncommon',
    biome: 'reef',
    spriteKey: 'fish_parrotfish',
    displaySize: 52,
    minDepth: 75,
    maxDepth: 200,
    baseValue: 48,
    speed: 88,
    radius: 20,
    weight: 22,
    accentColor: '#10b981',
    tagline: 'Iridescent emerald grazer of the middle reef.',
  },
  {
    id: 'lionfish',
    name: 'Crimson Lionfish',
    rarity: 'uncommon',
    biome: 'reef',
    spriteKey: 'fish_lionfish',
    displaySize: 56,
    minDepth: 90,
    maxDepth: 220,
    baseValue: 68,
    speed: 74,
    radius: 21,
    weight: 18,
    accentColor: '#f43f5e',
    tagline: 'Fanned crimson spines shimmer over sunken masts.',
  },
  {
    id: 'manta',
    name: 'Cobalt Manta',
    rarity: 'rare',
    biome: 'reef',
    spriteKey: 'fish_manta',
    displaySize: 68,
    minDepth: 108,
    maxDepth: 265,
    baseValue: 110,
    speed: 96,
    radius: 24,
    weight: 11,
    accentColor: '#3b82f6',
    tagline: 'Graceful glider riding deep ocean thermals.',
  },
  {
    id: 'doubloon_chest',
    name: 'Armada Chest',
    rarity: 'rare',
    biome: 'reef',
    spriteKey: 'prop_chest',
    displaySize: 56,
    minDepth: 115,
    maxDepth: 360,
    baseValue: 165,
    speed: 14,
    radius: 22,
    weight: 8,
    accentColor: '#fbbf24',
    tagline: 'Heavy brass pirate chest overflowing with doubloons.',
  },

  // Bioluminescent Trench (175 - 350m)
  {
    id: 'lantern_squid',
    name: 'Lantern Squid',
    rarity: 'uncommon',
    biome: 'twilight',
    spriteKey: 'fish_lantern_squid',
    displaySize: 58,
    minDepth: 165,
    maxDepth: 380,
    baseValue: 130,
    speed: 112,
    radius: 21,
    weight: 18,
    accentColor: '#22d3ee',
    tagline: 'Pulses neon violet and cyan as it jets upward.',
  },
  {
    id: 'nautilus',
    name: 'Gilded Nautilus',
    rarity: 'rare',
    biome: 'twilight',
    spriteKey: 'fish_nautilus',
    displaySize: 54,
    minDepth: 185,
    maxDepth: 430,
    baseValue: 180,
    speed: 62,
    radius: 20,
    weight: 12,
    accentColor: '#f59e0b',
    tagline: 'Ancient spiral shell thriving under trench pressure.',
  },
  {
    id: 'swordfish',
    name: 'Cobalt Marlin',
    rarity: 'rare',
    biome: 'twilight',
    spriteKey: 'fish_swordfish',
    displaySize: 72,
    minDepth: 205,
    maxDepth: 470,
    baseValue: 235,
    speed: 142,
    radius: 23,
    weight: 10,
    accentColor: '#60a5fa',
    tagline: 'Blistering speedster slicing through midnight water.',
  },
  {
    id: 'fangtooth',
    name: 'Opal Fangtooth',
    rarity: 'epic',
    biome: 'twilight',
    spriteKey: 'fish_fangtooth',
    displaySize: 60,
    minDepth: 235,
    maxDepth: 560,
    baseValue: 310,
    speed: 108,
    radius: 22,
    weight: 8,
    accentColor: '#f472b6',
    tagline: 'Pearlescent hunter drawn to shimmering lures.',
  },

  // Endless Abyss (290m+)
  {
    id: 'ghost_angler',
    name: 'Phantom Angler',
    rarity: 'epic',
    biome: 'abyss',
    spriteKey: 'fish_angler',
    displaySize: 68,
    minDepth: 285,
    maxDepth: 9999,
    baseValue: 420,
    speed: 98,
    radius: 24,
    weight: 12,
    accentColor: '#2dd4bf',
    tagline: 'Swings a glowing teal lantern in pitch darkness.',
  },
  {
    id: 'crystal_koi',
    name: 'Prism Koi',
    rarity: 'epic',
    biome: 'abyss',
    spriteKey: 'fish_crystal_koi',
    displaySize: 66,
    minDepth: 320,
    maxDepth: 9999,
    baseValue: 540,
    speed: 118,
    radius: 23,
    weight: 9,
    accentColor: '#38bdf8',
    tagline: 'Iridescent silk fins shimmer near hydrothermal vents.',
  },
  {
    id: 'void_kraken',
    name: 'Void Kraken',
    rarity: 'abyssal',
    biome: 'abyss',
    spriteKey: 'fish_void_kraken',
    displaySize: 78,
    minDepth: 355,
    maxDepth: 9999,
    baseValue: 820,
    speed: 126,
    radius: 27,
    weight: 6,
    accentColor: '#c084fc',
    tagline: 'Crowned cephalopod sovereign of the deep trench.',
  },
  {
    id: 'leviathan',
    name: 'Solar Leviathan',
    rarity: 'abyssal',
    biome: 'abyss',
    spriteKey: 'fish_leviathan',
    displaySize: 84,
    minDepth: 395,
    maxDepth: 9999,
    baseValue: 1280,
    speed: 142,
    radius: 29,
    weight: 4,
    accentColor: '#fbbf24',
    tagline: 'Mythic golden dragon serpent of the Endless Abyss.',
  },
];

export const HAZARDS: HazardSpec[] = [
  {
    kind: 'puffer',
    name: 'Spiky Puffer',
    spriteKey: 'haz_puffer',
    displaySize: 44,
    minDepth: 18,
    maxDepth: 145,
    radius: 17,
    speed: 36,
    snapsLine: false,
    glowColor: '#fbbf24',
  },
  {
    kind: 'jelly',
    name: 'Volt Jellyfish',
    spriteKey: 'haz_jelly',
    displaySize: 56,
    minDepth: 46,
    maxDepth: 9999,
    radius: 19,
    speed: 56,
    snapsLine: true,
    glowColor: '#f0abfc',
  },
  {
    kind: 'mine',
    name: 'Naval Spike Mine',
    spriteKey: 'haz_mine',
    displaySize: 58,
    minDepth: 120,
    maxDepth: 9999,
    radius: 20,
    speed: 18,
    snapsLine: true,
    glowColor: '#ef4444',
  },
  {
    kind: 'shark',
    name: 'Reef Shark',
    spriteKey: 'haz_shark',
    displaySize: 74,
    minDepth: 195,
    maxDepth: 9999,
    radius: 24,
    speed: 146,
    snapsLine: true,
    glowColor: '#f87171',
  },
];

export function getBiomeForDepth(depthMeters: number): BiomeTheme {
  let active = BIOMES[0];
  for (const biome of BIOMES) {
    if (depthMeters >= biome.startDepth) {
      active = biome;
    }
  }
  return active;
}
