import {
  BookmarkPlus,
  Move,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  AnimationPreset,
  BuiltinSinhalaFont,
  CaptionStyle,
  CustomFontAsset,
  FontWeightValue,
  SavedCustomStyle,
  SinhalaFont,
} from '../types/caption';
import { loadSavedCustomStyles, saveCustomStyles } from '../utils/styleStorage';

interface StyleControlsProps {
  style: CaptionStyle;
  onChange: (next: CaptionStyle) => void;
  customFonts?: CustomFontAsset[];
  onUploadCustomFont?: (file: File) => Promise<void>;
  onDeleteCustomFont?: (font: CustomFontAsset) => Promise<void>;
}

const PRESETS: Array<{ id: AnimationPreset; label: string; desc: string }> = [
  { id: 'karaoke', label: 'Word Highlight', desc: 'Karaoke / Reels pill' },
  { id: 'pop', label: 'Pop-in / Bounce', desc: '1–3 word center pop' },
  { id: 'neon', label: 'Glow / Neon', desc: 'Luminous neon bloom' },
  { id: 'soft-glow', label: 'Soft Glow Fade', desc: 'Smooth lyrics glow' },
  { id: 'blur-focus', label: 'Blur to Focus', desc: 'Sharpens into view' },
  { id: 'float-up', label: 'Slow Float Up', desc: 'Gentle upward drift' },
  { id: 'typewriter', label: 'Typewriter Reveal', desc: 'Character-by-character' },
];

const FONTS: Array<{ id: BuiltinSinhalaFont; label: string }> = [
  { id: 'Noto Sans Sinhala', label: 'Noto Sans Sinhala (Clean)' },
  { id: 'Gemunu Libre', label: 'Gemunu Libre (Bold Reels)' },
  { id: 'Abhaya Libre', label: 'Abhaya Libre (Editorial)' },
  { id: 'Yaldevi', label: 'Yaldevi (Modern & Clean)' },
  { id: 'Noto Serif Sinhala', label: 'Noto Serif Sinhala (Cinematic / Classic Serif)' },
  { id: 'Stick No Bills', label: 'Stick No Bills (Bold / Impact)' },
  { id: 'Maname', label: 'Maname (Stylish / Artistic)' },
];

const FONT_WEIGHTS: Array<{ value: FontWeightValue; label: string }> = [
  { value: 400, label: 'Regular (400)' },
  { value: 600, label: 'Semi-Bold (600)' },
  { value: 700, label: 'Bold (700)' },
  { value: 800, label: 'Extra Bold (800)' },
];

const TEXT_COLOR_SWATCHES: Array<{ hex: string; name: string }> = [
  { hex: '#FFFFFF', name: 'Pure White' },
  { hex: '#FEF08A', name: 'Soft Cream' },
  { hex: '#FACC15', name: 'Amber Gold' },
  { hex: '#38BDF8', name: 'Sky Cyan' },
  { hex: '#34D399', name: 'Mint Green' },
  { hex: '#09090B', name: 'Matte Black' },
];

const HIGHLIGHT_SWATCHES: Array<{ hex: string; name: string }> = [
  { hex: '#FACC15', name: 'Yellow' },
  { hex: '#34D399', name: 'Emerald' },
  { hex: '#38BDF8', name: 'Sky Blue' },
  { hex: '#F472B6', name: 'Pink' },
  { hex: '#FB923C', name: 'Orange' },
];

const NEON_GLOW_SWATCHES: Array<{ hex: string; name: string }> = [
  { hex: '#00F5FF', name: 'Neon Cyan' },
  { hex: '#FF2E93', name: 'Electric Pink' },
  { hex: '#FACC15', name: 'Amber / Yellow' },
  { hex: '#39FF14', name: 'Neon Green' },
  { hex: '#A855F7', name: 'Purple' },
  { hex: '#FFFFFF', name: 'Pure White' },
];

