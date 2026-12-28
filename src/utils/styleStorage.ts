import type {
  AnimationPreset,
  BuiltinSinhalaFont,
  CaptionStyle,
  FontWeightValue,
  SavedCustomStyle,
} from '../types/caption';

const STYLE_STORAGE_KEY = 'sinhala_caption_studio_style_v1';
const CUSTOM_STYLES_STORAGE_KEY = 'sinhala_caption_studio_custom_styles_v1';

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  preset: 'karaoke',
  fontFamily: 'Noto Sans Sinhala',
  legacyFmFont: false,
  fontWeight: 700,
  fontSize: 36,
  textColor: '#FFFFFF',
  highlightColor: '#FACC15',
  showBackground: false,
  textShadowBlur: 8,
  textOutlineWidth: 0,
  neonGlowBlur: 12,
  neonGlowColor: '#00F5FF',
  wordsPerLine: 5,
  horizontalPosition: 50,
  verticalPosition: 78,
};

const VALID_PRESETS: AnimationPreset[] = [
  'karaoke',
  'pop',
  'neon',
  'soft-glow',
  'blur-focus',
  'float-up',
  'typewriter',
];
const VALID_FONTS: BuiltinSinhalaFont[] = [
  'Noto Sans Sinhala',
  'Abhaya Libre',
  'Gemunu Libre',
  'Yaldevi',
  'Noto Serif Sinhala',
  'Stick No Bills',
  'Maname',
];
const VALID_WEIGHTS: FontWeightValue[] = [400, 600, 700, 800];

function isValidFontFamily(font: unknown): font is string {
  if (typeof font !== 'string') return false;
  if (VALID_FONTS.includes(font as BuiltinSinhalaFont)) return true;
  return /^CustomSinhala_[a-z0-9-]+$/i.test(font);
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function sanitizeCaptionStyle(raw: unknown): CaptionStyle {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CAPTION_STYLE };
  }
  const obj = raw as Record<string, unknown>;
  const preset = VALID_PRESETS.includes(obj.preset as AnimationPreset)
    ? (obj.preset as AnimationPreset)
    : DEFAULT_CAPTION_STYLE.preset;
  const fontFamily = isValidFontFamily(obj.fontFamily)
    ? obj.fontFamily
    : DEFAULT_CAPTION_STYLE.fontFamily;
  const fontWeight = VALID_WEIGHTS.includes(obj.fontWeight as FontWeightValue)
    ? (obj.fontWeight as FontWeightValue)
    : DEFAULT_CAPTION_STYLE.fontWeight;

  return {
    preset,
    fontFamily,
    legacyFmFont:
      typeof obj.legacyFmFont === 'boolean'
        ? obj.legacyFmFont
        : DEFAULT_CAPTION_STYLE.legacyFmFont,
    fontWeight,
    fontSize: Math.round(clampNum(obj.fontSize, 5, 64, DEFAULT_CAPTION_STYLE.fontSize)),
    textColor:
      typeof obj.textColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.textColor)
        ? obj.textColor
        : DEFAULT_CAPTION_STYLE.textColor,
    highlightColor:
      typeof obj.highlightColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.highlightColor)
        ? obj.highlightColor
        : DEFAULT_CAPTION_STYLE.highlightColor,
    showBackground:
      typeof obj.showBackground === 'boolean'
        ? obj.showBackground
        : DEFAULT_CAPTION_STYLE.showBackground,
    textShadowBlur: Math.round(
      clampNum(obj.textShadowBlur, 0, 20, DEFAULT_CAPTION_STYLE.textShadowBlur)
    ),
    textOutlineWidth:
      Math.round(clampNum(obj.textOutlineWidth, 0, 4, DEFAULT_CAPTION_STYLE.textOutlineWidth) * 2) /
      2,
    neonGlowBlur: Math.round(
      clampNum(obj.neonGlowBlur, 0, 40, DEFAULT_CAPTION_STYLE.neonGlowBlur)
    ),
    neonGlowColor:
      typeof obj.neonGlowColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.neonGlowColor)
        ? obj.neonGlowColor
        : DEFAULT_CAPTION_STYLE.neonGlowColor,
    wordsPerLine: Math.round(
      clampNum(obj.wordsPerLine, 1, 8, DEFAULT_CAPTION_STYLE.wordsPerLine)
    ),
    horizontalPosition: Math.round(
      clampNum(obj.horizontalPosition, 5, 95, DEFAULT_CAPTION_STYLE.horizontalPosition)
    ),
    verticalPosition: Math.round(
      clampNum(obj.verticalPosition, 5, 95, DEFAULT_CAPTION_STYLE.verticalPosition)
    ),
  };
}

export function loadSavedCaptionStyle(): CaptionStyle {
  try {
    const raw = localStorage.getItem(STYLE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CAPTION_STYLE };
    return sanitizeCaptionStyle(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CAPTION_STYLE };
  }
}

export function saveCaptionStyle(style: CaptionStyle): void {
  try {
    localStorage.setItem(STYLE_STORAGE_KEY, JSON.stringify(style));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function sanitizeCustomStyles(raw: unknown): SavedCustomStyle[] {
  if (!Array.isArray(raw)) return [];
  const items: SavedCustomStyle[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    if (typeof obj.id !== 'string' || typeof obj.name !== 'string' || !obj.name.trim()) continue;
    items.push({
      id: obj.id,
      name: obj.name.trim().slice(0, 40),
      style: sanitizeCaptionStyle(obj.style),
      createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    });
  }
  return items;
}

export function loadSavedCustomStyles(): SavedCustomStyle[] {
  try {
    const raw = localStorage.getItem(CUSTOM_STYLES_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeCustomStyles(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveCustomStyles(styles: SavedCustomStyle[]): void {
  try {
    localStorage.setItem(CUSTOM_STYLES_STORAGE_KEY, JSON.stringify(styles));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}
