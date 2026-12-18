import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformBridge } from '../src/platform/PlatformBridge';

function installMockYtGame(overrides: Record<string, any> = {}) {
  const saved: string[] = [];
  const scores: number[] = [];
  let firstFrameCalls = 0;
  let gameReadyCalls = 0;
  let pauseCb: (() => void) | null = null;
  let resumeCb: (() => void) | null = null;
  let audioCb: ((enabled: boolean) => void) | null = null;

  (globalThis as Record<string, any>).ytgame = {
    IN_PLAYABLES_ENV: true,
    SDK_VERSION: '1.0.0',
    game: {
      firstFrameReady: () => {
        firstFrameCalls += 1;
      },
      gameReady: () => {
        gameReadyCalls += 1;
      },
      loadData: vi.fn().mockResolvedValue('{"v":1,"coins":250}'),
      saveData: vi.fn().mockImplementation(async (data: string) => {
        saved.push(data);
      }),
    },
    system: {
      isAudioEnabled: () => true,
      onAudioEnabledChange: (cb: (enabled: boolean) => void) => {
        audioCb = cb;
      },
      onPause: (cb: () => void) => {
        pauseCb = cb;
      },
      onResume: (cb: () => void) => {
        resumeCb = cb;
      },
      getLanguage: () => 'en',
    },
    engagement: {
      sendScore: vi.fn().mockImplementation(async (s: { value: number }) => {
        scores.push(s.value);
      }),
    },
    ads: {
      requestInterstitialAd: vi.fn().mockResolvedValue(undefined),
      requestRewardedAd: vi.fn().mockResolvedValue(true),
    },
    ...overrides,
  };

  return {
    getCounts: () => ({ firstFrameCalls, gameReadyCalls, saved, scores }),
    triggerPause: () => pauseCb?.(),
    triggerResume: () => resumeCb?.(),
    triggerAudio: (enabled: boolean) => audioCb?.(enabled),
  };
}

