import { Trash2, Type, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  BuiltinSinhalaFont,
  CaptionStyle,
  CustomFontAsset,
  FontWeightValue,
  SinhalaFont,
} from '../types/caption';

interface FontControlsProps {
  style: CaptionStyle;
  onChange: (next: CaptionStyle) => void;
  customFonts?: CustomFontAsset[];
  onUploadCustomFont?: (file: File) => Promise<void>;
  onDeleteCustomFont?: (font: CustomFontAsset) => Promise<void>;
  embedded?: boolean;
}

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

export function FontControls({
  style,
  onChange,
  customFonts = [],
  onUploadCustomFont,
  onDeleteCustomFont,
  embedded = false,
}: FontControlsProps) {
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const [fontUploadStatus, setFontUploadStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const activeCustomFont = customFonts.find((f) => f.family === style.fontFamily);

  const update = <K extends keyof CaptionStyle>(key: K, value: CaptionStyle[K]) => {
    onChange({ ...style, [key]: value });
  };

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

  return (
    <section
      className={
        embedded
          ? 'space-y-3.5'
          : 'space-y-3.5 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5'
      }
    >
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <Type className="h-4 w-4 text-accent" />
          <span>Sinhala Typography &amp; Custom Fonts</span>
        </h2>
        <span className="font-mono text-[11px] text-accent-light">{style.fontSize}px</span>
      </div>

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

      {/* Font Size Slider */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3">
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

      {/* Custom Font Upload + Legacy / FM Font Mode Toggle */}
      <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
        {onUploadCustomFont && (
          <div className="space-y-1.5">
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
            onUploadCustomFont ? 'border-t border-zinc-800/80 pt-2.5' : ''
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
    </section>
  );
}
