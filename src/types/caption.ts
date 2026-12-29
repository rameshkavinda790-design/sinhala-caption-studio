export type EngineMode = 'gemini' | 'whisper';

export type AccentThemeId = 'amber' | 'cyan' | 'emerald' | 'purple' | 'rose';

export type WhisperModelId =
  | 'onnx-community/whisper-small'
  | 'onnx-community/whisper-base';

export type AnimationPreset =
  | 'karaoke'
  | 'pop'
  | 'neon'
  | 'soft-glow'
  | 'blur-focus'
  | 'float-up'
  | 'typewriter';

export type BuiltinSinhalaFont =
  | 'Noto Sans Sinhala'
  | 'Abhaya Libre'
  | 'Gemunu Libre'
  | 'Yaldevi'
  | 'Noto Serif Sinhala'
  | 'Stick No Bills'
  | 'Maname';

export type SinhalaFont = BuiltinSinhalaFont | (string & {});

export interface CustomFontAsset {
  id: string;
  family: string;
  displayName: string;
  fileName: string;
  createdAt: number;
}

export type FontWeightValue = 400 | 600 | 700 | 800;

export interface WordTiming {
  text: string;
  start: number; // seconds
  end: number;   // seconds
  speaker?: string;
}

export interface CaptionSegment {
  id: string;
  start: number; // seconds
  end: number;   // seconds
  text: string;
  words: WordTiming[];
}

export interface CaptionStyle {
  preset: AnimationPreset;
  fontFamily: SinhalaFont;
  legacyFmFont: boolean;      // Convert Unicode Sinhala -> FM/Isi ASCII at render time only
  fontWeight: FontWeightValue;
  fontSize: number;           // px at reference 720p preview/export scale (5..64)
  textColor: string;          // hex color
  highlightColor: string;     // hex color
  showBackground: boolean;
  textShadowBlur: number;     // px blur at 720p scale (0..20, 0 = disabled)
  textOutlineWidth: number;   // px black stroke width at 720p scale (0..4, 0 = disabled)
  neonGlowBlur: number;       // px glow intensity at 720p scale (0..40, 0 = disabled)
  neonGlowColor: string;      // hex color for Glow / Neon preset
  wordsPerLine: number;       // max words per caption cue (1..8)
  horizontalPosition: number; // percentage from left (5..95)
  verticalPosition: number;   // percentage from top (5..95)
}

export interface SavedCustomStyle {
  id: string;
  name: string;
  style: CaptionStyle;
  createdAt: number;
}

export type ExportQuality = '720p' | '1080p' | 'original';

export type ExportBackgroundMode = 'video' | 'greenscreen';

export interface MediaAsset {
  file: File;
  name: string;
  sizeBytes: number;
  kind: 'video' | 'audio';
  objectUrl: string;
  duration: number;
  width?: number;
  height?: number;
}

export interface WhisperProgressState {
  phase: 'idle' | 'downloading' | 'loading' | 'transcribing' | 'ready' | 'error';
  file?: string;
  progress: number; // 0..100
  message: string;
  backend?: 'webgpu' | 'wasm';
}

export type ExportEngineLabel = 'WebCodecs MP4' | 'MediaRecorder';

export interface ExportProgressState {
  active: boolean;
  progress: number; // 0..100
  stage: string;
  engineLabel?: ExportEngineLabel;
}