describe('PlatformBridge YouTube Playables compliance', () => {
  afterEach(() => {
    delete (globalThis as Record<string, any>).ytgame;
    delete (globalThis as Record<string, any>).bridge;
  });

  it('rejects writeRawSave() before loadRawSave() resolves', async () => {
    installMockYtGame();
    const bridge = new PlatformBridge({
      onPause: () => {},
      onResume: () => {},
      onAudioChange: () => {},
    });
    await expect(bridge.writeRawSave('{"v":1}')).rejects.toThrow(/before loadRawSave/i);

    const raw = await bridge.loadRawSave();
    expect(raw).toContain('250');
    await expect(bridge.writeRawSave('{"v":1,"coins":300}')).resolves.toBeUndefined();
  });

  it('rejects oversized save payloads >= 3 MiB UTF-16', async () => {
    installMockYtGame();
    const bridge = new PlatformBridge({
      onPause: () => {},
      onResume: () => {},
      onAudioChange: () => {},
    });
    await bridge.loadRawSave();
    const hugeString = 'a'.repeat((3 * 1024 * 1024) / 2);
    await expect(bridge.writeRawSave(hugeString)).rejects.toThrow(/3 MiB/i);
  });

  it('fires firstFrameReady and gameReady idempotently', () => {
    const env = installMockYtGame();
    const bridge = new PlatformBridge({
      onPause: () => {},
      onResume: () => {},
      onAudioChange: () => {},
    });
    bridge.signalFirstFrameReady();
    bridge.signalFirstFrameReady();
    bridge.signalGameReady();
    bridge.signalGameReady();
    expect(env.getCounts().firstFrameCalls).toBe(1);
    expect(env.getCounts().gameReadyCalls).toBe(1);
  });

  it('enforces anti-spam interstitial grace, cooldown, and rewarded reset', async () => {
    let clock = 0;
    const onPause = vi.fn();
    const onResume = vi.fn();
    installMockYtGame();

    const bridge = new PlatformBridge(
      { onPause, onResume, onAudioChange: () => {} },
      { now: () => clock, interstitialGraceMs: 100_000, interstitialCooldownMs: 120_000, minCastsForInterstitial: 3 },
    );

    // Too early (cast 1, clock 10s)
    clock = 10_000;
    expect(await bridge.showInterstitial(1)).toBe(false);

    // Past grace (110s) but cast < 3
    clock = 110_000;
    expect(await bridge.showInterstitial(2)).toBe(false);

    // Cast 3 & past 100s -> allowed
    expect(await bridge.showInterstitial(3)).toBe(true);
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(onResume).toHaveBeenCalledTimes(1);

    // Immediate next cast within 120s cooldown -> blocked
    clock = 150_000;
    expect(await bridge.showInterstitial(4)).toBe(false);

    // Watching a rewarded ad resets cooldown timer!
    clock = 240_000;
    expect(await bridge.showRewarded('double-haul-01')).toBe(true);
    clock = 270_000; // Only 30s after rewarded -> blocked
    expect(await bridge.showInterstitial(5)).toBe(false);

    // 125s after rewarded -> allowed again
    clock = 366_000;
    expect(await bridge.showInterstitial(6)).toBe(true);
  });

  it('handles failed rewarded ad gracefully without throwing and returns false', async () => {
    const onPause = vi.fn();
    const onResume = vi.fn();
    installMockYtGame({
      ads: {
        requestInterstitialAd: vi.fn(),
        requestRewardedAd: vi.fn().mockRejectedValue(new Error('No fill')),
      },
    });
    const bridge = new PlatformBridge({ onPause, onResume, onAudioChange: () => {} });
    const earned = await bridge.showRewarded('rescue-shield-01');
    expect(earned).toBe(false);
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it('initializes Playgama Bridge, loads/saves storage, sends game_ready & score, and handles rewarded ads', async () => {
    const adListeners = new Map<string, Array<(state: string) => void>>();
    const platformListeners = new Map<string, Array<(arg: boolean) => void>>();
    const messages: string[] = [];
    const saved: Record<string, string> = {};
    const scores: Array<{ id: string; score: number }> = [];

    const mockPlaygama = {
      isInitialized: false,
      EVENT_NAME: {
        PAUSE_STATE_CHANGED: 'pause_state_changed',
        AUDIO_STATE_CHANGED: 'audio_state_changed',
        INTERSTITIAL_STATE_CHANGED: 'interstitial_state_changed',
        REWARDED_STATE_CHANGED: 'rewarded_state_changed',
      },
      PLATFORM_MESSAGE: { GAME_READY: 'game_ready' },
      initialize: vi.fn().mockImplementation(async () => {
        mockPlaygama.isInitialized = true;
      }),
      setGameLoadingProgress: vi.fn(),
      platform: {
        language: 'en',
        isAudioEnabled: false,
        on: (evt: string, cb: (arg: boolean) => void) => {
          platformListeners.set(evt, [...(platformListeners.get(evt) ?? []), cb]);
        },
        sendMessage: vi.fn().mockImplementation(async (m: string) => {
          messages.push(m);
        }),
      },
      storage: {
        get: vi.fn().mockResolvedValue(['{"v":1,"coins":880}']),
        set: vi.fn().mockImplementation(async (k: string | string[], v: string | string[]) => {
          const keys = Array.isArray(k) ? k : [k];
          const vals = Array.isArray(v) ? v : [v];
          keys.forEach((key, idx) => {
            saved[key] = vals[idx];
          });
        }),
        flush: vi.fn().mockResolvedValue(undefined),
      },
      leaderboards: {
        setScore: vi.fn().mockImplementation(async (id: string, score: number) => {
          scores.push({ id, score });
        }),
      },
      advertisement: {
        on: (evt: string, cb: (state: string) => void) => {
          adListeners.set(evt, [...(adListeners.get(evt) ?? []), cb]);
        },
        off: (evt: string, cb: (state: string) => void) => {
          adListeners.set(
            evt,
            (adListeners.get(evt) ?? []).filter((fn) => fn !== cb),
          );
        },
        showInterstitial: vi.fn().mockImplementation(() => {
          for (const cb of adListeners.get('interstitial_state_changed') ?? []) {
            cb('opened');
            cb('closed');
          }
        }),
        showRewarded: vi.fn().mockImplementation(() => {
          for (const cb of adListeners.get('rewarded_state_changed') ?? []) {
            cb('opened');
            cb('rewarded');
            cb('closed');
          }
        }),
      },
    };

    (globalThis as Record<string, any>).bridge = mockPlaygama;
    const onPause = vi.fn();
    const onResume = vi.fn();
    const onAudioChange = vi.fn();
    const pb = new PlatformBridge({ onPause, onResume, onAudioChange });

    expect(pb.platform).toBe('playgama');
    const raw = await pb.loadRawSave();
    expect(raw).toContain('880');
    expect(pb.isAudioEnabled()).toBe(false);
    expect(onAudioChange).toHaveBeenCalledWith(false);

    pb.signalGameReady();
    expect(messages).toContain('game_ready');

    await pb.writeRawSave('{"v":1,"coins":999}');
    expect(saved.abyssal_reel_save_v1).toContain('999');

    await pb.sendScore(265);
    expect(scores).toEqual([{ id: 'best_depth', score: 265 }]);

    const earned = await pb.showRewarded('double-haul-01');
    expect(earned).toBe(true);
    expect(onPause).toHaveBeenCalled();
    expect(onResume).toHaveBeenCalled();
  });
});
