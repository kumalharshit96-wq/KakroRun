import {
  ActiveMemePopup,
  AudioEventKey,
  BotId,
  BuiltInAudioKey,
  DirectHudRefs,
  EffectiveQuality,
  GAME_CONSTANTS,
  GamePhase,
  GraphicsPreset,
  HudSnapshot,
  LaneIndex,
  ObstacleKind,
  PowerUpKind,
  RunnerMatchStats,
} from './types';
import { AUDIO_BEAT_LABELS, KO_MEME_COPY } from './memeEvents';
import { soundEngine } from './audio';
import { buildMatchBreakdown, loadBestScore, saveBestScore } from './storage';
import { getQualityProfile, loadGraphicsPreset, resolveQuality, saveGraphicsPreset } from './perf';

const OBS_POOL_SIZE = 24;
const KAKRA_POOL_SIZE = 32;
const PU_POOL_SIZE = 6;
const PARTICLE_POOL_SIZE = 48;
const POPUP_POOL_SIZE = 4;
const BOT_AI_INTERVAL = 1 / 16; // ~16 Hz throttled AI
const LANES: readonly LaneIndex[] = [-1, 0, 1];
const OBS_KINDS: readonly ObstacleKind[] = ['crate', 'roadblock', 'cone', 'gantry', 'rickshaw'];

interface Obs2D {
  active: boolean;
  poolIndex: number;
  spawnGen: number;
  lane: LaneIndex;
  z: number;
  kind: ObstacleKind;
  hit: boolean;
  smashed: boolean;
  nearMissChecked: boolean;
}

interface Kakra2D {
  active: boolean;
  poolIndex: number;
  spawnGen: number;
  lane: LaneIndex;
  z: number;
  y: number;
  taken: boolean;
}

interface PowerUp2D {
  active: boolean;
  poolIndex: number;
  spawnGen: number;
  lane: LaneIndex;
  z: number;
  kind: PowerUpKind;
  taken: boolean;
}

