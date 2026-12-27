import { Cpu, Download, Palette, Sparkles } from 'lucide-react';
import type { AccentThemeId, EngineMode } from '../types/caption';
import { ACCENT_THEMES } from '../utils/themeStorage';

interface HeaderProps {
  engine: EngineMode;
  onEngineChange: (engine: EngineMode) => void;
  accentTheme: AccentThemeId;
  onAccentThemeChange: (theme: AccentThemeId) => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

export function Header({
  engine,
  onEngineChange,
  accentTheme,
  onAccentThemeChange,
  canInstallPwa,
  onInstallPwa,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/35 text-lg font-extrabold text-accent shadow-sm"
            style={{
              backgroundColor: 'var(--accent-soft)',
              boxShadow: '0 0 16px var(--accent-glow)',
            }}
          >
            සි
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-zinc-100 sm:text-lg">
                Sinhala Caption Studio
              </h1>
              <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300 sm:inline-block">
                100% Client-Side
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Verbatim Sinhala Unicode Subtitles • CapCut Animations • Zero Server Cost
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Lightweight Accent Theme Swatches */}
          <div
            role="radiogroup"
            aria-label="App accent color theme"
            className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-1.5"
          >
            <Palette className="mr-0.5 h-3.5 w-3.5 text-zinc-400" />
            {ACCENT_THEMES.map((theme) => {
              const selected = accentTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`Theme: ${theme.name}`}
                  title={theme.name}
                  onClick={() => onAccentThemeChange(theme.id)}
                  className={`h-4 w-4 rounded-full transition-transform ${
                    selected
                      ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-zinc-900'
                      : 'opacity-80 hover:scale-110 hover:opacity-100'
                  }`}
                  style={{
                    background: `linear-gradient(135deg, ${theme.primary}, ${theme.hover})`,
                    boxShadow: selected ? `0 0 10px ${theme.glow}` : undefined,
                  }}
                />
              );
            })}
          </div>

          {/* Dual Engine Toggle */}
          <div
            role="group"
            aria-label="Transcription engine selector"
            className="flex rounded-xl border border-zinc-800 bg-zinc-900 p-1"
          >
            <button
              type="button"
              onClick={() => onEngineChange('gemini')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                engine === 'gemini'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Gemini Transcribe 1</span>
            </button>
            <button
              type="button"
              onClick={() => onEngineChange('whisper')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                engine === 'whisper'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>Offline Whisper</span>
            </button>
          </div>

          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-accent/50 hover:text-accent-light"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Install App</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
