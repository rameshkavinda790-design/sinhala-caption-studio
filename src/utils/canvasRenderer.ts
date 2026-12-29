import type {
  CaptionSegment,
  CaptionStyle,
  ExportBackgroundMode,
  ExportProgressState,
  ExportQuality,
  MediaAsset,
  WordTiming,
} from '../types/caption';
import { computeLyricMotion, getTypewriterWordReveal } from './captionAnimations';
import { unicodeToFM } from './unicodeToFM';
import { patchWebmDuration } from './webmDurationFix';

export interface BurnInResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  mimeType: string;
  width: number;
  height: number;
  bitrateBps: number;
}

export interface VideoExportOptions {
  quality?: ExportQuality;
  backgroundMode?: ExportBackgroundMode;
  isMobile?: boolean;
}

export const MOBILE_SAFE_BITRATE_BPS = 2_500_000;

/**
 * Detects mobile devices (phones/tablets) via User-Agent or small viewport width.
 */
export function isMobileDevice(): boolean {
  if (typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return true;
  }
  if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth <= 768) {
    return true;
  }
  return false;
}

/**
 * Computes export canvas dimensions for video or audio assets.
 * - '720p' (or mobile devices): caps max frame size to 720p (1280x720 / 720x1280) keeping aspect ratio.
 * - '1080p': caps smoothly to <=1080p short edge for desktop low-RAM stability.
 * - 'original' (desktop only): preserves exact native videoWidth x videoHeight (1080p/2K/4K).
 */
export function computeExportDimensions(
  rawWidth: number,
  rawHeight: number,
  quality: ExportQuality,
  forceMobileCap = false
): { width: number; height: number } {
  const safeW = Math.max(2, Math.round(rawWidth));
  const safeH = Math.max(2, Math.round(rawHeight));

  const effectiveQuality: ExportQuality =
    forceMobileCap || quality === '720p' ? '720p' : quality;

  if (effectiveQuality === 'original') {
    return { width: safeW, height: safeH };
  }

  const maxShort = effectiveQuality === '720p' ? 720 : 1080;
  const maxLong = effectiveQuality === '720p' ? 1280 : 1920;

  const shortEdge = Math.min(safeW, safeH);
  const longEdge = Math.max(safeW, safeH);
  const scale = Math.min(1, maxShort / shortEdge, maxLong / longEdge);

  if (scale >= 1) {
    return { width: safeW, height: safeH };
  }

  return {
    width: Math.max(240, Math.round((safeW * scale) / 2) * 2),
    height: Math.max(240, Math.round((safeH * scale) / 2) * 2),
  };
}

/**
 * Scales MediaRecorder video bitrate based on resolution & device profile:
 * - Mobile / '720p' Safe Mode: 2.5 Mbps (prevents mobile encoder buffer OOM)
 * - Desktop 4K (2160p+): 40 Mbps
 * - Desktop 2K (1440p):  25 Mbps
 * - Desktop 1080p:       15 Mbps
 * - Desktop <1080p:       8 Mbps
 */
export function computeDynamicVideoBitrate(
  width: number,
  height: number,
  options?: { quality?: ExportQuality; isMobile?: boolean }
): number {
  if (options?.isMobile || options?.quality === '720p') {
    return MOBILE_SAFE_BITRATE_BPS;
  }

  const shortEdge = Math.min(width, height);
  const longEdge = Math.max(width, height);

  if (shortEdge >= 2160 || longEdge >= 3840) {
    return 40_000_000;
  }
  if (shortEdge >= 1440 || longEdge >= 2560) {
    return 25_000_000;
  }
  if (shortEdge >= 1080 || longEdge >= 1920) {
    return 15_000_000;
  }
  return 8_000_000;
}

const MIME_CANDIDATES_AV = [
  { mime: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' as const },
  { mime: 'video/mp4', ext: 'mp4' as const },
  { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' as const },
  { mime: 'video/webm;codecs=vp8', ext: 'webm' as const },
  { mime: 'video/webm', ext: 'webm' as const },
];

const MIME_CANDIDATES_VIDEO_ONLY = [
  { mime: 'video/mp4;codecs=avc1', ext: 'mp4' as const },
  { mime: 'video/mp4', ext: 'mp4' as const },
  { mime: 'video/webm;codecs=vp8', ext: 'webm' as const },
  { mime: 'video/webm', ext: 'webm' as const },
];

export function pickSupportedRecorderFormat(
  hasAudio = true
): { mime: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder API is not supported in this browser.');
  }
  const candidates = hasAudio ? MIME_CANDIDATES_AV : MIME_CANDIDATES_VIDEO_ONLY;
  if (typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mime: 'video/webm', ext: 'webm' };
  }
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mime)) {
      return candidate;
    }
  }
  return { mime: 'video/webm', ext: 'webm' };
}

