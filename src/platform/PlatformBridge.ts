export type PlatformId = 'youtube' | 'crazygames' | 'poki' | 'playgama' | 'local';
export type DeviceCategory = 'mobile' | 'tablet' | 'desktop' | 'tv';

export interface PlatformCallbacks {
  onPause: () => void;
  onResume: () => void;
  onAudioChange: (enabled: boolean) => void;
}

export interface PlatformBridgeOptions {
  localStorageKey?: string;
  interstitialGraceMs?: number;
  interstitialCooldownMs?: number;
  minCastsForInterstitial?: number;
  now?: () => number;
}

const DEFAULT_SAVE_KEY = 'abyssal_reel_save_v1';
const RECOMMENDED_YT_SAVE_BYTES = 500 * 1024;
const HARD_YT_SAVE_BYTES = 3 * 1024 * 1024;

export function recoverAudioContext(ctx: AudioContext): void {
  if (ctx.state === 'running' || ctx.state === 'closed') return;
  ctx.resume().catch(() => {});
  const unlock = () => {
    if (ctx.state !== 'running' && ctx.state !== 'closed') {
      ctx.resume().catch(() => {});
    }
  };
  for (const evt of ['pointerdown', 'touchend', 'keydown'] as const) {
    window.addEventListener(evt, unlock, { once: true, capture: true, passive: true });
  }
}

export class PlatformBridge {
  public readonly platform: PlatformId;
  private isLoaded = false;
  private ytLoadCompleted = false;
  private playgamaReady = false;
  private playgamaEventsBound = false;
  private firstFrameSent = false;
  private gameReadySent = false;
  private audioEnabled = true;
  private languageCode = 'en';
  private hostPaused = false;
  private hiddenPaused = false;
  private bootTimeMs: number;
  private lastAdClosedMs = 0;
  private adInFlight = false;
  private readonly callbacks: PlatformCallbacks;
  private readonly localStorageKey: string;
  private readonly interstitialGraceMs: number;
  private readonly interstitialCooldownMs: number;
  private readonly minCastsForInterstitial: number;
  private readonly now: () => number;

  constructor(callbacks: PlatformCallbacks, options: PlatformBridgeOptions = {}) {
    this.callbacks = callbacks;
    this.localStorageKey = options.localStorageKey ?? DEFAULT_SAVE_KEY;
    this.interstitialGraceMs = options.interstitialGraceMs ?? 100_000;
    this.interstitialCooldownMs = options.interstitialCooldownMs ?? 120_000;
    this.minCastsForInterstitial = options.minCastsForInterstitial ?? 3;
    this.now = options.now ?? (() => performance.now());
    this.bootTimeMs = this.now();
    this.platform = this.detectPlatform();
    this.bindSystemEvents();
  }

  private detectPlatform(): PlatformId {
    const g = globalThis as Record<string, any>;
    if ((import.meta.env.MODE === 'test' || import.meta.env.MODE === 'development' || import.meta.env.MODE === 'production') && g.ytgame?.IN_PLAYABLES_ENV) {
      return 'youtube';
    }
    if ((import.meta.env.MODE === 'test' || import.meta.env.MODE === 'playgama') && g.bridge) {
      return 'playgama';
    }
    if ((import.meta.env.MODE === 'test' || import.meta.env.MODE === 'crazygames') && g.CrazyGames?.SDK) {
      return 'crazygames';
    }
    if ((import.meta.env.MODE === 'test' || import.meta.env.MODE === 'poki') && g.PokiSDK) {
      return 'poki';
    }
    return 'local';
  }

