import { AudioEventKey, BuiltInAudioKey, GAME_CONSTANTS, GamePhase } from './types';

/**
 * Exclusive built-in audio registry.
 * ZERO synthesized meme speech, ZERO TTS, ZERO procedural comedy stings,
 * ZERO timers/intervals/loops.
 */
export const BUILTIN_AUDIO: Record<BuiltInAudioKey, string> = {
  menu_taunt: './audio/Viral Nepali Meme_ ta pagal ho.mp3',
  short_roast_1: './audio/1788548839303-4661657.mp3',
  laugh_gag: './audio/1788549229272-2842564.mp3',
  chaos_line_1: './audio/1788549611807-6064532.mp3',
  heavy_hit: './audio/1788549854280-9197857.mp3',
  outro_flex: './audio/1788549959716-1470845.mp3',
};

/**
 * Priority hierarchy: OUTRO_FLEX > HEAVY_HIT > POWERUP/SMASH > NEAR_MISS
 */
const EVENT_PRIORITY: Record<AudioEventKey, number> = {
  game_over: 4,       // OUTRO_FLEX
  thokar: 3,          // HEAVY_HIT
  helmet_pickup: 2,   // POWERUP / SMASH
  scooty_pickup: 2,   // POWERUP / SMASH
  obstacle_smash: 2,  // POWERUP / SMASH
  menu_taunt: 2,      // MENU / START
  near_miss: 1,       // NEAR_MISS (laugh_gag — lowest priority)
};

const EVENT_COOLDOWN_MS: Record<AudioEventKey, number> = {
  menu_taunt: 2400,
  helmet_pickup: 1200,
  scooty_pickup: 1200,
  obstacle_smash: 1200,
  near_miss: 7000,    // >= 7s cooldown for rare near-miss audio
  thokar: 1200,
  game_over: 1500,
};

const NEAR_MISS_BLOCK_AFTER_HIGH_PRIO_MS = 1800;

const ALL_CLIPS: BuiltInAudioKey[] = [
  'menu_taunt',
  'short_roast_1',
  'laugh_gag',
  'chaos_line_1',
  'heavy_hit',
  'outro_flex',
];

export const BGM_AUDIO_URL = './audio/bgm_pisab_lagyo.mp3';

const DEFAULT_SFX_VOLUME = 0.85;
const DEFAULT_BGM_VOLUME = 0.18;
const DUCK_RATIO = 0.22;
const DUCK_TAIL_MS = 350;
const DUCK_FALLBACK_CLIP_MS = 2200;

interface StoredAudioPrefs {
  muted: boolean;
  volume: number;
  bgmMuted: boolean;
  bgmVolume: number;
}

export interface PlayEventContext {
  phase: GamePhase;
  eventVerified: boolean;
  preferHeavyClip?: boolean;
  invulnerable?: boolean;
}

class EventDrivenAudioEngine {
  private elements = new Map<BuiltInAudioKey, HTMLAudioElement>();
  private failed = new Set<BuiltInAudioKey>();
  private lastEventAt = new Map<AudioEventKey, number>();
  private lastHighPriorityAt = -Infinity;
  private currentEl: HTMLAudioElement | null = null;
  private currentKey: BuiltInAudioKey | null = null;
  private currentPriority = 0;
  private muted = false;
  private volume = DEFAULT_SFX_VOLUME;
  private initialized = false;
  private testIndex = 0;

  // Dedicated BGM channel (isolated from playEventAudio cooldown/overlap lock)
  private bgmEl: HTMLAudioElement | null = null;
  private bgmInitialized = false;
  private bgmFailed = false;
  private bgmMuted = false;
  private bgmVolume = DEFAULT_BGM_VOLUME;

  // Slider-aware smooth auto-ducking state
  private duckFactor = 1.0;
  private duckTarget = 1.0;
  private duckRafId = 0;
  private duckLastTs = 0;
  private duckReleaseTimer: number | null = null;

  constructor() {
    this.loadPrefs();
  }