type VideoWithRvfc = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    callback: (now: DOMHighResTimeStamp, metadata: { mediaTime?: number }) => void
  ) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

interface CanvasRenderCache {
  fontString: string;
  scaleFactor: number;
  fontSizePx: number;
  lineHeight: number;
  maxTextWidth: number;
  centerX: number;
  centerY: number;
  shadowBlurPx: number;
  shadowOffsetYPx: number;
  outlinePx: number;
  neonGlowBlurPx: number;
  spaceW: number;
  wordWidthCache: Map<string, number>;
  fmWordCache: Map<string, string>;
}

/**
 * Exports a video with client-side burned-in animated Sinhala captions using
 * HTML5 <canvas> + Web Audio + MediaRecorder (zero server rendering, low RAM).
 */
export async function exportBurnedInVideo(
  media: MediaAsset,
  segments: CaptionSegment[],
  style: CaptionStyle,
  onProgress: (state: ExportProgressState) => void,
  signal?: AbortSignal,
  options: VideoExportOptions = {}
): Promise<BurnInResult> {
  const detectedMobile = options.isMobile ?? isMobileDevice();
  const quality: ExportQuality =
    options.quality ?? (detectedMobile ? '720p' : 'original');
  const backgroundMode: ExportBackgroundMode = options.backgroundMode ?? 'video';
  const isGreenScreen = backgroundMode === 'greenscreen';
  const includeAudio = !isGreenScreen;

  if (typeof document !== 'undefined' && 'fonts' in document) {
    const isCustomFont = style.fontFamily.startsWith('CustomSinhala_');
    onProgress({
      active: true,
      progress: 2,
      stage: isCustomFont
        ? 'Loading custom Sinhala font...'
        : `Loading "${style.fontFamily}" Sinhala font...`,
    });
    if (isCustomFont) {
      for (const face of document.fonts) {
        const normalized = face.family.replace(/^["']|["']$/g, '');
        if (normalized === style.fontFamily) {
          await face.load().catch(() => {});
        }
      }
    } else {
      const sampleText =
        segments
          .slice(0, 3)
          .map((s) => s.text)
          .join(' ')
          .slice(0, 80) || 'සිංහල ABC 123';
      await Promise.all([
        document.fonts
          .load(`${style.fontWeight} ${style.fontSize}px "${style.fontFamily}"`, sampleText)
          .catch(() => {}),
        document.fonts
          .load(`400 ${style.fontSize}px "${style.fontFamily}"`, sampleText)
          .catch(() => {}),
      ]);
    }
    await document.fonts.ready;
  }

  const format = pickSupportedRecorderFormat(includeAudio);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Unable to initialize 2D canvas context.');
  }

  const mediaEl = document.createElement(media.kind === 'video' ? 'video' : 'audio');
  mediaEl.src = media.objectUrl;
  mediaEl.preload = 'auto';
  mediaEl.crossOrigin = 'anonymous';
  if (media.kind === 'video') {
    const videoEl = mediaEl as HTMLVideoElement;
    videoEl.playsInline = true;
    videoEl.setAttribute('playsinline', '');
    videoEl.muted = isGreenScreen;
  }

  // Keep media element subtly mounted in DOM so mobile browsers never throttle decoded frames / RVFC
  let hostEl: HTMLDivElement | null = null;
  if (typeof document !== 'undefined' && document.body) {
    hostEl = document.createElement('div');
    hostEl.setAttribute('aria-hidden', 'true');
    hostEl.style.cssText =
      'position:fixed;bottom:0;right:0;width:1px;height:1px;opacity:0.01;pointer-events:none;overflow:hidden;z-index:-1;';
    hostEl.appendChild(mediaEl);
    document.body.appendChild(hostEl);
  }

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanupListeners();
      resolve();
    };
    const onError = () => {
      cleanupListeners();
      hostEl?.remove();
      reject(new Error('Failed to load media file for export.'));
    };
    const cleanupListeners = () => {
      mediaEl.removeEventListener('loadedmetadata', onLoaded);
      mediaEl.removeEventListener('error', onError);
    };
    mediaEl.addEventListener('loadedmetadata', onLoaded);
    mediaEl.addEventListener('error', onError);
  });

  // Cap export canvas to <=720p on mobile (or '720p' Fast Mode) maintaining aspect ratio
  const effectiveAudioDims = computeExportDimensions(
    quality === '1080p' ? 1920 : 1280,
    quality === '1080p' ? 1080 : 720,
    quality,
    detectedMobile
  );
  let width = effectiveAudioDims.width;
  let height = effectiveAudioDims.height;
  if (media.kind === 'video') {
    const videoEl = mediaEl as HTMLVideoElement;
    const rawW = videoEl.videoWidth || media.width || 1280;
    const rawH = videoEl.videoHeight || media.height || 720;
    const dims = computeExportDimensions(rawW, rawH, quality, detectedMobile);
    width = dims.width;
    height = dims.height;
  }
  canvas.width = width;
  canvas.height = height;

  const bitrateBps = computeDynamicVideoBitrate(width, height, {
    quality,
    isMobile: detectedMobile,
  });

  // Precompute style, font string, gradient, and word-measurement caches outside the draw loop
  const renderCache = createRenderCache(ctx, width, height, style);
  const posterGradient =
    media.kind === 'audio' && !isGreenScreen
      ? createAudioPosterGradient(ctx, width, height)
      : null;

  let audioCtx: AudioContext | null = null;
  let sourceNode: MediaElementAudioSourceNode | null = null;
  let destNode: MediaStreamAudioDestinationNode | null = null;
  let silentGain: GainNode | null = null;

  if (includeAudio) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtx();
    sourceNode = audioCtx.createMediaElementSource(mediaEl);
    destNode = audioCtx.createMediaStreamDestination();
    sourceNode.connect(destNode);

    // Silent sink keeps Chromium's audio clock advancing without playing loud monitor audio
    silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;
    sourceNode.connect(silentGain);
    silentGain.connect(audioCtx.destination);
  }

  const canvasStream = canvas.captureStream(30);
  const captureTrack = canvasStream.getVideoTracks()[0] as
    | (MediaStreamTrack & { requestFrame?: () => void })
    | undefined;
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...(destNode ? destNode.stream.getAudioTracks() : []),
  ]);

  let chunks: BlobPart[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType: format.mime,
      videoBitsPerSecond: bitrateBps,
    });
  } catch {
    // Graceful fallback if a mobile browser rejects specific codec/bitrate hints
    recorder = new MediaRecorder(combinedStream);
  }
  const actualMime = recorder.mimeType || format.mime;
  const actualExt: 'mp4' | 'webm' = actualMime.includes('mp4') ? 'mp4' : format.ext;

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  let rafId = 0;
  let rvfcId = 0;
  let stopped = false;

  const releaseResources = async () => {
    if (stopped) return;
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (rvfcId && media.kind === 'video') {
      (mediaEl as VideoWithRvfc).cancelVideoFrameCallback?.(rvfcId);
    }

    mediaEl.onended = null;
    mediaEl.pause();
    mediaEl.removeAttribute('src');
    mediaEl.load();
    hostEl?.remove();
    hostEl = null;

    recorder.ondataavailable = null;
    recorder.onerror = null;
    recorder.onstop = null;

    canvasStream.getTracks().forEach((t) => t.stop());
    destNode?.stream.getTracks().forEach((t) => t.stop());
    combinedStream.getTracks().forEach((t) => t.stop());

    // Shrink canvas backing store immediately to free GPU/RAM memory on mobile
    canvas.width = 0;
    canvas.height = 0;

    renderCache.wordWidthCache.clear();
    renderCache.fmWordCache.clear();

    try {
      sourceNode?.disconnect();
      silentGain?.disconnect();
    } catch {
      // Ignore already disconnected audio nodes
    }
    if (audioCtx) {
      await audioCtx.close().catch(() => {});
    }
  };

  return new Promise<BurnInResult>((resolve, reject) => {
    let recordStartWallMs = performance.now();
    let maxRenderedTimeSec = 0;

    const handleAbort = () => {
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore recorder stop errors during abort
        }
      }
      chunks = [];
      void releaseResources();
      reject(new DOMException('Video export cancelled.', 'AbortError'));
    };

    if (signal?.aborted) {
      handleAbort();
      return;
    }
    signal?.addEventListener('abort', handleAbort, { once: true });

    recorder.onerror = () => {
      signal?.removeEventListener('abort', handleAbort);
      chunks = [];
      void releaseResources();
      reject(new Error('MediaRecorder encountered an encoding error during export.'));
    };

    const assetDurationSec =
      Number.isFinite(mediaEl.duration) && mediaEl.duration > 0
        ? mediaEl.duration
        : Number.isFinite(media.duration) && media.duration > 0
          ? media.duration
          : 0;

    recorder.onstop = () => {
      signal?.removeEventListener('abort', handleAbort);
      const elapsedSec = Math.max(0.2, (performance.now() - recordStartWallMs) / 1000);
      const resolvedDurationSec =
        assetDurationSec > 0 ? Math.max(assetDurationSec, maxRenderedTimeSec) : Math.max(elapsedSec, maxRenderedTimeSec);
      const recordedDurationMs = Math.round(Math.max(200, resolvedDurationSec * 1000));

      void releaseResources().then(async () => {
        const rawBlob = new Blob(chunks, { type: actualMime });
        chunks.length = 0;
        chunks = [];

        const finalBlob =
          actualExt === 'webm' || actualMime.toLowerCase().includes('webm')
            ? await patchWebmDuration(rawBlob, recordedDurationMs)
            : rawBlob;

        onProgress({ active: false, progress: 100, stage: 'Export ready!' });
        resolve({
          blob: finalBlob,
          extension: actualExt,
          mimeType: actualMime,
          width,
          height,
          bitrateBps,
        });
      });
    };

    const duration = Math.max(0.1, assetDurationSec || 1);
    const bitrateMbps = Number((bitrateBps / 1_000_000).toFixed(1));
    const modeLabel = isGreenScreen
      ? `Green Screen (${width}×${height})`
      : `${width}×${height} @ ${bitrateMbps} Mbps`;

    let lastReportedPct = -1;
    const renderFrameAtTime = (currentTime: number) => {
      if (currentTime > maxRenderedTimeSec) {
        maxRenderedTimeSec = currentTime;
      }

      const pct = Math.min(99, Math.max(3, Math.round((currentTime / duration) * 100)));
      if (pct !== lastReportedPct) {
        lastReportedPct = pct;
        onProgress({
          active: true,
          progress: pct,
          stage: `Rendering ${modeLabel} (${pct}%)...`,
        });
      }

      if (isGreenScreen) {
        ctx.fillStyle = '#00FF00';
        ctx.fillRect(0, 0, width, height);
      } else if (media.kind === 'video') {
        ctx.drawImage(mediaEl as HTMLVideoElement, 0, 0, width, height);
      } else if (posterGradient) {
        drawAudioPosterFrame(
          ctx,
          width,
          height,
          media.name,
          currentTime,
          duration,
          posterGradient
        );
      }

      const activeSegment = findActiveSegment(segments, currentTime);
      if (activeSegment) {
        drawStyledSinhalaCaption(ctx, activeSegment, currentTime, style, renderCache);
      }
      captureTrack?.requestFrame?.();
    };

    // 29ms threshold ensures 60Hz VSync draws consistently at 30 FPS instead of dropping to 20 FPS
    const FRAME_INTERVAL_MS = 29;
    let lastDrawMs = -Infinity;
    const videoWithRvfc = mediaEl as VideoWithRvfc;
    const useRvfc =
      media.kind === 'video' &&
      !isGreenScreen &&
      typeof videoWithRvfc.requestVideoFrameCallback === 'function';

    const onVideoFrame = (now: DOMHighResTimeStamp, metadata?: { mediaTime?: number }) => {
      if (stopped) return;
      if (!mediaEl.paused && !mediaEl.ended && videoWithRvfc.requestVideoFrameCallback) {
        rvfcId = videoWithRvfc.requestVideoFrameCallback(onVideoFrame);
      }
      if (now - lastDrawMs < FRAME_INTERVAL_MS) {
        return;
      }
      lastDrawMs = now;
      const t =
        typeof metadata?.mediaTime === 'number' && Number.isFinite(metadata.mediaTime)
          ? metadata.mediaTime
          : mediaEl.currentTime;
      renderFrameAtTime(t);
    };

    const onRafFrame = (now: DOMHighResTimeStamp) => {
      if (stopped) return;
      if (!mediaEl.paused && !mediaEl.ended) {
        rafId = requestAnimationFrame(onRafFrame);
      }
      if (now - lastDrawMs < FRAME_INTERVAL_MS) {
        return;
      }
      lastDrawMs = now;
      renderFrameAtTime(mediaEl.currentTime);
    };

    mediaEl.onended = () => {
      renderFrameAtTime(duration);
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    };

    onProgress({
      active: true,
      progress: 3,
      stage: `Starting ${modeLabel} render...`,
    });

    const startPlaybackAndRecording = async () => {
      if (audioCtx && audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      mediaEl.currentTime = 0;
      renderFrameAtTime(0);

      recordStartWallMs = performance.now();
      recorder.start(1000);

      await mediaEl.play();
      if (stopped) return;
      if (useRvfc && videoWithRvfc.requestVideoFrameCallback) {
        rvfcId = videoWithRvfc.requestVideoFrameCallback(onVideoFrame);
      } else {
        rafId = requestAnimationFrame(onRafFrame);
      }
    };

    void startPlaybackAndRecording().catch((err) => {
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore recorder stop failure
        }
      }
      chunks = [];
      void releaseResources();
      reject(
        new Error(
          `Playback failed during export: ${err instanceof Error ? err.message : String(err)}`
        )
      );
    });
  });
}

