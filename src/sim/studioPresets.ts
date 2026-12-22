import { THEME_TOKENS } from '../theme/tokens';

export interface StudioLightingPreset {
  id: string;
  label: string;
  backgroundHex: string;
  exposure: number;
  environmentIntensity: number;
  hemi: { skyHex: string; groundHex: string; intensity: number };
  key: { colorHex: string; intensity: number; offset: [number, number, number]; shadowRadius: number };
  fill: { colorHex: string; intensity: number; offset: [number, number, number] };
  rim: { colorHex: string; intensity: number; offset: [number, number, number] };
  bloom: { strength: number; radius: number; threshold: number };
  matEnvIntensity: number;
  deskEnvIntensity: number;
}

/**
 * Data-driven studio lighting & photorealism registry.
 * Add new lighting moods here without touching workbenchScene.ts.
 */
export const STUDIO_LIGHTING_PRESETS: Record<string, StudioLightingPreset> = {
  crumb_studio: {
    id: 'crumb_studio',
    label: 'Neutral Token Studio (Locked)',
    backgroundHex: THEME_TOKENS.bgCanvas,
    exposure: 1.0,
    environmentIntensity: 0.45,
    hemi: { skyHex: '#e6eaee', groundHex: '#23282e', intensity: 0.35 },
    key: { colorHex: '#ffffff', intensity: 2.2, offset: [13.0, 17.5, 12.0], shadowRadius: 2.2 },
    fill: { colorHex: '#d8dee4', intensity: 0.28, offset: [-12.5, 13.0, -9.0] },
    rim: { colorHex: '#f0f2f4', intensity: 0.3, offset: [-6.0, 8.5, 13.0] },
    bloom: { strength: 0.0, radius: 0.0, threshold: 99.0 },
    matEnvIntensity: 0.16,
    deskEnvIntensity: 0.14,
  },
  neutral_lab: {
    id: 'neutral_lab',
    label: 'Neutral Lab Daylight',
    backgroundHex: THEME_TOKENS.bgSurface,
    exposure: 1.0,
    environmentIntensity: 0.55,
    hemi: { skyHex: '#e6eaee', groundHex: '#2c333a', intensity: 0.42 },
    key: { colorHex: '#ffffff', intensity: 2.1, offset: [10.0, 19.0, 11.0], shadowRadius: 2.4 },
    fill: { colorHex: '#d8dee4', intensity: 0.32, offset: [-12.0, 12.0, -8.0] },
    rim: { colorHex: '#f0f2f4', intensity: 0.28, offset: [-5.0, 9.0, 12.0] },
    bloom: { strength: 0.0, radius: 0.0, threshold: 99.0 },
    matEnvIntensity: 0.2,
    deskEnvIntensity: 0.16,
  },
};

export const DEFAULT_STUDIO_PRESET_ID = 'crumb_studio';
