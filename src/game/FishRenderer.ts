import { SpriteBank, type SpriteKey } from '../assets/SpriteBank';
import { getBiomeForDepth, type FishSpecies, type HazardSpec } from './species';
import type { BoatSkin, SkyTheme } from './economy';

export interface ActiveFish {
  uid: number;
  species: FishSpecies;
  x: number;
  y: number;
  vx: number;
  phase: number;
  caught: boolean;
  isBoss: boolean;
  offsetX: number;
  offsetY: number;
}

export interface ActiveHazard {
  uid: number;
  spec: HazardSpec;
  x: number;
  y: number;
  vx: number;
  phase: number;
  triggered: boolean;
}

export interface ActivePickup {
  uid: number;
  kind: 'coin' | 'magnet' | 'turbo';
  x: number;
  y: number;
  value: number;
  phase: number;
  collected: boolean;
}

export interface FountainFish {
  species: FishSpecies;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  delay: number;
  popped: boolean;
  value: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  spriteKey?: SpriteKey;
  additive?: boolean;
}

export interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
  scale?: number;
}

export interface RenderState {
  width: number;
  height: number;
  worldWidth: number;
  cameraY: number;
  pixelsPerMeter: number;
  timeSec: number;
  hookX: number;
  hookY: number;
  hookVx: number;
  hookTrail: { x: number; y: number }[];
  startDepthMeters: number;
  targetLineReachMeters: number;
  contractTargetDepth: number | null;
  shieldTimer: number;
  magnetTimer: number;
  phase: 'idle' | 'diving' | 'reeling' | 'surfacing';
  skin: BoatSkin;
  fishes: ActiveFish[];
  hazards: ActiveHazard[];
  pickups: ActivePickup[];
  caught: ActiveFish[];
  fountain: FountainFish[];
  particles: Particle[];
  popups: FloatingPopup[];
  shakePower: number;
  bossAlert?: { name: string; deltaMeters: number; dirX: number } | null;
}

export class FishRenderer {
  private readonly sprites: SpriteBank;

  constructor(sprites: SpriteBank) {
    this.sprites = sprites;
  }

