import type { VideoStyleId } from '../src/types.js';

export interface ThemePalette {
  bg: string;
  bgSecondary: string;
  surface: string;
  border: string;
  ink: string;
  muted: string;
  glowA: string;
  glowB: string;
  gridColor: string;
  fontHeading: string;
  fontBody: string;
  fontMono: string;
  isDark: boolean;
}

export const THEME_PALETTES: Record<VideoStyleId, ThemePalette> = {
  cinematic: {
    bg: '#08110f',
    bgSecondary: '#0f1f1b',
    surface: 'rgba(19, 36, 31, 0.78)',
    border: 'rgba(72, 187, 148, 0.24)',
    ink: '#f4f8f6',
    muted: '#9cb3ab',
    glowA: 'rgba(29, 128, 105, 0.42)',
    glowB: 'rgba(53, 168, 120, 0.22)',
    gridColor: 'rgba(155, 210, 188, 0.06)',
    fontHeading: '"Space Grotesk", "Manrope", "Segoe UI", sans-serif',
    fontBody: '"Inter", "DM Sans", "Segoe UI", sans-serif',
    fontMono: '"JetBrains Mono", "Consolas", monospace',
    isDark: true,
  },
  enterprise: {
    bg: '#0b1220',
    bgSecondary: '#111c30',
    surface: 'rgba(20, 31, 52, 0.84)',
    border: 'rgba(148, 163, 184, 0.22)',
    ink: '#f8fafc',
    muted: '#94a3b8',
    glowA: 'rgba(29, 128, 105, 0.28)',
    glowB: 'rgba(59, 130, 246, 0.2)',
    gridColor: 'rgba(148, 163, 184, 0.06)',
    fontHeading: '"Inter", "Segoe UI", sans-serif',
    fontBody: '"Inter", "Segoe UI", sans-serif',
    fontMono: '"JetBrains Mono", "Consolas", monospace',
    isDark: true,
  },
  'futuristic-ai': {
    bg: '#07090f',
    bgSecondary: '#0d1424',
    surface: 'rgba(15, 23, 42, 0.8)',
    border: 'rgba(56, 189, 248, 0.25)',
    ink: '#f1f5f9',
    muted: '#94a3b8',
    glowA: 'rgba(16, 185, 129, 0.35)',
    glowB: 'rgba(56, 189, 248, 0.3)',
    gridColor: 'rgba(56, 189, 248, 0.07)',
    fontHeading: '"Space Grotesk", "Segoe UI", sans-serif',
    fontBody: '"Inter", "Segoe UI", sans-serif',
    fontMono: '"JetBrains Mono", "Consolas", monospace',
    isDark: true,
  },
  startup: {
    bg: '#0d1412',
    bgSecondary: '#14201c',
    surface: 'rgba(24, 38, 33, 0.85)',
    border: 'rgba(53, 168, 120, 0.3)',
    ink: '#ffffff',
    muted: '#a7bcb3',
    glowA: 'rgba(29, 128, 105, 0.45)',
    glowB: 'rgba(245, 158, 11, 0.16)',
    gridColor: 'rgba(255, 255, 255, 0.05)',
    fontHeading: '"Manrope", "Space Grotesk", "Segoe UI", sans-serif',
    fontBody: '"DM Sans", "Inter", "Segoe UI", sans-serif',
    fontMono: '"JetBrains Mono", "Consolas", monospace',
    isDark: true,
  },
  'developer-tool': {
    bg: '#090b0d',
    bgSecondary: '#11161a',
    surface: 'rgba(18, 24, 29, 0.88)',
    border: 'rgba(110, 231, 183, 0.2)',
    ink: '#e6edf3',
    muted: '#8b949e',
    glowA: 'rgba(29, 128, 105, 0.3)',
    glowB: 'rgba(110, 231, 183, 0.14)',
    gridColor: 'rgba(110, 231, 183, 0.05)',
    fontHeading: '"JetBrains Mono", "Space Grotesk", monospace',
    fontBody: '"Inter", "Segoe UI", sans-serif',
    fontMono: '"JetBrains Mono", "Consolas", monospace',
    isDark: true,
  },
  dashboard: {
    bg: '#0a1414',
    bgSecondary: '#112121',
    surface: 'rgba(17, 35, 34, 0.86)',
    border: 'rgba(45, 212, 191, 0.24)',
    ink: '#f0fdfa',
    muted: '#99b8b4',
    glowA: 'rgba(20, 184, 166, 0.32)',
    glowB: 'rgba(29, 128, 105, 0.22)',
    gridColor: 'rgba(45, 212, 191, 0.06)',
    fontHeading: '"Space Grotesk", "Segoe UI", sans-serif',
    fontBody: '"Inter", "Segoe UI", sans-serif',
    fontMono: '"JetBrains Mono", "Consolas", monospace',
    isDark: true,
  },
  minimal: {
    bg: '#f6f8f7',
    bgSecondary: '#eaf2ee',
    surface: 'rgba(255, 255, 255, 0.9)',
    border: 'rgba(24, 35, 33, 0.1)',
    ink: '#14201c',
    muted: '#5f7069',
    glowA: 'rgba(29, 128, 105, 0.16)',
    glowB: 'rgba(53, 168, 120, 0.1)',
    gridColor: 'rgba(24, 35, 33, 0.05)',
    fontHeading: '"Manrope", "Inter", "Segoe UI", sans-serif',
    fontBody: '"Inter", "Segoe UI", sans-serif',
    fontMono: '"JetBrains Mono", "Consolas", monospace',
    isDark: false,
  },
};
