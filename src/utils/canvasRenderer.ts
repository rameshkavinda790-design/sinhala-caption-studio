import type {
  CaptionSegment,
  CaptionStyle,
  ExportBackgroundMode,
  ExportProgressState,
  ExportQuality,
  MediaAsset,
} from '../types/caption';
import {
  computeCanvasFontSizePx,
  computeCaptionCenter,
  computeDynamicVideoBitrate,
  computeExportDimensions,
  createAudioPosterGradient,
  createRenderCache,
  drawAudioPosterFrame,
  drawStyledSinhalaCaption,
  ensureExportFontsReady,
  findActiveSegment,
  isMobileDevice,
  MOBILE_SAFE_BITRATE_BPS,
} from './canvasShared';
import {
  canUseWebCodecsExport,
  exportWithWebCodecsMp4,
  WebCodecsUnsupportedError,
} from './webcodecsExporter';
import { patchWebmDuration } from './webmDurationFix';

export {
  computeCanvasFontSizePx,
  computeCaptionCenter,
  computeDynamicVideoBitrate,
  computeExportDimensions,
  isMobileDevice,
  MOBILE_SAFE_BITRATE_BPS,
};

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

/**
 * Exports a video with styled/animated Sinhala captions or Green Screen overlay.
 * Automatically uses offline frame-by-frame WebCodecs MP4 (VideoEncoder/AudioEncoder + mp4-muxer)
 * for lag-free crisp playback and accurate duration metadata, falling back gracefully to MediaRecorder.
 */
export async function exportBurnedInVideo(
  media: MediaAsset,
  segments: CaptionSegment[],
  style: CaptionStyle,
  onProgress: (state: ExportProgressState) => void,
  signal?: AbortSignal,
  options: VideoExportOptions = {}
): Promise<BurnInResult> {
  if (canUseWebCodecsExport()) {
    try {
      return await exportWithWebCodecsMp4(
        media,
        segments,
        style,
        onProgress,
        signal,
        options
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (!(err instanceof WebCodecsUnsupportedError)) {
        // Only fall back on unsupported/encoder config mismatch; still try MediaRecorder if WebCodecs fails pre-mux
        console.warn('WebCodecs MP4 export unavailable, falling back to MediaRecorder:', err);
      }
    }
  }

  return exportWithMediaRecorder(media, segments, style, onProgress, signal, options);
}

/**
 * Streaming MediaRecorder fallback when WebCodecs VideoEncoder/AudioEncoder is unavailable.
 */
async function exportWithMediaRecorder(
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

  await ensureExportFontsReady(segments, style, (stage) =>
    onProgress({ active: true, progress: 2, stage, engineLabel: 'MediaRecorder' })
  );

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

    canvas.width = 0;
    canvas.height = 0;

    renderCache.wordWidthCache.clear();
    renderCache.fmWordCache.clear();
    renderCache.cueLayoutCache.clear();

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
        assetDurationSec > 0
          ? Math.max(assetDurationSec, maxRenderedTimeSec)
          : Math.max(elapsedSec, maxRenderedTimeSec);
      const recordedDurationMs = Math.round(Math.max(200, resolvedDurationSec * 1000));

      void releaseResources().then(async () => {
        const rawBlob = new Blob(chunks, { type: actualMime });
        chunks.length = 0;
        chunks = [];

        const finalBlob =
          actualExt === 'webm' || actualMime.toLowerCase().includes('webm')
            ? await patchWebmDuration(rawBlob, recordedDurationMs)
            : rawBlob;

        onProgress({
          active: false,
          progress: 100,
          stage: 'Export ready!',
          engineLabel: 'MediaRecorder',
        });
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
          engineLabel: 'MediaRecorder',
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

    const FRAME_INTERVAL_MS = 1000 / 30;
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
      if (now - lastDrawMs + 4 < FRAME_INTERVAL_MS) {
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
      if (now - lastDrawMs + 4 < FRAME_INTERVAL_MS) {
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

    console.info(
      `[Sinhala Caption Studio] Export encoder: MediaRecorder Fallback (${actualMime}, ${width}x${height} @ ${bitrateMbps} Mbps)`
    );
    onProgress({
      active: true,
      progress: 3,
      stage: `Starting ${modeLabel} render...`,
      engineLabel: 'MediaRecorder',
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
