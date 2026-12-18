import type { SpriteBank } from '../assets/SpriteBank';
import {
  FISH_SPECIES,
  HAZARDS,
  type FishSpecies,
  type HazardSpec,
} from './species';
import {
  getAquariumCrewBonus,
  getDepthScaleMultiplier,
  getDiveSpeedMps,
  getHookCapacity,
  getLineReachMeters,
  getSkinById,
  getValueMultiplier,
  STAGE_CONTRACTS,
  type SavePayload,
} from './economy';
import {
  FishRenderer,
  type ActiveFish,
  type ActiveHazard,
  type ActivePickup,
  type FloatingPopup,
  type FountainFish,
  type Particle,
} from './FishRenderer';
import type { SoundEngine } from '../audio/SoundEngine';

export type GamePhase = 'idle' | 'diving' | 'reeling' | 'surfacing';

export interface HaulSummary {
  maxDepthMeters: number;
  caughtFish: FishSpecies[];
  diveBonusCoins: number;
  crewBonusCoins: number;
  comboBonusCoins: number;
  totalValue: number;
  newlyDiscovered: FishSpecies[];
  castRating: string;
}

export interface EngineEvents {
  onPhaseChange: (phase: GamePhase) => void;
  onHudUpdate: (depthMeters: number, caughtCount: number, capacity: number) => void;
  onCastPowerUpdate: (power01: number) => void;
  onBanner: (text: string | null) => void;
  onRescueOffer: (depthMeters: number, bestFishName: string) => void;
  onHaulComplete: (summary: HaulSummary) => void;
  onFrameObserved?: (frameMs: number) => void;
}

