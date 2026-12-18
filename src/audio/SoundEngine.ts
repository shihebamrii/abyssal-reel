import { recoverAudioContext } from '../platform/PlatformBridge';
import type { Rarity } from '../game/species';

import bgmIslandUrl from '../assets/audio/bgm_island.mp3';
import sfxClickUrl from '../assets/audio/sfx_click.mp3';
import sfxCastUrl from '../assets/audio/sfx_cast.mp3';
import sfxCatchUrl from '../assets/audio/sfx_catch.mp3';
import sfxRareUrl from '../assets/audio/sfx_rare.mp3';
import sfxCoinUrl from '../assets/audio/sfx_coin.mp3';
import sfxUpgradeUrl from '../assets/audio/sfx_upgrade.mp3';
import sfxHazardUrl from '../assets/audio/sfx_hazard.mp3';
import sfxBonkUrl from '../assets/audio/sfx_bonk.mp3';
import sfxShieldUrl from '../assets/audio/sfx_shield.mp3';

type SoundId =
  | 'bgm'
  | 'click'
  | 'cast'
  | 'catch'
  | 'rare'
  | 'coin'
  | 'upgrade'
  | 'hazard'
  | 'bonk'
  | 'shield';

const SOUND_URLS: Record<SoundId, string> = {
  bgm: bgmIslandUrl,
  click: sfxClickUrl,
  cast: sfxCastUrl,
  catch: sfxCatchUrl,
  rare: sfxRareUrl,
  coin: sfxCoinUrl,
  upgrade: sfxUpgradeUrl,
  hazard: sfxHazardUrl,
  bonk: sfxBonkUrl,
  shield: sfxShieldUrl,
};

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;

  private buffers = new Map<SoundId, AudioBuffer>();
  private loadingStarted = false;

  private hostAudioEnabled = true;
  private userMuted = false;
  private paused = false;
  private sfxLevel = 0.8;
  private musicLevel = 0.5;

  public setHostAudioEnabled(enabled: boolean): void {
    this.hostAudioEnabled = enabled;
    this.syncGains();
  }

  public setUserMuted(muted: boolean): void {
    this.userMuted = muted;
    this.syncGains();
  }

  public isUserMuted(): boolean {
    return this.userMuted;
  }

  private isAudioOutputActive(): boolean {
    return this.hostAudioEnabled && !this.userMuted && !this.paused;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused) {
      this.syncGains();
      if (this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    } else {
      if (this.hostAudioEnabled && !this.userMuted) {
        recoverAudioContext(this.ctx);
      }
      this.syncGains();
    }
  }

  public setVolumes(sfxPercent: number, musicPercent: number): void {
    this.sfxLevel = Math.min(1, Math.max(0, sfxPercent / 100));
    this.musicLevel = Math.min(1, Math.max(0, musicPercent / 100));
    this.syncGains();
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 14000;

      this.sfxGain.connect(this.masterGain);
      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.ctx.onstatechange = () => {
        if (this.isAudioOutputActive() && this.ctx && this.ctx.state !== 'running') {
          recoverAudioContext(this.ctx);
        }
      };

      void this.preloadBuffers();
    }

    if (!this.paused) {
      recoverAudioContext(this.ctx);
    }
    this.syncGains();
  }

  private async preloadBuffers(): Promise<void> {
    if (this.loadingStarted || !this.ctx) return;
    this.loadingStarted = true;
    const ctx = this.ctx;

    await Promise.all(
      (Object.entries(SOUND_URLS) as [SoundId, string][]).map(async ([id, url]) => {
        try {
          const resp = await fetch(url);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          this.buffers.set(id, decoded);
          if (id === 'bgm') {
            this.startBgmLoop();
          }
        } catch {
          // Graceful silence if running in headless sandbox without codec
        }
      }),
    );
  }

  private startBgmLoop(): void {
    if (!this.ctx || !this.musicFilter || this.bgmSource) return;
    const bgmBuf = this.buffers.get('bgm');
    if (!bgmBuf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = bgmBuf;
    src.loop = true;
    src.connect(this.musicFilter);
    src.start(0);
    this.bgmSource = src;
  }

  /** Muffle island music softly as hook dives deep underwater */
  public setUnderwaterDepthRatio(depthRatio: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const clamped = Math.min(1, Math.max(0, depthRatio));
    const cutoff = 14000 - clamped * 12400;
    this.musicFilter.frequency.setTargetAtTime(Math.max(950, cutoff), this.ctx.currentTime, 0.2);
  }

  private syncGains(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const active = this.isAudioOutputActive() ? 1 : 0;
    this.masterGain.gain.setTargetAtTime(active, now, 0.02);
    this.sfxGain.gain.setTargetAtTime(this.sfxLevel, now, 0.02);
    this.musicGain.gain.setTargetAtTime(this.musicLevel * 0.42, now, 0.05);
  }

  private playBuffer(id: SoundId, playbackRate = 1, volume = 1): boolean {
    if (!this.ctx || !this.sfxGain || !this.isAudioOutputActive()) return false;
    if (this.ctx.state !== 'running') return false;
    const buf = this.buffers.get(id);
    if (!buf) return false;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = playbackRate;

    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(this.sfxGain);
    src.start(0);
    return true;
  }

  public playClick(): void {
    this.unlock();
    this.playBuffer('click', 1, 0.75);
  }

  public playCast(isPerfect = false): void {
    this.unlock();
    this.playBuffer('cast', isPerfect ? 1.25 : 1, 0.95);
    if (isPerfect) {
      setTimeout(() => this.playBuffer('rare', 1.15, 0.75), 90);
    }
  }

  public playCatch(combo: number, rarity: Rarity): void {
    const rate = 0.95 + Math.min(8, combo) * 0.06;
    if (rarity === 'rare' || rarity === 'epic' || rarity === 'abyssal') {
      this.playBuffer('rare', Math.min(1.35, rate), 0.95);
    } else {
      this.playBuffer('catch', rate, 0.85);
    }
  }

  public playCoinPop(step = 0): void {
    this.playBuffer('coin', 1 + Math.min(8, step) * 0.055, 0.75);
  }

  public playBootBonk(): void {
    this.playBuffer('bonk', 0.95, 0.85);
  }

  public playHazardZap(): void {
    this.playBuffer('hazard', 1, 0.95);
  }

  public playShieldActivate(): void {
    this.unlock();
    this.playBuffer('shield', 1.05, 0.95);
  }

  public playSellCascade(): void {
    this.unlock();
    for (let i = 0; i < 4; i++) {
      setTimeout(() => this.playCoinPop(i * 2), i * 80);
    }
  }

  public playUpgrade(): void {
    this.unlock();
    this.playBuffer('upgrade', 1.05, 0.9);
  }
}