  public render(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const { width, height, cameraY, pixelsPerMeter, timeSec, startDepthMeters } = state;
    const centerDepthMeters =
      startDepthMeters + Math.max(0, (cameraY + height * 0.45) / pixelsPerMeter);
    const biome = getBiomeForDepth(centerDepthMeters);

    ctx.save();

    if (state.shakePower > 0.1) {
      const sx = (Math.random() - 0.5) * state.shakePower;
      const sy = (Math.random() - 0.5) * state.shakePower;
      ctx.translate(sx, sy);
    }

    // 1. Ocean Gradient Backdrop
    const surfaceScreenY = -cameraY;
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
    oceanGrad.addColorStop(0, biome.topColor);
    oceanGrad.addColorStop(1, biome.bottomColor);
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Destination-Specific Sky & Horizon Landmarks
    if (surfaceScreenY > -40) {
      this.drawDestinationSky(ctx, width, Math.max(0, surfaceScreenY + 12), timeSec, state.skin.skyTheme);
    }

    // 3. Volumetric Underwater Sunbeams
    if (biome.causticAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = biome.causticAlpha;
      const beamTop = Math.max(0, surfaceScreenY);
      for (let i = 0; i < 4; i++) {
        const beamX = width * (0.14 + i * 0.24) + Math.sin(timeSec * 0.45 + i) * 26;
        const beamGrad = ctx.createLinearGradient(beamX, beamTop, beamX + 44, height);
        beamGrad.addColorStop(0, 'rgba(186, 230, 253, 0.92)');
        beamGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(beamX - 24, beamTop);
        ctx.lineTo(beamX + 34, beamTop);
        ctx.lineTo(beamX + 115, height);
        ctx.lineTo(beamX - 55, height);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Ambient Plankton / Bioluminescent Motes
    this.drawAmbientParticles(ctx, width, height, cameraY, timeSec, centerDepthMeters);

    // 5. Depth Grid Markers every 50m + Stage Contract Line (shown while actively fishing)
    if (state.phase !== 'idle') {
      this.drawDepthMarkers(
        ctx,
        width,
        height,
        cameraY,
        pixelsPerMeter,
        startDepthMeters,
        state.contractTargetDepth,
      );
    }

    // 6. World Space Entities
    const worldOffsetX = (width - state.worldWidth) * 0.5;
    ctx.save();
    ctx.translate(worldOffsetX, -cameraY);

    this.drawReefShelves(
      ctx,
      state.worldWidth,
      height,
      cameraY,
      pixelsPerMeter,
      startDepthMeters,
      timeSec,
    );

    if (surfaceScreenY > -195 && surfaceScreenY < height + 135) {
      this.drawSurfaceAndBoat(
        ctx,
        state.worldWidth,
        timeSec,
        state.skin,
        state.hookX,
        state.phase === 'idle',
      );
    }

    for (const item of state.pickups) {
      if (item.collected) continue;
      const sy = item.y - cameraY;
      if (sy < -50 || sy > height + 50) continue;
      this.drawPickup(ctx, item, timeSec);
    }

    for (const fish of state.fishes) {
      if (fish.caught) continue;
      const sy = fish.y - cameraY;
      if (sy < -90 || sy > height + 90) continue;
      this.drawFish(ctx, fish, timeSec);
    }

    for (const haz of state.hazards) {
      const sy = haz.y - cameraY;
      if (sy < -90 || sy > height + 90) continue;
      this.drawHazard(ctx, haz, timeSec);
    }

    if (state.phase === 'diving' || state.phase === 'reeling') {
      this.drawLineAndHook(ctx, state);
    }

    for (const ff of state.fountain) {
      if (ff.delay > 0 || ff.popped) continue;
      this.drawFountainFish(ctx, ff);
    }

    for (const p of state.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.additive) ctx.globalCompositeOperation = 'lighter';
      const spr = p.spriteKey ? this.sprites.get(p.spriteKey) : undefined;
      if (spr) {
        ctx.drawImage(spr, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pop of state.popups) {
      const alpha = Math.max(0, Math.min(1, pop.life / (pop.maxLife * 0.4)));
      const sc = pop.scale ?? 1;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pop.x, pop.y);
      ctx.scale(sc, sc);
      ctx.font = '900 16px system-ui, -apple-system, sans-serif';
      ctx.strokeStyle = 'rgba(3, 8, 22, 0.9)';
      ctx.lineWidth = 4.5;
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();

    if (state.bossAlert) {
      this.drawBossCallout(ctx, width, height, state.bossAlert, timeSec);
    }
    if (state.phase === 'diving' || state.phase === 'reeling') {
      this.drawDepthGauge(ctx, width, height, state.hookY / pixelsPerMeter, state.targetLineReachMeters);
    }

    ctx.restore();
  }

  private drawDestinationSky(
    ctx: CanvasRenderingContext2D,
    width: number,
    skyBottom: number,
    timeSec: number,
    theme: SkyTheme,
  ): void {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(160, skyBottom));
    if (theme === 'lagoon') {
      skyGrad.addColorStop(0, '#073b4c');
      skyGrad.addColorStop(0.55, '#0ea5e9');
      skyGrad.addColorStop(1, '#fcd34d');
    } else if (theme === 'storm') {
      skyGrad.addColorStop(0, '#1e1b4b');
      skyGrad.addColorStop(0.58, '#4c1d95');
      skyGrad.addColorStop(1, '#f97316');
    } else if (theme === 'aurora') {
      skyGrad.addColorStop(0, '#020617');
      skyGrad.addColorStop(0.55, '#0f172a');
      skyGrad.addColorStop(1, '#0d9488');
    } else if (theme === 'volcano') {
      skyGrad.addColorStop(0, '#18050d');
      skyGrad.addColorStop(0.55, '#7f1d1d');
      skyGrad.addColorStop(1, '#f97316');
    } else if (theme === 'eclipse') {
      skyGrad.addColorStop(0, '#030712');
      skyGrad.addColorStop(0.6, '#312e81');
      skyGrad.addColorStop(1, '#fbbf24');
    } else {
      skyGrad.addColorStop(0, '#071d3d');
      skyGrad.addColorStop(0.52, '#1d6296');
      skyGrad.addColorStop(0.84, '#f97316');
      skyGrad.addColorStop(1, '#fdba74');
    }

    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, skyBottom);

    // Stars for dark night themes
    if (theme === 'aurora' || theme === 'eclipse' || theme === 'volcano') {
      ctx.save();
      for (let i = 0; i < 26; i++) {
        const sx = ((i * 73.1) % 100) * 0.01 * width;
        const sy = ((i * 41.7) % 100) * 0.007 * skyBottom;
        ctx.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(timeSec * 2 + i));
        ctx.fillStyle = theme === 'volcano' ? '#fdba74' : '#e0f2fe';
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.restore();
    }

    // Celestial Glow (Sun / Eclipse / Aurora)
    const cx = width * 0.5;
    const cy = skyBottom - 48;
    if (theme === 'eclipse') {
      const corona = ctx.createRadialGradient(cx, cy, 18, cx, cy, 130);
      corona.addColorStop(0, 'rgba(253, 224, 71, 0.95)');
      corona.addColorStop(0.35, 'rgba(251, 191, 36, 0.35)');
      corona.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = corona;
      ctx.fillRect(0, 0, width, skyBottom + 10);
      ctx.fillStyle = '#030712';
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fill();
    } else if (theme === 'aurora') {
      ctx.save();
      ctx.globalAlpha = 0.32;
      for (let a = 0; a < 3; a++) {
        const grad = ctx.createLinearGradient(0, 20, width, skyBottom - 20);
        grad.addColorStop(0, '#2dd4bf');
        grad.addColorStop(0.5, '#38bdf8');
        grad.addColorStop(1, '#a855f7');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 22;
        ctx.beginPath();
        for (let x = 0; x <= width; x += 36) {
          const y = 60 + a * 34 + Math.sin(x * 0.012 + timeSec * 0.9 + a) * 18;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    } else {
      const sunGlow = ctx.createRadialGradient(cx, cy, 10, cx, cy, 175);
      sunGlow.addColorStop(0, theme === 'volcano' ? 'rgba(251, 146, 60, 0.8)' : 'rgba(254, 249, 195, 0.85)');
      sunGlow.addColorStop(0.38, 'rgba(251, 146, 60, 0.34)');
      sunGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, width, skyBottom + 16);
    }

    // Horizon Silhouettes
    ctx.save();
    ctx.fillStyle =
      theme === 'volcano'
        ? 'rgba(24, 5, 13, 0.65)'
        : theme === 'storm'
          ? 'rgba(15, 23, 42, 0.55)'
          : 'rgba(7, 29, 61, 0.42)';
    const hBase = skyBottom - 10;
    if (theme === 'lagoon') {
      ctx.beginPath();
      ctx.moveTo(width * 0.08, hBase);
      ctx.quadraticCurveTo(width * 0.18, hBase - 42, width * 0.28, hBase);
      ctx.moveTo(width * 0.74, hBase);
      ctx.quadraticCurveTo(width * 0.84, hBase - 32, width * 0.94, hBase);
      ctx.fill();
    } else if (theme === 'volcano') {
      ctx.beginPath();
      ctx.moveTo(width * 0.04, hBase);
      ctx.lineTo(width * 0.14, hBase - 58);
      ctx.lineTo(width * 0.175, hBase - 52);
      ctx.lineTo(width * 0.21, hBase - 60);
      ctx.lineTo(width * 0.32, hBase);
      ctx.moveTo(width * 0.69, hBase);
      ctx.lineTo(width * 0.78, hBase - 46);
      ctx.lineTo(width * 0.815, hBase - 41);
      ctx.lineTo(width * 0.845, hBase - 48);
      ctx.lineTo(width * 0.94, hBase);
      ctx.fill();

      // Glowing lava calderas & embers
      ctx.fillStyle = `rgba(251, 146, 60, ${0.42 + 0.18 * Math.sin(timeSec * 3.2)})`;
      ctx.beginPath();
      ctx.ellipse(width * 0.175, hBase - 55, 11, 5, 0, 0, Math.PI * 2);
      ctx.ellipse(width * 0.815, hBase - 44, 9, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (theme === 'storm') {
      // Distant sea stacks & rocky strait silhouettes
      ctx.beginPath();
      ctx.moveTo(width * 0.06, hBase);
      ctx.quadraticCurveTo(width * 0.13, hBase - 44, width * 0.22, hBase);
      ctx.moveTo(width * 0.78, hBase);
      ctx.quadraticCurveTo(width * 0.86, hBase - 36, width * 0.95, hBase);
      ctx.fill();
    }
    ctx.restore();

    // Distant soaring seabirds / silhouettes on sunlit / lagoon / storm skies
    if (theme === 'sunset' || theme === 'lagoon' || theme === 'storm') {
      ctx.save();
      ctx.strokeStyle =
        theme === 'storm' ? 'rgba(248, 250, 252, 0.35)' : 'rgba(7, 29, 61, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      for (let b = 0; b < 3; b++) {
        const bx = ((b * width * 0.28 + timeSec * (16 + b * 4)) % (width + 80)) - 40;
        const by = Math.max(42, skyBottom - 92 - b * 14 + Math.sin(timeSec * 3.1 + b) * 4);
        const wing = 4 + Math.sin(timeSec * 6.2 + b * 1.4) * 2.5;
        ctx.beginPath();
        ctx.moveTo(bx - 7, by + wing * 0.4);
        ctx.quadraticCurveTo(bx - 3, by - wing, bx, by);
        ctx.quadraticCurveTo(bx + 3, by - wing, bx + 7, by + wing * 0.4);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Soft clouds
    ctx.fillStyle = theme === 'volcano' ? 'rgba(251, 146, 60, 0.12)' : 'rgba(255, 237, 213, 0.14)';
    for (let c = 0; c < 4; c++) {
      const clx = ((c * width * 0.31 + timeSec * (6 + c * 2)) % (width + 180)) - 90;
      const cly = Math.max(26, skyBottom - 70 - (c % 2) * 28);
      ctx.beginPath();
      ctx.ellipse(clx, cly, 62, 14, 0, 0, Math.PI * 2);
      ctx.ellipse(clx + 28, cly - 6, 36, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawAmbientParticles(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    cameraY: number,
    timeSec: number,
    depthMeters: number,
  ): void {
    const isAbyss = depthMeters > 190;
    const bubbleA = this.sprites.get('env_bubble_a');
    const bubbleB = this.sprites.get('env_bubble_b');

    ctx.save();
    for (let i = 0; i < 24; i++) {
      const seed = i * 97.13;
      const x = ((seed * 31.7 + Math.sin(timeSec * 0.45 + i) * 26) % width + width) % width;
      const worldY = (seed * 89.3 - timeSec * (isAbyss ? 12 : 24)) % (height + 140);
      const y = ((worldY - cameraY * 0.55) % height + height) % height;

      if (i % 3 === 0 && (bubbleA || bubbleB)) {
        const bImg = i % 2 === 0 ? bubbleA : bubbleB;
        if (bImg) {
          ctx.globalAlpha = isAbyss ? 0.32 : 0.42;
          const sz = 10 + (i % 3) * 4;
          ctx.drawImage(bImg, x - sz * 0.5, y - sz * 0.5, sz, sz);
          continue;
        }
      }

      ctx.globalAlpha = isAbyss ? 0.42 : 0.25;
      ctx.fillStyle = isAbyss ? '#5eead4' : '#e0f2fe';
      ctx.beginPath();
      ctx.arc(x, y, 1.3 + (i % 3) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawReefShelves(
    ctx: CanvasRenderingContext2D,
    worldWidth: number,
    viewHeight: number,
    cameraY: number,
    pixelsPerMeter: number,
    startDepthMeters: number,
    timeSec: number,
  ): void {
    const rockA = this.sprites.get('env_rock_a');
    const rockB = this.sprites.get('env_rock_b');
    const weeds: SpriteKey[] = [
      'env_seaweed_green_a',
      'env_seaweed_pink_a',
      'env_seaweed_green_c',
      'env_seaweed_orange_a',
      'env_seaweed_pink_c',
    ];

    const startBand = Math.max(1, Math.floor(cameraY / pixelsPerMeter / 42));
    const endBand = Math.ceil((cameraY + viewHeight) / pixelsPerMeter / 42) + 1;

    ctx.save();
    for (let b = startBand; b <= endBand; b++) {
      const y = b * 42 * pixelsPerMeter;
      const isLeft = b % 2 === 0;
      const ledgeX = isLeft ? -16 : worldWidth - 52;
      const absDepth = startDepthMeters + b * 42;

      ctx.fillStyle = absDepth > 220 ? 'rgba(15, 23, 42, 0.58)' : 'rgba(6, 36, 74, 0.48)';
      ctx.beginPath();
      traceRoundedRect(ctx, ledgeX, y, 68, 22, 10);
      ctx.fill();

      const weedKey = weeds[b % weeds.length];
      const weedImg = this.sprites.get(weedKey);
      if (weedImg) {
        const sway = Math.sin(timeSec * 2 + b) * 0.08;
        ctx.save();
        ctx.translate(isLeft ? 16 : worldWidth - 18, y + 4);
        ctx.rotate(sway);
        ctx.globalAlpha = 0.82;
        ctx.drawImage(weedImg, -20, -48, 40, 52);
        ctx.restore();
      }

      const rockImg = isLeft ? rockA : rockB;
      if (rockImg) {
        ctx.globalAlpha = 0.85;
        ctx.drawImage(rockImg, isLeft ? 24 : worldWidth - 58, y - 22, 36, 28);
      }
    }
    ctx.restore();
  }

  private drawDepthMarkers(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    cameraY: number,
    pixelsPerMeter: number,
    startDepthMeters: number,
    contractTargetDepth: number | null,
  ): void {
    const startRel = Math.max(25, Math.floor(cameraY / pixelsPerMeter / 50) * 50);
    const endRel = Math.ceil((cameraY + height) / pixelsPerMeter / 50) * 50;

    ctx.save();
    ctx.font = '800 11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    for (let relM = startRel; relM <= endRel; relM += 50) {
      const y = relM * pixelsPerMeter - cameraY;
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.16)';
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.58)';
      ctx.fillText(`${startDepthMeters + relM}m`, 12, y - 10);
    }

    if (contractTargetDepth !== null && contractTargetDepth > startDepthMeters) {
      const relTarget = contractTargetDepth - startDepthMeters;
      const cy = relTarget * pixelsPerMeter - cameraY;
      if (cy >= -20 && cy <= height + 20) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(width, cy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#fde047';
        ctx.fillText(`STAGE GOAL: ${contractTargetDepth}m`, 12, cy - 11);
      }
    }
    ctx.restore();
  }

  private drawDepthGauge(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    currentRelMeters: number,
    targetRelMeters: number,
  ): void {
    const barH = Math.min(200, height * 0.42);
    const x = width - 16;
    const top = (height - barH) * 0.5;
    const ratio = Math.max(0, Math.min(1, currentRelMeters / Math.max(1, targetRelMeters)));

    ctx.save();
    ctx.fillStyle = 'rgba(7, 23, 52, 0.65)';
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    traceRoundedRect(ctx, x - 4, top, 8, barH, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    traceRoundedRect(ctx, x - 2.5, top + 2, 5, Math.max(4, (barH - 4) * ratio), 3);
    ctx.fill();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(x, top + 2 + (barH - 4) * ratio, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawSurfaceAndBoat(
    ctx: CanvasRenderingContext2D,
    worldWidth: number,
    timeSec: number,
    skin: BoatSkin,
    hookX: number,
    isIdle: boolean,
  ): void {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.beginPath();
    ctx.moveTo(-450, 140);
    for (let x = -450; x <= worldWidth + 450; x += 28) {
      const y = Math.sin(x * 0.02 + timeSec * 2.1) * 5 - 3;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(worldWidth + 450, 140);
    ctx.closePath();
    ctx.fill();

    const boatX = worldWidth * 0.5 + (hookX - worldWidth * 0.5) * 0.18;
    const bobY = Math.sin(timeSec * 2.3) * 4 - 24;
    const tilt = Math.cos(timeSec * 2.0) * 0.04;
    const boatImg = this.sprites.get(skin.spriteKey);

    ctx.save();
    ctx.translate(boatX, bobY);
    ctx.rotate(tilt);
    if (boatImg) {
      const w = skin.id === 'pirate_schooner' ? 152 : 138;
      const h = (boatImg.height / boatImg.width) * w;
      ctx.drawImage(boatImg, -w * 0.5, -h * 0.58, w, h);
    }
    ctx.restore();

    // Hanging live lure on opening dock so the boat feels alive before casting
    if (isIdle) {
      const rodTipX = boatX + 48;
      const rodTipY = bobY - 22;
      const lureX = rodTipX + Math.sin(timeSec * 1.9) * 6;
      const lureY = 38 + Math.sin(timeSec * 2.6) * 5;
      ctx.save();
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rodTipX, rodTipY);
      ctx.quadraticCurveTo(rodTipX + 4, (rodTipY + lureY) * 0.5, lureX, lureY - 4);
      ctx.stroke();

      ctx.fillStyle = skin.lureGlow;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(lureX, lureY, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lureX, lureY + 2);
      ctx.lineTo(lureX, lureY + 11);
      ctx.arc(lureX - 4, lureY + 11, 4, 0, Math.PI, false);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(14, 139, 196, 0.34)';
    ctx.beginPath();
    ctx.moveTo(-450, 90);
    for (let x = -450; x <= worldWidth + 450; x += 24) {
      const y = Math.cos(x * 0.024 - timeSec * 2.8) * 4 + 3;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(worldWidth + 450, 90);
    ctx.closePath();
    ctx.fill();

    // Subtle gleaming foam highlight along front wave crest
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = -450; x <= worldWidth + 450; x += 28) {
      const y = Math.cos(x * 0.024 - timeSec * 2.8) * 4 + 3;
      if (x === -450) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  private drawLineAndHook(ctx: CanvasRenderingContext2D, state: RenderState): void {
    // Silky glowing lure wake trail behind hook
    if (state.hookTrail.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < state.hookTrail.length; i++) {
        const p0 = state.hookTrail[i - 1];
        const p1 = state.hookTrail[i];
        const t = i / state.hookTrail.length;
        ctx.strokeStyle = state.magnetTimer > 0 ? '#fde047' : state.skin.lureGlow;
        ctx.globalAlpha = t * 0.38;
        ctx.lineWidth = Math.max(1.2, t * 7);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    const boatX = state.worldWidth * 0.5 + (state.hookX - state.worldWidth * 0.5) * 0.18;
    const bobY = Math.sin(state.timeSec * 2.3) * 4 - 24;
    const rodTipX = boatX + 48;
    const rodTipY = bobY - 24;

    const midX = (rodTipX + state.hookX) * 0.5 - state.hookVx * 0.045;
    const midY = (rodTipY + state.hookY) * 0.5;

    ctx.strokeStyle = 'rgba(241, 245, 249, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rodTipX, rodTipY);
    ctx.quadraticCurveTo(midX, midY, state.hookX, state.hookY - 8);
    ctx.stroke();

    for (let i = 0; i < state.caught.length; i++) {
      const fish = state.caught[i];
      const sway = Math.sin(state.timeSec * 8 + i * 1.1) * 3.5;
      const spr = this.sprites.get(fish.species.spriteKey);
      ctx.save();
      ctx.translate(state.hookX + fish.offsetX + sway, state.hookY + 14 + fish.offsetY);
      ctx.rotate(Math.PI * 0.5 + sway * 0.03);
      if (spr) {
        const w = fish.species.displaySize * 0.72;
        const h = (spr.height / spr.width) * w;
        ctx.drawImage(spr, -w * 0.5, -h * 0.5, w, h);
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(state.hookX, state.hookY);
    const bankAngle = Math.max(-0.34, Math.min(0.34, -state.hookVx * 0.00075));
    ctx.rotate(bankAngle);

    if (state.magnetTimer > 0) {
      const circleImg = this.sprites.get('fx_circle');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.rotate(state.timeSec * 3.5);
      const pulse = 56 + Math.sin(state.timeSec * 10) * 6;
      if (circleImg) {
        ctx.globalAlpha = 0.65;
        ctx.drawImage(circleImg, -pulse, -pulse, pulse * 2, pulse * 2);
      } else {
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (state.shieldTimer > 0) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 4, 26 + Math.sin(state.timeSec * 12) * 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const lightImg = this.sprites.get('fx_light');
    if (lightImg) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55;
      ctx.drawImage(lightImg, -22, -26, 44, 44);
      ctx.restore();
    }

    ctx.fillStyle = state.skin.lureGlow;
    ctx.beginPath();
    ctx.arc(0, -6, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(0, 11);
    ctx.arc(-5, 11, 5, 0, Math.PI, false);
    ctx.lineTo(-10, 6);
    ctx.stroke();

    ctx.restore();
  }

  private drawPickup(ctx: CanvasRenderingContext2D, item: ActivePickup, timeSec: number): void {
    const bob = Math.sin(timeSec * 4 + item.phase) * 4;
    ctx.save();
    ctx.translate(item.x, item.y + bob);

    if (item.kind === 'turbo') {
      ctx.strokeStyle = '#38bdf8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-6, -2);
      ctx.lineTo(0, 4);
      ctx.lineTo(6, -2);
      ctx.stroke();
    } else if (item.kind === 'magnet') {
      const magic = this.sprites.get('fx_magic');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.rotate(timeSec * 2.2);
      if (magic) {
        ctx.drawImage(magic, -24, -24, 48, 48);
      }
      ctx.restore();

      ctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -1, 7, Math.PI, 0, false);
      ctx.lineTo(7, 7);
      ctx.moveTo(-7, -1);
      ctx.lineTo(-7, 7);
      ctx.stroke();
    } else {
      const spinScale = 0.45 + 0.55 * Math.abs(Math.cos(timeSec * 4 + item.phase));
      ctx.scale(spinScale, 1);
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(-2, -3, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFish(ctx: CanvasRenderingContext2D, fish: ActiveFish, timeSec: number): void {
    const spr = this.sprites.get(fish.species.spriteKey);
    const bob = Math.sin(timeSec * 3.4 + fish.phase) * 4;
    const tilt = Math.sin(timeSec * 4.5 + fish.phase) * 0.06;
    const squash = 1 + Math.sin(timeSec * 8 + fish.phase) * 0.035;
    const dir = fish.vx >= 0 ? 1 : -1;
    const sizeScale = fish.isBoss ? 1.38 : 1;

    ctx.save();
    ctx.translate(fish.x, fish.y + bob);

    if (fish.isBoss || fish.species.rarity === 'epic' || fish.species.rarity === 'abyssal') {
      const magic = this.sprites.get('fx_magic');
      if (magic) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = fish.isBoss ? 0.78 : 0.42;
        ctx.rotate(timeSec * (fish.isBoss ? 2.1 : 1.1));
        const glowSz = fish.species.displaySize * sizeScale * 0.75;
        ctx.drawImage(magic, -glowSz, -glowSz, glowSz * 2, glowSz * 2);
        ctx.restore();
      }
    }

    ctx.scale(dir * squash, 1);
    ctx.rotate(tilt);

    if (spr) {
      const w = fish.species.displaySize * sizeScale;
      const h = (spr.height / spr.width) * w;
      ctx.drawImage(spr, -w * 0.5, -h * 0.5, w, h);
    }

    ctx.restore();

    if (fish.isBoss) {
      ctx.save();
      ctx.font = '900 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = 'rgba(3, 8, 22, 0.9)';
      ctx.lineWidth = 3;
      const label = `BOUNTY • ${fish.species.name.toUpperCase()}`;
      ctx.strokeText(label, fish.x, fish.y - fish.species.displaySize * 0.68);
      ctx.fillText(label, fish.x, fish.y - fish.species.displaySize * 0.68);
      ctx.restore();
    }
  }

  private drawHazard(ctx: CanvasRenderingContext2D, haz: ActiveHazard, timeSec: number): void {
    const spr = this.sprites.get(haz.spec.spriteKey);
    const bob = Math.sin(timeSec * 3.6 + haz.phase) * 4;
    const dir = haz.vx >= 0 ? 1 : -1;

    ctx.save();
    ctx.translate(haz.x, haz.y + bob);

    if (haz.spec.snapsLine) {
      const pulse = 0.28 + 0.2 * Math.sin(timeSec * 7 + haz.phase);
      ctx.fillStyle = haz.spec.glowColor;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(0, 0, haz.spec.displaySize * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (haz.spec.kind === 'mine') {
      ctx.rotate(Math.sin(timeSec * 1.4 + haz.phase) * 0.22);
    } else if (haz.spec.kind === 'shark' || haz.spec.kind === 'puffer') {
      ctx.scale(dir, 1);
    }

    if (spr) {
      const w = haz.spec.displaySize;
      const h = (spr.height / spr.width) * w;
      ctx.drawImage(spr, -w * 0.5, -h * 0.5, w, h);
    }
    ctx.restore();
  }

  private drawFountainFish(ctx: CanvasRenderingContext2D, ff: FountainFish): void {
    const spr = this.sprites.get(ff.species.spriteKey);
    ctx.save();
    ctx.translate(ff.x, ff.y);
    ctx.rotate(ff.rot);
    if (spr) {
      const w = ff.species.displaySize * 0.85;
      const h = (spr.height / spr.width) * w;
      ctx.drawImage(spr, -w * 0.5, -h * 0.5, w, h);
    }
    ctx.restore();
  }

  private drawBossCallout(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    alert: { name: string; deltaMeters: number; dirX: number },
    timeSec: number,
  ): void {
    const pulse = 0.82 + 0.18 * Math.sin(timeSec * 8);
    const arrow = alert.deltaMeters >= 0 ? '↓' : '↑';
    const dist = Math.abs(Math.round(alert.deltaMeters));
    const x = Math.max(85, Math.min(width - 85, width * 0.5 + alert.dirX * (width * 0.32)));
    const y = alert.deltaMeters >= 0 ? height - 118 : 96;

    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    traceRoundedRect(ctx, x - 78, y - 15, 156, 30, 15);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.fillText(`${arrow} BOUNTY ${dist}m ${arrow}`, x, y);
    ctx.restore();
  }
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width * 0.5, height * 0.5));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}
