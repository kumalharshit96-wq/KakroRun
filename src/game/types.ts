export type GamePhase = 'title' | 'playing' | 'paused' | 'ko' | 'gameover';

export type LaneIndex = -1 | 0 | 1;

export type ObstacleKind = 'crate' | 'roadblock' | 'cone' | 'gantry' | 'rickshaw';

export type PowerUpKind = 'helmet' | 'scooty';

export type BuiltInAudioKey =
  | 'menu_taunt'
  | 'short_roast_1'
  | 'laugh_gag'
  | 'chaos_line_1'
  | 'heavy_hit'
  | 'outro_flex';

export type AudioEventKey =
  | 'menu_taunt'
  | 'helmet_pickup'
  | 'scooty_pickup'
  | 'obstacle_smash'
  | 'near_miss'
  | 'thokar'
  | 'game_over';

export interface ActiveMemePopup {
  id: string;
  audioKey?: BuiltInAudioKey;
  eventKey?: AudioEventKey;
  headline: string;
  subline: string;
  badge: string;
  accent: string;
  action: 'roast_gag' | 'near_miss' | 'ko_blast' | 'hit_warn' | 'powerup' | 'menu_beat' | 'smash';
  crackVariant: 0 | 1 | 2;
  promptHint?: string;
  remainingSec: number;
  totalSec: number;
  token: number;
}

export type BotId = 'kakra_king' | 'babu_king';

export type GraphicsPreset = 'auto' | 'low' | 'medium' | 'high';
export type EffectiveQuality = 'low' | 'medium' | 'high';

export interface DirectHudRefs {
  metersEl: HTMLElement | null;
  kakraEl: HTMLElement | null;
  comboBadgeEl: HTMLElement | null;
  comboTextEl: HTMLElement | null;
  kkStatusEl: HTMLElement | null;
  bkStatusEl: HTMLElement | null;
  helmetBadgeEl: HTMLElement | null;
  helmetTimeEl: HTMLElement | null;
  scootyBadgeEl: HTMLElement | null;
  scootyTimeEl: HTMLElement | null;
  hitFlashEl: HTMLElement | null;
  fpsEl: HTMLElement | null;
  popupEls: (HTMLElement | null)[];
}

export interface RunnerMatchStats {
  id: 'player' | BotId;
  name: string;
  color: string;
  meters: number;
  kakra: number;
  smashes: number;
  nearMisses: number;
  thokars: number;
  helmetRuns: number;
  scootyRuns: number;
  status: 'alive' | 'ko';
  score: number;
  summary: string;
  isPlayer: boolean;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  meters: number;
  kakra: number;
  isPlayer?: boolean;
  isCurrentRun?: boolean;
  summary?: string;
  status?: 'alive' | 'ko';
  color?: string;
  botId?: BotId;
  score?: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  meters: number;
  kakra: number;
  lives: number;
  maxLives: number;
  combo: number;
  speedKmh: number;
  helmetActive: boolean;
  helmetRemainingSec: number;
  helmetDurationSec: number;
  scootyActive: boolean;
  scootyRemainingSec: number;
  scootyDurationSec: number;
  smashCount: number;
  bestMeters: number;
  bestKakra: number;
  activeMeme: ActiveMemePopup | null;
  hitFlash: number;
  damageToken: number;
  chaosActive: boolean;
  rendererMode: 'webgl' | 'canvas2d';
  shadowsEnabled: boolean;
  graphicsPreset: GraphicsPreset;
  effectiveQuality: EffectiveQuality;
  autoSteppedDown: boolean;
  showFps: boolean;
  muted: boolean;
  volume: number;
  bgmMuted: boolean;
  bgmVolume: number;
  activeAudioKey: BuiltInAudioKey | null;
  lanePromptDir: -1 | 0 | 1;
  matchResults: RunnerMatchStats[];
}

export const GAME_CONSTANTS = {
  LANE_WIDTH: 2.65,
  MAX_LIVES: 3,
  BASE_SPEED: 16.5,
  MAX_SPEED: 34.0,
  SPEED_RAMP_PER_METER: 0.016,
  JUMP_VELOCITY: 12.6,
  GRAVITY: 32.0,
  SLIDE_DURATION: 0.68,
  HELMET_DURATION: 6.0,
  SCOOTY_DURATION: 6.5,
  SCOOTY_SPEED_BONUS: 6.5,
  INVULN_DURATION: 1.55,
  INPUT_BUFFER_MS: 100,
  FIXED_DT: 1 / 60,
  MAX_SUBSTEPS: 4,
  WORLD_METERS_PER_UNIT: 1.0,
  ROAD_WIDTH: 8.8,
  SIDEWALK_WIDTH: 3.0,
  CHUNK_LENGTH: 20,
  CHUNK_COUNT: 7,
  STORAGE_KEY_BEST: 'babu_runner_best_v1',
  STORAGE_KEY_LB: 'babu_runner_leaderboard_v1',
  STORAGE_KEY_NAME: 'babu_runner_player_name_v1',
  STORAGE_KEY_AUDIO: 'babu_runner_audio_v1',
  STORAGE_KEY_GFX: 'babu_runner_gfx_v1',
} as const;