interface Particle2D {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

interface PopupSlot {
  active: boolean;
  life: number;
  maxLife: number;
  yOffset: number;
  laneFrac: number;
}

interface BotState2D {
  id: BotId;
  name: string;
  color: string;
  lane: LaneIndex;
  laneX: number;
  zOffset: number;
  targetZOffset: number;
  y: number;
  vy: number;
  slideTimer: number;
  lives: number;
  invulnTimer: number;
  helmetTimer: number;
  scootyTimer: number;
  meters: number;
  kakra: number;
  smashes: number;
  nearMisses: number;
  thokars: number;
  helmetRuns: number;
  scootyRuns: number;
  status: 'alive' | 'ko';
  koFallTimer: number;
  decisionTimer: number;
  paceMult: number;
  touchedObsGen: Int32Array;
  nearMissedObsGen: Int32Array;
  takenKakraGen: Int32Array;
  takenPowerUpGen: Int32Array;
}

export interface RunnerController {
  start: () => void;
  retry: () => void;
  returnToMenu: () => void;
  togglePause: () => void;
  shiftLane: (dir: -1 | 1) => void;
  jump: () => void;
  slide: () => void;
  toggleShadows: () => void;
  setGraphicsPreset: (preset: GraphicsPreset) => void;
  toggleFps: () => void;
  toggleMute: () => void;
  setVolume: (vol: number) => void;
  toggleBgmMute: () => void;
  setBgmVolume: (vol: number) => void;
  testAudio: () => BuiltInAudioKey | null;
  setDirectHudRefs: (refs: DirectHudRefs) => void;
  setCallbacks: (
    onHud: (hud: HudSnapshot) => void,
    onGameOver: (meters: number, kakra: number, matchResults: RunnerMatchStats[]) => void
  ) => void;
  dispose: () => void;
}

/**
 * Optimized 2D Canvas perspective fallback runner.
 * Zero allocations inside RAF, object-pooled entities, 100ms input buffer,
 * fixed-timestep physics (dt <= 0.05, max 4 substeps), cached DOM HUD updates.
 */
export function createCanvas2DFallback(container: HTMLElement): RunnerController {
  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  container.innerHTML = '';
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d', { alpha: false })!;

  let onHud: (hud: HudSnapshot) => void = () => {};
  let onGameOver: (meters: number, kakra: number, matchResults: RunnerMatchStats[]) => void = () => {};
  let hudRefs: DirectHudRefs | null = null;

  let graphicsPreset: GraphicsPreset = loadGraphicsPreset();
  let effectiveQuality: EffectiveQuality = resolveQuality(graphicsPreset);
  let profile = getQualityProfile(effectiveQuality);
  let autoSteppedDown = false;
  let autoSampleFrames = 0;
  let autoSampleTime = 0;
  let showFps = false;
  let fpsFrames = 0;
  let fpsTime = 0;

  let phase: GamePhase = 'title';
  let lane: LaneIndex = 0;
  let laneX = 0;
  let playerY = 0;
  let playerVy = 0;
  let slideTimer = 0;
  let speed: number = GAME_CONSTANTS.BASE_SPEED;
  let meters = 0;
  let kakra = 0;
  let lives: number = GAME_CONSTANTS.MAX_LIVES;
  let combo = 0;
  let comboTimer = 0;
  let smashCount = 0;
  let playerNearMisses = 0;
  let playerThokars = 0;
  let playerHelmetRuns = 0;
  let playerScootyRuns = 0;
  let invulnTimer = 0;
  let helmetTimer = 0;
  let scootyTimer = 0;
  let koTimer = 0;
  let slowMoTimer = 0;
  let hitstop = 0;
  let shake = 0;
  let hitFlash = 0;
  let damageToken = 0;
  let memeToken = 0;
  let activeMeme: ActiveMemePopup | null = null;
  let spawnTimer = 0.8;
  let powerUpSpawnTimer = 5.5;
  let lastNearMissAt = -Infinity;
  let lastNearMissMeters = -Infinity;
  let animTime = 0;
  let rafId = 0;
  let lastTs = performance.now();
  let accumulator = 0;
  let viewW = 360;
  let viewH = 640;
  let best = loadBestScore();
  let genCounter = 1;

  // 100ms zero-latency input buffer
  let pendingLaneDir: -1 | 0 | 1 = 0;
  let pendingLaneAt = -Infinity;
  let pendingJumpAt = -Infinity;
  let pendingSlideAt = -Infinity;

  // Cached DOM string trackers to prevent redundant textContent writes
  let lastDomMeters = -1;
  let lastDomKakra = -1;
  let lastDomCombo = -1;
  let lastDomHelmet = -1;
  let lastDomScooty = -1;
  let lastDomKK = '';
  let lastDomBK = '';

  // Reusable projection object (zero allocation in loop)
  const _proj = { x: 0, y: 0, s: 1 };

  // Pre-allocated pools
  const obsPool: Obs2D[] = [];
  for (let i = 0; i < OBS_POOL_SIZE; i++) {
    obsPool.push({
      active: false,
      poolIndex: i,
      spawnGen: 0,
      lane: 0,
      z: 0,
      kind: 'crate',
      hit: false,
      smashed: false,
      nearMissChecked: false,
    });
  }
  const kakraPool: Kakra2D[] = [];
  for (let i = 0; i < KAKRA_POOL_SIZE; i++) {
    kakraPool.push({ active: false, poolIndex: i, spawnGen: 0, lane: 0, z: 0, y: 0.7, taken: false });
  }
  const puPool: PowerUp2D[] = [];
  for (let i = 0; i < PU_POOL_SIZE; i++) {
    puPool.push({ active: false, poolIndex: i, spawnGen: 0, lane: 0, z: 0, kind: 'helmet', taken: false });
  }
  const particlePool: Particle2D[] = [];
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    particlePool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, color: '#fff', life: 0, maxLife: 0.45, size: 4 });
  }
  const popupPool: PopupSlot[] = [];
  for (let i = 0; i < POPUP_POOL_SIZE; i++) {
    popupPool.push({ active: false, life: 0, maxLife: 0.75, yOffset: 0, laneFrac: 0.5 });
  }

  const makeBotState = (id: BotId): BotState2D => {
    const isKK = id === 'kakra_king';
    return {
      id,
      name: isKK ? 'Kakra King' : 'Babu King',
      color: isKK ? '#22c55e' : '#f97316',
      lane: isKK ? -1 : 1,
      laneX: isKK ? -1 : 1,
      zOffset: isKK ? 6.5 : 8.5,
      targetZOffset: isKK ? 6.5 : 8.5,
      y: 0,
      vy: 0,
      slideTimer: 0,
      lives: GAME_CONSTANTS.MAX_LIVES,
      invulnTimer: 0,
      helmetTimer: 0,
      scootyTimer: 0,
      meters: 0,
      kakra: 0,
      smashes: 0,
      nearMisses: 0,
      thokars: 0,
      helmetRuns: 0,
      scootyRuns: 0,
      status: 'alive',
      koFallTimer: 0,
      decisionTimer: 0,
      paceMult: isKK ? 1.015 : 0.99,
      touchedObsGen: new Int32Array(OBS_POOL_SIZE),
      nearMissedObsGen: new Int32Array(OBS_POOL_SIZE),
      takenKakraGen: new Int32Array(KAKRA_POOL_SIZE),
      takenPowerUpGen: new Int32Array(PU_POOL_SIZE),
    };
  };

  const bots: BotState2D[] = [makeBotState('kakra_king'), makeBotState('babu_king')];

  const resetBot = (b: BotState2D) => {
    const isKK = b.id === 'kakra_king';
    b.lane = isKK ? -1 : 1;
    b.laneX = b.lane;
    b.zOffset = isKK ? 6.5 : 8.5;
    b.targetZOffset = b.zOffset;
    b.y = 0;
    b.vy = 0;
    b.slideTimer = 0;
    b.lives = GAME_CONSTANTS.MAX_LIVES;
    b.invulnTimer = 0;
    b.helmetTimer = 0;
    b.scootyTimer = 0;
    b.meters = 0;
    b.kakra = 0;
    b.smashes = 0;
    b.nearMisses = 0;
    b.thokars = 0;
    b.helmetRuns = 0;
    b.scootyRuns = 0;
    b.status = 'alive';
    b.koFallTimer = 0;
    b.decisionTimer = 0;
    b.touchedObsGen.fill(0);
    b.nearMissedObsGen.fill(0);
    b.takenKakraGen.fill(0);
    b.takenPowerUpGen.fill(0);
  };

  const getMatchResults = (): RunnerMatchStats[] =>
    buildMatchBreakdown([
      {
        id: 'player',
        name: 'TAPAI',
        color: '#38bdf8',
        meters,
        kakra,
        smashes: smashCount,
        nearMisses: playerNearMisses,
        thokars: playerThokars,
        helmetRuns: playerHelmetRuns,
        scootyRuns: playerScootyRuns,
        status: lives > 0 ? 'alive' : 'ko',
        isPlayer: true,
      },
      {
        id: bots[0].id,
        name: bots[0].name,
        color: bots[0].color,
        meters: bots[0].meters,
        kakra: bots[0].kakra,
        smashes: bots[0].smashes,
        nearMisses: bots[0].nearMisses,
        thokars: bots[0].thokars,
        helmetRuns: bots[0].helmetRuns,
        scootyRuns: bots[0].scootyRuns,
        status: bots[0].status,
        isPlayer: false,
      },
      {
        id: bots[1].id,
        name: bots[1].name,
        color: bots[1].color,
        meters: bots[1].meters,
        kakra: bots[1].kakra,
        smashes: bots[1].smashes,
        nearMisses: bots[1].nearMisses,
        thokars: bots[1].thokars,
        helmetRuns: bots[1].helmetRuns,
        scootyRuns: bots[1].scootyRuns,
        status: bots[1].status,
        isPlayer: false,
      },
    ]);

  const resize = () => {
    viewW = container.clientWidth || 360;
    viewH = container.clientHeight || 640;
    const dpr = profile.pixelRatio;
    canvas.width = Math.max(1, Math.floor(viewW * dpr));
    canvas.height = Math.max(1, Math.floor(viewH * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const syncDirectHud = () => {
    if (!hudRefs) return;
    const m = Math.floor(meters);
    if (hudRefs.metersEl && m !== lastDomMeters) {
      lastDomMeters = m;
      hudRefs.metersEl.textContent = String(m);
    }
    if (hudRefs.kakraEl && kakra !== lastDomKakra) {
      lastDomKakra = kakra;
      hudRefs.kakraEl.textContent = String(kakra);
    }
    if (hudRefs.comboBadgeEl && hudRefs.comboTextEl && combo !== lastDomCombo) {
      lastDomCombo = combo;
      const show = combo >= 3 && helmetTimer <= 0 && scootyTimer <= 0;
      hudRefs.comboBadgeEl.style.display = show ? 'inline-flex' : 'none';
      if (show) hudRefs.comboTextEl.textContent = `${combo}x COMBO`;
    }
    const hDec = helmetTimer > 0 ? Math.ceil(helmetTimer * 10) : 0;
    if (hudRefs.helmetBadgeEl && hudRefs.helmetTimeEl && hDec !== lastDomHelmet) {
      lastDomHelmet = hDec;
      hudRefs.helmetBadgeEl.style.display = hDec > 0 ? 'flex' : 'none';
      if (hDec > 0) hudRefs.helmetTimeEl.textContent = `HELMET ${(hDec / 10).toFixed(1)}s`;
    }
    const sDec = scootyTimer > 0 ? Math.ceil(scootyTimer * 10) : 0;
    if (hudRefs.scootyBadgeEl && hudRefs.scootyTimeEl && sDec !== lastDomScooty) {
      lastDomScooty = sDec;
      hudRefs.scootyBadgeEl.style.display = sDec > 0 ? 'flex' : 'none';
      if (sDec > 0) hudRefs.scootyTimeEl.textContent = `SCOOTY ${(sDec / 10).toFixed(1)}s`;
    }
    if (hudRefs.hitFlashEl) {
      hudRefs.hitFlashEl.style.opacity = hitFlash > 0.02 ? String(hitFlash) : '0';
    }
    if (hudRefs.kkStatusEl) {
      const b0 = bots[0];
      const txt = b0.status === 'ko' ? 'KO' : `${Math.floor(b0.meters)}m`;
      if (txt !== lastDomKK) {
        lastDomKK = txt;
        hudRefs.kkStatusEl.textContent = txt;
      }
    }
    if (hudRefs.bkStatusEl) {
      const b1 = bots[1];
      const txt = b1.status === 'ko' ? 'KO' : `${Math.floor(b1.meters)}m`;
      if (txt !== lastDomBK) {
        lastDomBK = txt;
        hudRefs.bkStatusEl.textContent = txt;
      }
    }
  };

  const spawnPopup = (label: string, color: string, laneIdx: number) => {
    const els = hudRefs?.popupEls;
    if (!els) return;
    const cap = Math.min(profile.maxPopups, POPUP_POOL_SIZE, els.length);
    for (let i = 0; i < cap; i++) {
      const slot = popupPool[i];
      if (slot.active) continue;
      const el = els[i];
      if (!el) continue;
      slot.active = true;
      slot.life = 0.72;
      slot.maxLife = 0.72;
      slot.yOffset = 0;
      slot.laneFrac = 0.5 + laneIdx * 0.2;
      el.textContent = label;
      el.style.color = color;
      el.style.display = 'block';
      el.style.left = `${slot.laneFrac * 100}%`;
      el.style.transform = 'translate(-50%, 0px)';
      el.style.opacity = '1';
      return;
    }
  };

  const pushHud = (includeResults = false) => {
    onHud({
      phase,
      meters: Math.floor(meters),
      kakra,
      lives,
      maxLives: GAME_CONSTANTS.MAX_LIVES,
      combo,
      speedKmh: Math.round(speed * 2.1),
      helmetActive: helmetTimer > 0,
      helmetRemainingSec: helmetTimer,
      helmetDurationSec: GAME_CONSTANTS.HELMET_DURATION,
      scootyActive: scootyTimer > 0,
      scootyRemainingSec: scootyTimer,
      scootyDurationSec: GAME_CONSTANTS.SCOOTY_DURATION,
      smashCount,
      bestMeters: best.meters,
      bestKakra: best.kakra,
      activeMeme: activeMeme ? { ...activeMeme } : null,
      hitFlash,
      damageToken,
      chaosActive: scootyTimer > 0 || helmetTimer > 0,
      rendererMode: 'canvas2d',
      shadowsEnabled: false,
      graphicsPreset,
      effectiveQuality,
      autoSteppedDown,
      showFps,
      muted: soundEngine.isMuted(),
      volume: soundEngine.getVolume(),
      bgmMuted: soundEngine.isBgmMuted(),
      bgmVolume: soundEngine.getBgmVolume(),
      activeAudioKey: soundEngine.getActiveKey(),
      lanePromptDir: 0,
      matchResults: includeResults ? getMatchResults() : [],
    });
  };

  const emitEventVisualAndAudio = (
    eventKey: AudioEventKey,
    opts: {
      headline: string;
      subline: string;
      badge: string;
      accent: string;
      action: ActiveMemePopup['action'];
      crackVariant: 0 | 1 | 2;
      shakePower: number;
      slowMoSec: number;
      durationSec: number;
      preferHeavyClip?: boolean;
      wasInvulnerable?: boolean;
    }
  ) => {
    const playedClip = soundEngine.playEventAudio(eventKey, {
      phase,
      eventVerified: true,
      preferHeavyClip: opts.preferHeavyClip,
      invulnerable: opts.wasInvulnerable,
    });

    memeToken++;
    activeMeme = {
      id: `evt-${eventKey}-${memeToken}`,
      eventKey,
      audioKey: playedClip ?? undefined,
      headline: opts.headline,
      subline: opts.subline,
      badge: opts.badge,
      accent: opts.accent,
      action: opts.action,
      crackVariant: opts.crackVariant,
      remainingSec: opts.durationSec,
      totalSec: opts.durationSec,
      token: memeToken,
    };
    shake = Math.max(shake, opts.shakePower);
    slowMoTimer = Math.max(slowMoTimer, opts.slowMoSec);
    pushHud(false);
  };

  const clearPools = () => {
    for (let i = 0; i < OBS_POOL_SIZE; i++) obsPool[i].active = false;
    for (let i = 0; i < KAKRA_POOL_SIZE; i++) kakraPool[i].active = false;
    for (let i = 0; i < PU_POOL_SIZE; i++) puPool[i].active = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) particlePool[i].active = false;
    for (let i = 0; i < POPUP_POOL_SIZE; i++) {
      popupPool[i].active = false;
      const el = hudRefs?.popupEls[i];
      if (el) el.style.display = 'none';
    }
  };

  const acquireObs = (laneIdx: LaneIndex, z: number, kind: ObstacleKind) => {
    for (let i = 0; i < OBS_POOL_SIZE; i++) {
      const o = obsPool[i];
      if (o.active) continue;
      o.active = true;
      o.spawnGen = ++genCounter;
      o.lane = laneIdx;
      o.z = z;
      o.kind = kind;
      o.hit = false;
      o.smashed = false;
      o.nearMissChecked = false;
      return;
    }
  };

  const acquireKakra = (laneIdx: LaneIndex, z: number, y: number) => {
    for (let i = 0; i < KAKRA_POOL_SIZE; i++) {
      const k = kakraPool[i];
      if (k.active) continue;
      k.active = true;
      k.spawnGen = ++genCounter;
      k.lane = laneIdx;
      k.z = z;
      k.y = y;
      k.taken = false;
      return;
    }
  };

  const acquirePowerUp = (laneIdx: LaneIndex, z: number, kind: PowerUpKind) => {
    for (let i = 0; i < PU_POOL_SIZE; i++) {
      const pu = puPool[i];
      if (pu.active) continue;
      pu.active = true;
      pu.spawnGen = ++genCounter;
      pu.lane = laneIdx;
      pu.z = z;
      pu.kind = kind;
      pu.taken = false;
      return;
    }
  };

  const burst = (sx: number, sy: number, color: string, count: number) => {
    const cap = profile.maxParticles;
    let activeCount = 0;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      if (particlePool[i].active) activeCount++;
    }
    let spawned = 0;
    for (let i = 0; i < PARTICLE_POOL_SIZE && spawned < count && activeCount < cap; i++) {
      const p = particlePool[i];
      if (p.active) continue;
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 190;
      p.active = true;
      p.x = sx;
      p.y = sy;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd - 60;
      p.color = color;
      p.life = 0.45;
      p.maxLife = 0.45;
      p.size = 4 + Math.random() * 3;
      spawned++;
      activeCount++;
    }
  };

  const project = (lx: number, ly: number, lz: number) => {
    const horizonY = viewH * 0.28;
    const scale = 290 / Math.max(4, lz + 9);
    _proj.x = viewW * 0.5 + lx * GAME_CONSTANTS.LANE_WIDTH * scale * 1.08;
    _proj.y = horizonY + (2.8 - ly) * scale * 1.48;
    _proj.s = scale;
    return _proj;
  };

  const spawnRow = () => {
    const openLane = LANES[Math.floor(Math.random() * 3)];
    const obsCount = meters > 120 && Math.random() > 0.35 ? 2 : 1;
    let placed = 0;
    for (let i = 0; i < 3 && placed < obsCount; i++) {
      const l = LANES[i];
      if (l === openLane) continue;
      acquireObs(l, 75 + placed * 2, OBS_KINDS[Math.floor(Math.random() * OBS_KINDS.length)]);
      placed++;
    }
    for (let k = 0; k < 4; k++) {
      acquireKakra(openLane, 68 + k * 4.5, 0.7);
    }
  };

  const applyBufferedInputs = (nowMs: number) => {
    if (pendingLaneDir !== 0 && nowMs - pendingLaneAt <= GAME_CONSTANTS.INPUT_BUFFER_MS) {
      const next = Math.max(-1, Math.min(1, lane + pendingLaneDir)) as LaneIndex;
      lane = next;
      pendingLaneDir = 0;
    }
    if (nowMs - pendingJumpAt <= GAME_CONSTANTS.INPUT_BUFFER_MS && playerY <= 0.05) {
      pendingJumpAt = -Infinity;
      slideTimer = 0;
      playerVy = GAME_CONSTANTS.JUMP_VELOCITY;
    }
    if (nowMs - pendingSlideAt <= GAME_CONSTANTS.INPUT_BUFFER_MS) {
      pendingSlideAt = -Infinity;
      if (playerY > 0.1) playerVy = Math.min(playerVy, -18);
      slideTimer = GAME_CONSTANTS.SLIDE_DURATION;
    }
  };

  const resetRun = () => {
    clearPools();
    phase = 'playing';
    lane = 0;
    laneX = 0;
    playerY = 0;
    playerVy = 0;
    slideTimer = 0;
    speed = GAME_CONSTANTS.BASE_SPEED;
    meters = 0;
    kakra = 0;
    lives = GAME_CONSTANTS.MAX_LIVES;
    combo = 0;
    comboTimer = 0;
    smashCount = 0;
    playerNearMisses = 0;
    playerThokars = 0;
    playerHelmetRuns = 0;
    playerScootyRuns = 0;
    invulnTimer = 0;
    helmetTimer = 0;
    scootyTimer = 0;
    koTimer = 0;
    slowMoTimer = 0;
    hitstop = 0;
    shake = 0;
    hitFlash = 0;
    activeMeme = null;
    spawnTimer = 0.7;
    powerUpSpawnTimer = 5.0;
    lastNearMissAt = -Infinity;
    lastNearMissMeters = -Infinity;
    autoSampleFrames = 0;
    autoSampleTime = 0;
    accumulator = 0;
    pendingLaneDir = 0;
    pendingJumpAt = -Infinity;
    pendingSlideAt = -Infinity;
    lastDomMeters = -1;
    lastDomKakra = -1;
    lastDomCombo = -1;
    lastDomHelmet = -1;
    lastDomScooty = -1;
    lastDomKK = '';
    lastDomBK = '';
    resetBot(bots[0]);
    resetBot(bots[1]);

    emitEventVisualAndAudio('menu_taunt', {
      headline: 'PAGAL HO?!',
      subline: 'AUNXA GAME BANAUNA!',
      badge: 'RUN START',
      accent: '#facc15',
      action: 'menu_beat',
      crackVariant: 0,
      shakePower: 0.32,
      slowMoSec: 0,
      durationSec: 1.1,
    });
    syncDirectHud();
  };

  const stepPhysics = (dt: number, nowMs: number) => {
    applyBufferedInputs(nowMs);

    const targetSpeed = Math.min(
      GAME_CONSTANTS.MAX_SPEED,
      GAME_CONSTANTS.BASE_SPEED +
        meters * GAME_CONSTANTS.SPEED_RAMP_PER_METER +
        (scootyTimer > 0 ? GAME_CONSTANTS.SCOOTY_SPEED_BONUS : 0)
    );
    speed += (targetSpeed - speed) * Math.min(1, dt * 3);
    meters += speed * dt;

    if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
    if (helmetTimer > 0) helmetTimer = Math.max(0, helmetTimer - dt);
    if (scootyTimer > 0) scootyTimer = Math.max(0, scootyTimer - dt);
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }
    if (slideTimer > 0) slideTimer = Math.max(0, slideTimer - dt);

    laneX += (lane - laneX) * (1 - Math.exp(-14.5 * dt));

    if (playerY > 0 || playerVy !== 0) {
      playerVy -= GAME_CONSTANTS.GRAVITY * dt;
      playerY += playerVy * dt;
      if (playerY <= 0) {
        playerY = 0;
        playerVy = 0;
      }
    }

    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnRow();
      spawnTimer = Math.max(0.75, 1.45 - meters * 0.0008);
    }

    powerUpSpawnTimer -= dt;
    if (powerUpSpawnTimer <= 0) {
      acquirePowerUp(LANES[Math.floor(Math.random() * 3)], 72, Math.random() > 0.5 ? 'helmet' : 'scooty');
      powerUpSpawnTimer = 8.5 + Math.random() * 5.0;
    }

    // PowerUps
    for (let i = 0; i < PU_POOL_SIZE; i++) {
      const pu = puPool[i];
      if (!pu.active) continue;
      pu.z -= speed * dt;
      if (!pu.taken && pu.z < 2.2 && pu.z > -1.4 && Math.abs(pu.lane - laneX) < 0.72) {
        pu.taken = true;
        pu.active = false;
        const pt = project(pu.lane, 1, 2);
        if (pu.kind === 'helmet') {
          helmetTimer = GAME_CONSTANTS.HELMET_DURATION;
          playerHelmetRuns++;
          burst(pt.x, pt.y, '#facc15', 10);
          spawnPopup('HELMET!', '#facc15', pu.lane);
          emitEventVisualAndAudio('helmet_pickup', {
            headline: 'HELMET MILYO!',
            subline: 'SABAI TODNUS!',
            badge: 'HELMET · 6.0S',
            accent: '#facc15',
            action: 'powerup',
            crackVariant: 0,
            shakePower: 0.36,
            slowMoSec: 0.08,
            durationSec: 1.05,
          });
        } else {
          scootyTimer = GAME_CONSTANTS.SCOOTY_DURATION;
          playerScootyRuns++;
          burst(pt.x, pt.y, '#22d3ee', 10);
          spawnPopup('SCOOTY!', '#22d3ee', pu.lane);
          emitEventVisualAndAudio('scooty_pickup', {
            headline: 'SCOOTY MILYO!',
            subline: 'TURBO + SHIELD!',
            badge: 'SCOOTY · 6.5S',
            accent: '#22d3ee',
            action: 'powerup',
            crackVariant: 2,
            shakePower: 0.42,
            slowMoSec: 0.1,
            durationSec: 1.1,
          });
        }
      } else if (pu.z <= -8) {
        pu.active = false;
      }
    }

    // Obstacles
    for (let i = 0; i < OBS_POOL_SIZE; i++) {
      const o = obsPool[i];
      if (!o.active) continue;
      if (o.smashed) {
        o.z += speed * 0.3 * dt;
        if (o.z > 90) o.active = false;
        continue;
      }
      const prevZ = o.z;
      o.z -= speed * dt;

      if (!o.hit && o.z < 1.6 && o.z > -1.4 && Math.abs(o.lane - laneX) < 0.56) {
        const clearedJump =
          (o.kind === 'crate' || o.kind === 'roadblock' || o.kind === 'cone') && playerY > 0.95;
        const clearedSlide = o.kind === 'gantry' && slideTimer > 0;
        if (helmetTimer > 0) {
          o.smashed = true;
          smashCount++;
          kakra += 2;
          hitstop = 0.04;
          const pt = project(o.lane, 1, Math.max(2, o.z));
          burst(pt.x, pt.y, '#facc15', 10);
          spawnPopup('SMASH +2!', '#facc15', o.lane);
          emitEventVisualAndAudio('obstacle_smash', {
            headline: 'SMASHED!',
            subline: '+2 KAKRA!',
            badge: 'OBSTACLE SMASH',
            accent: '#f97316',
            action: 'smash',
            crackVariant: 0,
            shakePower: 0.55,
            slowMoSec: 0.08,
            durationSec: 0.95,
            preferHeavyClip: o.kind === 'rickshaw',
          });
        } else if (scootyTimer > 0 && !clearedJump && !clearedSlide) {
          const wasInvuln = invulnTimer > 0;
          o.smashed = true;
          scootyTimer = 0;
          invulnTimer = 1.15;
          const pt = project(laneX, 1, 2);
          burst(pt.x, pt.y, '#22d3ee', 12);
          spawnPopup('SAVED!', '#22d3ee', lane);
          emitEventVisualAndAudio('thokar', {
            headline: 'SCOOTY GAYO!',
            subline: 'BUMPER SAVED YOU!',
            badge: 'HEAVY HIT',
            accent: '#ef4444',
            action: 'hit_warn',
            crackVariant: 1,
            shakePower: 0.65,
            slowMoSec: 0.14,
            durationSec: 1.05,
            wasInvulnerable: wasInvuln,
          });
        } else if (!clearedJump && !clearedSlide && invulnTimer <= 0) {
          o.hit = true;
          lives--;
          playerThokars++;
          combo = 0;
          invulnTimer = GAME_CONSTANTS.INVULN_DURATION;
          hitFlash = 1;
          damageToken++;
          hitstop = 0.055;
          const pt = project(laneX, 1, 2);
          burst(pt.x, pt.y, '#ef4444', 12);
          if (lives <= 0) {
            phase = 'ko';
            koTimer = 1.45;
            emitEventVisualAndAudio('game_over', {
              headline: KO_MEME_COPY.headline,
              subline: KO_MEME_COPY.subline,
              badge: KO_MEME_COPY.badge,
              accent: '#a855f7',
              action: 'ko_blast',
              crackVariant: 2,
              shakePower: 0.9,
              slowMoSec: 0.55,
              durationSec: 1.45,
            });
          } else {
            emitEventVisualAndAudio('thokar', {
              headline: lives === 1 ? 'LAST LIFE!' : 'THOKIYO!',
              subline: `${lives} ${lives === 1 ? 'HEART' : 'HEARTS'} MATRA BAKI!`,
              badge: 'HEAVY HIT',
              accent: '#ef4444',
              action: 'hit_warn',
              crackVariant: 1,
              shakePower: 0.85,
              slowMoSec: 0.18,
              durationSec: 1.1,
              wasInvulnerable: false,
            });
          }
        }
      }

      if (!o.hit && !o.smashed && !o.nearMissChecked && prevZ >= -1.2 && o.z < -1.2) {
        o.nearMissChecked = true;
        const dx = Math.abs(o.lane - laneX);
        if (
          dx >= 0.56 &&
          dx <= 1.12 &&
          playerY < 0.35 &&
          nowMs - lastNearMissAt >= 7000 &&
          meters - lastNearMissMeters >= 150 &&
          Math.random() < 0.25
        ) {
          playerNearMisses++;
          const played = soundEngine.playEventAudio('near_miss', { phase, eventVerified: true });
          if (played) {
            lastNearMissAt = nowMs;
            lastNearMissMeters = meters;
            memeToken++;
            activeMeme = {
              id: `evt-near_miss-${memeToken}`,
              eventKey: 'near_miss',
              audioKey: played,
              headline: 'HA HA HA!',
              subline: 'BACHYO RE!',
              badge: 'NEAR MISS',
              accent: '#facc15',
              action: 'near_miss',
              crackVariant: 1,
              remainingSec: 0.95,
              totalSec: 0.95,
              token: memeToken,
            };
            shake = Math.max(shake, 0.28);
            pushHud(false);
          }
        }
      }

      if (o.z <= -10 || o.z >= 100) o.active = false;
    }

    // Kakras
    const magnetRange = scootyTimer > 0 ? 1.55 : 0.65;
    for (let i = 0; i < KAKRA_POOL_SIZE; i++) {
      const k = kakraPool[i];
      if (!k.active) continue;
      k.z -= speed * dt;
      if (!k.taken && k.z < 2.2 && k.z > -1.4 && Math.abs(k.lane - laneX) < magnetRange) {
        k.taken = true;
        k.active = false;
        kakra++;
        combo++;
        comboTimer = 2.6;
        const pt = project(k.lane, 1, 2);
        burst(pt.x, pt.y, '#4ade80', 5);
        if (kakra % 3 === 0) spawnPopup('+1 KAKRA', '#86efac', k.lane);
      } else if (k.z <= -6) {
        k.active = false;
      }
    }

    // Bots (AI throttled ~16 Hz, clamped pace near player)
    for (let bi = 0; bi < 2; bi++) {
      const b = bots[bi];
      if (b.status === 'ko') {
        if (b.koFallTimer > 0) b.koFallTimer = Math.max(0, b.koFallTimer - dt);
        continue;
      }
      const isKK = b.id === 'kakra_king';
      const pace = Math.max(0.95, Math.min(1.08, b.paceMult + (b.scootyTimer > 0 ? 0.08 : 0)));
      b.meters += speed * pace * dt;
      if (b.invulnTimer > 0) b.invulnTimer = Math.max(0, b.invulnTimer - dt);
      if (b.helmetTimer > 0) b.helmetTimer = Math.max(0, b.helmetTimer - dt);
      if (b.scootyTimer > 0) b.scootyTimer = Math.max(0, b.scootyTimer - dt);
      if (b.slideTimer > 0) b.slideTimer = Math.max(0, b.slideTimer - dt);

      b.targetZOffset = (isKK ? 6.0 : 8.0) + (b.scootyTimer > 0 ? 2.0 : 0) + Math.sin(animTime * 0.7 + bi * 2) * 1.3;
      b.zOffset += (b.targetZOffset - b.zOffset) * (1 - Math.exp(-3.0 * dt));

      b.decisionTimer -= dt;
      if (b.decisionTimer <= 0) {
        b.decisionTimer = BOT_AI_INTERVAL;
        const lookAhead = isKK ? 18 : 22;
        let bestLane = b.lane;
        let bestScore = -999;
        for (let li = 0; li < 3; li++) {
          const cand = LANES[li];
          let sc = cand === b.lane ? 1.4 : 0;
          for (let oi = 0; oi < OBS_POOL_SIZE; oi++) {
            const o = obsPool[oi];
            if (!o.active || o.smashed || o.lane !== cand) continue;
            const dist = o.z - b.zOffset;
            if (dist > -1.2 && dist < lookAhead) {
              sc += b.helmetTimer > 0 ? 2.0 : -(o.kind === 'rickshaw' ? 18 : 10) * (isKK ? 0.9 : 1.3);
            }
          }
          for (let ki = 0; ki < KAKRA_POOL_SIZE; ki++) {
            const k = kakraPool[ki];
            if (!k.active || k.taken || k.lane !== cand || b.takenKakraGen[ki] === k.spawnGen) continue;
            const dist = k.z - b.zOffset;
            if (dist > 0 && dist < 24) sc += isKK ? 5.0 : 1.7;
          }
          for (let pi = 0; pi < PU_POOL_SIZE; pi++) {
            const pu = puPool[pi];
            if (!pu.active || pu.taken || pu.lane !== cand || b.takenPowerUpGen[pi] === pu.spawnGen) continue;
            if (pu.z - b.zOffset > 0 && pu.z - b.zOffset < 24) sc += 5.5;
          }
          if (sc > bestScore) {
            bestScore = sc;
            bestLane = cand;
          }
        }
        b.lane = bestLane;

        for (let oi = 0; oi < OBS_POOL_SIZE; oi++) {
          const o = obsPool[oi];
          if (!o.active || o.smashed || o.lane !== b.lane) continue;
          const dist = o.z - b.zOffset;
          if (dist > 0.6 && dist < 5.6) {
            if ((o.kind === 'crate' || o.kind === 'roadblock' || o.kind === 'cone') && b.y <= 0.05) {
              b.vy = GAME_CONSTANTS.JUMP_VELOCITY;
              b.slideTimer = 0;
            } else if (o.kind === 'gantry' && b.slideTimer <= 0) {
              b.slideTimer = GAME_CONSTANTS.SLIDE_DURATION;
            }
          }
        }
      }

      b.laneX += (b.lane - b.laneX) * (1 - Math.exp(-(isKK ? 11.5 : 10.2) * dt));
      if (b.y > 0 || b.vy !== 0) {
        b.vy -= GAME_CONSTANTS.GRAVITY * dt;
        b.y += b.vy * dt;
        if (b.y <= 0) {
          b.y = 0;
          b.vy = 0;
        }
      }

      const botMag = b.scootyTimer > 0 ? 1.45 : isKK ? 1.08 : 0.72;
      for (let ki = 0; ki < KAKRA_POOL_SIZE; ki++) {
        const k = kakraPool[ki];
        if (!k.active || k.taken || b.takenKakraGen[ki] === k.spawnGen) continue;
        if (Math.abs(k.z - b.zOffset) < 1.9 && Math.abs(k.lane - b.laneX) < botMag) {
          b.takenKakraGen[ki] = k.spawnGen;
          b.kakra++;
        }
      }

      for (let pi = 0; pi < PU_POOL_SIZE; pi++) {
        const pu = puPool[pi];
        if (!pu.active || pu.taken || b.takenPowerUpGen[pi] === pu.spawnGen) continue;
        if (Math.abs(pu.z - b.zOffset) < 1.9 && Math.abs(pu.lane - b.laneX) < 0.78) {
          b.takenPowerUpGen[pi] = pu.spawnGen;
          if (pu.kind === 'helmet') {
            b.helmetTimer = GAME_CONSTANTS.HELMET_DURATION;
            b.helmetRuns++;
          } else {
            b.scootyTimer = GAME_CONSTANTS.SCOOTY_DURATION;
            b.scootyRuns++;
          }
        }
      }

      for (let oi = 0; oi < OBS_POOL_SIZE; oi++) {
        const o = obsPool[oi];
        if (!o.active || o.smashed) continue;
        const dzBot = o.z - b.zOffset;
        if (b.touchedObsGen[oi] !== o.spawnGen && Math.abs(dzBot) < 1.35 && Math.abs(o.lane - b.laneX) < 0.54) {
          b.touchedObsGen[oi] = o.spawnGen;
          const clearedJump = (o.kind === 'crate' || o.kind === 'roadblock' || o.kind === 'cone') && b.y > 0.85;
          const clearedSlide = o.kind === 'gantry' && b.slideTimer > 0;
          if (b.helmetTimer > 0) {
            b.smashes++;
            b.kakra += 1;
          } else if (b.scootyTimer > 0 && !clearedJump && !clearedSlide) {
            b.scootyTimer = 0;
            b.invulnTimer = 1.1;
          } else if (!clearedJump && !clearedSlide && b.invulnTimer <= 0) {
            b.thokars++;
            b.lives--;
            b.invulnTimer = 1.45;
            if (b.lives <= 0) {
              b.status = 'ko';
              b.koFallTimer = 1.0;
            }
          }
        } else if (
          b.nearMissedObsGen[oi] !== o.spawnGen &&
          b.touchedObsGen[oi] !== o.spawnGen &&
          dzBot < -1.1 &&
          dzBot > -2.5 &&
          Math.abs(o.lane - b.laneX) >= 0.54 &&
          Math.abs(o.lane - b.laneX) <= 1.12
        ) {
          b.nearMissedObsGen[oi] = o.spawnGen;
          if (Math.random() < 0.35) b.nearMisses++;
        }
      }
    }
  };

  const applyQualityTier = (q: EffectiveQuality) => {
    effectiveQuality = q;
    profile = getQualityProfile(q);
    resize();
  };

  const loop = (ts: number) => {
    const rawDt = (ts - lastTs) / 1000;
    lastTs = ts;
    const clampedDt = Math.min(0.05, Math.max(0.001, rawDt));

    // FPS monitor & Auto 120-frame single step-down
    fpsFrames++;
    fpsTime += clampedDt;
    if (fpsFrames >= 12) {
      if (showFps && hudRefs?.fpsEl) {
        const avgMs = (fpsTime / fpsFrames) * 1000;
        const avgFps = Math.round(1000 / Math.max(1, avgMs));
        hudRefs.fpsEl.textContent = `${avgFps} FPS · ${avgMs.toFixed(1)}ms · ${effectiveQuality.toUpperCase()}`;
      }
      fpsFrames = 0;
      fpsTime = 0;
    }

    if (phase === 'playing' && graphicsPreset === 'auto' && !autoSteppedDown && effectiveQuality !== 'low') {
      autoSampleFrames++;
      autoSampleTime += clampedDt;
      if (autoSampleFrames >= 120) {
        const avgFps = autoSampleFrames / Math.max(0.001, autoSampleTime);
        autoSteppedDown = true;
        if (avgFps < 48) {
          applyQualityTier(effectiveQuality === 'high' ? 'medium' : 'low');
          pushHud(false);
        }
      }
    }

    const timeScale = slowMoTimer > 0 ? 0.42 : 1.0;
    if (slowMoTimer > 0) slowMoTimer = Math.max(0, slowMoTimer - clampedDt);
    animTime += clampedDt * timeScale;

    if (hitstop > 0) {
      hitstop -= clampedDt;
    } else if (phase === 'playing') {
      accumulator += clampedDt * timeScale;
      let steps = 0;
      while (accumulator >= GAME_CONSTANTS.FIXED_DT && steps < GAME_CONSTANTS.MAX_SUBSTEPS) {
        stepPhysics(GAME_CONSTANTS.FIXED_DT, ts);
        accumulator -= GAME_CONSTANTS.FIXED_DT;
        steps++;
        if (phase !== 'playing') break;
      }
      if (steps === GAME_CONSTANTS.MAX_SUBSTEPS) {
        accumulator = Math.min(accumulator, GAME_CONSTANTS.FIXED_DT);
      }
    } else if (phase === 'ko') {
      koTimer -= clampedDt;
      if (koTimer <= 0) {
        phase = 'gameover';
        best = saveBestScore(meters, kakra);
        const results = getMatchResults();
        pushHud(true);
        onGameOver(Math.floor(meters), kakra, results);
      }
    }

    if (activeMeme) {
      activeMeme.remainingSec -= clampedDt;
      if (activeMeme.remainingSec <= 0) {
        activeMeme = null;
        pushHud(false);
      }
    }
    shake = Math.max(0, shake - clampedDt * 2.4);
    hitFlash = Math.max(0, hitFlash - clampedDt * 3.0);

    // Update particles in pool
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = particlePool[i];
      if (!p.active) continue;
      p.life -= clampedDt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.vy += 320 * clampedDt;
    }

    // Update DOM popup pool
    const pEls = hudRefs?.popupEls;
    if (pEls) {
      for (let i = 0; i < POPUP_POOL_SIZE; i++) {
        const slot = popupPool[i];
        if (!slot.active) continue;
        slot.life -= clampedDt;
        const el = pEls[i];
        if (slot.life <= 0) {
          slot.active = false;
          if (el) el.style.display = 'none';
        } else if (el) {
          slot.yOffset -= 44 * clampedDt;
          el.style.transform = `translate(-50%, ${slot.yOffset.toFixed(1)}px)`;
          el.style.opacity = String(Math.min(1, (slot.life / slot.maxLife) * 1.4));
        }
      }
    }

    // Render 2D perspective scene
    const sx = (Math.random() - 0.5) * shake * 18;
    const sy = (Math.random() - 0.5) * shake * 14;
    ctx.save();
    ctx.translate(sx, sy);

    ctx.fillStyle = '#5a94c9';
    ctx.fillRect(0, 0, viewW, viewH * 0.3);
    ctx.fillStyle = '#c8baa2';
    ctx.fillRect(0, viewH * 0.28, viewW, viewH * 0.72);
    ctx.fillStyle = '#5c5956';
    ctx.beginPath();
    ctx.moveTo(viewW * 0.38, viewH * 0.28);
    ctx.lineTo(viewW * 0.62, viewH * 0.28);
    ctx.lineTo(viewW * 1.12, viewH);
    ctx.lineTo(viewW * -0.12, viewH);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f3e9ce';
    const scroll = (meters * 1.2) % 10;
    for (let z = 0; z < 65; z += 10) {
      const p1 = project(-0.5, 0, z - scroll + 10);
      const x1 = p1.x;
      const y1 = p1.y;
      const p2 = project(-0.5, 0, z - scroll + 14);
      ctx.fillRect(x1 - 2, Math.min(y1, p2.y), 4, Math.abs(y1 - p2.y));
      const r1 = project(0.5, 0, z - scroll + 10);
      const rx1 = r1.x;
      const ry1 = r1.y;
      const r2 = project(0.5, 0, z - scroll + 14);
      ctx.fillRect(rx1 - 2, Math.min(ry1, r2.y), 4, Math.abs(ry1 - r2.y));
    }

    for (let i = 0; i < PU_POOL_SIZE; i++) {
      const pu = puPool[i];
      if (!pu.active) continue;
      const p = project(pu.lane, 0.55 + Math.sin(animTime * 5 + pu.z) * 0.14, pu.z);
      ctx.fillStyle = pu.kind === 'helmet' ? '#facc15' : '#22d3ee';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(8, p.s * 0.48), 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < KAKRA_POOL_SIZE; i++) {
      const k = kakraPool[i];
      if (!k.active) continue;
      const p = project(k.lane, k.y + Math.sin(animTime * 6 + k.z) * 0.15, k.z);
      ctx.fillStyle = '#65c428';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, Math.max(4, p.s * 0.22), Math.max(7, p.s * 0.45), 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < OBS_POOL_SIZE; i++) {
      const o = obsPool[i];
      if (!o.active || o.smashed) continue;
      const p = project(o.lane, 0, o.z);
      const bw = Math.max(12, p.s * 1.55);
      const bh = o.kind === 'rickshaw' ? bw * 1.1 : o.kind === 'gantry' ? bw * 0.72 : bw * 0.65;
      const by = o.kind === 'gantry' ? p.y - bw * 1.2 : p.y - bh;
      ctx.fillStyle =
        o.kind === 'rickshaw'
          ? '#1e6068'
          : o.kind === 'gantry'
            ? '#1f6a63'
            : o.kind === 'roadblock'
              ? '#dc2626'
              : o.kind === 'cone'
                ? '#f97316'
                : '#b4773e';
      ctx.fillRect(p.x - bw * 0.5, by, bw, o.kind === 'gantry' ? bh * 0.7 : bh);
    }

    if (phase === 'playing' || phase === 'paused' || phase === 'ko') {
      for (let bi = 0; bi < 2; bi++) {
        const b = bots[bi];
        if (b.status === 'ko' && b.koFallTimer <= 0) continue;
        if (b.invulnTimer > 0 && Math.floor(b.invulnTimer * 18) % 2 === 0) continue;
        const bp = project(b.laneX, b.y, b.zOffset);
        const bs = Math.max(16, bp.s * 1.15);
        const crouch = b.slideTimer > 0 ? 0.56 : 1;
        ctx.fillStyle = b.color;
        ctx.fillRect(bp.x - bs * 0.34, bp.y - bs * 1.2 * crouch, bs * 0.68, bs * 0.72 * crouch);
        ctx.fillStyle = '#c68e66';
        ctx.beginPath();
        ctx.arc(bp.x, bp.y - bs * 1.48 * crouch, bs * 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(bp.x - 28, bp.y - bs * 2.02 * crouch, 56, 13);
        ctx.fillStyle = '#fff';
        ctx.font = '800 8px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b.name.toUpperCase(), bp.x, bp.y - bs * 2.02 * crouch + 9);
      }
    }

    if (!(invulnTimer > 0 && Math.floor(invulnTimer * 18) % 2 === 0)) {
      const pp = project(laneX, playerY, 2);
      const ps = Math.max(24, pp.s * 1.2);
      const crouch = slideTimer > 0 ? 0.56 : 1;
      if (scootyTimer > 0) {
        ctx.fillStyle = '#06b6d4';
        ctx.fillRect(pp.x - ps * 0.32, pp.y - ps * 0.45, ps * 0.64, ps * 0.45);
      }
      ctx.fillStyle = '#183b61';
      ctx.fillRect(pp.x - ps * 0.36, pp.y - ps * 1.25 * crouch, ps * 0.72, ps * 0.75 * crouch);
      ctx.fillStyle = '#cf9b76';
      ctx.beginPath();
      ctx.arc(pp.x, pp.y - ps * 1.52 * crouch, ps * 0.27, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = helmetTimer > 0 ? '#dc2626' : '#1f1916';
      ctx.beginPath();
      ctx.arc(pp.x, pp.y - ps * 1.62 * crouch, ps * 0.29, Math.PI, 0);
      ctx.fill();
    }

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = particlePool[i];
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    syncDirectHud();
    rafId = requestAnimationFrame(loop);
  };

  rafId = requestAnimationFrame(loop);

  return {
    start: () => {
      soundEngine.unlock();
      resetRun();
    },
    retry: () => {
      soundEngine.unlock();
      resetRun();
    },
    returnToMenu: () => {
      soundEngine.stopCurrent();
      clearPools();
      phase = 'title';
      helmetTimer = 0;
      scootyTimer = 0;
      activeMeme = null;
      soundEngine.playEventAudio('menu_taunt', { phase: 'title', eventVerified: true });
      pushHud(false);
    },
    togglePause: () => {
      if (phase === 'playing') phase = 'paused';
      else if (phase === 'paused') {
        phase = 'playing';
        lastTs = performance.now();
        accumulator = 0;
      }
      pushHud(false);
    },
    shiftLane: (dir) => {
      if (phase !== 'playing') return;
      pendingLaneDir = dir;
      pendingLaneAt = performance.now();
    },
    jump: () => {
      if (phase !== 'playing') return;
      pendingJumpAt = performance.now();
    },
    slide: () => {
      if (phase !== 'playing') return;
      pendingSlideAt = performance.now();
    },
    toggleShadows: () => {},
    setGraphicsPreset: (preset) => {
      graphicsPreset = preset;
      saveGraphicsPreset(preset);
      autoSteppedDown = false;
      autoSampleFrames = 0;
      autoSampleTime = 0;
      applyQualityTier(resolveQuality(preset));
      pushHud(false);
    },
    toggleFps: () => {
      showFps = !showFps;
      pushHud(false);
    },
    toggleMute: () => {
      soundEngine.setMuted(!soundEngine.isMuted());
      pushHud(false);
    },
    setVolume: (vol) => {
      soundEngine.setVolume(vol);
      pushHud(false);
    },
    toggleBgmMute: () => {
      soundEngine.setBgmMuted(!soundEngine.isBgmMuted());
      pushHud(false);
    },
    setBgmVolume: (vol) => {
      soundEngine.setBgmVolume(vol);
      pushHud(false);
    },
    testAudio: () => {
      const key = soundEngine.testNextClip();
      if (key) {
        const meta = AUDIO_BEAT_LABELS[key];
        memeToken++;
        activeMeme = {
          id: `test-${key}-${memeToken}`,
          audioKey: key,
          headline: meta.headline,
          subline: meta.subline,
          badge: meta.badge,
          accent: meta.accent,
          action: 'menu_beat',
          crackVariant: meta.crackVariant,
          remainingSec: 1.15,
          totalSec: 1.15,
          token: memeToken,
        };
      }
      pushHud(false);
      return key;
    },
    setDirectHudRefs: (refs) => {
      hudRefs = refs;
      lastDomMeters = -1;
      lastDomKakra = -1;
      lastDomCombo = -1;
      lastDomHelmet = -1;
      lastDomScooty = -1;
      lastDomKK = '';
      lastDomBK = '';
      syncDirectHud();
    },
    setCallbacks: (h, g) => {
      onHud = h;
      onGameOver = g;
      pushHud(false);
    },
    dispose: () => {
      soundEngine.stopCurrent();
      soundEngine.stopBgm();
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    },
  };
}
