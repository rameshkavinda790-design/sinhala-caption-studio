import type { AccentThemeId } from '../types/caption';

const THEME_STORAGE_KEY = 'sinhala_caption_studio_accent_theme_v1';

export interface AccentThemePreset {
  id: AccentThemeId;
  name: string;
  primary: string;
  hover: string;
  light: string;
  contrast: string;
  soft: string;
  glow: string;
}

export const ACCENT_THEMES: AccentThemePreset[] = [
  {
    id: 'amber',
    name: 'Amber / Gold',
    primary: '#FACC15',
    hover: '#F59E0B',
    light: '#FDE047',
    contrast: '#09090B',
    soft: 'rgba(250, 204, 21, 0.14)',
    glow: 'rgba(250, 204, 21, 0.35)',
  },
  {
    id: 'cyan',
    name: 'Cyber Cyan',
    primary: '#22D3EE',
    hover: '#06B6D4',
    light: '#67E8F9',
    contrast: '#09090B',
    soft: 'rgba(34, 211, 238, 0.14)',
    glow: 'rgba(6, 182, 212, 0.35)',
  },
  {
    id: 'emerald',
    name: 'Emerald Green',
    primary: '#34D399',
    hover: '#10B981',
    light: '#6EE7B7',
    contrast: '#09090B',
    soft: 'rgba(52, 211, 153, 0.14)',
    glow: 'rgba(16, 185, 129, 0.35)',
  },
  {
    id: 'purple',
    name: 'Electric Purple',
    primary: '#A855F7',
    hover: '#C084FC',
    light: '#D8B4FE',
    contrast: '#FFFFFF',
    soft: 'rgba(168, 85, 247, 0.16)',
    glow: 'rgba(168, 85, 247, 0.38)',
  },
  {
    id: 'rose',
    name: 'Rose Pink',
    primary: '#F43F5E',
    hover: '#FB7185',
    light: '#FDA4AF',
    contrast: '#FFFFFF',
    soft: 'rgba(244, 63, 94, 0.16)',
    glow: 'rgba(244, 63, 94, 0.38)',
  },
];

export function getAccentThemePreset(id: unknown): AccentThemePreset {
  return ACCENT_THEMES.find((t) => t.id === id) ?? ACCENT_THEMES[0];
}

export function loadSavedAccentTheme(): AccentThemeId {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return getAccentThemePreset(saved).id;
  } catch {
    return 'amber';
  }
}

export function saveAccentTheme(themeId: AccentThemeId): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, themeId);
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function applyAccentTheme(themeId: AccentThemeId): AccentThemePreset {
  const theme = getAccentThemePreset(themeId);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.accent = theme.id;
    root.style.setProperty('--accent-primary', theme.primary);
    root.style.setProperty('--accent-hover', theme.hover);
    root.style.setProperty('--accent-light', theme.light);
    root.style.setProperty('--accent-contrast', theme.contrast);
    root.style.setProperty('--accent-soft', theme.soft);
    root.style.setProperty('--accent-glow', theme.glow);
  }
  return theme;
}