export function StyleControls({
  style,
  onChange,
  customFonts = [],
  onUploadCustomFont,
  onDeleteCustomFont,
}: StyleControlsProps) {
  const lastShadowRef = useRef<number>(style.textShadowBlur > 0 ? style.textShadowBlur : 8);
  const lastOutlineRef = useRef<number>(style.textOutlineWidth > 0 ? style.textOutlineWidth : 1.5);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const [fontUploadStatus, setFontUploadStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [customStyles, setCustomStyles] = useState<SavedCustomStyle[]>(() =>
    loadSavedCustomStyles()
  );
  const [isNamingStyle, setIsNamingStyle] = useState(false);
  const [styleNameInput, setStyleNameInput] = useState('');

  const activeCustomFont = customFonts.find((f) => f.family === style.fontFamily);

  const handleFontFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadCustomFont) return;
    try {
      setFontUploadStatus(null);
      await onUploadCustomFont(file);
      setFontUploadStatus({ ok: true, message: `Loaded "${file.name}"` });
      setTimeout(() => setFontUploadStatus(null), 2500);
    } catch (err) {
      setFontUploadStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Could not load font file.',
      });
    }
  };

  const handleSaveCustomStyle = () => {
    const trimmed = styleNameInput.trim();
    if (!trimmed) return;
    const entry: SavedCustomStyle = {
      id: `style-${Date.now()}`,
      name: trimmed.slice(0, 40),
      style: { ...style },
      createdAt: Date.now(),
    };
    const next = [entry, ...customStyles];
    setCustomStyles(next);
    saveCustomStyles(next);
    setStyleNameInput('');
    setIsNamingStyle(false);
  };

  const handleDeleteCustomStyle = (id: string) => {
    const next = customStyles.filter((item) => item.id !== id);
    setCustomStyles(next);
    saveCustomStyles(next);
  };

  const update = <K extends keyof CaptionStyle>(key: K, value: CaptionStyle[K]) => {
    onChange({ ...style, [key]: value });
  };

  const toggleShadow = () => {
    if (style.textShadowBlur > 0) {
      lastShadowRef.current = style.textShadowBlur;
      update('textShadowBlur', 0);
    } else {
      update('textShadowBlur', lastShadowRef.current || 8);
    }
  };

  const toggleOutline = () => {
    if (style.textOutlineWidth > 0) {
      lastOutlineRef.current = style.textOutlineWidth;
      update('textOutlineWidth', 0);
    } else {
      update('textOutlineWidth', lastOutlineRef.current || 1.5);
    }
  };

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
      <div className="mb-3.5 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <Sparkles className="h-4 w-4 text-accent" />
          <span>CapCut-Style Caption Presets</span>
        </h2>
        <Palette className="h-4 w-4 text-zinc-500" />
      </div>

      {/* 4 Animation Presets */}
      <div className="grid grid-cols-2 gap-2">
        {PRESETS.map((preset) => {
          const selected = style.preset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => update('preset', preset.id)}
              className={`rounded-xl border px-3 py-2.5 text-left transition ${
                selected
                  ? 'border-accent bg-accent/15 text-zinc-100'
                  : 'border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              <p className="text-xs font-bold">{preset.label}</p>
              <p className="mt-0.5 text-[11px] text-zinc-400">{preset.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Dedicated Glow / Neon Customization (shown when Glow / Neon is active) */}
      {style.preset === 'neon' && (
        <div className="mt-3.5 space-y-3 rounded-xl border border-cyan-400/35 bg-zinc-950/70 p-3.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Glow / Neon Settings</span>
            </span>
            <span className="font-mono text-[11px] text-zinc-400">
              {style.neonGlowBlur === 0 ? 'Glow OFF' : `${style.neonGlowBlur}px blur`}
            </span>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-zinc-300">Glow Intensity / Blur</span>
              <span className="font-mono text-cyan-300">
                {style.neonGlowBlur === 0 ? 'OFF' : `${style.neonGlowBlur}px`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              step={1}
              value={style.neonGlowBlur}
              onChange={(e) => update('neonGlowBlur', Number(e.target.value))}
              aria-label="Glow Intensity / Blur"
              className="w-full cursor-pointer accent-cyan-400"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-xs text-zinc-300">Neon Glow Color</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {NEON_GLOW_SWATCHES.map((swatch) => (
                <button
                  key={swatch.hex}
                  type="button"
                  title={swatch.name}
                  aria-label={`Neon glow ${swatch.name} (${swatch.hex})`}
                  onClick={() => update('neonGlowColor', swatch.hex)}
                  className={`h-5 w-5 rounded-full border transition ${
                    style.neonGlowColor.toLowerCase() === swatch.hex.toLowerCase()
                      ? 'scale-110 border-white ring-2 ring-cyan-300/40'
                      : 'border-zinc-700'
                  }`}
                  style={{
                    backgroundColor: swatch.hex,
                    boxShadow: `0 0 8px ${swatch.hex}80`,
                  }}
                />
              ))}
              <input
                type="color"
                aria-label="Custom neon glow color"
                value={style.neonGlowColor}
                onChange={(e) => update('neonGlowColor', e.target.value)}
                className="h-6 w-7 cursor-pointer rounded border border-zinc-700 bg-zinc-950 p-0.5"
              />
            </div>
          </div>
        </div>
      )}

      {/* Font + Weight + Custom Upload + Legacy FM Mode */}
      <div className="mt-4 space-y-3.5 border-t border-zinc-800/80 pt-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="sinhala-font-select"
              className="mb-1.5 block text-xs font-medium text-zinc-300"
            >
              Sinhala Font
            </label>
            <select
              id="sinhala-font-select"
              value={style.fontFamily}
              onChange={(e) => update('fontFamily', e.target.value as SinhalaFont)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-100 focus:border-accent focus:outline-none"
              style={{ fontFamily: `"${style.fontFamily}", sans-serif` }}
            >
              {FONTS.map((font) => (
                <option
                  key={font.id}
                  value={font.id}
                  style={{ fontFamily: `"${font.id}", sans-serif` }}
                >
                  {font.label} — සිංහල අකුරු
                </option>
              ))}
              {customFonts.length > 0 && (
                <optgroup label="Custom Uploaded Fonts">
                  {customFonts.map((cf) => (
                    <option
                      key={cf.id}
                      value={cf.family}
                      style={{ fontFamily: `"${cf.family}", "Noto Sans Sinhala", sans-serif` }}
                    >
                      {cf.displayName} (Custom) — සිංහල අකුරු
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="sinhala-weight-select"
              className="mb-1.5 block text-xs font-medium text-zinc-300"
            >
              Font Weight
            </label>
            <select
              id="sinhala-weight-select"
              value={style.fontWeight}
              onChange={(e) => update('fontWeight', Number(e.target.value) as FontWeightValue)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-100 focus:border-accent focus:outline-none"
            >
              {FONT_WEIGHTS.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom Font Upload + Legacy / FM Font Mode Toggle */}
        <div className="flex flex-col gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3 sm:flex-row sm:items-start sm:justify-between">
          {onUploadCustomFont && (
            <div className="space-y-1.5 sm:max-w-[52%]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fontInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/90 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-accent/50 hover:text-accent-light"
                >
                  <Upload className="h-3.5 w-3.5 text-accent" />
                  <span>Upload Font (.ttf / .otf)</span>
                </button>
                {activeCustomFont && onDeleteCustomFont && (
                  <button
                    type="button"
                    onClick={() => void onDeleteCustomFont(activeCustomFont)}
                    title={`Remove custom font ${activeCustomFont.displayName}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-400 transition hover:border-red-500/40 hover:text-red-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Remove</span>
                  </button>
                )}
                <input
                  ref={fontInputRef}
                  type="file"
                  accept=".ttf,.otf,.woff,.woff2"
                  aria-label="Upload custom font file"
                  className="hidden"
                  onChange={(e) => void handleFontFileSelected(e)}
                />
              </div>
              <p className="text-[11px] text-zinc-400">
                Supports Unicode Sinhala fonts (.ttf, .otf)
              </p>
              {fontUploadStatus && (
                <p
                  className={`text-[11px] ${
                    fontUploadStatus.ok ? 'text-emerald-300' : 'text-red-300'
                  }`}
                >
                  {fontUploadStatus.message}
                </p>
              )}
            </div>
          )}

          <div
            className={`space-y-1.5 ${
              onUploadCustomFont
                ? 'border-t border-zinc-800/80 pt-2.5 sm:max-w-[46%] sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0'
                : 'w-full'
            }`}
          >
            <div className="flex items-center justify-between gap-2.5">
              <span
                id="legacy-fm-font-label"
                className="text-xs font-medium text-zinc-200"
                style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
              >
                Legacy / FM Font Mode (FM/Isi fonts සඳහා)
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={style.legacyFmFont}
                aria-labelledby="legacy-fm-font-label"
                onClick={() => update('legacyFmFont', !style.legacyFmFont)}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition ${
                  style.legacyFmFont
                    ? 'border-accent bg-accent'
                    : 'border-zinc-700 bg-zinc-800'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                    style.legacyFmFont
                      ? 'translate-x-4 bg-zinc-950'
                      : 'translate-x-0.5 bg-zinc-400'
                  }`}
                />
              </button>
            </div>
            <p
              className="text-[11px] leading-relaxed text-zinc-400"
              style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
            >
              FM, Isi වැනි පරණ (Non-Unicode) ලස්සන අත්අකුරු font එකක් upload කළා නම් මෙය ON කරන්න.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-zinc-300">Font Size</span>
              <span className="font-mono text-accent-light">{style.fontSize}px</span>
            </div>
            <input
              type="range"
              min={5}
              max={64}
              value={style.fontSize}
              onChange={(e) => update('fontSize', Number(e.target.value))}
              aria-label="Font Size"
              className="w-full cursor-pointer accent-accent"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-zinc-300">Words Per Line</span>
              <span className="font-mono text-accent-light">{style.wordsPerLine} words</span>
            </div>
            <input
              type="range"
              min={1}
              max={8}
              step={1}
              value={style.wordsPerLine}
              onChange={(e) => update('wordsPerLine', Number(e.target.value))}
              aria-label="Words Per Line"
              className="w-full cursor-pointer accent-accent"
            />
          </div>
        </div>

        {/* My Styles (Custom Saved Presets in localStorage) */}
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <BookmarkPlus className="h-3.5 w-3.5 text-accent" />
              <span>My Styles</span>
            </span>

            {!isNamingStyle && (
              <button
                type="button"
                onClick={() => setIsNamingStyle(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-semibold text-accent-light transition hover:bg-accent/20"
              >
                <BookmarkPlus className="h-3 w-3" />
                <span>Save Current Style</span>
              </button>
            )}
          </div>

          {isNamingStyle && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              <input
                type="text"
                autoFocus
                value={styleNameInput}
                onChange={(e) => setStyleNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveCustomStyle();
                  if (e.key === 'Escape') {
                    setIsNamingStyle(false);
                    setStyleNameInput('');
                  }
                }}
                placeholder="Preset name (e.g. Reels Yellow)..."
                aria-label="Custom style name"
                className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                disabled={!styleNameInput.trim()}
                onClick={handleSaveCustomStyle}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-accent-contrast transition hover:bg-accent-hover disabled:opacity-40"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsNamingStyle(false);
                  setStyleNameInput('');
                }}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-700"
              >
                Cancel
              </button>
            </div>
          )}

          {customStyles.length === 0 ? (
            <p className="mt-2 text-[11px] text-zinc-500">
              Save your favorite font, colors, glow &amp; position setup for 1-click reuse.
            </p>
          ) : (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {customStyles.map((item) => (
                <div
                  key={item.id}
                  className="inline-flex items-center overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onChange({ ...item.style })}
                    className="px-2.5 py-1 font-medium text-zinc-200 transition hover:bg-zinc-800 hover:text-accent-light"
                    title={`Apply "${item.name}"`}
                  >
                    {item.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomStyle(item.id)}
                    aria-label={`Delete saved style ${item.name}`}
                    className="border-l border-zinc-800 px-1.5 py-1 text-zinc-500 transition hover:bg-red-500/15 hover:text-red-300"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Readability Controls: Text Shadow + Text Outline / Stroke */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/50 p-3 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-zinc-300">Text Shadow</span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-accent-light">
                  {style.textShadowBlur === 0 ? 'OFF' : `${style.textShadowBlur}px`}
                </span>
                <button
                  type="button"
                  onClick={toggleShadow}
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition ${
                    style.textShadowBlur > 0
                      ? 'border-accent/50 bg-accent/15 text-accent-light'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {style.textShadowBlur > 0 ? 'Disable' : 'Enable'}
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={20}
              step={1}
              value={style.textShadowBlur}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val > 0) lastShadowRef.current = val;
                update('textShadowBlur', val);
              }}
              aria-label="Text Shadow Blur"
              className="w-full cursor-pointer accent-accent"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-zinc-300">Text Outline / Stroke</span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-accent-light">
                  {style.textOutlineWidth === 0 ? 'OFF' : `${style.textOutlineWidth}px`}
                </span>
                <button
                  type="button"
                  onClick={toggleOutline}
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition ${
                    style.textOutlineWidth > 0
                      ? 'border-accent/50 bg-accent/15 text-accent-light'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {style.textOutlineWidth > 0 ? 'Disable' : 'Enable'}
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              step={0.5}
              value={style.textOutlineWidth}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val > 0) lastOutlineRef.current = val;
                update('textOutlineWidth', val);
              }}
              aria-label="Text Outline Width"
              className="w-full cursor-pointer accent-accent"
            />
          </div>
        </div>

        {/* Free Position Controls (X/Y Sliders + Reset Center) */}
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/50 p-3">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
              <Move className="h-3.5 w-3.5 text-accent" />
              <span>Caption Position (or drag on preview)</span>
            </span>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...style,
                  horizontalPosition: 50,
                  verticalPosition: 50,
                })
              }
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition hover:border-accent/50 hover:text-accent-light"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Center</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-zinc-400">Horizontal (X)</span>
                <span className="font-mono text-accent-light">{style.horizontalPosition}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={95}
                value={style.horizontalPosition}
                onChange={(e) => update('horizontalPosition', Number(e.target.value))}
                aria-label="Horizontal Position (X)"
                className="w-full cursor-pointer accent-accent"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-zinc-400">Vertical (Y)</span>
                <span className="font-mono text-accent-light">{style.verticalPosition}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={95}
                value={style.verticalPosition}
                onChange={(e) => update('verticalPosition', Number(e.target.value))}
                aria-label="Vertical Position (Y)"
                className="w-full cursor-pointer accent-accent"
              />
            </div>
          </div>
        </div>

        {/* Normal Text Color & Highlight Color Pickers */}
        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          <ColorControl
            label="Normal Text Color"
            value={style.textColor}
            swatches={TEXT_COLOR_SWATCHES}
            onChange={(hex) => update('textColor', hex)}
          />

          <ColorControl
            label="Highlight Color"
            value={style.highlightColor}
            swatches={HIGHLIGHT_SWATCHES}
            onChange={(hex) => update('highlightColor', hex)}
          />
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            role="switch"
            aria-checked={style.showBackground}
            onClick={() => update('showBackground', !style.showBackground)}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              style.showBackground
                ? 'border-accent/50 bg-accent/15 text-accent-light'
                : 'border-zinc-700 bg-zinc-950 text-zinc-400'
            }`}
          >
            <span>Background Box</span>
            <span className="rounded bg-black/40 px-1.5 py-0.5 text-[10px]">
              {style.showBackground ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}

