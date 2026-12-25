import { EffectiveQuality, GAME_CONSTANTS, GraphicsPreset } from './types';

export interface QualityProfile {
  pixelRatio: number;
  maxParticles: number;
  maxPopups: number;
  dynamicShadows: boolean;
  fogNear: number;
  fogFar: number;
  camFar: number;
}

export function loadGraphicsPreset(): GraphicsPreset {
  try {
    const raw = localStorage.getItem(GAME_CONSTANTS.STORAGE_KEY_GFX);
    if (raw === 'low' || raw === 'medium' || raw === 'high' || raw === 'auto') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'auto';
}

export function saveGraphicsPreset(preset: GraphicsPreset): void {
  try {
    localStorage.setItem(GAME_CONSTANTS.STORAGE_KEY_GFX, preset);
  } catch {
    // Ignore storage errors
  }
}

export function detectAutoQuality(): EffectiveQuality {
  try {
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    if (typeof mem === 'number' && mem <= 4) {
      return 'low';
    }
  } catch {
    // Fallback safely
  }
  return 'medium';
}

export function resolveQuality(preset: GraphicsPreset): EffectiveQuality {
  return preset === 'auto' ? detectAutoQuality() : preset;
}

export function getQualityProfile(q: EffectiveQuality): QualityProfile {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  switch (q) {
    case 'low':
      return {
        pixelRatio: 1.0,
        maxParticles: 10,
        maxPopups: 2,
        dynamicShadows: false,
        fogNear: 22,
        fogFar: 74,
        camFar: 92,
      };
    case 'medium':
      return {
        pixelRatio: Math.min(dpr, 1.5),
        maxParticles: 24,
        maxPopups: 4,
        dynamicShadows: false, // Baked ground contact shadows only
        fogNear: 30,
        fogFar: 102,
        camFar: 126,
      };
    case 'high':
      return {
        pixelRatio: Math.min(dpr, 2.0),
        maxParticles: 48,
        maxPopups: 4,
        dynamicShadows: true,
        fogNear: 34,
        fogFar: 118,
        camFar: 160,
      };
  }
}
