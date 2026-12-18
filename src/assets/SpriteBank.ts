import boatSkipper from './sprites/boat_skipper.png';
import boatCoralCat from './sprites/boat_coral_cat.png';
import boatPirateSchooner from './sprites/boat_pirate_schooner.png';
import boatNeonSub from './sprites/boat_neon_sub.png';
import boatKrakenHunter from './sprites/boat_kraken_hunter.png';
import boatLeviathanGold from './sprites/boat_leviathan_gold.png';
import propChest from './sprites/prop_chest.png';
import propPearl from './sprites/prop_pearl.png';

import fishChromis from './sprites/fish_chromis.png';
import fishTang from './sprites/fish_tang.png';
import fishMackerel from './sprites/fish_mackerel.png';
import fishParrotfish from './sprites/fish_parrotfish.png';
import fishLionfish from './sprites/fish_lionfish.png';
import fishManta from './sprites/fish_manta.png';
import fishSwordfish from './sprites/fish_swordfish.png';
import fishLanternSquid from './sprites/fish_lantern_squid.png';
import fishNautilus from './sprites/fish_nautilus.png';
import fishFangtooth from './sprites/fish_fangtooth.png';
import fishAngler from './sprites/fish_angler.png';
import fishCrystalKoi from './sprites/fish_crystal_koi.png';
import fishVoidKraken from './sprites/fish_void_kraken.png';
import fishLeviathan from './sprites/fish_leviathan.png';

import hazPuffer from './sprites/haz_puffer.png';
import hazJelly from './sprites/haz_jelly.png';
import hazMine from './sprites/haz_mine.png';
import hazShark from './sprites/haz_shark.png';

import bgRockA from './env/background_rock_a.png';
import bgRockB from './env/background_rock_b.png';
import bgSeaweedA from './env/background_seaweed_a.png';
import bgSeaweedB from './env/background_seaweed_b.png';
import seaweedGreenA from './env/seaweed_green_a_outline.png';
import seaweedGreenC from './env/seaweed_green_c_outline.png';
import seaweedPinkA from './env/seaweed_pink_a_outline.png';
import seaweedPinkC from './env/seaweed_pink_c_outline.png';
import seaweedOrangeA from './env/seaweed_orange_a_outline.png';
import rockA from './env/rock_a_outline.png';
import rockB from './env/rock_b_outline.png';
import bubbleA from './env/bubble_a.png';
import bubbleB from './env/bubble_b.png';
import bubbleC from './env/bubble_c.png';

import fxCircle from './fx/circle_05.png';
import fxStar from './fx/star_04.png';
import fxStarBurst from './fx/star_08.png';
import fxLight from './fx/light_01.png';
import fxMagic from './fx/magic_04.png';
import fxSpark from './fx/spark_04.png';

export const SPRITE_URLS = {
  boat_skipper: boatSkipper,
  boat_coral_cat: boatCoralCat,
  boat_pirate_schooner: boatPirateSchooner,
  boat_neon_sub: boatNeonSub,
  boat_kraken_hunter: boatKrakenHunter,
  boat_leviathan_gold: boatLeviathanGold,
  prop_chest: propChest,
  prop_pearl: propPearl,
  fish_chromis: fishChromis,
  fish_tang: fishTang,
  fish_mackerel: fishMackerel,
  fish_parrotfish: fishParrotfish,
  fish_lionfish: fishLionfish,
  fish_manta: fishManta,
  fish_swordfish: fishSwordfish,
  fish_lantern_squid: fishLanternSquid,
  fish_nautilus: fishNautilus,
  fish_fangtooth: fishFangtooth,
  fish_angler: fishAngler,
  fish_crystal_koi: fishCrystalKoi,
  fish_void_kraken: fishVoidKraken,
  fish_leviathan: fishLeviathan,
  haz_puffer: hazPuffer,
  haz_jelly: hazJelly,
  haz_mine: hazMine,
  haz_shark: hazShark,
  env_bg_rock_a: bgRockA,
  env_bg_rock_b: bgRockB,
  env_bg_seaweed_a: bgSeaweedA,
  env_bg_seaweed_b: bgSeaweedB,
  env_seaweed_green_a: seaweedGreenA,
  env_seaweed_green_c: seaweedGreenC,
  env_seaweed_pink_a: seaweedPinkA,
  env_seaweed_pink_c: seaweedPinkC,
  env_seaweed_orange_a: seaweedOrangeA,
  env_rock_a: rockA,
  env_rock_b: rockB,
  env_bubble_a: bubbleA,
  env_bubble_b: bubbleB,
  env_bubble_c: bubbleC,
  fx_circle: fxCircle,
  fx_star: fxStar,
  fx_star_burst: fxStarBurst,
  fx_light: fxLight,
  fx_magic: fxMagic,
  fx_spark: fxSpark,
} as const;

export type SpriteKey = keyof typeof SPRITE_URLS;

export class SpriteBank {
  private images = new Map<SpriteKey, HTMLImageElement>();

  public async loadAll(): Promise<void> {
    if (typeof Image === 'undefined') return;
    await Promise.all(
      (Object.entries(SPRITE_URLS) as [SpriteKey, string][]).map(
        ([key, url]) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => {
              this.images.set(key, img);
              resolve();
            };
            img.onerror = () => resolve();
            img.src = url;
          }),
      ),
    );
  }

  public get(key: SpriteKey): HTMLImageElement | undefined {
    return this.images.get(key);
  }

  public getUrl(key: SpriteKey): string {
    return SPRITE_URLS[key];
  }
}