const PIXELS_PER_METER = 18;

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly renderer: FishRenderer;
  private readonly sound: SoundEngine;
  private readonly events: EngineEvents;

  private save: SavePayload;
  private phase: GamePhase = 'idle';
  private hostPaused = false;
  private modalPaused = false;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private timeSec = 0;

  private viewportWidth = 800;
  private viewportHeight = 600;
  private worldWidth = 480;
  private cameraY = -220;

  private hookX = 240;
  private hookY = 18;
  private hookVx = 0;
  private hookTrail: { x: number; y: number }[] = [];
  private diveBoostButtonHeld = false;
  private desktopPointerBoostHeld = false;
  private pointerTargetX: number | null = null;
  private keysHeld = new Set<string>();

  private castPower = 0.5;
  private lastCastRating = 'GOOD CAST';
  private armedMagnet = false;

  private runMaxDepth = 0;
  private startDepthMeters = 0;
  private targetLineReachMeters = 45;
  private hookCapacity = 4;
  private diveSpeedPx = 468;
  private shieldTimer = 0;
  private magnetTimer = 0;
  private turboTimer = 0;
  private stunTimer = 0;
  private usedRescueThisCast = false;
  private shakePower = 0;

  private comboCount = 0;
  private comboWindowTimer = 0;
  private diveBonusCoins = 0;
  private comboBonusCoins = 0;

  private nextUid = 1;
  private fishes: ActiveFish[] = [];
  private hazards: ActiveHazard[] = [];
  private pickups: ActivePickup[] = [];
  private caught: ActiveFish[] = [];
  private fountain: FountainFish[] = [];
  private particles: Particle[] = [];
  private popups: FloatingPopup[] = [];
  private fountainTimer = 0;
  private pendingSummary: HaulSummary | null = null;

  private firstFrameNotified = false;
  private onFirstFrame?: () => void;
  private readonly inputAbort = new AbortController();

  constructor(
    canvas: HTMLCanvasElement,
    sprites: SpriteBank,
    initialSave: SavePayload,
    sound: SoundEngine,
    events: EngineEvents,
    onFirstFrame?: () => void,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = context;
    this.renderer = new FishRenderer(sprites);
    this.save = initialSave;
    this.sound = sound;
    this.events = events;
    this.onFirstFrame = onFirstFrame;

    this.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
    this.hookX = this.worldWidth * 0.5;
    this.seedShowcaseFish();
    this.bindInputs();
  }

  public updateSave(save: SavePayload): void {
    const prevSkin = this.save.equippedSkin;
    this.save = save;
    this.startDepthMeters = getSkinById(save.equippedSkin).startDepthMeters;
    if (this.phase === 'idle' && prevSkin !== save.equippedSkin) {
      this.fountain = [];
      this.popups = [];
      this.seedShowcaseFish();
      this.events.onHudUpdate(
        this.startDepthMeters,
        0,
        getHookCapacity(this.save.upgrades.capacity, this.save.equippedSkin),
      );
    }
  }

  public armMagnetBoost(): void {
    this.armedMagnet = true;
  }

  public isMagnetArmed(): boolean {
    return this.armedMagnet;
  }

  public setDiveBoostHeld(held: boolean): void {
    this.diveBoostButtonHeld = held;
  }

  private getIdleCameraY(): number {
    return -Math.min(315, Math.max(225, this.viewportHeight * 0.35));
  }

  public setHostPaused(paused: boolean): void {
    this.hostPaused = paused;
    this.sound.setPaused(this.isSimulationPaused());
    if (!this.isSimulationPaused()) {
      this.lastFrameMs = performance.now();
    }
  }

  public setModalPaused(paused: boolean): void {
    this.modalPaused = paused;
    this.sound.setPaused(this.hostPaused);
    if (!this.isSimulationPaused()) {
      this.lastFrameMs = performance.now();
    }
  }

  private isSimulationPaused(): boolean {
    return this.hostPaused || this.modalPaused;
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const rawMs = now - this.lastFrameMs;
      const rawDt = rawMs / 1000;
      this.lastFrameMs = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      if (!this.isSimulationPaused()) {
        if (
          this.phase !== 'idle' &&
          (typeof document === 'undefined' || !document.hidden) &&
          rawMs > 0 &&
          rawMs < 5000
        ) {
          this.events.onFrameObserved?.(rawMs);
        }
        this.update(dt);
      }
      this.draw();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.inputAbort.abort();
  }

  public resize(cssWidth: number, cssHeight: number): void {
    const safeW = Math.max(240, cssWidth);
    const safeH = Math.max(240, cssHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(safeW * dpr);
    this.canvas.height = Math.round(safeH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const prevWorldWidth = this.worldWidth;
    this.viewportWidth = safeW;
    this.viewportHeight = safeH;
    this.worldWidth = Math.min(920, Math.max(340, safeW * 0.94));

    if (prevWorldWidth > 0) {
      const ratio = this.hookX / prevWorldWidth;
      this.hookX = Math.max(24, Math.min(this.worldWidth - 24, ratio * this.worldWidth));
    }
  }

  public startCast(): void {
    if (this.phase !== 'idle' || this.isSimulationPaused()) return;

    const skin = getSkinById(this.save.equippedSkin);
    const baseLineReach = getLineReachMeters(this.save.upgrades.depth);
    const distFromCenter = Math.abs(this.castPower - 0.5);
    let depthBoost = 1;
    let speedBoost = 1;
    let isPerfect = false;

    if (distFromCenter <= 0.14) {
      depthBoost = 1.25;
      speedBoost = 1.25;
      isPerfect = true;
      this.lastCastRating = 'PERFECT CAST! (+25% Line)';
    } else if (distFromCenter <= 0.28) {
      depthBoost = 1.12;
      speedBoost = 1.1;
      this.lastCastRating = 'GREAT CAST! (+12% Line)';
    } else {
      this.lastCastRating = 'GOOD CAST';
    }

    this.sound.playCast(isPerfect);

    this.startDepthMeters = skin.startDepthMeters;
    this.targetLineReachMeters = Math.round(baseLineReach * depthBoost);
    this.hookCapacity = getHookCapacity(this.save.upgrades.capacity, this.save.equippedSkin);
    this.diveSpeedPx =
      getDiveSpeedMps(this.save.upgrades.speed) * speedBoost * PIXELS_PER_METER;
    this.runMaxDepth = this.startDepthMeters;
    this.shieldTimer = 0;
    this.magnetTimer = this.armedMagnet ? 9.5 : 0;
    this.turboTimer = 0;
    this.stunTimer = 0;
    this.armedMagnet = false;
    this.usedRescueThisCast = false;
    this.shakePower = isPerfect ? 7 : 0;
    this.comboCount = 0;
    this.comboWindowTimer = 0;
    this.diveBonusCoins = 0;
    this.comboBonusCoins = 0;
    this.fountain = [];
    this.pendingSummary = null;

    this.hookX = this.worldWidth * 0.5;
    this.hookY = 16;
    this.hookVx = 0;
    this.hookTrail = [];
    this.diveBoostButtonHeld = false;
    this.desktopPointerBoostHeld = false;
    this.caught = [];
    this.particles = [];
    this.popups = [];

    this.populateOceanColumn(this.startDepthMeters, this.targetLineReachMeters);
    this.setPhase('diving');
    this.spawnBurst(this.hookX, 18, isPerfect ? '#fde047' : '#bae6fd', isPerfect ? 14 : 8, 'fx_star');
    if (isPerfect) {
      this.spawnPopup(this.hookX, 34, 'PERFECT! +25% LINE', '#fde047', 1.15);
    }
    this.events.onBanner(
      this.magnetTimer > 0
        ? `Magnet Active in ${skin.destinationName}!`
        : `${skin.destinationName} • Hit Turbo Rings & Gold!`,
    );
    this.events.onHudUpdate(this.startDepthMeters, 0, this.hookCapacity);
  }

  public grantRescueShield(): void {
    this.usedRescueThisCast = true;
    this.shieldTimer = 3.5;
    this.sound.playShieldActivate();
    this.spawnBurst(this.hookX, this.hookY, '#38bdf8', 12, 'fx_star');
    this.spawnPopup(this.hookX, this.hookY - 18, 'SHIELDED! CATCH SAVED', '#38bdf8', 1.15);
    this.events.onBanner('Shield active! Reel safely to the surface!');
  }

  /** Called if player skips Shark Ambush rescue during reel-up: drops 1 lowest-value fish and keeps reeling */
  public dropOneFishAndResume(): void {
    this.usedRescueThisCast = true;
    if (this.caught.length > 0) {
      let minIdx = 0;
      for (let i = 1; i < this.caught.length; i++) {
        if (this.caught[i].species.baseValue < this.caught[minIdx].species.baseValue) {
          minIdx = i;
        }
      }
      const [dropped] = this.caught.splice(minIdx, 1);
      this.spawnPopup(this.hookX, this.hookY - 14, `Lost ${dropped.species.name}!`, '#f87171');
    }
    this.shieldTimer = 1.5; // Brief grace immunity so they aren't double-hit
    this.events.onBanner('Escaped! Keep reeling to the boat!');
  }

  public resetToIdle(): void {
    this.setPhase('idle');
    this.hookY = 16;
    this.hookTrail = [];
    this.diveBoostButtonHeld = false;
    this.desktopPointerBoostHeld = false;
    this.cameraY = this.getIdleCameraY();
    this.caught = [];
    this.fountain = [];
    this.pendingSummary = null;
    this.startDepthMeters = getSkinById(this.save.equippedSkin).startDepthMeters;
    this.sound.setUnderwaterDepthRatio(0);
    this.events.onBanner(null);
    this.events.onHudUpdate(
      this.startDepthMeters,
      0,
      getHookCapacity(this.save.upgrades.capacity, this.save.equippedSkin),
    );
    this.seedShowcaseFish();
  }

  private setPhase(next: GamePhase): void {
    this.phase = next;
    this.events.onPhaseChange(next);
  }

  private bindInputs(): void {
    const mapClientXToWorld = (clientX: number): number => {
      const rect = this.canvas.getBoundingClientRect();
      const localX = clientX - rect.left;
      const worldOffset = (this.viewportWidth - this.worldWidth) * 0.5;
      return Math.max(20, Math.min(this.worldWidth - 20, localX - worldOffset));
    };

    const sig = this.inputAbort.signal;

    window.addEventListener('pointerdown', (e) => {
      if (e.target !== this.canvas) return;
      this.sound.unlock();
      if (this.phase === 'diving' || this.phase === 'reeling') {
        this.pointerTargetX = mapClientXToWorld(e.clientX);
        if (this.phase === 'diving' && e.pointerType === 'mouse' && e.button === 0) {
          this.desktopPointerBoostHeld = true;
        }
      } else if (this.phase === 'surfacing') {
        this.fountainTimer = Math.max(this.fountainTimer, 99);
      }
    }, { signal: sig });

    window.addEventListener('pointermove', (e) => {
      if (this.phase !== 'diving' && this.phase !== 'reeling') return;
      if (e.pointerType === 'mouse' || e.buttons > 0) {
        this.pointerTargetX = mapClientXToWorld(e.clientX);
      }
    }, { signal: sig });

    window.addEventListener('pointerup', (e) => {
      this.desktopPointerBoostHeld = false;
      if (e.pointerType !== 'mouse') {
        this.pointerTargetX = null;
      }
    }, { signal: sig });

    window.addEventListener('pointercancel', () => {
      this.desktopPointerBoostHeld = false;
      this.pointerTargetX = null;
    }, { signal: sig });

    window.addEventListener('keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', ' '].includes(e.key)) {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag !== 'input' && tag !== 'button') {
          e.preventDefault();
        }
      }
      this.keysHeld.add(e.key.toLowerCase());
      if (
        (e.key === ' ' || e.key === 'Enter') &&
        this.phase === 'idle' &&
        !this.isSimulationPaused()
      ) {
        const openDialog = document.querySelector('dialog[open]');
        if (!openDialog) {
          this.startCast();
        }
      }
    }, { signal: sig });

    window.addEventListener('keyup', (e) => {
      this.keysHeld.delete(e.key.toLowerCase());
    }, { signal: sig });
  }

  private seedShowcaseFish(): void {
    this.fishes = [];
    this.hazards = [];
    this.pickups = [];
    const baseDepth = getSkinById(this.save.equippedSkin).startDepthMeters;
    for (let i = 0; i < 12; i++) {
      const sp = this.pickFishForDepth(baseDepth + 12 + i * 5);
      this.fishes.push({
        uid: this.nextUid++,
        species: sp,
        x: Math.random() * this.worldWidth,
        y: (6 + i * 5.2) * PIXELS_PER_METER,
        vx: (Math.random() > 0.5 ? 1 : -1) * sp.speed * 0.65,
        phase: Math.random() * Math.PI * 2,
        caught: false,
        isBoss: false,
        offsetX: 0,
        offsetY: 0,
      });
    }
  }

  private populateOceanColumn(startDepthMeters: number, lineReachMeters: number): void {
    this.fishes = [];
    this.hazards = [];
    this.pickups = [];

    const ceilingRelDepth = lineReachMeters + 55;
    const stepMeters = 4.4;

    for (let relD = 8; relD <= ceilingRelDepth; relD += stepMeters) {
      const absDepth = startDepthMeters + relD;
      const isSchoolBand = relD >= 18 && Math.abs((relD % 26) - 18) < 2.2;

      if (isSchoolBand) {
        // Synchronized 3-fish school formation for fun combo scooping!
        const sp = this.pickFishForDepth(absDepth);
        const dir = Math.random() > 0.5 ? 1 : -1;
        const baseX = 70 + Math.random() * Math.max(80, this.worldWidth - 140);
        for (let k = -1; k <= 1; k++) {
          this.fishes.push({
            uid: this.nextUid++,
            species: sp,
            x: baseX + k * 28,
            y: (relD + Math.abs(k) * 1.4) * PIXELS_PER_METER,
            vx: dir * sp.speed * 0.9,
            phase: k * 0.4,
            caught: false,
            isBoss: false,
            offsetX: 0,
            offsetY: 0,
          });
        }
      } else {
        const count = relD > lineReachMeters * 0.65 ? 2 : Math.random() > 0.25 ? 2 : 1;
        for (let c = 0; c < count; c++) {
          const species = this.pickFishForDepth(absDepth);
          const dir = Math.random() > 0.5 ? 1 : -1;
          this.fishes.push({
            uid: this.nextUid++,
            species,
            x: 24 + Math.random() * (this.worldWidth - 48),
            y: (relD + (Math.random() - 0.5) * 3.5) * PIXELS_PER_METER,
            vx: dir * species.speed * (0.85 + Math.random() * 0.3),
            phase: Math.random() * Math.PI * 2,
            caught: false,
            isBoss: false,
            offsetX: 0,
            offsetY: 0,
          });
        }
      }

      if (relD >= 14 && relD <= lineReachMeters && Math.random() < 0.36) {
        const roll = Math.random();
        const kind: ActivePickup['kind'] =
          roll < 0.25 && relD >= 24 ? 'magnet' : roll < 0.56 ? 'turbo' : 'coin';
        this.pickups.push({
          uid: this.nextUid++,
          kind,
          x: 36 + Math.random() * (this.worldWidth - 72),
          y: relD * PIXELS_PER_METER,
          value: kind === 'turbo' ? 12 : Math.round(16 + absDepth * 0.16),
          phase: Math.random() * Math.PI * 2,
          collected: false,
        });
      }

      if (absDepth >= 26 && Math.random() < (absDepth > 170 ? 0.3 : 0.22)) {
        const spec = this.pickHazardForDepth(absDepth);
        if (spec) {
          const dir = Math.random() > 0.5 ? 1 : -1;
          let hx = 36 + Math.random() * (this.worldWidth - 72);
          if (relD < 28 && Math.abs(hx - this.worldWidth * 0.5) < 62) {
            hx = hx < this.worldWidth * 0.5 ? Math.max(36, hx - 70) : Math.min(this.worldWidth - 36, hx + 70);
          }
          this.hazards.push({
            uid: this.nextUid++,
            spec,
            x: hx,
            y: relD * PIXELS_PER_METER,
            vx: dir * spec.speed,
            phase: Math.random() * Math.PI * 2,
            triggered: false,
          });
        }
      }
    }

    // Spawn 1 Guaranteed Wanted Boss Bounty near bottom 78%-96% of line reach
    const bossRelDepth = Math.max(28, lineReachMeters * (0.78 + Math.random() * 0.18));
    const bossAbsDepth = startDepthMeters + bossRelDepth;
    const bossPool = FISH_SPECIES.filter(
      (f) =>
        bossAbsDepth >= f.minDepth &&
        (f.rarity === 'rare' || f.rarity === 'epic' || f.rarity === 'abyssal' || f.rarity === 'uncommon'),
    );
    const bossSpecies = bossPool[bossPool.length - 1] ?? FISH_SPECIES[3];
    this.fishes.push({
      uid: this.nextUid++,
      species: bossSpecies,
      x: 40 + Math.random() * (this.worldWidth - 80),
      y: bossRelDepth * PIXELS_PER_METER,
      vx: (Math.random() > 0.5 ? 1 : -1) * bossSpecies.speed * 0.9,
      phase: 0,
      caught: false,
      isBoss: true,
      offsetX: 0,
      offsetY: 0,
    });
  }

  private pickFishForDepth(depthMeters: number): FishSpecies {
    const eligible = FISH_SPECIES.filter(
      (f) => depthMeters >= f.minDepth && depthMeters <= f.maxDepth,
    );
    const pool = eligible.length > 0 ? eligible : [FISH_SPECIES[0]];
    const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
    let roll = Math.random() * totalWeight;
    for (const item of pool) {
      roll -= item.weight;
      if (roll <= 0) return item;
    }
    return pool[pool.length - 1];
  }

  private pickHazardForDepth(depthMeters: number): HazardSpec | null {
    const eligible = HAZARDS.filter(
      (h) => depthMeters >= h.minDepth && depthMeters <= h.maxDepth,
    );
    if (eligible.length === 0) return null;
    return eligible[Math.floor(Math.random() * eligible.length)];
  }

  private update(dt: number): void {
    this.timeSec += dt;
    this.shakePower = Math.max(0, this.shakePower - dt * 28);
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    if (this.turboTimer > 0) this.turboTimer = Math.max(0, this.turboTimer - dt);
    if (this.stunTimer > 0) this.stunTimer = Math.max(0, this.stunTimer - dt);

    if (this.comboWindowTimer > 0) {
      this.comboWindowTimer -= dt;
      if (this.comboWindowTimer <= 0) this.comboCount = 0;
    }

    for (const fish of this.fishes) {
      if (fish.caught) continue;
      if (this.phase === 'reeling' && this.magnetTimer > 0 && this.caught.length < this.hookCapacity) {
        const dx = this.hookX - fish.x;
        const dy = this.hookY - fish.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < 165 * 165 && distSq > 4) {
          const dist = Math.sqrt(distSq);
          fish.x += (dx / dist) * 280 * dt;
          fish.y += (dy / dist) * 280 * dt;
          continue;
        }
      }
      fish.x += fish.vx * dt;
      if (fish.x < 22) {
        fish.x = 22;
        fish.vx = Math.abs(fish.vx);
      } else if (fish.x > this.worldWidth - 22) {
        fish.x = this.worldWidth - 22;
        fish.vx = -Math.abs(fish.vx);
      }
    }

    for (const haz of this.hazards) {
      haz.x += haz.vx * dt;
      if (haz.x < 24) {
        haz.x = 24;
        haz.vx = Math.abs(haz.vx);
      } else if (haz.x > this.worldWidth - 24) {
        haz.x = this.worldWidth - 24;
        haz.vx = -Math.abs(haz.vx);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.y += pop.vy * dt;
      pop.life -= dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }

    if (this.phase === 'idle') {
      this.cameraY = this.getIdleCameraY();
      this.castPower = 0.5 + 0.5 * Math.sin(this.timeSec * 2.9);
      this.events.onCastPowerUpdate(this.castPower);
      return;
    }

    if (this.phase === 'surfacing') {
      this.updateFountain(dt);
      return;
    }

    // Hook lateral steering
    const steerSpeed = 420;
    let keyboardDir = 0;
    if (this.keysHeld.has('arrowleft') || this.keysHeld.has('a')) keyboardDir -= 1;
    if (this.keysHeld.has('arrowright') || this.keysHeld.has('d')) keyboardDir += 1;

    const prevHookX = this.hookX;
    if (keyboardDir !== 0) {
      this.pointerTargetX = null;
      this.hookX += keyboardDir * steerSpeed * dt;
    } else if (this.pointerTargetX !== null) {
      const diff = this.pointerTargetX - this.hookX;
      this.hookX += diff * Math.min(1, dt * 16);
    }
    this.hookX = Math.max(20, Math.min(this.worldWidth - 20, this.hookX));
    this.hookVx = (this.hookX - prevHookX) / Math.max(0.001, dt);

    this.hookTrail.push({ x: this.hookX, y: this.hookY });
    if (this.hookTrail.length > 14) {
      this.hookTrail.shift();
    }

    const relDepthMeters = Math.max(0, this.hookY / PIXELS_PER_METER);
    const absDepthMeters = this.startDepthMeters + relDepthMeters;
    this.runMaxDepth = Math.max(this.runMaxDepth, absDepthMeters);
    this.sound.setUnderwaterDepthRatio(Math.min(1, absDepthMeters / 360));

    this.checkPickups();

    if (this.phase === 'diving') {
      const boostHeld =
        this.diveBoostButtonHeld ||
        this.desktopPointerBoostHeld ||
        this.keysHeld.has(' ') ||
        this.keysHeld.has('arrowdown') ||
        this.keysHeld.has('s');
      let diveMult = boostHeld ? 1.62 : 1;
      if (this.turboTimer > 0) diveMult *= 1.45;
      if (this.stunTimer > 0) diveMult *= 0.72;
      this.hookY += this.diveSpeedPx * diveMult * dt;

      if (Math.random() < (boostHeld ? 0.65 : 0.35)) {
        this.particles.push({
          x: this.hookX + (Math.random() - 0.5) * 10,
          y: this.hookY,
          vx: (Math.random() - 0.5) * 18,
          vy: -48 - Math.random() * 26,
          life: 0.45,
          maxLife: 0.45,
          size: 5 + Math.random() * 3,
          color: boostHeld ? '#fde047' : '#e0f2fe',
          spriteKey: boostHeld ? 'fx_star' : 'env_bubble_a',
          additive: boostHeld,
        });
      }

      this.checkDiveHazards();

      if (relDepthMeters >= this.targetLineReachMeters) {
        this.diveBoostButtonHeld = false;
        this.desktopPointerBoostHeld = false;
        this.setPhase('reeling');
        this.events.onBanner('Turnaround! Swoop through fish & dodge Hazards!');
      }
    } else if (this.phase === 'reeling') {
      const isFull = this.caught.length >= this.hookCapacity;
      const reelSpeed = this.diveSpeedPx * (isFull ? 1.65 : 0.96);
      this.hookY -= reelSpeed * dt;

      if (isFull && Math.random() < 0.42) {
        this.particles.push({
          x: this.hookX + (Math.random() - 0.5) * 14,
          y: this.hookY + 12,
          vx: (Math.random() - 0.5) * 26,
          vy: 40 + Math.random() * 30,
          life: 0.36,
          maxLife: 0.36,
          size: 6,
          color: '#fde047',
          spriteKey: 'fx_star',
          additive: true,
        });
      }

      if (!isFull) {
        this.checkFishCatch(absDepthMeters);
      }

      this.checkReelHazards(absDepthMeters);

      if (this.hookY <= 14) {
        this.hookY = 14;
        this.beginSurfaceFountain();
      }
    }

    const lookBias = this.phase === 'diving' ? 0.34 : 0.62;
    const targetCamY = Math.max(-135, this.hookY - this.viewportHeight * lookBias);
    this.cameraY += (targetCamY - this.cameraY) * Math.min(1, dt * 8.5);
    this.events.onHudUpdate(Math.round(absDepthMeters), this.caught.length, this.hookCapacity);
  }

  private checkPickups(): void {
    for (const item of this.pickups) {
      if (item.collected) continue;
      const dx = item.x - this.hookX;
      const dy = item.y - this.hookY;
      if (dx * dx + dy * dy <= 29 * 29) {
        item.collected = true;
        if (item.kind === 'turbo') {
          this.targetLineReachMeters += item.value;
          this.turboTimer = 0.85;
          this.sound.playShieldActivate();
          this.spawnBurst(item.x, item.y, '#38bdf8', 10, 'fx_star');
          this.spawnPopup(item.x, item.y - 16, `TURBO +${item.value}m!`, '#7dd3fc', 1.15);
        } else if (item.kind === 'magnet') {
          this.magnetTimer = Math.max(this.magnetTimer, 5.5);
          this.sound.playShieldActivate();
          this.spawnBurst(item.x, item.y, '#22d3ee', 10, 'fx_star');
          this.spawnPopup(item.x, item.y - 16, 'MAGNET LURE!', '#67e8f9', 1.12);
          this.events.onBanner('Magnet Lure Active! Pulls fish on reel-up!');
        } else {
          this.diveBonusCoins += item.value;
          this.sound.playCoinPop(2);
          this.spawnBurst(item.x, item.y, '#fbbf24', 8, 'fx_star');
          this.spawnPopup(item.x, item.y - 14, `+${item.value} GOLD`, '#fde047');
        }
      }
    }
  }

  private checkDiveHazards(): void {
    for (const haz of this.hazards) {
      if (haz.triggered) continue;
      const dx = haz.x - this.hookX;
      const dy = haz.y - this.hookY;
      const hitDist = haz.spec.radius + 11;
      if (dx * dx + dy * dy <= hitDist * hitDist) {
        haz.triggered = true;

        if (this.shieldTimer > 0) {
          this.sound.playShieldActivate();
          this.spawnPopup(this.hookX, this.hookY - 14, 'Deflected!', '#38bdf8');
          continue;
        }

        // Mild speed jolt & visual spark without stopping your descent!
        this.stunTimer = 0.25;
        this.shakePower = 5;
        this.sound.playBootBonk();
        this.spawnBurst(this.hookX, this.hookY, '#fbbf24', 7, 'fx_spark');
        this.spawnPopup(this.hookX, this.hookY - 14, `${haz.spec.name}!`, '#fda4af');
      }
    }
  }

  private checkReelHazards(depthMeters: number): void {
    // Keep very first tutorial cast fun and protect shallow entry from sudden popup stops
    if (this.shieldTimer > 0 || this.caught.length < 2 || this.save.casts === 0 || depthMeters < 52) {
      return;
    }
    for (const haz of this.hazards) {
      if (haz.triggered || !haz.spec.snapsLine) continue;
      const dx = haz.x - this.hookX;
      const dy = haz.y - this.hookY;
      const hitDist = haz.spec.radius + 12;
      if (dx * dx + dy * dy <= hitDist * hitDist) {
        haz.triggered = true;
        this.sound.playHazardZap();
        this.shakePower = 14;
        this.spawnBurst(this.hookX, this.hookY, '#ef4444', 12, 'fx_spark');

        if (!this.usedRescueThisCast) {
          let bestFish = this.caught[0];
          for (const c of this.caught) {
            if (c.species.baseValue > bestFish.species.baseValue) bestFish = c;
          }
          this.events.onRescueOffer(Math.round(depthMeters), bestFish.species.name);
        } else {
          this.dropOneFishAndResume();
        }
        return;
      }
    }
  }

  private checkFishCatch(depthMeters: number): void {
    const lureCatchRadius = 25;
    const valueMult = getValueMultiplier(this.save.upgrades.value, this.save.equippedSkin);
    const abyssScale = getDepthScaleMultiplier(depthMeters);

    for (const fish of this.fishes) {
      if (fish.caught) continue;
      if (this.caught.length >= this.hookCapacity) break;

      const dx = fish.x - this.hookX;
      const dy = fish.y - this.hookY;
      const hitDist = fish.species.radius + lureCatchRadius + (fish.isBoss ? 9 : 0);
      if (dx * dx + dy * dy <= hitDist * hitDist) {
        fish.caught = true;
        fish.offsetX = ((this.caught.length % 3) - 1) * 9;
        fish.offsetY = Math.min(44, this.caught.length * 5);
        this.caught.push(fish);

        this.comboCount += 1;
        this.comboWindowTimer = 1.65;
        const comboRate = Math.min(0.5, (this.comboCount - 1) * 0.05);
        const bossMult = fish.isBoss ? 2.5 : 1;
        const estVal = Math.round(fish.species.baseValue * valueMult * abyssScale * bossMult);
        const comboExtra = Math.round(estVal * comboRate);
        this.comboBonusCoins += comboExtra;

        this.sound.playCatch(this.comboCount, fish.species.rarity);
        this.spawnBurst(
          fish.x,
          fish.y,
          fish.species.accentColor,
          fish.isBoss ? 16 : 9,
          fish.isBoss ? 'fx_star_burst' : 'fx_star',
        );

        const label = fish.isBoss
          ? `BOUNTY +${estVal + comboExtra}!`
          : this.comboCount >= 3
            ? `FRENZY x${this.comboCount}! +${estVal + comboExtra}`
            : this.comboCount >= 2
              ? `+${estVal + comboExtra} (x${this.comboCount})`
              : `+${estVal}`;
        this.spawnPopup(
          fish.x,
          fish.y - 16,
          label,
          fish.isBoss ? '#fde047' : this.comboCount >= 3 ? '#6ee7b7' : '#fde047',
          fish.isBoss ? 1.25 : this.comboCount >= 3 ? 1.14 : 1,
        );

        if (this.comboCount >= 3 && this.caught.length < this.hookCapacity) {
          this.events.onBanner(
            `Combo Frenzy x${this.comboCount}! +${Math.round(comboRate * 100)}% Value Bonus!`,
          );
        }

        if (fish.isBoss || fish.species.rarity === 'epic' || fish.species.rarity === 'abyssal') {
          this.shakePower = 10;
        }

        if (this.caught.length >= this.hookCapacity) {
          this.events.onBanner('Hook Full! Reeling straight to boat!');
        }
      }
    }
  }

  private beginSurfaceFountain(): void {
    this.setPhase('surfacing');
    this.sound.setUnderwaterDepthRatio(0);
    this.fountainTimer = 0;

    const valueMult = getValueMultiplier(this.save.upgrades.value, this.save.equippedSkin);
    const depthMult = getDepthScaleMultiplier(this.runMaxDepth);
    const boatX = this.worldWidth * 0.5;

    let rawTotal = 0;
    this.fountain = this.caught.map((c, idx) => {
      const bossMult = c.isBoss ? 2.5 : 1;
      const val = Math.round(c.species.baseValue * valueMult * depthMult * bossMult);
      rawTotal += val;
      const spread = (idx - (this.caught.length - 1) * 0.5) * 28;
      return {
        species: c.species,
        x: boatX + (Math.random() - 0.5) * 20,
        y: 6,
        vx: spread + (Math.random() - 0.5) * 50,
        vy: -(240 + Math.random() * 110),
        rot: (Math.random() - 0.5) * 0.4,
        vRot: (Math.random() - 0.5) * 5,
        delay: idx * 0.085,
        popped: false,
        value: val,
      };
    });

    const caughtSpecies = this.caught.map((c) => c.species);
    const crewBonusCoins = getAquariumCrewBonus(this.save.discoveredIds.length);
    const baseCatchValue =
      caughtSpecies.length > 0
        ? rawTotal
        : Math.max(12, Math.round(this.runMaxDepth * 0.38));

    const totalValue =
      baseCatchValue + this.diveBonusCoins + this.comboBonusCoins + crewBonusCoins;

    const discoveredSet = new Set(this.save.discoveredIds);
    const newlyDiscovered: FishSpecies[] = [];
    for (const sp of caughtSpecies) {
      if (!discoveredSet.has(sp.id)) {
        discoveredSet.add(sp.id);
        newlyDiscovered.push(sp);
      }
    }

    this.pendingSummary = {
      maxDepthMeters: Math.round(this.runMaxDepth),
      caughtFish: caughtSpecies,
      diveBonusCoins: this.diveBonusCoins,
      crewBonusCoins,
      comboBonusCoins: this.comboBonusCoins,
      totalValue,
      newlyDiscovered,
      castRating: this.lastCastRating,
    };

    if (this.fountain.length === 0) {
      this.sound.playSellCascade();
      this.events.onBanner(null);
      this.events.onHaulComplete(this.pendingSummary);
    } else {
      this.events.onBanner('Hauling catch aboard!');
    }
  }

  private updateFountain(dt: number): void {
    this.fountainTimer += dt;
    this.cameraY += (-145 - this.cameraY) * Math.min(1, dt * 6);

    let activeLeft = false;
    for (let i = 0; i < this.fountain.length; i++) {
      const ff = this.fountain[i];
      if (ff.popped) continue;
      if (ff.delay > 0) {
        ff.delay -= dt;
        activeLeft = true;
        continue;
      }
      activeLeft = true;
      ff.x += ff.vx * dt;
      ff.y += ff.vy * dt;
      ff.vy += 460 * dt;
      ff.rot += ff.vRot * dt;

      if (ff.vy > 40 && ff.y > -20) {
        ff.popped = true;
        this.sound.playCoinPop(i);
        this.spawnBurst(ff.x, ff.y, '#fbbf24', 7, 'fx_star');
        this.spawnPopup(ff.x, ff.y - 10, `+${ff.value}`, '#fde047');
      }
    }

    if ((!activeLeft || this.fountainTimer >= 1.85) && this.pendingSummary) {
      const summary = this.pendingSummary;
      this.pendingSummary = null;
      this.fountain = [];
      this.sound.playSellCascade();
      this.events.onBanner(null);
      this.events.onHaulComplete(summary);
    }
  }

  private findBossAlert(): { name: string; deltaMeters: number; dirX: number } | null {
    if (this.phase !== 'diving' && this.phase !== 'reeling') return null;
    const hookDepth = this.hookY / PIXELS_PER_METER;
    for (const fish of this.fishes) {
      if (!fish.isBoss || fish.caught) continue;
      const fishDepth = fish.y / PIXELS_PER_METER;
      const delta = fishDepth - hookDepth;
      if (Math.abs(delta) <= 36) {
        const dirX = Math.max(-1, Math.min(1, (fish.x - this.hookX) / (this.worldWidth * 0.4)));
        return { name: fish.species.name, deltaMeters: delta, dirX };
      }
    }
    return null;
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    spriteKey?: 'fx_star' | 'fx_star_burst' | 'fx_spark',
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 45 + Math.random() * 110;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.48,
        maxLife: 0.48,
        size: spriteKey ? 9 + Math.random() * 6 : 2.6 + Math.random() * 2.2,
        color,
        spriteKey,
        additive: Boolean(spriteKey),
      });
    }
  }

  private spawnPopup(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1,
  ): void {
    this.popups.push({
      x,
      y,
      vy: -38,
      life: 0.9,
      maxLife: 0.9,
      text,
      color,
      scale,
    });
  }

  private draw(): void {
    const activeContract =
      !this.save.endlessUnlocked && this.save.contractIndex < STAGE_CONTRACTS.length
        ? STAGE_CONTRACTS[this.save.contractIndex].targetDepth
        : null;

    this.renderer.render(this.ctx, {
      width: this.viewportWidth,
      height: this.viewportHeight,
      worldWidth: this.worldWidth,
      cameraY: this.cameraY,
      pixelsPerMeter: PIXELS_PER_METER,
      timeSec: this.timeSec,
      hookX: this.hookX,
      hookY: this.hookY,
      hookVx: this.hookVx,
      hookTrail: this.hookTrail,
      startDepthMeters: this.startDepthMeters,
      targetLineReachMeters: this.targetLineReachMeters,
      contractTargetDepth: activeContract,
      shieldTimer: this.shieldTimer,
      magnetTimer: this.magnetTimer,
      phase: this.phase,
      skin: getSkinById(this.save.equippedSkin),
      fishes: this.fishes,
      hazards: this.hazards,
      pickups: this.pickups,
      caught: this.caught,
      fountain: this.fountain,
      particles: this.particles,
      popups: this.popups,
      shakePower: this.shakePower,
      bossAlert: this.findBossAlert(),
    });

    if (!this.firstFrameNotified) {
      this.firstFrameNotified = true;
      this.onFirstFrame?.();
    }
  }
}
