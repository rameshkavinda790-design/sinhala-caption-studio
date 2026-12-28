import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Cpu,
  Eye,
  EyeOff,
  HelpCircle,
  Info,
  KeyRound,
  Loader2,
  Play,
  Sparkles,
  Square,
} from 'lucide-react';
import { useState } from 'react';
import type {
  EngineMode,
  WhisperModelId,
  WhisperProgressState,
} from '../types/caption';
import { readClipboardApiKey, testGeminiApiKey } from '../services/geminiTranscribe';

interface EnginePanelProps {
  engine: EngineMode;
  onEngineChange?: (engine: EngineMode) => void;
  apiKey: string;
  onApiKeyChange: (key: string) => void;
  onSaveApiKey: () => void;
  onOpenGuide: () => void;
  whisperModel: WhisperModelId;
  onWhisperModelChange: (model: WhisperModelId) => void;
  whisperProgress: WhisperProgressState;
  hasMedia: boolean;
  isTranscribing: boolean;
  transcribeStatus: string;
  transcribePercent: number;
  errorMessage: string | null;
  onStartTranscribe: () => void;
  onCancelTranscribe: () => void;
  embedded?: boolean;
}

export function EnginePanel({
  engine,
  onEngineChange,
  apiKey,
  onApiKeyChange,
  onSaveApiKey,
  onOpenGuide,
  whisperModel,
  onWhisperModelChange,
  whisperProgress,
  hasMedia,
  isTranscribing,
  transcribeStatus,
  transcribePercent,
  errorMessage,
  onStartTranscribe,
  onCancelTranscribe,
  embedded = false,
}: EnginePanelProps) {
  const [showKey, setShowKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleTestKey = async () => {
    setTestingKey(true);
    setKeyStatus(null);
    const result = await testGeminiApiKey(apiKey);
    setKeyStatus(result);
    setTestingKey(false);
  };

  const handleSave = () => {
    onSaveApiKey();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handlePasteKey = async () => {
    const res = await readClipboardApiKey();
    if (res.ok && res.key) {
      onApiKeyChange(res.key);
      setKeyStatus({ ok: true, message: res.message });
    } else {
      setKeyStatus({ ok: false, message: res.message });
    }
  };

  return (
    <section
      className={
        embedded
          ? 'rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3.5'
          : 'rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5'
      }
    >
      {onEngineChange && (
        <div
          role="group"
          aria-label="Select transcription engine"
          className="mb-3.5 grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-900/90 p-1"
        >
          <button
            type="button"
            disabled={isTranscribing}
            onClick={() => onEngineChange('gemini')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              engine === 'gemini'
                ? 'bg-accent text-accent-contrast shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Gemini Transcribe 1</span>
          </button>
          <button
            type="button"
            disabled={isTranscribing}
            onClick={() => onEngineChange('whisper')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              engine === 'whisper'
                ? 'bg-emerald-400 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Cpu className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Offline Whisper</span>
          </button>
        </div>
      )}

      {engine === 'gemini' ? (
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <KeyRound className="h-4 w-4 text-accent" />
                <span>Gemini Transcribe 1 (BYOK / Free Tier)</span>
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Uses <code className="text-accent-light">gemini-transcribe-1</code> for verbatim Sinhala Unicode (<code className="text-zinc-300">si-LK</code>) with word-level timestamps. Key stays strictly in your browser.
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent-light transition hover:bg-accent/20"
              style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
            >
              <HelpCircle className="h-3.5 w-3.5 shrink-0" />
              <span>නොමිලේ API Key එකක් ගන්නේ කොහොමද? (Help)</span>
            </button>
          </div>

          <div
            className="flex items-start gap-2 rounded-xl border border-accent/25 bg-accent/5 px-3 py-2 text-xs leading-relaxed text-zinc-200"
            style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
          >
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
            <span>
              Gemini Transcribe 1 මාදිලිය භාවිතා කිරීමට නොමිලේ ලබාගන්නා API Key එකක් අවශ්‍ය වේ.{' '}
              <span className="text-zinc-400">
                (Key එකක් නැතුව භාවිතා කිරීමට Offline Whisper mode එක තෝරන්න.)
              </span>
            </span>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => {
                  onApiKeyChange(e.target.value);
                  setKeyStatus(null);
                }}
                placeholder="Paste your Google AI Studio Gemini API Key..."
                aria-label="Gemini API Key"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 pr-10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute inset-y-0 right-2.5 flex items-center text-zinc-400 hover:text-zinc-200"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handlePasteKey()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent-light transition hover:bg-accent/20"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>Paste Key</span>
              </button>

              <button
                type="button"
                onClick={handleSave}
                className="rounded-xl border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700"
              >
                {savedNotice ? 'Saved!' : 'Save'}
              </button>

              <button
                type="button"
                disabled={testingKey || !apiKey.trim()}
                onClick={handleTestKey}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-100 transition hover:border-emerald-400/50 hover:text-emerald-300 disabled:opacity-50"
              >
                {testingKey ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : keyStatus?.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : null}
                <span>Test Key</span>
              </button>
            </div>
          </div>

          {keyStatus && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                keyStatus.ok
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/30 bg-red-500/10 text-red-300'
              }`}
            >
              {keyStatus.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              )}
              <span>{keyStatus.message}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Cpu className="h-4 w-4 text-emerald-400" />
                <span>Offline / No-Key Mode — In-Browser Whisper</span>
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Runs locally via WebGPU/WASM (<code className="text-emerald-300">language: &apos;si&apos;</code>, <code className="text-emerald-300">task: &apos;transcribe&apos;</code>). Model weights cache in your browser after the first download.
              </p>
            </div>
            {whisperProgress.backend && (
              <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold uppercase text-emerald-300">
                {whisperProgress.backend}
              </span>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={isTranscribing}
              onClick={() => onWhisperModelChange('onnx-community/whisper-small')}
              className={`rounded-xl border p-3 text-left transition ${
                whisperModel === 'onnx-community/whisper-small'
                  ? 'border-emerald-400 bg-emerald-400/10'
                  : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-100">Whisper Small (Recommended)</span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                  Best Sinhala
                </span>
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">
                Higher Sinhala Unicode accuracy (~250 MB quantized cache).
              </p>
            </button>

            <button
              type="button"
              disabled={isTranscribing}
              onClick={() => onWhisperModelChange('onnx-community/whisper-base')}
              className={`rounded-xl border p-3 text-left transition ${
                whisperModel === 'onnx-community/whisper-base'
                  ? 'border-emerald-400 bg-emerald-400/10'
                  : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-100">Whisper Base (Ultra-Light)</span>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300">
                  Low RAM
                </span>
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">
                Fastest download &amp; lowest memory (~110 MB cache).
              </p>
            </button>
          </div>

          {whisperProgress.phase !== 'idle' && (
            <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="truncate font-medium text-zinc-200">{whisperProgress.message}</span>
                <span className="shrink-0 font-mono text-emerald-300">
                  {whisperProgress.progress}%
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-200"
                  style={{ width: `${Math.min(100, Math.max(2, whisperProgress.progress))}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Action bar & transcription progress */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 pt-3.5">
        <div className="min-w-0 flex-1">
          {isTranscribing ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span className="flex items-center gap-1.5 truncate">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
                  <span className="truncate">{transcribeStatus}</span>
                </span>
                <span className="font-mono text-accent-light">{transcribePercent}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-accent transition-all duration-200"
                  style={{ width: `${Math.min(100, Math.max(4, transcribePercent))}%` }}
                />
              </div>
            </div>
          ) : (
            <p className="text-xs text-zinc-400">
              {hasMedia
                ? 'Ready to transcribe verbatim Sinhala captions with word timestamps.'
                : 'Upload an .mp4, .mp3, or .wav file above to begin.'}
            </p>
          )}
        </div>

        {isTranscribing ? (
          <button
            type="button"
            onClick={onCancelTranscribe}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-500/25"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            <span>Cancel</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={!hasMedia}
            onClick={onStartTranscribe}
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-xs font-bold text-accent-contrast shadow-md transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
            style={{ boxShadow: hasMedia ? '0 4px 16px var(--accent-glow)' : undefined }}
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Transcribe Sinhala</span>
          </button>
        )}
      </div>

      {errorMessage && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMessage}</span>
        </div>
      )}
    </section>
  );
}
