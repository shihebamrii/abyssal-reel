import { describe, expect, it } from 'vitest';
import {
  BOAT_SKINS,
  createDefaultSave,
  getDepthScaleMultiplier,
  getDiveSpeedMps,
  getHookCapacity,
  getMaxDepthMeters,
  getUpgradeCost,
  getValueMultiplier,
  parseSavePayload,
  STAGE_CONTRACTS,
} from '../src/game/economy';
import { FISH_SPECIES, getBiomeForDepth } from '../src/game/species';

describe('economy & progression rules', () => {
  it('parses empty or malformed saves safely back to defaults', () => {
    const empty = parseSavePayload('');
    const corrupt = parseSavePayload('{not-json');
    expect(empty).toEqual(createDefaultSave());
    expect(corrupt).toEqual(createDefaultSave());
  });

  it('clamps invalid values and preserves harbor skiff unlock', () => {
    const parsed = parseSavePayload(
      JSON.stringify({
        coins: -50,
        bestDepth: 120.7,
        unlockedSkins: ['coral_cat'],
        equippedSkin: 'nonexistent_skin',
        sfxVol: 999,
      }),
    );
    expect(parsed.coins).toBe(0);
    expect(parsed.bestDepth).toBe(120);
    expect(parsed.unlockedSkins).toContain('skipper');
    expect(parsed.unlockedSkins).toContain('coral_cat');
    expect(parsed.equippedSkin).toBe('skipper');
    expect(parsed.sfxVol).toBe(100);
  });

  it('scales upgrades monotonically and sails each boat to deeper destinations (breaking 100m+)', () => {
    expect(BOAT_SKINS).toHaveLength(6);
    expect(getMaxDepthMeters(1)).toBe(45);
    expect(getMaxDepthMeters(4)).toBe(153); // Cleanly exceeds Stage 4 (140m) even on Harbor Skiff
    expect(getMaxDepthMeters(1, 'coral_cat')).toBe(105); // Coral Atoll starts at 60m -> 105m at Lv 1 line!
    expect(getMaxDepthMeters(1, 'pirate_schooner')).toBe(165); // Armada Strait starts at 120m -> 165m at Lv 1!
    expect(getMaxDepthMeters(1, 'neon_sub')).toBe(235); // Twilight Trench starts at 190m -> 235m at Lv 1!
    expect(getMaxDepthMeters(1, 'kraken_hunter')).toBe(310); // Volcanic Vents starts at 265m -> 310m at Lv 1!
    expect(getMaxDepthMeters(1, 'leviathan_gold')).toBe(380); // Abyssal Horizon starts at 335m -> 380m at Lv 1!
    expect(getMaxDepthMeters(2)).toBeGreaterThan(getMaxDepthMeters(1));
    expect(getHookCapacity(1)).toBe(4);
    expect(getHookCapacity(1, 'leviathan_gold')).toBe(8);
    expect(getValueMultiplier(1)).toBe(1);
    expect(getValueMultiplier(1, 'coral_cat')).toBe(1.2);
    expect(getDiveSpeedMps(1)).toBe(26);
    expect(getUpgradeCost('depth', 2)).toBeGreaterThan(getUpgradeCost('depth', 1));
  });

  it('maps 4 distinct biomes and scales Endless Abyss multipliers beyond 320m', () => {
    expect(getBiomeForDepth(0).id).toBe('shallows');
    expect(getBiomeForDepth(95).id).toBe('reef');
    expect(getBiomeForDepth(200).id).toBe('twilight');
    expect(getBiomeForDepth(330).id).toBe('abyss');
    expect(getDepthScaleMultiplier(200)).toBe(1);
    expect(getDepthScaleMultiplier(400)).toBeGreaterThan(1);
  });

  it('keeps serialized save payloads ultra-compact (< 5 KiB, well under 500 KiB limit)', () => {
    const fullSave = {
      ...createDefaultSave(),
      coins: 999999,
      bestDepth: 1250,
      contractIndex: STAGE_CONTRACTS.length,
      endlessUnlocked: true,
      discoveredIds: FISH_SPECIES.map((s) => s.id),
      unlockedSkins: BOAT_SKINS.map((s) => s.id),
    };
    const utf16Bytes = JSON.stringify(fullSave).length * 2;
    expect(utf16Bytes).toBeLessThan(500 * 1024);
    expect(utf16Bytes).toBeLessThan(5 * 1024);
  });
});
