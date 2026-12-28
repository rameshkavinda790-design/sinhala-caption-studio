import { Cpu, Download, MessageSquare, Palette, Sparkles } from 'lucide-react';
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
    <header className="relative shrink-0 border-b border-zinc-800/80 bg-zinc-950/95">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:px-5 sm:py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/35 text-sm font-extrabold text-accent shadow-sm sm:h-9 sm:w-9 sm:rounded-xl sm:text-base"
            style={{
              backgroundColor: 'var(--accent-soft)',
              boxShadow: '0 0 14px var(--accent-glow)',
            }}
          >
            සි
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-bold tracking-tight text-zinc-100 sm:text-base">
                Sinhala Caption Studio
              </h1>
              <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 md:inline-block">
                100% Client-Side
              </span>
            </div>
            <p className="hidden truncate text-[11px] text-zinc-400 sm:block">
              Verbatim Sinhala Unicode • CapCut Animations • Zero Server Cost
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          {/* Lightweight Accent Theme Swatches */}
          <div
            role="radiogroup"
            aria-label="App accent color theme"
            className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 sm:gap-1.5 sm:rounded-xl sm:px-2.5 sm:py-1.5"
          >
            <Palette className="hidden h-3.5 w-3.5 text-zinc-400 sm:block" />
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
                  className={`h-3.5 w-3.5 rounded-full transition-transform sm:h-4 sm:w-4 ${
                    selected
                      ? 'scale-110 ring-2 ring-white ring-offset-1 ring-offset-zinc-900'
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

          {/* Desktop Quick Engine Switch (also accessible inside Media / AI tab on mobile) */}
          <div
            role="group"
            aria-label="Transcription engine selector"
            className="hidden rounded-xl border border-zinc-800 bg-zinc-900 p-0.5 lg:flex"
          >
            <button
              type="button"
              onClick={() => onEngineChange('gemini')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                engine === 'gemini'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>Gemini Transcribe 1</span>
            </button>
            <button
              type="button"
              onClick={() => onEngineChange('whisper')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                engine === 'whisper'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Cpu className="h-3 w-3" />
              <span>Offline Whisper</span>
            </button>
          </div>

          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              title="Install App"
              aria-label="Install App"
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-accent/50 hover:text-accent-light sm:rounded-xl sm:px-2.5"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Install</span>
            </button>
          )}

          {/* Tally Feedback Modal Button */}
          <button
            type="button"
            data-tally-open="peGxMP"
            data-tally-layout="modal"
            data-tally-width="400"
            data-tally-auto-close="2000"
            data-tally-hide-title="1"
            data-tally-overlay="1"
            aria-label="අදහස් / Feedback"
            style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900 px-2 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-accent/50 hover:bg-zinc-800 hover:text-accent-light sm:rounded-xl sm:px-3 sm:text-xs"
          >
            <MessageSquare className="h-3.5 w-3.5 text-accent" />
            <span className="hidden sm:inline">අදහස් / Feedback</span>
            <span className="sm:hidden">අදහස්</span>
          </button>
        </div>
      </div>
    </header>
  );
}