export function computeCanvasFontSizePx(
  fontSize: number,
  width: number,
  height: number
): number {
  const scaleFactor = Math.min(width, height) / 720;
  return Math.max(1, Number((fontSize * scaleFactor).toFixed(2)));
}

export function computeCaptionCenter(
  style: Pick<CaptionStyle, 'horizontalPosition' | 'verticalPosition'>,
  width: number,
  height: number
): { x: number; y: number } {
  return {
    x: (style.horizontalPosition / 100) * width,
    y: (style.verticalPosition / 100) * height,
  };
}
function findActiveSegment(segments: CaptionSegment[], time: number): CaptionSegment | null {
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (time >= seg.start && time <= seg.end) {
      return seg;
    }
  }
  return null;
}

function createAudioPosterGradient(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): CanvasGradient {
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#09090b');
  grad.addColorStop(0.5, '#111827');
  grad.addColorStop(1, '#09090b');
  return grad;
}

function createRenderCache(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  style: CaptionStyle
): CanvasRenderCache {
  const scaleFactor = Math.min(width, height) / 720;
  const fontSizePx = computeCanvasFontSizePx(style.fontSize, width, height);
  const lineHeight = fontSizePx * 1.42;
  const maxTextWidth = width * 0.88;
  const { x: centerX, y: centerY } = computeCaptionCenter(style, width, height);
  const fontString = `${style.fontWeight} ${fontSizePx}px "${style.fontFamily}", "Noto Sans Sinhala", sans-serif`;

  ctx.save();
  ctx.font = fontString;
  const spaceW = ctx.measureText(' ').width;
  ctx.restore();

  return {
    fontString,
    scaleFactor,
    fontSizePx,
    lineHeight,
    maxTextWidth,
    centerX,
    centerY,
    shadowBlurPx: style.textShadowBlur * scaleFactor,
    shadowOffsetYPx: Math.min(4, style.textShadowBlur * 0.25) * scaleFactor,
    outlinePx: style.textOutlineWidth * scaleFactor,
    neonGlowBlurPx: style.neonGlowBlur * scaleFactor,
    spaceW,
    wordWidthCache: new Map<string, number>(),
    fmWordCache: new Map<string, string>(),
  };
}

function drawAudioPosterFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  title: string,
  currentTime: number,
  duration: number,
  gradient: CanvasGradient
): void {
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative badge
  ctx.save();
  ctx.fillStyle = 'rgba(250, 204, 21, 0.12)';
  ctx.beginPath();
  ctx.arc(width / 2, height * 0.34, 56, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#facc15';
  ctx.font = '700 38px "Noto Sans Sinhala", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('සි', width / 2, height * 0.34);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '500 20px Inter, "Noto Sans Sinhala", sans-serif';
  ctx.fillText(title.slice(0, 48), width / 2, height * 0.48);

  // Progress bar
  const barW = width * 0.5;
  const barX = (width - barW) / 2;
  const barY = height * 0.55;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(barX, barY, barW, 4);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(barX, barY, barW * Math.min(1, currentTime / Math.max(0.1, duration)), 4);
  ctx.restore();
}

function drawStyledSinhalaCaption(
  ctx: CanvasRenderingContext2D,
  segment: CaptionSegment,
  currentTime: number,
  style: CaptionStyle,
  cache: CanvasRenderCache
): void {
  const {
    fontString,
    fontSizePx,
    lineHeight,
    maxTextWidth,
    centerX,
    centerY,
    shadowBlurPx,
    shadowOffsetYPx,
    outlinePx,
    neonGlowBlurPx,
    spaceW,
    wordWidthCache,
    fmWordCache,
  } = cache;

  ctx.save();
  ctx.font = fontString;
  ctx.textBaseline = 'middle';

  // Build visible words depending on preset
  let displayWords: WordTiming[] =
    segment.words.length > 0
      ? segment.words
      : [{ text: segment.text, start: segment.start, end: segment.end }];

  let popScale = 1;
  if (style.preset === 'pop') {
    const activeIdx = Math.max(
      0,
      displayWords.findIndex((w) => currentTime >= w.start && currentTime <= w.end)
    );
    const groupIdx = Math.floor(activeIdx / 2);
    const sliceStart = groupIdx * 2;
    displayWords = displayWords.slice(sliceStart, sliceStart + 2);
    const groupStart = displayWords[0]?.start ?? segment.start;
    const elapsed = Math.max(0, currentTime - groupStart);
    popScale = elapsed < 0.14 ? 0.84 + (elapsed / 0.14) * 0.22 : 1.0;
  } else if (style.preset === 'typewriter') {
    const revealed: WordTiming[] = [];
    for (const w of displayWords) {
      const rev = getTypewriterWordReveal(w, currentTime);
      if (rev.visible && rev.text) {
        revealed.push({ ...w, text: rev.text });
      }
    }
    displayWords = revealed;
    if (displayWords.length === 0) {
      ctx.restore();
      return;
    }
  }

  // Convert Unicode Sinhala -> FM Legacy ASCII strictly at render/measurement time (cached)
  if (style.legacyFmFont) {
    displayWords = displayWords.map((w) => {
      let mapped = fmWordCache.get(w.text);
      if (mapped === undefined) {
        mapped = unicodeToFM(w.text);
        fmWordCache.set(w.text, mapped);
      }
      return mapped === w.text ? w : { ...w, text: mapped };
    });
  }

  const motion = computeLyricMotion(
    style.preset,
    segment.start,
    segment.end,
    currentTime,
    fontSizePx
  );

  // Wrap words into lines using cached glyph width measurements
  const lines: Array<Array<{ word: WordTiming; width: number }>> = [];
  let currentLine: Array<{ word: WordTiming; width: number }> = [];
  let currentLineW = 0;

  for (const w of displayWords) {
    let wWidth = wordWidthCache.get(w.text);
    if (wWidth === undefined) {
      wWidth = ctx.measureText(w.text).width;
      wordWidthCache.set(w.text, wWidth);
    }
    const needed = currentLine.length === 0 ? wWidth : currentLineW + spaceW + wWidth;
    if (needed > maxTextWidth && currentLine.length > 0) {
      lines.push(currentLine);
      currentLine = [{ word: w, width: wWidth }];
      currentLineW = wWidth;
    } else {
      currentLine.push({ word: w, width: wWidth });
      currentLineW = needed;
    }
  }
  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  const totalBlockH = lines.length * lineHeight;
  const widestLineW = Math.max(
    ...lines.map((line) => line.reduce((sum, item, idx) => sum + item.width + (idx > 0 ? spaceW : 0), 0))
  );

  // Apply pop / float-up / blur-focus transforms centered around custom (X, Y)
  ctx.translate(centerX, centerY + motion.offsetYPx);
  const combinedScale = popScale * motion.scale;
  if (combinedScale !== 1) {
    ctx.scale(combinedScale, combinedScale);
  }
  if (motion.opacity < 1) {
    ctx.globalAlpha = motion.opacity;
  }
  if (motion.blurPx > 0.2 && 'filter' in ctx) {
    ctx.filter = `blur(${motion.blurPx}px)`;
  }

  // Draw optional dark rounded box behind caption block scaled proportionally
  if (style.showBackground) {
    const padX = fontSizePx * 0.55;
    const padY = fontSizePx * 0.3;
    const boxW = widestLineW + padX * 2;
    const boxH = totalBlockH + padY * 1.4;
    ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
    roundRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, Math.min(18, fontSizePx * 0.4));
    ctx.fill();
  }

  ctx.textAlign = 'left';

  lines.forEach((line, lineIdx) => {
    const lineW = line.reduce((sum, item, idx) => sum + item.width + (idx > 0 ? spaceW : 0), 0);
    let cursorX = -lineW / 2;
    const lineY = -totalBlockH / 2 + lineHeight * (lineIdx + 0.5);

    line.forEach(({ word, width: wordW }) => {
      const isActive = currentTime >= word.start && currentTime <= word.end;

      ctx.save();
      const isKaraokeActive = style.preset === 'karaoke' && isActive;

      if (isKaraokeActive) {
        // Highlight pill behind spoken word (zero dark shadow/stroke on active pill text for crisp readability)
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = style.highlightColor;
        const pX = fontSizePx * 0.18;
        const pY = fontSizePx * 0.12;
        roundRect(
          ctx,
          cursorX - pX,
          lineY - fontSizePx * 0.55 - pY,
          wordW + pX * 2,
          fontSizePx * 1.1 + pY * 2,
          Math.min(8, fontSizePx * 0.25)
        );
        ctx.fill();
        ctx.restore();

        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = '#09090b';
      } else if (style.preset === 'neon') {
        ctx.fillStyle = isActive ? style.highlightColor : style.textColor;

        if (shadowBlurPx > 0) {
          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
          ctx.shadowBlur = shadowBlurPx;
          ctx.shadowOffsetY = shadowOffsetYPx;
          ctx.fillText(word.text, cursorX, lineY);
          ctx.restore();
        }

        if (neonGlowBlurPx > 0) {
          // Multi-layered bloom passes matching live CSS neon text-shadow
          const bloomRadii = [
            neonGlowBlurPx * 2.1,
            neonGlowBlurPx,
            Math.max(1, neonGlowBlurPx * 0.35),
          ];
          for (const radius of bloomRadii) {
            ctx.save();
            ctx.shadowColor = style.neonGlowColor;
            ctx.shadowBlur = radius;
            ctx.shadowOffsetY = 0;
            ctx.fillText(word.text, cursorX, lineY);
            ctx.restore();
          }
        }

        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        if (outlinePx > 0) {
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.lineWidth = outlinePx * 2;
          ctx.strokeStyle = '#000000';
          ctx.strokeText(word.text, cursorX, lineY);
        }
      } else if (style.preset === 'soft-glow') {
        ctx.fillStyle = style.textColor;

        if (shadowBlurPx > 0) {
          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
          ctx.shadowBlur = shadowBlurPx;
          ctx.shadowOffsetY = shadowOffsetYPx;
          ctx.fillText(word.text, cursorX, lineY);
          ctx.restore();
        }

        // Subtle outer glow for lyrics readability
        for (const radius of [motion.softGlowRadius * 1.9, motion.softGlowRadius]) {
          ctx.save();
          ctx.shadowColor = style.highlightColor;
          ctx.shadowBlur = radius;
          ctx.shadowOffsetY = 0;
          ctx.fillText(word.text, cursorX, lineY);
          ctx.restore();
        }

        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        if (outlinePx > 0) {
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.lineWidth = outlinePx * 2;
          ctx.strokeStyle = '#000000';
          ctx.strokeText(word.text, cursorX, lineY);
        }
      } else {
        if (shadowBlurPx > 0) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
          ctx.shadowBlur = shadowBlurPx;
          ctx.shadowOffsetY = shadowOffsetYPx;
        } else {
          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        }

        ctx.fillStyle = style.preset === 'pop' && isActive ? style.highlightColor : style.textColor;

        if (outlinePx > 0) {
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.lineWidth = outlinePx * 2;
          ctx.strokeStyle = '#000000';
          ctx.strokeText(word.text, cursorX, lineY);
        }
      }

      ctx.fillText(word.text, cursorX, lineY);
      ctx.restore();

      cursorX += wordW + spaceW;
    });
  });

  if ('filter' in ctx) {
    ctx.filter = 'none';
  }
  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
