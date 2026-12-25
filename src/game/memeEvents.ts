import { BuiltInAudioKey } from './types';

/**
 * Purely visual beat metadata paired with the 6 built-in MP3 clips.
 * ZERO distance triggers, ZERO timers, ZERO random periodic meme loops.
 */
export const AUDIO_BEAT_LABELS: Record<
  BuiltInAudioKey,
  { headline: string; subline: string; badge: string; accent: string; crackVariant: 0 | 1 | 2 }
> = {
  menu_taunt: {
    headline: 'PAGAL HO?!',
    subline: 'TO PAGAL HO!',
    badge: 'RUN START',
    accent: '#facc15',
    crackVariant: 0,
  },
  short_roast_1: {
    headline: 'BOOM!',
    subline: 'ROAST BEAT!',
    badge: 'POWER / SMASH',
    accent: '#22c55e',
    crackVariant: 0,
  },
  laugh_gag: {
    headline: 'HA HA HA!',
    subline: 'BACHYO RE!',
    badge: 'NEAR MISS',
    accent: '#facc15',
    crackVariant: 1,
  },
  chaos_line_1: {
    headline: 'CHAOS MODE!',
    subline: 'SABAI TODNUS!',
    badge: 'SCOOTY / SMASH',
    accent: '#f97316',
    crackVariant: 2,
  },
  heavy_hit: {
    headline: 'THOKIYO!',
    subline: 'HEAVY HIT!',
    badge: '3 CHOTI KHATTAM',
    accent: '#ef4444',
    crackVariant: 1,
  },
  outro_flex: {
    headline: 'LEVEL MILENA!',
    subline: '3 CHOTI · KHATTAM!',
    badge: 'GAME OVER',
    accent: '#a855f7',
    crackVariant: 2,
  },
};

export const INTRO_TRAP_COPY = {
  headline: 'Aunxa game banauna malai babu!!',
  subline: 'Bachaaune tapaile?',
  badge: 'Aunxa game banauna malai babu!!',
  controlHint: 'Swipe / Arrows · ↑ Jump · ↓ Slide · Grab Helmet & Scooty',
};

export const KO_MEME_COPY = {
  headline: 'LEVEL MILENA!',
  subline: '3 CHOTI THOKIYO · KHATTAM!',
  badge: 'OUTRO FLEX · KO',
};
