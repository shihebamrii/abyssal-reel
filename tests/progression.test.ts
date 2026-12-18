import { describe, expect, it } from 'vitest';
import {
  createDefaultSave,
  getAquariumCrewBonus,
  getHookCapacity,
  getMaxDepthMeters,
  getUpgradeCost,
  getValueMultiplier,
  STAGE_CONTRACTS,
} from '../src/game/economy';
import { FISH_SPECIES } from '../src/game/species';

function simulateHaulCoins(depthMeters: number, capacity: number, valueMult: number, discoveredCount: number): number {
  // Average fish value available in bottom 40% of player's depth
  const targetBand = depthMeters * 0.72;
  const eligible = FISH_SPECIES.filter(
    (f) => targetBand >= f.minDepth && targetBand <= f.maxDepth,
  );
  const avgBase =
    eligible.reduce((sum, f) => sum + f.baseValue, 0) / Math.max(1, eligible.length);
  const caughtCoins = Math.round(capacity * avgBase * valueMult);
  const crew = getAquariumCrewBonus(discoveredCount);
  return caughtCoins + crew;
}

describe('progression curve simulation (Stage 1 -> Stage 4 -> Endless Abyss)', () => {
  it('guarantees every Stage 1..10 contract is cleared smoothly without a 100m wall (even F2P with zero ads)', () => {
    const state = createDefaultSave();
    let maxDepthReached = 0;

    for (let cast = 1; cast <= 25; cast++) {
      const depth = getMaxDepthMeters(state.upgrades.depth, state.equippedSkin);
      const cap = getHookCapacity(state.upgrades.capacity, state.equippedSkin);
      const mult = getValueMultiplier(state.upgrades.value, state.equippedSkin);
      maxDepthReached = Math.max(maxDepthReached, depth);

      // Simulate discovering species reachable at this depth
      for (const sp of FISH_SPECIES) {
        if (depth >= sp.minDepth && !state.discoveredIds.includes(sp.id)) {
          state.discoveredIds.push(sp.id);
        }
      }

      const haul = simulateHaulCoins(depth, cap, mult, state.discoveredIds.length);
      state.coins += haul;

      while (state.contractIndex < STAGE_CONTRACTS.length) {
        const contract = STAGE_CONTRACTS[state.contractIndex];
        if (depth >= contract.targetDepth) {
          state.coins += contract.rewardCoins;
          state.contractIndex += 1;
        } else {
          break;
        }
      }

      // Greedy realistic upgrades: prioritize Depth -> Capacity -> Value
      let upgraded = true;
      while (upgraded) {
        upgraded = false;
        const dCost = getUpgradeCost('depth', state.upgrades.depth);
        const cCost = getUpgradeCost('capacity', state.upgrades.capacity);
        const vCost = getUpgradeCost('value', state.upgrades.value);

        if (state.coins >= dCost && state.upgrades.depth <= state.upgrades.capacity + 1) {
          state.coins -= dCost;
          state.upgrades.depth += 1;
          upgraded = true;
        } else if (state.coins >= cCost && state.upgrades.capacity <= state.upgrades.value + 1) {
          state.coins -= cCost;
          state.upgrades.capacity += 1;
          upgraded = true;
        } else if (state.coins >= vCost) {
          state.coins -= vCost;
          state.upgrades.value += 1;
          upgraded = true;
        }
      }
    }

    // Within 25 zero-ad casts, player must cleanly clear Stage 4 (140m) and reach Stage 10 / Endless Abyss (365m+)
    expect(maxDepthReached).toBeGreaterThanOrEqual(365);
    expect(state.contractIndex).toBe(STAGE_CONTRACTS.length);
  });
});