  private bindSystemEvents(): void {
    const g = globalThis as Record<string, any>;
    if (this.platform === 'youtube') {
      try {
        this.audioEnabled = Boolean(g.ytgame.system?.isAudioEnabled?.() ?? true);
      } catch {
        this.audioEnabled = true;
      }
      g.ytgame.system?.onAudioEnabledChange?.((enabled: boolean) => {
        this.audioEnabled = Boolean(enabled);
        this.callbacks.onAudioChange(this.audioEnabled);
      });
      g.ytgame.system?.onPause?.(() => {
        this.hostPaused = true;
        this.callbacks.onPause();
      });
      g.ytgame.system?.onResume?.(() => {
        this.hostPaused = false;
        if (!this.hiddenPaused && !this.adInFlight) {
          this.callbacks.onResume();
        }
      });
    } else if (this.platform === 'playgama') {
      // Bound safely inside ensurePlaygamaReady() right after bridge.initialize() resolves
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.hiddenPaused = true;
          this.callbacks.onPause();
        } else {
          this.hiddenPaused = false;
          if (!this.hostPaused && !this.adInFlight) {
            this.callbacks.onResume();
          }
        }
      });
    }
  }

  public async init(): Promise<void> {
    if (this.platform === 'playgama') {
      await this.ensurePlaygamaReady();
    }
  }

  public isAudioEnabled(): boolean {
    return this.audioEnabled;
  }

  public getDeviceType(): DeviceCategory {
    const g = globalThis as Record<string, any>;
    let reported: DeviceCategory | null = null;
    if (this.platform === 'playgama' && g.bridge?.device?.type) {
      const t = g.bridge.device.type;
      if (t === 'mobile' || t === 'tablet' || t === 'desktop' || t === 'tv') {
        if (t !== 'desktop') return t;
        reported = t;
      }
    }
    if (typeof navigator !== 'undefined' && typeof window !== 'undefined') {
      const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
      const hasFinePointer = window.matchMedia?.('(any-pointer: fine)')?.matches ?? false;
      if (coarse && !hasFinePointer && (navigator.maxTouchPoints ?? 0) > 0) {
        return Math.min(window.innerWidth, window.innerHeight) >= 680 ? 'tablet' : 'mobile';
      }
    }
    return reported ?? 'desktop';
  }

  public isInterstitialSupported(): boolean {
    const g = globalThis as Record<string, any>;
    if (this.platform === 'playgama') {
      return g.bridge?.advertisement?.isInterstitialSupported !== false;
    }
    return true;
  }

  public isRewardedSupported(): boolean {
    const g = globalThis as Record<string, any>;
    if (this.platform === 'playgama') {
      return g.bridge?.advertisement?.isRewardedSupported !== false;
    }
    return true;
  }

  public getLanguage(): string {
    const g = globalThis as Record<string, any>;
    if (this.platform === 'youtube') {
      try {
        return g.ytgame.system?.getLanguage?.() || 'en';
      } catch {
        return 'en';
      }
    }
    if (this.platform === 'playgama') {
      if (g.bridge?.platform) {
        this.languageCode = g.bridge.platform.language || this.languageCode || 'en';
      }
      return this.languageCode;
    }
    return typeof navigator !== 'undefined' ? navigator.language?.slice(0, 2) || 'en' : 'en';
  }

  private async ensurePlaygamaReady(): Promise<boolean> {
    if (this.playgamaReady) return true;
    const g = globalThis as Record<string, any>;
    const b = g.bridge;
    if (!b) return false;
    try {
      try {
        b.gameVersion = '1.0.2';
      } catch {
        // Ignore read-only setter in mocks if any
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.resolve(b.initialize()),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 4000);
        }),
      ]);
      if (timer !== undefined) clearTimeout(timer);
      if (!b.isInitialized) return false;

      if (!this.playgamaEventsBound && b.platform) {
        this.playgamaEventsBound = true;
        try {
          const enabled = Boolean(b.platform.isAudioEnabled ?? true);
          this.audioEnabled = enabled;
          this.callbacks.onAudioChange(enabled);
        } catch {
          this.audioEnabled = true;
        }
        try {
          this.languageCode = b.platform.language || 'en';
        } catch {
          this.languageCode = 'en';
        }
        if (typeof b.platform.on === 'function' && b.EVENT_NAME) {
          b.platform.on(b.EVENT_NAME.PAUSE_STATE_CHANGED, (paused: boolean) => {
            this.hostPaused = Boolean(paused);
            if (this.hostPaused) {
              this.callbacks.onPause();
            } else if (!this.hiddenPaused && !this.adInFlight) {
              this.callbacks.onResume();
            }
          });
          b.platform.on(b.EVENT_NAME.AUDIO_STATE_CHANGED, (enabled: boolean) => {
            this.audioEnabled = Boolean(enabled);
            this.callbacks.onAudioChange(this.audioEnabled);
          });
        }
      }
      this.playgamaReady = true;
      return true;
    } catch {
      return false;
    }
  }

  public setLoadingProgress(percent: number): void {
    const g = globalThis as Record<string, any>;
    if (this.platform === 'playgama' && this.playgamaReady) {
      g.bridge?.setGameLoadingProgress?.(Math.min(100, Math.max(0, Math.round(percent))));
    }
  }

  public signalFirstFrameReady(): void {
    if (this.firstFrameSent) return;
    this.firstFrameSent = true;
    const g = globalThis as Record<string, any>;
    if (this.platform === 'youtube') {
      g.ytgame?.game?.firstFrameReady?.();
    } else if (this.platform === 'playgama') {
      this.setLoadingProgress(60);
    }
  }

  /** Must fire strictly after loadRawSave() completes and UI is interactive */
  public signalGameReady(): void {
    if (this.gameReadySent) return;
    this.gameReadySent = true;
    const g = globalThis as Record<string, any>;
    if (this.platform === 'youtube') {
      g.ytgame?.game?.gameReady?.();
    } else if (this.platform === 'playgama' && this.playgamaReady) {
      this.setLoadingProgress(100);
      if (g.bridge?.platform) {
        void g.bridge.platform.sendMessage('game_ready');
      }
    } else if (import.meta.env.MODE !== 'production' && this.platform === 'crazygames') {
      g.CrazyGames?.SDK?.game?.gameplayStart?.();
    } else if (import.meta.env.MODE !== 'production' && this.platform === 'poki') {
      g.PokiSDK?.gameLoadingFinished?.();
    }
  }

  public trackEvent(
    eventName: string,
    data?: Record<string, string | number | boolean>,
  ): void {
    const g = globalThis as Record<string, any>;
    if (this.platform === 'playgama' && this.playgamaReady && g.bridge?.analytics?.send) {
      try {
        g.bridge.analytics.send(eventName, data);
      } catch {
        // Non-blocking analytics
      }
    }
  }

  public async loadRawSave(): Promise<string> {
    const g = globalThis as Record<string, any>;
    try {
      if (this.platform === 'youtube') {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const sdkPromise = Promise.resolve(g.ytgame?.game?.loadData?.()).then((val) => {
          this.ytLoadCompleted = true;
          return typeof val === 'string' ? val : '';
        });
        const raw = await Promise.race<string>([
          sdkPromise,
          new Promise<string>((resolve) => {
            timer = setTimeout(() => resolve(''), 2000);
          }),
        ]);
        if (timer !== undefined) clearTimeout(timer);
        this.isLoaded = true;
        if (this.ytLoadCompleted) return raw;
        if (import.meta.env.MODE !== 'playgama' && typeof localStorage !== 'undefined') {
          return localStorage.getItem(this.localStorageKey) ?? '';
        }
        return '';
      }
      if (this.platform === 'playgama') {
        const ok = await this.ensurePlaygamaReady();
        if (ok && g.bridge?.storage) {
          try {
            const res = await g.bridge.storage.get([this.localStorageKey], false);
            const raw = Array.isArray(res) ? res[0] : res;
            this.isLoaded = true;
            return typeof raw === 'string' ? raw : '';
          } catch {
            // Non-blocking storage fallback in dev/test outside Playgama host
          }
        }
        this.isLoaded = true;
        if (import.meta.env.MODE !== 'playgama' && typeof localStorage !== 'undefined') {
          return localStorage.getItem(this.localStorageKey) ?? '';
        }
        return '';
      }
      if (import.meta.env.MODE !== 'production' && import.meta.env.MODE !== 'playgama' && this.platform === 'crazygames') {
        const raw: string = (await g.CrazyGames?.SDK?.data?.getItem?.(this.localStorageKey)) ?? '';
        this.isLoaded = true;
        return typeof raw === 'string' ? raw : '';
      }
      if (import.meta.env.MODE !== 'playgama' && typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(this.localStorageKey) ?? '';
        this.isLoaded = true;
        return raw;
      }
      this.isLoaded = true;
      return '';
    } catch {
      this.isLoaded = true;
      return '';
    }
  }

  public async writeRawSave(serialized: string): Promise<void> {
    if (!this.isLoaded) {
      throw new Error('Compliance violation: writeRawSave() called before loadRawSave() resolved.');
    }
    const utf16Bytes = serialized.length * 2;
    if (utf16Bytes >= HARD_YT_SAVE_BYTES) {
      throw new Error('Save payload exceeds YouTube 3 MiB UTF-16 hard limit.');
    }
    if (utf16Bytes > RECOMMENDED_YT_SAVE_BYTES) {
      console.warn('Save payload exceeds 500 KiB recommended Playables ceiling.');
    }

    const g = globalThis as Record<string, any>;
    try {
      if (this.platform === 'youtube') {
        if (this.ytLoadCompleted) {
          await g.ytgame?.game?.saveData?.(serialized);
        } else if (import.meta.env.MODE !== 'playgama' && typeof localStorage !== 'undefined') {
          localStorage.setItem(this.localStorageKey, serialized);
        }
      } else if (this.platform === 'playgama') {
        if (this.playgamaReady && g.bridge?.storage) {
          await g.bridge.storage.set([this.localStorageKey], [serialized]);
          await g.bridge.storage.flush?.().catch(() => {});
        } else if (import.meta.env.MODE !== 'playgama' && typeof localStorage !== 'undefined') {
          localStorage.setItem(this.localStorageKey, serialized);
        }
      } else if (import.meta.env.MODE !== 'production' && import.meta.env.MODE !== 'playgama' && this.platform === 'crazygames') {
        await g.CrazyGames?.SDK?.data?.setItem?.(this.localStorageKey, serialized);
      } else if (import.meta.env.MODE !== 'playgama' && typeof localStorage !== 'undefined') {
        localStorage.setItem(this.localStorageKey, serialized);
      }
    } catch (err) {
      console.warn('Save persistence failed:', err);
    }
  }

  /** Must match the best score persisted in saveData() */
  public async sendScore(score: number): Promise<void> {
    const g = globalThis as Record<string, any>;
    const cleanScore = Math.max(0, Math.floor(score));
    if (this.platform === 'youtube') {
      try {
        await g.ytgame?.engagement?.sendScore?.({ value: cleanScore });
      } catch {
        // Best-effort telemetry; never block flow
      }
    } else if (this.platform === 'playgama' && this.playgamaReady) {
      const lb = g.bridge?.leaderboards;
      if (lb?.setScore && lb.type !== 'not_available') {
        try {
          await lb.setScore('best_depth', cleanScore);
        } catch {
          // Best-effort leaderboard update; never block flow
        }
      }
    }
  }

  public canShowInterstitial(castCount: number): boolean {
    if (this.adInFlight) return false;
    if (this.platform === 'playgama') {
      return this.isInterstitialSupported() && castCount >= 2;
    }
    if (castCount < this.minCastsForInterstitial) return false;
    const elapsed = this.now() - this.bootTimeMs;
    if (elapsed < this.interstitialGraceMs) return false;
    if (this.lastAdClosedMs > 0 && this.now() - this.lastAdClosedMs < this.interstitialCooldownMs) {
      return false;
    }
    return true;
  }

  public async showInterstitial(castCount: number): Promise<boolean> {
    if (!this.canShowInterstitial(castCount)) return false;

    this.adInFlight = true;
    this.callbacks.onPause();
    const g = globalThis as Record<string, any>;
    let attempted = false;
    try {
      if (this.platform === 'youtube') {
        attempted = true;
        await g.ytgame?.ads?.requestInterstitialAd?.();
      } else if (this.platform === 'playgama') {
        attempted = true;
        if (this.playgamaReady && this.isInterstitialSupported()) {
          await this.showPlaygamaInterstitial();
        }
      } else if (import.meta.env.MODE !== 'production' && import.meta.env.MODE !== 'playgama' && this.platform === 'crazygames') {
        attempted = true;
        await g.CrazyGames?.SDK?.ad?.requestAd?.('midgame');
      } else if (import.meta.env.MODE !== 'production' && import.meta.env.MODE !== 'playgama' && this.platform === 'poki') {
        attempted = true;
        await g.PokiSDK?.commercialBreak?.();
      }
      return attempted;
    } catch {
      return false;
    } finally {
      if (attempted) {
        this.lastAdClosedMs = this.now();
      }
      this.adInFlight = false;
      if (!this.hostPaused && !this.hiddenPaused) {
        this.callbacks.onResume();
      }
    }
  }

  /** Strictly opt-in rewarded ad; returns true ONLY when earned */
  public async showRewarded(rewardId: string): Promise<boolean> {
    if (this.adInFlight) return false;

    this.adInFlight = true;
    this.callbacks.onPause();
    const g = globalThis as Record<string, any>;
    try {
      if (this.platform === 'youtube') {
        const earned = await g.ytgame?.ads?.requestRewardedAd?.(rewardId);
        if (earned) {
          this.lastAdClosedMs = this.now();
        }
        return Boolean(earned);
      }
      if (this.platform === 'playgama' && this.playgamaReady) {
        const earned = await this.showPlaygamaRewarded(rewardId);
        if (earned) {
          this.lastAdClosedMs = this.now();
        }
        return earned;
      }
      if (import.meta.env.MODE !== 'production' && import.meta.env.MODE !== 'playgama' && this.platform === 'crazygames') {
        await g.CrazyGames?.SDK?.ad?.requestAd?.('rewarded');
        this.lastAdClosedMs = this.now();
        return true;
      }
      if (import.meta.env.MODE !== 'production' && import.meta.env.MODE !== 'playgama' && this.platform === 'poki') {
        const ok = await g.PokiSDK?.rewardedBreak?.();
        if (ok) this.lastAdClosedMs = this.now();
        return Boolean(ok);
      }
      // Local standalone dev mock
      this.lastAdClosedMs = this.now();
      return true;
    } catch {
      return false;
    } finally {
      this.adInFlight = false;
      if (!this.hostPaused && !this.hiddenPaused) {
        this.callbacks.onResume();
      }
    }
  }

  private showPlaygamaInterstitial(): Promise<void> {
    const g = globalThis as Record<string, any>;
    const adv = g.bridge?.advertisement;
    if (!adv?.showInterstitial) return Promise.resolve();
    const evt = g.bridge?.EVENT_NAME?.INTERSTITIAL_STATE_CHANGED ?? 'interstitial_state_changed';

    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        adv.off?.(evt, onState);
        resolve();
      };
      const onState = (state: string) => {
        if (state === 'closed' || state === 'failed') {
          done();
        }
      };
      const guard = setTimeout(done, 45_000);
      adv.on?.(evt, onState);
      try {
        adv.showInterstitial();
      } catch {
        done();
      }
    });
  }

  private showPlaygamaRewarded(placement: string): Promise<boolean> {
    const g = globalThis as Record<string, any>;
    const adv = g.bridge?.advertisement;
    if (!adv?.showRewarded) return Promise.resolve(false);
    const evt = g.bridge?.EVENT_NAME?.REWARDED_STATE_CHANGED ?? 'rewarded_state_changed';

    return new Promise<boolean>((resolve) => {
      let settled = false;
      let rewarded = false;
      const finish = (result: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        adv.off?.(evt, onState);
        resolve(result);
      };
      const onState = (state: string) => {
        if (state === 'rewarded') {
          rewarded = true;
        } else if (state === 'closed') {
          finish(rewarded);
        } else if (state === 'failed') {
          finish(false);
        }
      };
      const guard = setTimeout(() => finish(rewarded), 60_000);
      adv.on?.(evt, onState);
      try {
        adv.showRewarded(placement);
      } catch {
        finish(false);
      }
    });
  }

  public logHealthWarning(): void {
    const g = globalThis as Record<string, any>;
    if (this.platform === 'youtube') {
      g.ytgame?.health?.logWarning?.();
    }
  }
}
