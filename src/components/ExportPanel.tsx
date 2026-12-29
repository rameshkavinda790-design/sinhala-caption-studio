import {
  AlertCircle,
  Download,
  Film,
  FileText,
  Layers,
  Loader2,
  Square,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type {
  CaptionSegment,
  CaptionStyle,
  ExportBackgroundMode,
  ExportProgressState,
  ExportQuality,
  MediaAsset,
} from '../types/caption';
import {
  computeDynamicVideoBitrate,
  computeExportDimensions,
  exportBurnedInVideo,
  isMobileDevice,
} from '../utils/canvasRenderer';
import {
  downloadAssFile,
  downloadSrtFile,
  downloadVttFile,
} from '../utils/srtExporter';

interface ExportPanelProps {
  media: MediaAsset | null;
  segments: CaptionSegment[];
  style: CaptionStyle;
  embedded?: boolean;
}

export function ExportPanel({ media, segments, style, embedded = false }: ExportPanelProps) {
  const [mobileSafeDevice] = useState<boolean>(() => isMobileDevice());
  const [quality, setQuality] = useState<ExportQuality>(() =>
    mobileSafeDevice ? '720p' : 'original'
  );
  const [exportProgress, setExportProgress] = useState<ExportProgressState>({
    active: false,
    progress: 0,
    stage: '',
  });
  const [exportError, setExportError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const hasCaptions = segments.some((s) => s.text.trim().length > 0);
  const baseFilename = media?.name ?? 'sinhala-captions';

  const targetSummary = useMemo(() => {
    if (!media) return null;
    if (media.kind === 'video' && media.width && media.height) {
      const dims = computeExportDimensions(
        media.width,
        media.height,
        quality,
        mobileSafeDevice
      );
      const mbps = Number(
        (
          computeDynamicVideoBitrate(dims.width, dims.height, {
            quality,
            isMobile: mobileSafeDevice,
          }) / 1_000_000
        ).toFixed(1)
      );
      return `${dims.width}×${dims.height} • ${mbps} Mbps • 30 FPS`;
    }
    const audioDims = computeExportDimensions(
      quality === '1080p' ? 1920 : 1280,
      quality === '1080p' ? 1080 : 720,
      quality,
      mobileSafeDevice
    );
    const mbps = Number(
      (
        computeDynamicVideoBitrate(audioDims.width, audioDims.height, {
          quality,
          isMobile: mobileSafeDevice,
        }) / 1_000_000
      ).toFixed(1)
    );
    return `${audioDims.width}×${audioDims.height} • ${mbps} Mbps • 30 FPS`;
  }, [media, mobileSafeDevice, quality]);

  const assResolution = useMemo(() => {
    if (media?.kind === 'video' && media.width && media.height) {
      return { width: media.width, height: media.height };
    }
    return { width: 1280, height: 720 };
  }, [media]);

  const runVideoExport = async (backgroundMode: ExportBackgroundMode) => {
    if (!media) return;
    setExportError(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await exportBurnedInVideo(
        media,
        segments,
        style,
        setExportProgress,
        controller.signal,
        { quality, backgroundMode, isMobile: mobileSafeDevice }
      );

      const url = URL.createObjectURL(result.blob);
      const baseName = media.name.replace(/\.[^/.]+$/, '') || 'sinhala';
      const fileName =
        backgroundMode === 'greenscreen'
          ? `${baseName}-greenscreen-captions.${result.extension}`
          : `${baseName}-captioned.${result.extension}`;

      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setExportError(err instanceof Error ? err.message : 'Video export failed.');
      }
      setExportProgress({ active: false, progress: 0, stage: '' });
    } finally {
      abortRef.current = null;
    }
  };

  const handleCancelExport = () => {
    abortRef.current?.abort();
  };

  return (
    <section
      className={
        embedded ? '' : 'rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5'
      }
    >
      <div className="mb-3.5 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Download className="h-4 w-4 text-emerald-400" />
            <span>Export Subtitles &amp; Video</span>
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Export <code className="text-zinc-300">.SRT</code>, <code className="text-zinc-300">.VTT</code>, <code className="text-zinc-300">.ASS</code>, burned-in video, or Green Screen overlay.
          </p>
        </div>

        {/* Quality Selector */}
        <div className="flex w-full flex-col items-start gap-1 sm:w-auto sm:items-end">
          <select
            aria-label="Export video resolution quality"
            disabled={exportProgress.active}
            value={quality}
            onChange={(e) => setQuality(e.target.value as ExportQuality)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-100 focus:border-emerald-400 focus:outline-none disabled:opacity-50 sm:w-auto"
          >
            <option value="720p">Fast / Mobile Safe (720p)</option>
            <option value="1080p">High Quality (1080p)</option>
            <option value="original">High Quality (Original / 2K / 4K)</option>
          </select>
          {targetSummary && (
            <span className="font-mono text-[10px] text-zinc-400">{targetSummary}</span>
          )}
        </div>
      </div>

      <div className="space-y-2.5">
        {/* Subtitle file formats: .SRT, .VTT, .ASS */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={!hasCaptions || exportProgress.active}
            onClick={() => {
              setExportError(null);
              downloadSrtFile(segments, baseFilename);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-bold text-zinc-100 transition hover:border-accent/50 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FileText className="h-3.5 w-3.5 text-accent" />
            <span>.SRT</span>
          </button>

          <button
            type="button"
            disabled={!hasCaptions || exportProgress.active}
            onClick={() => {
              setExportError(null);
              downloadVttFile(segments, baseFilename);
            }}
            title="WebVTT subtitle format for YouTube & web players"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-bold text-zinc-100 transition hover:border-accent/50 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FileText className="h-3.5 w-3.5 text-sky-400" />
            <span>.VTT</span>
          </button>

          <button
            type="button"
            disabled={!hasCaptions || exportProgress.active}
            onClick={() => {
              setExportError(null);
              downloadAssFile(segments, baseFilename, style, assResolution);
            }}
            title="Styled Advanced SubStation Alpha (.ass) for FFmpeg / VLC / editors"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-bold text-zinc-100 transition hover:border-accent/50 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FileText className="h-3.5 w-3.5 text-purple-400" />
            <span>.ASS</span>
          </button>
        </div>

        {exportProgress.active ? (
          <button
            type="button"
            onClick={handleCancelExport}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-2.5 text-xs font-bold text-red-200 transition hover:bg-red-500/25"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            <span>Cancel Render</span>
          </button>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={!media || !hasCaptions}
              onClick={() => void runVideoExport('video')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Film className="h-4 w-4 shrink-0" />
              <span>Export Burned-In Video</span>
            </button>

            <button
              type="button"
              disabled={!media || !hasCaptions}
              onClick={() => void runVideoExport('greenscreen')}
              title="Export animated captions on solid #00FF00 green screen for lossless overlay in CapCut or Premiere Pro"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Layers className="h-4 w-4 shrink-0 text-[#00FF00]" />
              <span>Green Screen Overlay</span>
            </button>
          </div>
        )}
      </div>

      <p
        className="mt-2.5 rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] leading-relaxed text-zinc-300"
        style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
      >
        වීඩියෝ එක දිග වැඩි නම් හෝ 99% දී crash වුණොත්{' '}
        <span className="font-semibold text-amber-300">&apos;720p Mobile Safe&apos;</span> තෝරන්න — නැත්නම්{' '}
        <span className="font-semibold text-emerald-300">&apos;Green Screen&apos;</span> හෝ{' '}
        <span className="font-semibold text-amber-300">&apos;.SRT&apos;</span> export කරලා CapCut වලින් දාගන්න.
      </p>

      <p className="mt-2 text-[11px] text-zinc-500">
        Pro tip: Drop the <span className="text-emerald-300">Green Screen Overlay</span> onto your original 2K/4K timeline in CapCut or Premiere Pro and key out <code className="text-zinc-400">#00FF00</code> for zero quality loss.
      </p>

      {exportProgress.active && (
        <div className="mt-3 space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-1.5 text-zinc-200">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-400" />
              <span className="truncate">{exportProgress.stage}</span>
            </span>
            <div className="flex items-center gap-2">
              {exportProgress.engineLabel && (
                <span
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    exportProgress.engineLabel === 'WebCodecs MP4'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  Engine: {exportProgress.engineLabel}
                </span>
              )}
              <span className="font-mono text-emerald-300">{exportProgress.progress}%</span>
            </div>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-200"
              style={{ width: `${Math.min(100, Math.max(3, exportProgress.progress))}%` }}
            />
          </div>
          <p
            className="text-[11px] leading-relaxed text-zinc-300"
            style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
          >
            වීඩියෝ එක ලැග් නොවී, හොඳම quality එකෙන් හදමින් පවතී — කරුණාකර මෙම tab එක වසන්න එපා.
          </p>
        </div>
      )}

      {!exportProgress.active && exportProgress.engineLabel && !exportError && (
        <div className="mt-2.5 flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3 py-1.5 text-[11px] text-zinc-400">
          <span>{exportProgress.stage}</span>
          <span
            className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
              exportProgress.engineLabel === 'WebCodecs MP4'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
            }`}
          >
            Engine: {exportProgress.engineLabel}
          </span>
        </div>
      )}

      {exportError && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{exportError}</span>
        </div>
      )}
    </section>
  );
}
