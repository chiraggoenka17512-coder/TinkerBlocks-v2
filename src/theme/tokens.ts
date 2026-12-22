/**
 * Single Source of Truth for TinkerBlocks 2D + 3D Design System (60-30-10).
 *
 * Surface tiers (neutral monochrome, <= 15% saturation):
 *   Base:           #090B0E
 *   Surface:        #111419
 *   Floating Glass: rgba(17, 20, 25, 0.78) + blur(16px)
 *
 * Primary Accent (single muted accent, 45%–60% saturation):
 *   #2F8A98 (hsl(188, 53%, 39%))
 */
export const THEME_TOKENS = {
  // 3 Neutral Surface Tiers
  bgCanvas: '#090B0E',
  bgSurface: '#111419',
  bgElevated: '#171B22',
  bgGlass: 'rgba(17, 20, 25, 0.78)',

  // Hairline Borders & Inner Top Light
  borderHairline: 'rgba(255, 255, 255, 0.08)',
  innerHighlight: 'inset 0 1px 0 rgba(255, 255, 255, 0.06)',

  // Text
  textPrimary: '#E6EAEE',
  textMuted: 'rgba(255, 255, 255, 0.56)',
  textSection: 'rgba(255, 255, 255, 0.50)',

  // 3D Lab Surfaces (S <= 15%)
  arenaFloor: '#161A20',
  arenaWall: '#1E232B',
  arenaCap: '#111419',

  // Primary Muted Accent + Hardware Semantics (45%–60% saturation)
  accent: '#2F8A98',
  accentTeal: '#2F8A98',
  accentBlue: '#3B7FC4',
  accentCyan: '#3BA3B8',
  accentOrange: '#C9713B',
  accentGreen: '#3B9B6E',
  accentIndigo: '#6F5CB8',
  accentAmber: '#BF8B30',
  accentRed: '#BF4B4B',

  // Radii & Motion
  radiusCtrl: '6px',
  radiusPanel: '10px',
  easeOut: '150ms cubic-bezier(0.16, 1, 0.3, 1)',
} as const;

export const THEME_HEX = {
  bgCanvas: 0x090b0e,
  arenaFloor: 0x161a20,
  arenaWall: 0x1e232b,
  arenaCap: 0x111419,
  accent: 0x2f8a98,
  accentTeal: 0x2f8a98,
  accentBlue: 0x3b7fc4,
  accentCyan: 0x3ba3b8,
  accentOrange: 0xc9713b,
  accentGreen: 0x3b9b6e,
  accentIndigo: 0x6f5cb8,
  accentAmber: 0xbf8b30,
  accentRed: 0xbf4b4b,
} as const;