  private loadPrefs(): void {
    try {
      const raw = localStorage.getItem(GAME_CONSTANTS.STORAGE_KEY_AUDIO);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<StoredAudioPrefs>;
      if (typeof parsed.muted === 'boolean') this.muted = parsed.muted;
      if (typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)) {
        this.volume = Math.max(0, Math.min(1, parsed.volume));
      }
      if (typeof parsed.bgmMuted === 'boolean') this.bgmMuted = parsed.bgmMuted;
      if (typeof parsed.bgmVolume === 'number' && Number.isFinite(parsed.bgmVolume)) {
        this.bgmVolume = Math.max(0, Math.min(1, parsed.bgmVolume));
      }
    } catch {
      // Ignore storage errors
    }
  }

  private savePrefs(): void {
    try {
      const data: StoredAudioPrefs = {
        muted: this.muted,
        volume: this.volume,
        bgmMuted: this.bgmMuted,
        bgmVolume: this.bgmVolume,
      };
      localStorage.setItem(GAME_CONSTANTS.STORAGE_KEY_AUDIO, JSON.stringify(data));
    } catch {
      // Ignore storage errors
    }
  }

  private getTargetBgmVolume(): number {
    return this.bgmMuted ? 0 : this.bgmVolume;
  }

  private applyBgmVolume(): void {
    if (!this.bgmEl) return;
    const target = Math.max(0, Math.min(1, this.getTargetBgmVolume() * this.duckFactor));
    this.bgmEl.volume = target;
  }

  private clearDuckReleaseTimer(): void {
    if (this.duckReleaseTimer !== null) {
      window.clearTimeout(this.duckReleaseTimer);
      this.duckReleaseTimer = null;
    }
  }

  private ensureDuckAnim(): void {
    if (this.duckRafId !== 0 || typeof window === 'undefined') return;
    this.duckLastTs = performance.now();
    const step = (ts: number) => {
      const dt = Math.min(0.1, Math.max(0.001, (ts - this.duckLastTs) / 1000));
      this.duckLastTs = ts;
      const rate = this.duckTarget < this.duckFactor ? 18 : 6.5;
      const alpha = 1 - Math.exp(-rate * dt);
      this.duckFactor += (this.duckTarget - this.duckFactor) * alpha;

      if (Math.abs(this.duckFactor - this.duckTarget) < 0.003) {
        this.duckFactor = this.duckTarget;
        this.applyBgmVolume();
        this.duckRafId = 0;
        return;
      }

      this.applyBgmVolume();
      this.duckRafId = window.requestAnimationFrame(step);
    };
    this.duckRafId = window.requestAnimationFrame(step);
  }

  private scheduleDuckReleaseAfter(delayMs: number): void {
    this.clearDuckReleaseTimer();
    this.duckReleaseTimer = window.setTimeout(() => {
      this.duckReleaseTimer = null;
      this.duckTarget = 1.0;
      this.ensureDuckAnim();
    }, Math.max(0, delayMs));
  }

  private beginDuck(audio: HTMLAudioElement): void {
    this.duckTarget = DUCK_RATIO;
    this.ensureDuckAnim();
    const clipMs =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration * 1000
        : DUCK_FALLBACK_CLIP_MS;
    this.scheduleDuckReleaseAfter(clipMs + DUCK_TAIL_MS);
  }

  private ensureBgmInitialized(): void {
    if (this.bgmInitialized || typeof window === 'undefined') return;
    this.bgmInitialized = true;

    const bgm = new Audio();
    bgm.preload = 'auto';
    bgm.loop = true;
    bgm.src = encodeURI(BGM_AUDIO_URL);
    bgm.volume = Math.max(0, Math.min(1, this.getTargetBgmVolume() * this.duckFactor));

    bgm.addEventListener('error', () => {
      if (!this.bgmFailed) {
        this.bgmFailed = true;
        console.warn(`[GameAudio] Failed to load BGM from ${BGM_AUDIO_URL}`);
      }
    });

    this.bgmEl = bgm;
  }

  private ensureInitialized(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    for (const key of ALL_CLIPS) {
      const url = BUILTIN_AUDIO[key];
      const audio = new Audio();
      audio.preload = 'auto';
      audio.loop = false;
      audio.volume = this.muted ? 0 : this.volume;
      audio.src = encodeURI(url);

      audio.addEventListener('error', () => {
        if (!this.failed.has(key)) {
          this.failed.add(key);
          console.warn(`[GameAudio] Failed to load built-in clip "${key}" from ${url}`);
        }
        if (this.currentEl === audio) {
          this.currentEl = null;
          this.currentKey = null;
          this.currentPriority = 0;
          this.scheduleDuckReleaseAfter(DUCK_TAIL_MS);
        }
      });

      audio.addEventListener('loadedmetadata', () => {
        if (this.currentEl === audio && !audio.paused && !audio.ended) {
          const remainingSec = Math.max(0, (audio.duration || 0) - (audio.currentTime || 0));
          if (Number.isFinite(remainingSec) && remainingSec > 0) {
            this.scheduleDuckReleaseAfter(remainingSec * 1000 + DUCK_TAIL_MS);
          }
        }
      });

      audio.addEventListener('ended', () => {
        if (this.currentEl === audio) {
          this.currentEl = null;
          this.currentKey = null;
          this.currentPriority = 0;
          this.scheduleDuckReleaseAfter(DUCK_TAIL_MS);
        }
      });

      this.elements.set(key, audio);
    }
  }

  public startBgm(): void {
    if (this.bgmFailed || typeof window === 'undefined') return;
    this.ensureBgmInitialized();
    const bgm = this.bgmEl;
    if (!bgm) return;
    this.applyBgmVolume();
    if (!bgm.paused) return;
    try {
      const p = bgm.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          console.warn('[GameAudio] BGM playback blocked/failed:', err);
        });
      }
    } catch (err) {
      console.warn('[GameAudio] Error starting BGM:', err);
    }
  }

  public stopBgm(): void {
    if (this.duckRafId !== 0) {
      window.cancelAnimationFrame(this.duckRafId);
      this.duckRafId = 0;
    }
    this.clearDuckReleaseTimer();
    this.duckFactor = 1.0;
    this.duckTarget = 1.0;
    if (this.bgmEl) {
      try {
        this.bgmEl.pause();
      } catch {
        // Silent
      }
    }
  }

  public unlock(): void {
    this.ensureInitialized();
    for (const audio of this.elements.values()) {
      try {
        audio.load();
      } catch {
        // Silent
      }
    }
    this.startBgm();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.savePrefs();
    for (const audio of this.elements.values()) {
      audio.volume = muted ? 0 : this.volume;
    }
    if (muted) {
      this.stopCurrent();
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, vol));
    this.volume = clamped;
    if (clamped > 0 && this.muted) {
      this.muted = false;
    }
    this.savePrefs();
    for (const audio of this.elements.values()) {
      audio.volume = this.muted ? 0 : this.volume;
    }
  }

  public isBgmMuted(): boolean {
    return this.bgmMuted;
  }

  public setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;
    this.savePrefs();
    this.applyBgmVolume();
    if (!muted && this.bgmVolume > 0) {
      this.startBgm();
    }
  }

  public getBgmVolume(): number {
    return this.bgmVolume;
  }

  public setBgmVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, vol));
    this.bgmVolume = clamped;
    if (clamped > 0 && this.bgmMuted) {
      this.bgmMuted = false;
    }
    this.savePrefs();
    this.applyBgmVolume();
    if (clamped > 0) {
      this.startBgm();
    }
  }

  public getActiveKey(): BuiltInAudioKey | null {
    if (this.currentEl && !this.currentEl.paused && !this.currentEl.ended) {
      return this.currentKey;
    }
    return null;
  }

  public stopCurrent(keepDuck = false): void {
    const hadActive = this.currentEl !== null;
    if (this.currentEl) {
      try {
        this.currentEl.pause();
        this.currentEl.currentTime = 0;
      } catch {
        // Ignore pause errors
      }
      this.currentEl = null;
      this.currentKey = null;
      this.currentPriority = 0;
    }
    if (hadActive && !keepDuck) {
      this.scheduleDuckReleaseAfter(DUCK_TAIL_MS);
    }
  }

  private resolveClipForEvent(eventKey: AudioEventKey, preferHeavyClip?: boolean): BuiltInAudioKey {
    switch (eventKey) {
      case 'menu_taunt':
        return 'menu_taunt';
      case 'helmet_pickup':
        return 'short_roast_1';
      case 'scooty_pickup':
        return 'chaos_line_1';
      case 'obstacle_smash':
        return preferHeavyClip ? 'chaos_line_1' : 'short_roast_1';
      case 'near_miss':
        return 'laugh_gag';
      case 'thokar':
        return 'heavy_hit';
      case 'game_over':
        return 'outro_flex';
    }
  }

  private startClip(clipKey: BuiltInAudioKey, priority: number): boolean {
    if (this.failed.has(clipKey)) return false;
    const audio = this.elements.get(clipKey);
    if (!audio) return false;

    try {
      audio.loop = false;
      audio.volume = this.muted ? 0 : this.volume;
      audio.currentTime = 0;
      this.currentEl = audio;
      this.currentKey = clipKey;
      this.currentPriority = priority;

      if (!this.muted && this.volume > 0.001) {
        this.beginDuck(audio);
      }

      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          if (this.currentEl === audio) {
            this.currentEl = null;
            this.currentKey = null;
            this.currentPriority = 0;
            this.scheduleDuckReleaseAfter(DUCK_TAIL_MS);
          }
          console.warn(`[GameAudio] Playback blocked/failed for "${clipKey}":`, err);
        });
      }
      return true;
    } catch (err) {
      this.currentEl = null;
      this.currentKey = null;
      this.currentPriority = 0;
      this.scheduleDuckReleaseAfter(DUCK_TAIL_MS);
      console.warn(`[GameAudio] Error playing "${clipKey}":`, err);
      return false;
    }
  }

  /**
   * Central event-driven audio guard with priority protection:
   *  OUTRO_FLEX (4) > HEAVY_HIT (3) > POWERUP/SMASH (2) > NEAR_MISS (1)
   * Drops laugh_gag if a higher-priority clip played within the last 1.8s.
   */
  public playEventAudio(eventKey: AudioEventKey, ctx: PlayEventContext): BuiltInAudioKey | null {
    if (!ctx.eventVerified) return null;
    if (this.muted || this.volume <= 0.001) return null;

    // Strict phase / in-run verification
    if (eventKey === 'menu_taunt') {
      if (ctx.phase !== 'title' && ctx.phase !== 'playing') return null;
    } else if (eventKey === 'game_over') {
      if (ctx.phase !== 'ko') return null;
    } else {
      if (ctx.phase !== 'playing') return null;
    }

    if (eventKey === 'thokar' && ctx.invulnerable) return null;

    this.ensureInitialized();

    const now = performance.now();
    const nextPriority = EVENT_PRIORITY[eventKey];

    // Drop near_miss (laugh_gag) if any higher-priority clip played in the last 1.8s
    if (eventKey === 'near_miss' && now - this.lastHighPriorityAt < NEAR_MISS_BLOCK_AFTER_HIGH_PRIO_MS) {
      return null;
    }

    // Per-event cooldown guard
    const cooldown = EVENT_COOLDOWN_MS[eventKey];
    const lastAt = this.lastEventAt.get(eventKey) ?? -Infinity;
    if (now - lastAt < cooldown) {
      return null;
    }

    // Active-clip lock & priority override (never stack two clips)
    const activeClip = this.getActiveKey();
    if (activeClip) {
      if (nextPriority > this.currentPriority) {
        this.stopCurrent(true);
      } else {
        return null;
      }
    }

    const clipKey = this.resolveClipForEvent(eventKey, ctx.preferHeavyClip);
    this.lastEventAt.set(eventKey, now);
    if (nextPriority >= 2) {
      this.lastHighPriorityAt = now;
    }
    const started = this.startClip(clipKey, nextPriority);
    return started ? clipKey : null;
  }

  public testNextClip(): BuiltInAudioKey | null {
    this.ensureInitialized();
    const key = ALL_CLIPS[this.testIndex % ALL_CLIPS.length];
    this.testIndex++;
    if (this.muted) {
      this.setMuted(false);
    }
    this.startBgm();
    this.stopCurrent(true);
    this.startClip(key, 2);
    return key;
  }
}

export const soundEngine = new EventDrivenAudioEngine();