interface ColorControlProps {
  label: string;
  value: string;
  swatches: Array<{ hex: string; name: string }>;
  onChange: (hex: string) => void;
}

function ColorControl({ label, value, swatches, onChange }: ColorControlProps) {
  const [hexDraft, setHexDraft] = useState(value.toUpperCase());

  useEffect(() => {
    setHexDraft(value.toUpperCase());
  }, [value]);

  const handleHexChange = (raw: string) => {
    const cleaned = raw.startsWith('#') ? raw : `#${raw}`;
    setHexDraft(cleaned.toUpperCase());
    if (/^#[0-9A-Fa-f]{6}$/.test(cleaned)) {
      onChange(cleaned.toUpperCase());
    }
  };

  return (
    <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/50 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-zinc-300">{label}</span>
        <div className="flex items-center gap-1.5">
          <input
            type="color"
            aria-label={`${label} swatch picker`}
            value={value}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="h-6 w-7 cursor-pointer rounded border border-zinc-700 bg-zinc-950 p-0.5"
          />
          <input
            type="text"
            aria-label={`${label} hex code`}
            maxLength={7}
            value={hexDraft}
            onChange={(e) => handleHexChange(e.target.value)}
            onBlur={() => setHexDraft(value.toUpperCase())}
            className="w-[4.6rem] rounded-md border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] uppercase text-zinc-100 focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {swatches.map((swatch) => {
          const selected = value.toLowerCase() === swatch.hex.toLowerCase();
          return (
            <button
              key={swatch.hex}
              type="button"
              title={`${swatch.name} (${swatch.hex})`}
              aria-label={`${label}: ${swatch.name} (${swatch.hex})`}
              onClick={() => onChange(swatch.hex)}
              className={`h-5 w-5 rounded-full border transition ${
                selected
                  ? 'scale-110 border-white ring-2 ring-white/35'
                  : 'border-zinc-700 hover:scale-105'
              }`}
              style={{ backgroundColor: swatch.hex }}
            />
          );
        })}
      </div>
    </div>
  );
}
