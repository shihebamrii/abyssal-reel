import './styles/main.css';
import engravedIconUrl from './assets/ui/icon_engraved.png';
import { SpriteBank } from './assets/SpriteBank';
import { SoundEngine } from './audio/SoundEngine';
import {
  BOAT_SKINS,
  getAquariumCrewBonus,
  getDiveSpeedMps,
  getHookCapacity,
  getLineReachMeters,
  getMaxDepthMeters,
  getSkinById,
  getUpgradeCost,
  getValueMultiplier,
  parseSavePayload,
  STAGE_CONTRACTS,
  type SavePayload,
  type UpgradeKey,
} from './game/economy';
import { GameEngine, type HaulSummary } from './game/GameEngine';
import { FISH_SPECIES } from './game/species';
import { PlatformBridge } from './platform/PlatformBridge';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM element #${id}`);
  return el as T;
}

async function bootstrap(): Promise<void> {
  const appShell = byId<HTMLDivElement>('app');
  const canvas = byId<HTMLCanvasElement>('game-canvas');
  const surfaceDeck = byId<HTMLElement>('surface-deck');
  const pauseVeil = byId<HTMLDivElement>('pause-veil');
  const runBanner = byId<HTMLDivElement>('run-banner');

  const hudCoinsVal = byId<HTMLSpanElement>('hud-coins-val');
  const hudModeBadge = byId<HTMLSpanElement>('hud-mode-badge');
  const hudDepthVal = byId<HTMLElement>('hud-depth-val');
  const hudBestVal = byId<HTMLSpanElement>('hud-best-val');
  const hudCapacityPill = byId<HTMLDivElement>('hud-capacity-pill');
  const hudHookVal = byId<HTMLSpanElement>('hud-hook-val');
  const contractChip = byId<HTMLDivElement>('contract-chip');
  const crewChip = byId<HTMLSpanElement>('crew-chip');
  const heroEmblem = byId<HTMLImageElement>('hero-emblem');
  const btnDestinationPill = byId<HTMLButtonElement>('btn-destination-pill');
  const destChipText = byId<HTMLSpanElement>('dest-chip-text');
  const powerMeter = byId<HTMLDivElement>('power-meter');
  const powerNeedle = byId<HTMLDivElement>('power-needle');

  const btnCast = byId<HTMLButtonElement>('btn-cast');
  const btnDiveBoost = byId<HTMLButtonElement>('btn-dive-boost');
  const btnMagnetBoost = byId<HTMLButtonElement>('btn-magnet-boost');
  const btnMagnetLabel = byId<HTMLSpanElement>('btn-magnet-label');
  const btnCodex = byId<HTMLButtonElement>('btn-codex');
  const btnSkins = byId<HTMLButtonElement>('btn-skins');
  const skinsReadyDot = byId<HTMLSpanElement>('skins-ready-dot');
  const btnSettings = byId<HTMLButtonElement>('btn-settings');
  const btnMute = byId<HTMLButtonElement>('btn-mute');
  const controlsHint = byId<HTMLParagraphElement>('controls-hint');

  // Wire engraved metallic emblem directly into both hero crest and browser tab favicon (100% bundled offline)
  heroEmblem.src = engravedIconUrl;
  document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', engravedIconUrl);

  const upgDepthBtn = byId<HTMLButtonElement>('upg-depth');
  const upgDepthStat = byId<HTMLElement>('upg-depth-stat');
  const upgDepthCost = byId<HTMLSpanElement>('upg-depth-cost');

  const upgCapBtn = byId<HTMLButtonElement>('upg-capacity');
  const upgCapStat = byId<HTMLElement>('upg-capacity-stat');
  const upgCapCost = byId<HTMLSpanElement>('upg-capacity-cost');

  const upgValBtn = byId<HTMLButtonElement>('upg-value');
  const upgValStat = byId<HTMLElement>('upg-value-stat');
  const upgValCost = byId<HTMLSpanElement>('upg-value-cost');

  const upgSpdBtn = byId<HTMLButtonElement>('upg-speed');
  const upgSpdStat = byId<HTMLElement>('upg-speed-stat');
  const upgSpdCost = byId<HTMLSpanElement>('upg-speed-cost');

  const dialogSummary = byId<HTMLDialogElement>('dialog-summary');
  const sumCastRating = byId<HTMLSpanElement>('sum-cast-rating');
  const sumDepth = byId<HTMLElement>('sum-depth');
  const sumCount = byId<HTMLElement>('sum-count');
  const sumCoins = byId<HTMLElement>('sum-coins');
  const sumBonuses = byId<HTMLParagraphElement>('sum-bonuses');
  const sumNewSpecies = byId<HTMLDivElement>('sum-new-species');
  const sumCatchList = byId<HTMLDivElement>('sum-catch-list');
  const sumContractNote = byId<HTMLDivElement>('sum-contract-note');
  const btnSellNormal = byId<HTMLButtonElement>('btn-sell-normal');
  const btnSellDouble = byId<HTMLButtonElement>('btn-sell-double');
  const btnSellDoubleLabel = byId<HTMLSpanElement>('btn-sell-double-label');

  const dialogRescue = byId<HTMLDialogElement>('dialog-rescue');
  const rescueDesc = byId<HTMLParagraphElement>('rescue-desc');
  const rescueTimerFill = byId<HTMLDivElement>('rescue-timer-fill');
  const btnRescueSkip = byId<HTMLButtonElement>('btn-rescue-skip');
  const btnRescueAd = byId<HTMLButtonElement>('btn-rescue-ad');

  const dialogCodex = byId<HTMLDialogElement>('dialog-codex');
  const btnCodexClose = byId<HTMLButtonElement>('btn-codex-close');
  const codexProgress = byId<HTMLParagraphElement>('codex-progress');
  const codexGrid = byId<HTMLDivElement>('codex-grid');

  const dialogSkins = byId<HTMLDialogElement>('dialog-skins');
  const btnSkinsClose = byId<HTMLButtonElement>('btn-skins-close');
  const skinsGrid = byId<HTMLDivElement>('skins-grid');

  const dialogSettings = byId<HTMLDialogElement>('dialog-settings');
  const btnSettingsClose = byId<HTMLButtonElement>('btn-settings-close');
  const btnSettingsDone = byId<HTMLButtonElement>('btn-settings-done');
  const rangeSfx = byId<HTMLInputElement>('range-sfx');
  const rangeAmbience = byId<HTMLInputElement>('range-ambience');

  const sprites = new SpriteBank();
  const sound = new SoundEngine();
  let save: SavePayload = parseSavePayload('');
  let pendingSummary: HaulSummary | null = null;
  let rescueCountdownId: number | null = null;
  let isClosingHaul = false;
  let engine!: GameEngine;

  const bridge = new PlatformBridge({
    onPause: () => {
      pauseVeil.hidden = false;
      engine?.setHostPaused(true);
    },
    onResume: () => {
      pauseVeil.hidden = true;
      engine?.setHostPaused(false);
    },
    onAudioChange: (enabled) => {
      sound.setHostAudioEnabled(enabled);
    },
  });

  await bridge.init();

  const platformLang = bridge.getLanguage().toLowerCase();
  document.documentElement.lang = platformLang.startsWith('en') ? 'en' : 'en';

  const deviceType = bridge.getDeviceType();
  const isTouchDevice = deviceType === 'mobile' || deviceType === 'tablet';
  const rewardedSupported = bridge.isRewardedSupported();

  controlsHint.textContent = isTouchDevice
    ? 'Drag left or right to steer • Tap to cast & hold boost'
    : 'Move mouse or A/D to steer • Space or Hold Click to cast & boost';
  btnMagnetBoost.hidden = !rewardedSupported;

  sound.setHostAudioEnabled(bridge.isAudioEnabled());

  // 30-second bounded performance telemetry sampler during active gameplay
  const perfFrames: number[] = [];
  let perfWindowStartMs = performance.now();
  let perfActiveMs = 0;

  function flushPerformanceSample(nowMs: number): void {
    const count = perfFrames.length;
    if (count < 10) return;
    const sorted = [...perfFrames].sort((a, b) => a - b);
    const pick = (p: number) => sorted[Math.min(count - 1, Math.floor(p * (count - 1)))];
    const p50 = pick(0.5);
    const p95 = pick(0.95);
    const p99 = pick(0.99);
    const maxMs = sorted[count - 1];
    const avgMs = perfActiveMs / count;
    const fpsAvg = avgMs > 0 ? Math.min(240, Math.round((1000 / avgMs) * 10) / 10) : 60;
    const fpsP10 = p95 > 0 ? Math.min(240, Math.round((1000 / p95) * 10) / 10) : 60;

    let over50 = 0;
    let over100 = 0;
    let over250 = 0;
    let over500 = 0;
    let over1000 = 0;
    for (const ms of sorted) {
      if (ms > 50) over50 += 1;
      if (ms > 100) over100 += 1;
      if (ms > 250) over250 += 1;
      if (ms > 500) over500 += 1;
      if (ms > 1000) over1000 += 1;
    }

    bridge.trackEvent('performance_sample', {
      target_fps: 60,
      window_ms: Math.round(nowMs - perfWindowStartMs),
      active_ms: Math.round(perfActiveMs),
      frame_count: count,
      fps_avg: fpsAvg,
      fps_p10: fpsP10,
      frame_time_p50_ms: Math.round(p50 * 10) / 10,
      frame_time_p95_ms: Math.round(p95 * 10) / 10,
      frame_time_p99_ms: Math.round(p99 * 10) / 10,
      frame_time_max_ms: Math.round(maxMs * 10) / 10,
      frames_over_50ms: over50,
      frames_over_100ms: over100,
      frames_over_250ms: over250,
      frames_over_500ms: over500,
      frames_over_1000ms: over1000,
      game_version: '1.0.2',
    });

    perfFrames.length = 0;
    perfWindowStartMs = nowMs;
    perfActiveMs = 0;
  }

  engine = new GameEngine(
    canvas,
    sprites,
    save,
    sound,
    {
      onPhaseChange: (phase) => {
        surfaceDeck.hidden = phase !== 'idle';
        hudCapacityPill.hidden = phase !== 'reeling';
        btnDiveBoost.hidden = phase !== 'diving' || !isTouchDevice;
        if (phase === 'diving') {
          bridge.trackEvent('progression_started', {
            step_id: save.endlessUnlocked ? 'endless_abyss' : `contract_${save.contractIndex + 1}`,
            step_index: save.contractIndex + 1,
            vessel_id: save.equippedSkin,
          });
        }
      },
      onHudUpdate: (depthMeters, caughtCount, capacity) => {
        hudDepthVal.textContent = `${depthMeters}m`;
        hudHookVal.textContent = `${caughtCount}/${capacity}`;
      },
      onCastPowerUpdate: (power01) => {
        powerNeedle.style.left = `${(power01 * 100).toFixed(1)}%`;
      },
      onBanner: (text) => {
        if (text) {
          runBanner.textContent = text;
          runBanner.hidden = false;
        } else {
          runBanner.hidden = true;
        }
      },
      onRescueOffer: (depthMeters, bestFishName) => openRescueModal(depthMeters, bestFishName),
      onHaulComplete: (summary) => openSummaryModal(summary),
      onFrameObserved: (frameMs) => {
        perfFrames.push(frameMs);
        perfActiveMs += frameMs;
        const nowMs = performance.now();
        if (nowMs - perfWindowStartMs >= 30_000) {
          flushPerformanceSample(nowMs);
        }
      },
    },
    () => {
      bridge.signalFirstFrameReady();
    },
  );

  if (bridge.platform !== 'playgama') {
    // Render immediately on YouTube / standalone so firstFrameReady fires promptly
    engine.startLoop();
  } else {
    bridge.setLoadingProgress(25);
  }

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      engine.destroy();
    });
    import.meta.hot.accept(() => {
      location.reload();
    });
  }

  const handleResize = () => {
    engine.resize(appShell.clientWidth || window.innerWidth, appShell.clientHeight || window.innerHeight);
  };
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(handleResize);
    observer.observe(appShell);
  }
  window.addEventListener('resize', handleResize);

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dlg of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dlg.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, dlg);
      });
      dlg.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dlg)) {
          dlg.close();
        }
      });
    }
  }

  for (const mandatoryDlg of [dialogSummary, dialogRescue]) {
    mandatoryDlg.addEventListener('cancel', (e) => e.preventDefault());
  }
  for (const dlg of [dialogSummary, dialogRescue, dialogCodex, dialogSkins, dialogSettings]) {
    dlg.addEventListener('close', () => {
      dlg.returnValue = '';
      if (!document.querySelector('dialog[open]')) {
        engine.setModalPaused(false);
      }
    });
  }

  // Load sprites + cloud save BEFORE firing gameReady()
  const [, rawSave] = await Promise.all([sprites.loadAll(), bridge.loadRawSave()]);
  if (bridge.platform === 'playgama') {
    bridge.setLoadingProgress(85);
  }
  save = parseSavePayload(rawSave);
  engine.updateSave(save);
  sound.setUserMuted(save.muted);
  sound.setVolumes(save.sfxVol, save.ambienceVol);
  rangeSfx.value = String(save.sfxVol);
  rangeAmbience.value = String(save.ambienceVol);
  syncUi();
  btnCast.disabled = false;
  if (bridge.platform === 'playgama') {
    engine.startLoop();
  }
  bridge.signalGameReady();

  function syncUi(): void {
    btnMute.dataset.muted = String(save.muted);
    btnMute.setAttribute('aria-pressed', String(save.muted));
    btnMute.setAttribute('aria-label', save.muted ? 'Unmute Audio' : 'Mute Audio');
    const activeSkin = getSkinById(save.equippedSkin);
    hudCoinsVal.textContent = save.coins.toLocaleString();
    hudDepthVal.textContent = `${activeSkin.startDepthMeters}m`;
    hudBestVal.textContent = `Best ${save.bestDepth}m`;
    destChipText.textContent = `${activeSkin.destinationName} (${activeSkin.startDepthMeters}m+) ▾`;

    const crewBonus = getAquariumCrewBonus(save.discoveredIds.length);
    if (crewBonus > 0) {
      crewChip.textContent = `+${crewBonus} Trophy Crew Bonus/cast`;
      crewChip.hidden = false;
    } else {
      crewChip.hidden = true;
    }

    if (save.endlessUnlocked) {
      hudModeBadge.textContent = 'ENDLESS ABYSS';
      contractChip.textContent = `Endless Abyss Unlocked • Best ${save.bestDepth}m`;
    } else {
      const contract = STAGE_CONTRACTS[Math.min(save.contractIndex, STAGE_CONTRACTS.length - 1)];
      hudModeBadge.textContent = `STAGE ${save.contractIndex + 1}/10`;
      contractChip.textContent = `Contract ${save.contractIndex + 1}/10 • ${contract.label} (+${contract.rewardCoins})`;
    }

    const armed = engine.isMagnetArmed();
    btnMagnetBoost.disabled = armed;
    btnMagnetLabel.textContent = armed ? 'Magnet Ready!' : 'Magnet Lure';

    const dCost = getUpgradeCost('depth', save.upgrades.depth);
    const totalDepth = getMaxDepthMeters(save.upgrades.depth, save.equippedSkin);
    const lineReach = getLineReachMeters(save.upgrades.depth);
    upgDepthStat.textContent =
      activeSkin.startDepthMeters > 0 ? `${totalDepth}m (+${lineReach}m)` : `${totalDepth}m`;
    upgDepthCost.textContent = String(dCost);
    upgDepthBtn.disabled = save.coins < dCost;
    upgDepthBtn.classList.toggle('affordable', save.coins >= dCost);

    const cCost = getUpgradeCost('capacity', save.upgrades.capacity);
    upgCapStat.textContent = String(getHookCapacity(save.upgrades.capacity, save.equippedSkin));
    upgCapCost.textContent = String(cCost);
    upgCapBtn.disabled = save.coins < cCost;
    upgCapBtn.classList.toggle('affordable', save.coins >= cCost);

    const vCost = getUpgradeCost('value', save.upgrades.value);
    upgValStat.textContent = `${getValueMultiplier(save.upgrades.value, save.equippedSkin)}x`;
    upgValCost.textContent = String(vCost);
    upgValBtn.disabled = save.coins < vCost;
    upgValBtn.classList.toggle('affordable', save.coins >= vCost);

    const sCost = getUpgradeCost('speed', save.upgrades.speed);
    upgSpdStat.textContent = `Lv ${save.upgrades.speed} (${Math.round(getDiveSpeedMps(save.upgrades.speed))}m/s)`;
    upgSpdCost.textContent = String(sCost);
    upgSpdBtn.disabled = save.coins < sCost;
    upgSpdBtn.classList.toggle('affordable', save.coins >= sCost);

    const canBuyVessel = BOAT_SKINS.some(
      (s) => !save.unlockedSkins.includes(s.id) && save.coins >= s.coinCost,
    );
    skinsReadyDot.hidden = !canBuyVessel;
  }

  async function persistSave(): Promise<void> {
    engine.updateSave(save);
    syncUi();
    await bridge.writeRawSave(JSON.stringify(save));
  }

  async function buyUpgrade(key: UpgradeKey): Promise<void> {
    sound.unlock();
    const cost = getUpgradeCost(key, save.upgrades[key]);
    if (save.coins < cost) return;
    save.coins -= cost;
    save.upgrades[key] += 1;
    sound.playUpgrade();
    bridge.trackEvent('upgrade_purchased', {
      upgrade_id: key,
      level: save.upgrades[key],
      cost,
    });
    await persistSave();
  }

  function openRescueModal(depthMeters: number, bestFishName: string): void {
    engine.setModalPaused(true);
    rescueDesc.textContent = `Ambush at ${depthMeters}m! Protect your ${bestFishName} & full catch with an emergency shield?`;
    btnRescueAd.hidden = !rewardedSupported;
    rescueTimerFill.style.transition = 'none';
    rescueTimerFill.style.transform = 'scaleX(1)';
    dialogRescue.showModal();
    void rescueTimerFill.offsetWidth;

    requestAnimationFrame(() => {
      rescueTimerFill.style.transition = 'transform 6s linear';
      rescueTimerFill.style.transform = 'scaleX(0)';
    });

    if (rescueCountdownId !== null) window.clearTimeout(rescueCountdownId);
    rescueCountdownId = window.setTimeout(() => {
      if (dialogRescue.open) {
        dialogRescue.close();
        engine.dropOneFishAndResume();
      }
    }, 6000);
  }

  btnRescueSkip.addEventListener('click', () => {
    sound.playClick();
    if (rescueCountdownId !== null) window.clearTimeout(rescueCountdownId);
    dialogRescue.close();
    bridge.trackEvent('progression_failed', {
      step_id: 'hazard_ambush',
      shield_used: false,
    });
    engine.dropOneFishAndResume();
  });

  btnRescueAd.addEventListener('click', async () => {
    sound.playClick();
    if (rescueCountdownId !== null) window.clearTimeout(rescueCountdownId);
    btnRescueAd.disabled = true;
    btnRescueSkip.disabled = true;
    const earned = await bridge.showRewarded('rescue-shield-01');
    btnRescueAd.disabled = false;
    btnRescueSkip.disabled = false;
    dialogRescue.close();

    if (earned) {
      engine.grantRescueShield();
    } else {
      bridge.trackEvent('progression_failed', {
        step_id: 'hazard_ambush',
        shield_used: false,
      });
      engine.dropOneFishAndResume();
    }
  });

  function openSummaryModal(summary: HaulSummary): void {
    pendingSummary = summary;
    engine.setModalPaused(true);

    sumCastRating.textContent = summary.castRating;
    sumDepth.textContent = `${summary.maxDepthMeters}m`;
    sumCount.textContent = String(summary.caughtFish.length);
    sumCoins.textContent = `+${summary.totalValue}`;

    const extras: string[] = [];
    if (summary.diveBonusCoins > 0) extras.push(`Dive Gold +${summary.diveBonusCoins}`);
    if (summary.comboBonusCoins > 0) extras.push(`Combo Bonus +${summary.comboBonusCoins}`);
    if (summary.crewBonusCoins > 0) extras.push(`Crew Tank +${summary.crewBonusCoins}`);
    if (extras.length > 0) {
      sumBonuses.textContent = extras.join(' • ');
      sumBonuses.hidden = false;
    } else {
      sumBonuses.hidden = true;
    }

    if (summary.newlyDiscovered.length > 0) {
      sumNewSpecies.textContent = `New Codex Discovery: ${summary.newlyDiscovered.map((f) => f.name).join(', ')}!`;
      sumNewSpecies.hidden = false;
    } else {
      sumNewSpecies.hidden = true;
    }

    sumCatchList.innerHTML = '';
    const counts = new Map<string, { qty: number; url: string }>();
    for (const sp of summary.caughtFish) {
      const existing = counts.get(sp.name);
      counts.set(sp.name, {
        qty: (existing?.qty ?? 0) + 1,
        url: sprites.getUrl(sp.spriteKey),
      });
    }
    if (counts.size === 0) {
      const chip = document.createElement('span');
      chip.className = 'catch-chip';
      chip.textContent = 'Expedition Scrap';
      sumCatchList.appendChild(chip);
    } else {
      for (const [name, info] of counts.entries()) {
        const chip = document.createElement('span');
        chip.className = 'catch-chip';
        const img = document.createElement('img');
        img.src = info.url;
        img.alt = '';
        const txt = document.createTextNode(`${name} x${info.qty}`);
        chip.append(img, txt);
        sumCatchList.appendChild(chip);
      }
    }

    if (!save.endlessUnlocked) {
      const contract = STAGE_CONTRACTS[Math.min(save.contractIndex, STAGE_CONTRACTS.length - 1)];
      if (summary.maxDepthMeters >= contract.targetDepth) {
        sumContractNote.textContent = `Contract Completed: ${contract.label} (+${contract.rewardCoins} Bonus Coins!)`;
        sumContractNote.hidden = false;
      } else {
        sumContractNote.hidden = true;
      }
    } else {
      sumContractNote.hidden = true;
    }

    if (rewardedSupported && summary.totalValue >= 20) {
      btnSellDoubleLabel.textContent = `2x Coins (+${summary.totalValue * 2})`;
      btnSellDouble.hidden = false;
    } else {
      btnSellDouble.hidden = true;
    }

    dialogSummary.showModal();
  }

  async function finalizeHaul(multiplier: number): Promise<void> {
    if (!pendingSummary || isClosingHaul) return;
    isClosingHaul = true;
    const summary = pendingSummary;

    try {
      save.casts += 1;
      save.totalCaught += summary.caughtFish.length;
      save.coins += summary.totalValue * multiplier;
      if (summary.maxDepthMeters > save.bestDepth) {
        save.bestDepth = summary.maxDepthMeters;
      }
      if (summary.totalValue * multiplier > save.bestHaul) {
        save.bestHaul = summary.totalValue * multiplier;
      }
      for (const sp of summary.caughtFish) {
        save.codexCounts[sp.id] = (save.codexCounts[sp.id] ?? 0) + 1;
        if (!save.discoveredIds.includes(sp.id)) {
          save.discoveredIds.push(sp.id);
        }
      }

      while (!save.endlessUnlocked && save.contractIndex < STAGE_CONTRACTS.length) {
        const contract = STAGE_CONTRACTS[save.contractIndex];
        if (summary.maxDepthMeters >= contract.targetDepth) {
          save.coins += contract.rewardCoins;
          save.contractIndex += 1;
          if (save.contractIndex >= STAGE_CONTRACTS.length) {
            save.endlessUnlocked = true;
          }
        } else {
          break;
        }
      }

      await persistSave();
      await bridge.sendScore(save.bestDepth);
      bridge.trackEvent('progression_completed', {
        step_id: save.endlessUnlocked ? 'endless_abyss' : `contract_${Math.min(save.contractIndex, STAGE_CONTRACTS.length)}`,
        step_index: save.contractIndex,
        depth_m: summary.maxDepthMeters,
        fish_count: summary.caughtFish.length,
        haul_coins: summary.totalValue * multiplier,
      });

      dialogSummary.close();
      pendingSummary = null;
      engine.resetToIdle();

      if (multiplier === 1) {
        await bridge.showInterstitial(save.casts);
      }
    } finally {
      isClosingHaul = false;
    }
  }

  btnSellNormal.addEventListener('click', () => {
    sound.playClick();
    void finalizeHaul(1);
  });

  btnSellDouble.addEventListener('click', async () => {
    sound.playClick();
    btnSellDouble.disabled = true;
    btnSellNormal.disabled = true;
    const earned = await bridge.showRewarded('double-haul-01');
    btnSellDouble.disabled = false;
    btnSellNormal.disabled = false;
    if (earned) {
      await finalizeHaul(2);
    }
  });

  function renderCodex(): void {
    const crewBonus = getAquariumCrewBonus(save.discoveredIds.length);
    codexProgress.textContent = `${save.discoveredIds.length} / ${FISH_SPECIES.length} Species Discovered • Crew Bonus: +${crewBonus} Coins/Cast`;
    codexGrid.innerHTML = '';

    for (const sp of FISH_SPECIES) {
      const unlocked = save.discoveredIds.includes(sp.id);
      const count = save.codexCounts[sp.id] ?? 0;
      const card = document.createElement('article');
      card.className = `codex-card${unlocked ? '' : ' locked'}`;

      const sprBox = document.createElement('div');
      sprBox.className = 'card-sprite-box';
      const img = document.createElement('img');
      img.src = sprites.getUrl(sp.spriteKey);
      img.alt = unlocked ? sp.name : 'Undiscovered sea creature silhouette';
      sprBox.appendChild(img);

      const badge = document.createElement('span');
      badge.className = `rarity-tag ${sp.rarity}`;
      badge.textContent = sp.rarity;

      const name = document.createElement('strong');
      name.textContent = unlocked ? sp.name : 'Unknown Species';

      const desc = document.createElement('p');
      desc.className = 'dialog-copy small';
      desc.textContent = unlocked
        ? `${sp.tagline} (${sp.minDepth}m+ • ${sp.baseValue} base • Caught: ${count})`
        : `Dive to ${sp.minDepth}m+ to discover.`;

      card.append(sprBox, badge, name, desc);
      codexGrid.appendChild(card);
    }
  }

  function renderSkins(): void {
    skinsGrid.innerHTML = '';
    for (const skin of BOAT_SKINS) {
      const unlocked = save.unlockedSkins.includes(skin.id);
      const equipped = save.equippedSkin === skin.id;
      const shards = save.skinShards[skin.id] ?? 0;

      const card = document.createElement('article');
      card.className = 'skin-card';

      const sprBox = document.createElement('div');
      sprBox.className = 'card-sprite-box';
      const img = document.createElement('img');
      img.src = sprites.getUrl(skin.spriteKey);
      img.alt = skin.name;
      sprBox.appendChild(img);

      const destTier =
        skin.startDepthMeters >= 300
          ? 'abyssal'
          : skin.startDepthMeters >= 180
            ? 'epic'
            : skin.startDepthMeters > 0
              ? 'rare'
              : '';
      const destBadge = document.createElement('span');
      destBadge.className = destTier ? `rarity-tag ${destTier}` : 'rarity-tag';
      destBadge.textContent = `${skin.destinationName} • ${skin.startDepthMeters}m+`;

      const title = document.createElement('strong');
      title.textContent = skin.name;

      const perk = document.createElement('p');
      perk.className = 'dialog-copy small';
      perk.textContent = `${skin.destinationDesc} • ${skin.perkLabel}`;

      const actions = document.createElement('div');
      actions.className = 'skin-actions';

      if (unlocked) {
        const equipBtn = document.createElement('button');
        equipBtn.type = 'button';
        equipBtn.className = equipped ? 'primary-cta' : 'secondary-cta';
        equipBtn.disabled = equipped;
        equipBtn.textContent = equipped ? 'Sailing Here' : `Sail to ${skin.destinationName}`;
        equipBtn.addEventListener('click', async () => {
          sound.playClick();
          save.equippedSkin = skin.id;
          await persistSave();
          renderSkins();
        });
        actions.appendChild(equipBtn);
      } else {
        const buyBtn = document.createElement('button');
        buyBtn.type = 'button';
        buyBtn.className = 'secondary-cta';
        buyBtn.disabled = save.coins < skin.coinCost;
        buyBtn.textContent = `Buy & Sail (${skin.coinCost} Coins)`;
        buyBtn.addEventListener('click', async () => {
          if (save.coins < skin.coinCost) return;
          save.coins -= skin.coinCost;
          save.unlockedSkins.push(skin.id);
          save.equippedSkin = skin.id;
          sound.playUpgrade();
          await persistSave();
          renderSkins();
        });

        if (rewardedSupported) {
          const shardBtn = document.createElement('button');
          shardBtn.type = 'button';
          shardBtn.className = 'reward-cta';
          shardBtn.textContent = `AD Shard (${shards}/${skin.shardTarget})`;
          shardBtn.addEventListener('click', async () => {
            sound.playClick();
            shardBtn.disabled = true;
            const earned = await bridge.showRewarded(`skin-shard-${skin.id}`);
            shardBtn.disabled = false;
            if (earned) {
              const nextCount = (save.skinShards[skin.id] ?? 0) + 1;
              save.skinShards[skin.id] = nextCount;
              if (nextCount >= skin.shardTarget) {
                save.unlockedSkins.push(skin.id);
                save.equippedSkin = skin.id;
                sound.playUpgrade();
                bridge.trackEvent('vessel_unlocked', { vessel_id: skin.id, method: 'ad_shard' });
              }
              await persistSave();
              renderSkins();
            }
          });
          actions.append(buyBtn, shardBtn);
        } else {
          actions.append(buyBtn);
        }
      }

      card.append(sprBox, destBadge, title, perk, actions);
      skinsGrid.appendChild(card);
    }
  }

  btnCast.addEventListener('click', () => {
    sound.unlock();
    engine.startCast();
  });

  powerMeter.addEventListener('click', () => {
    sound.unlock();
    engine.startCast();
  });

  btnDiveBoost.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sound.unlock();
    engine.setDiveBoostHeld(true);
  });
  const releaseDiveBoost = () => engine.setDiveBoostHeld(false);
  btnDiveBoost.addEventListener('pointerup', releaseDiveBoost);
  btnDiveBoost.addEventListener('pointercancel', releaseDiveBoost);
  btnDiveBoost.addEventListener('pointerleave', releaseDiveBoost);

  btnMagnetBoost.addEventListener('click', async () => {
    sound.playClick();
    if (engine.isMagnetArmed()) return;
    btnMagnetBoost.disabled = true;
    const earned = await bridge.showRewarded('precast-magnet-01');
    if (earned) {
      engine.armMagnetBoost();
      sound.playShieldActivate();
    }
    syncUi();
  });

  upgDepthBtn.addEventListener('click', () => void buyUpgrade('depth'));
  upgCapBtn.addEventListener('click', () => void buyUpgrade('capacity'));
  upgValBtn.addEventListener('click', () => void buyUpgrade('value'));
  upgSpdBtn.addEventListener('click', () => void buyUpgrade('speed'));

  btnMute.addEventListener('click', () => {
    save.muted = !save.muted;
    sound.setUserMuted(save.muted);
    if (!save.muted) {
      sound.playClick();
    }
    bridge.trackEvent('settings_changed', { setting: 'muted', value: save.muted });
    void persistSave();
  });

  btnCodex.addEventListener('click', () => {
    sound.playClick();
    engine.setModalPaused(true);
    renderCodex();
    dialogCodex.showModal();
  });
  btnCodexClose.addEventListener('click', () => {
    sound.playClick();
    dialogCodex.close();
  });

  const openVesselsModal = () => {
    sound.playClick();
    engine.setModalPaused(true);
    renderSkins();
    dialogSkins.showModal();
  };
  btnSkins.addEventListener('click', openVesselsModal);
  btnDestinationPill.addEventListener('click', openVesselsModal);
  btnSkinsClose.addEventListener('click', () => {
    sound.playClick();
    dialogSkins.close();
  });

  btnSettings.addEventListener('click', () => {
    sound.playClick();
    engine.setModalPaused(true);
    dialogSettings.showModal();
  });
  btnSettingsClose.addEventListener('click', () => {
    sound.playClick();
    dialogSettings.close();
  });
  btnSettingsDone.addEventListener('click', () => {
    sound.playClick();
    dialogSettings.close();
  });

  rangeSfx.addEventListener('input', () => {
    save.sfxVol = Number(rangeSfx.value);
    sound.setVolumes(save.sfxVol, save.ambienceVol);
  });
  rangeSfx.addEventListener('change', () => void persistSave());

  rangeAmbience.addEventListener('input', () => {
    save.ambienceVol = Number(rangeAmbience.value);
    sound.setVolumes(save.sfxVol, save.ambienceVol);
  });
  rangeAmbience.addEventListener('change', () => void persistSave());
}

void bootstrap();
