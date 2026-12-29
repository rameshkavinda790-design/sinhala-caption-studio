import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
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
  createAudioPosterGradient,
  createRenderCache,
  drawAudioPosterFrame,
  drawStyledSinhalaCaption,
  ensureExportFontsReady,
  findActiveSegment,
  isMobileDevice,
} from './canvasShared';

export interface WebCodecsExportResult {
  blob: Blob;
  extension: 'mp4';
  mimeType: 'video/mp4';
  width: number;
  height: number;
  bitrateBps: number;
}

export class WebCodecsUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebCodecsUnsupportedError';
  }
}

export function canUseWebCodecsExport(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof VideoEncoder.isConfigSupported === 'function'
  );
}

/**
 * Selects the highest-compatible H.264 (AVC) VideoEncoder configuration
 * whose profile level accommodates the canvas macroblock resolution.
 */
export async function pickSupportedAvcConfig(
  width: number,
  height: number,
  bitrate: number,
  fps = 30
): Promise<VideoEncoderConfig | null> {
  if (!canUseWebCodecsExport()) return null;

  const pixels = width * height;
  const levelCandidates =
    pixels <= 414_720
      ? ['1E', '1F', '28']
      : pixels <= 921_600
        ? ['1F', '28', '2A']
        : pixels <= 2_088_960
          ? ['2A', '28', '32']
          : pixels <= 3_686_400
            ? ['32', '33']
            : ['33', '34'];

  // Prefer Baseline (4200/42E0) before Main/High so encoders emit monotonic non-reordered frames cleanly
  const profiles = ['4200', '42E0', '4D00', '6400'];
  const latencyModes: Array<'quality' | undefined> = ['quality', undefined];

  for (const latencyMode of latencyModes) {
    for (const level of levelCandidates) {
      for (const profile of profiles) {
        const codec = `avc1.${profile}${level}`;
        const config: VideoEncoderConfig = {
          codec,
          width,
          height,
          bitrate,
          framerate: fps,
          ...(latencyMode ? { latencyMode } : {}),
          avc: { format: 'avc' },
        };
        try {
          const support = await VideoEncoder.isConfigSupported(config);
          if (support.supported) {
            return {
              ...config,
              ...(support.config ?? {}),
              latencyMode: latencyMode ?? config.latencyMode,
              avc: { format: 'avc' },
            };
          }
        } catch {
          // Probe next profile/level
        }
      }
    }
  }
  return null;
}

interface SupportedAudioEncoderChoice {
  muxerCodec: 'aac' | 'opus';
  config: AudioEncoderConfig;
}

async function pickSupportedAudioConfig(
  numberOfChannels: number,
  preferredSampleRate: number
): Promise<SupportedAudioEncoderChoice | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }

  const rates = preferredSampleRate === 44100 ? [44100, 48000] : [48000, 44100];
  const codecCandidates: Array<{ webCodecsCodec: string; muxerCodec: 'aac' | 'opus' }> = [
    { webCodecsCodec: 'mp4a.40.2', muxerCodec: 'aac' },
    { webCodecsCodec: 'opus', muxerCodec: 'opus' },
  ];

  for (const { webCodecsCodec, muxerCodec } of codecCandidates) {
    for (const sampleRate of rates) {
      // Opus strictly expects 48000 Hz in many WebCodecs implementations
      if (muxerCodec === 'opus' && sampleRate !== 48000) continue;
      const config: AudioEncoderConfig = {
        codec: webCodecsCodec,
        numberOfChannels,
        sampleRate,
        bitrate: 128_000,
      };
      try {
        const support = await AudioEncoder.isConfigSupported(config);
        if (support.supported) {
          return { muxerCodec, config: support.config ?? config };
        }
      } catch {
        // Try next candidate
      }
    }
  }
  return null;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Video export cancelled.', 'AbortError');
  }
}

async function waitEncoderDrain(
  encoder: { readonly encodeQueueSize: number; ondequeue: ((ev: Event) => void) | null },
  targetMaxQueue: number,
  signal?: AbortSignal
): Promise<void> {
  while (encoder.encodeQueueSize > targetMaxQueue) {
    throwIfAborted(signal);
    await new Promise<void>((resolve) => {
      const done = () => {
        window.clearTimeout(timer);
        encoder.ondequeue = null;
        resolve();
      };
      const timer = window.setTimeout(done, 12);
      encoder.ondequeue = done;
    });
  }
}

async function decodeAndPrepareAudio(
  file: File,
  isMobile: boolean
): Promise<{ audioBuffer: AudioBuffer } | null> {
  if (isMobile && file.size > 150 * 1024 * 1024) {
    throw new WebCodecsUnsupportedError(
      'File exceeds safe mobile RAM threshold for full-buffer WebAudio decode; falling back to streaming exporter.'
    );
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  let arrayBuffer: ArrayBuffer | null = await file.arrayBuffer();
  const decodeCtx = new AudioCtx();
  try {
    const audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer);
    arrayBuffer = null;
    if (audioBuffer.length === 0 || audioBuffer.numberOfChannels === 0) {
      return null;
    }
    return { audioBuffer };
  } catch {
    // Video asset has no decodable audio track (e.g., silent screen recording)
    return null;
  } finally {
    await decodeCtx.close().catch(() => {});
  }
}

async function resampleAudioBuffer(
  sourceBuffer: AudioBuffer,
  targetSampleRate: number,
  targetChannels: number
): Promise<AudioBuffer> {
  if (
    sourceBuffer.sampleRate === targetSampleRate &&
    sourceBuffer.numberOfChannels === targetChannels
  ) {
    return sourceBuffer;
  }

  const targetLength = Math.max(1, Math.ceil(sourceBuffer.duration * targetSampleRate));
  const offlineCtx = new OfflineAudioContext(targetChannels, targetLength, targetSampleRate);
  const src = offlineCtx.createBufferSource();
  src.buffer = sourceBuffer;
  src.connect(offlineCtx.destination);
  src.start(0);
  return offlineCtx.startRendering();
}

async function seekVideoTo(
  video: HTMLVideoElement,
  targetTimeSec: number,
  signal?: AbortSignal
): Promise<void> {
  throwIfAborted(signal);
  const maxSafeTime =
    Number.isFinite(video.duration) && video.duration > 0
      ? Math.max(0, video.duration - 0.001)
      : targetTimeSec;
  const clamped = Math.max(0, Math.min(targetTimeSec, maxSafeTime));

  if (Math.abs(video.currentTime - clamped) < 0.0005 && video.readyState >= 2) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Video seek failed during offline frame export.'));
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('Video export cancelled.', 'AbortError'));
    };

    const timer = window.setTimeout(finish, 1500);
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', finish);
      video.removeEventListener('error', fail);
      signal?.removeEventListener('abort', onAbort);
    };

    video.addEventListener('seeked', finish, { once: true });
    video.addEventListener('error', fail, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
    video.currentTime = clamped;
  });
}

/**
 * Offline frame-by-frame MP4 exporter using WebCodecs (VideoEncoder/AudioEncoder) + mp4-muxer.
 * Guarantees crisp 30 FPS playback, zero dropped frames, and accurate MP4 duration metadata.
 */
export async function exportWithWebCodecsMp4(
  media: MediaAsset,
  segments: CaptionSegment[],
  style: CaptionStyle,
  onProgress: (state: ExportProgressState) => void,
  signal?: AbortSignal,
  options: {
    quality?: ExportQuality;
    backgroundMode?: ExportBackgroundMode;
    isMobile?: boolean;
  } = {}
): Promise<WebCodecsExportResult> {
  if (!canUseWebCodecsExport()) {
    throw new WebCodecsUnsupportedError('WebCodecs VideoEncoder is not available in this browser.');
  }

  throwIfAborted(signal);
  const detectedMobile = options.isMobile ?? isMobileDevice();
  const quality: ExportQuality =
    options.quality ?? (detectedMobile ? '720p' : 'original');
  const backgroundMode: ExportBackgroundMode = options.backgroundMode ?? 'video';
  const isGreenScreen = backgroundMode === 'greenscreen';
  const fps = 30;

  await ensureExportFontsReady(segments, style, (stage) =>
    onProgress({ active: true, progress: 2, stage, engineLabel: 'WebCodecs MP4' })
  );
  throwIfAborted(signal);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Unable to initialize 2D canvas context.');
  }

  let videoEl: HTMLVideoElement | null = null;
  let hostEl: HTMLDivElement | null = null;
  let rawDurationSec = media.duration || 0;
  let width = 1280;
  let height = 720;

  const cleanupMediaAndCanvas = () => {
    if (videoEl) {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
      videoEl = null;
    }
    hostEl?.remove();
    hostEl = null;
    canvas.width = 0;
    canvas.height = 0;
  };

  try {
    if (media.kind === 'video') {
      const el = document.createElement('video');
      el.src = media.objectUrl;
      el.preload = 'auto';
      el.muted = true;
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      videoEl = el;

      if (typeof document !== 'undefined' && document.body) {
        hostEl = document.createElement('div');
        hostEl.setAttribute('aria-hidden', 'true');
        hostEl.style.cssText =
          'position:fixed;bottom:0;right:0;width:1px;height:1px;opacity:0.01;pointer-events:none;overflow:hidden;z-index:-1;';
        hostEl.appendChild(el);
        document.body.appendChild(hostEl);
      }

      await new Promise<void>((resolve, reject) => {
        const readyEvent = isGreenScreen ? 'loadedmetadata' : 'loadeddata';
        const minState = isGreenScreen ? 1 : 2;
        const onLoaded = () => {
          cleanup();
          resolve();
        };
        const onErr = () => {
          cleanup();
          reject(new Error('Failed to load video metadata for MP4 export.'));
        };
        const cleanup = () => {
          el.removeEventListener(readyEvent, onLoaded);
          el.removeEventListener('canplay', onLoaded);
          el.removeEventListener('error', onErr);
        };
        if (el.readyState >= minState) {
          resolve();
          return;
        }
        el.addEventListener(readyEvent, onLoaded, { once: true });
        if (!isGreenScreen) {
          el.addEventListener('canplay', onLoaded, { once: true });
        }
        el.addEventListener('error', onErr, { once: true });
      });

      const rawW = el.videoWidth || media.width || 1280;
      const rawH = el.videoHeight || media.height || 720;
      const dims = computeExportDimensions(rawW, rawH, quality, detectedMobile);
      width = Math.max(2, Math.floor(dims.width / 2) * 2);
      height = Math.max(2, Math.floor(dims.height / 2) * 2);
      if (Number.isFinite(el.duration) && el.duration > 0) {
        rawDurationSec = el.duration;
      }

      // If we are rendering solid Green Screen only, we don't need to hold the decoded video element
      if (isGreenScreen) {
        el.removeAttribute('src');
        el.load();
        hostEl?.remove();
        hostEl = null;
        videoEl = null;
      }
    } else {
      const audioDims = computeExportDimensions(
        quality === '1080p' ? 1920 : 1280,
        quality === '1080p' ? 1080 : 720,
        quality,
        detectedMobile
      );
      width = Math.max(2, Math.floor(audioDims.width / 2) * 2);
      height = Math.max(2, Math.floor(audioDims.height / 2) * 2);
    }

    const durationSec = Math.max(0.2, rawDurationSec || 1);
    const bitrateBps = computeDynamicVideoBitrate(width, height, {
      quality,
      isMobile: detectedMobile,
    });

    const videoConfig = await pickSupportedAvcConfig(width, height, bitrateBps, fps);
    if (!videoConfig) {
      throw new WebCodecsUnsupportedError(
        'H.264 WebCodecs VideoEncoder configuration is not supported on this device.'
      );
    }

    // Prepare audio track for Burn-In Video / Audio exports (skip for silent Green Screen)
    let preparedAudio: AudioBuffer | null = null;
    let audioChoice: SupportedAudioEncoderChoice | null = null;
    if (!isGreenScreen) {
      onProgress({
        active: true,
        progress: 4,
        stage: 'Preparing audio track for MP4...',
        engineLabel: 'WebCodecs MP4',
      });
      const decoded = await decodeAndPrepareAudio(media.file, detectedMobile);
      throwIfAborted(signal);
      if (decoded) {
        const desiredChannels = Math.min(2, decoded.audioBuffer.numberOfChannels);
        audioChoice = await pickSupportedAudioConfig(
          desiredChannels,
          decoded.audioBuffer.sampleRate
        );
        if (!audioChoice) {
          throw new WebCodecsUnsupportedError(
            'WebCodecs AudioEncoder (AAC/Opus) is unsupported on this device.'
          );
        }
        preparedAudio = await resampleAudioBuffer(
          decoded.audioBuffer,
          audioChoice.config.sampleRate,
          audioChoice.config.numberOfChannels
        );
        if (Number.isFinite(preparedAudio.duration) && preparedAudio.duration > rawDurationSec) {
          rawDurationSec = preparedAudio.duration;
        }
      }
    }

    canvas.width = width;
    canvas.height = height;
    const renderCache = createRenderCache(ctx, width, height, style);
    const posterGradient =
      media.kind === 'audio' && !isGreenScreen
        ? createAudioPosterGradient(ctx, width, height)
        : null;

    let target: ArrayBufferTarget | null = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height,
        frameRate: fps,
      },
      audio:
        preparedAudio && audioChoice
          ? {
              codec: audioChoice.muxerCodec,
              numberOfChannels: audioChoice.config.numberOfChannels,
              sampleRate: audioChoice.config.sampleRate,
            }
          : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    let fatalEncoderError: Error | null = null;

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        muxer.addVideoChunk(chunk, meta);
      },
      error: (err) => {
        fatalEncoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
    console.info(
      `[Sinhala Caption Studio] Export encoder: WebCodecs MP4 (${videoConfig.codec}, ${width}x${height} @ ${fps}fps, latencyMode=${videoConfig.latencyMode ?? 'default'})`
    );
    videoEncoder.configure(videoConfig);

    // 1. Offline encode audio track first and release PCM AudioBuffer immediately to minimize peak RAM
    if (preparedAudio && audioChoice) {
      const audioEncoder = new AudioEncoder({
        output: (chunk, meta) => {
          muxer.addAudioChunk(chunk, meta);
        },
        error: (err) => {
          fatalEncoderError = err instanceof Error ? err : new Error(String(err));
        },
      });
      audioEncoder.configure(audioChoice.config);

      try {
        const channels = audioChoice.config.numberOfChannels;
        const sampleRate = audioChoice.config.sampleRate;
        const totalSamples = preparedAudio.length;
        const chunkSamples = 16384;

        for (let offset = 0; offset < totalSamples; offset += chunkSamples) {
          throwIfAborted(signal);
          if (fatalEncoderError) throw fatalEncoderError;

          const frameCount = Math.min(chunkSamples, totalSamples - offset);
          const planar = new Float32Array(frameCount * channels);
          for (let ch = 0; ch < channels; ch++) {
            const channelData = preparedAudio.getChannelData(
              Math.min(ch, preparedAudio.numberOfChannels - 1)
            );
            planar.set(channelData.subarray(offset, offset + frameCount), ch * frameCount);
          }

          const audioData = new AudioData({
            format: 'f32-planar',
            sampleRate,
            numberOfFrames: frameCount,
            numberOfChannels: channels,
            timestamp: Math.round((offset / sampleRate) * 1_000_000),
            data: planar,
          });
          try {
            audioEncoder.encode(audioData);
          } finally {
            audioData.close();
          }

          if (audioEncoder.encodeQueueSize > 8) {
            await waitEncoderDrain(audioEncoder, 4, signal);
          }
        }
        await audioEncoder.flush();
      } finally {
        if (audioEncoder.state !== 'closed') {
          audioEncoder.close();
        }
        preparedAudio = null;
      }
    }

    // 2. Offline frame-by-frame video encode loop
    const finalDurationSec = Math.max(0.2, rawDurationSec || durationSec);
    const totalFrames = Math.max(1, Math.ceil(finalDurationSec * fps));
    const frameDurationUs = Math.round((1 / fps) * 1_000_000);
    const bitrateMbps = Number((bitrateBps / 1_000_000).toFixed(1));
    const modeLabel = isGreenScreen
      ? `Green Screen (${width}×${height})`
      : `${width}×${height} @ ${bitrateMbps} Mbps`;

    let lastReportedPct = -1;

    try {
      for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
        throwIfAborted(signal);
        if (fatalEncoderError) throw fatalEncoderError;

        const timestamp = frameIndex / fps;
        const pct = Math.min(98, Math.max(5, Math.round(((frameIndex + 1) / totalFrames) * 93) + 5));
        if (pct !== lastReportedPct) {
          lastReportedPct = pct;
          onProgress({
            active: true,
            progress: pct,
            stage: `Encoding MP4 ${modeLabel} (${pct}%)...`,
            engineLabel: 'WebCodecs MP4',
          });
        }

        if (media.kind === 'video' && !isGreenScreen && videoEl) {
          await seekVideoTo(videoEl, timestamp, signal);
        } else if (frameIndex % 6 === 0) {
          // Keep UI responsive for Green Screen / Audio fast passes
          await new Promise<void>((r) => setTimeout(r, 0));
        }

        if (isGreenScreen) {
          ctx.fillStyle = '#00FF00';
          ctx.fillRect(0, 0, width, height);
        } else if (media.kind === 'video' && videoEl) {
          ctx.drawImage(videoEl, 0, 0, width, height);
        } else if (posterGradient) {
          drawAudioPosterFrame(
            ctx,
            width,
            height,
            media.name,
            timestamp,
            finalDurationSec,
            posterGradient
          );
        }

        const activeSegment = findActiveSegment(segments, timestamp);
        if (activeSegment) {
          drawStyledSinhalaCaption(ctx, activeSegment, timestamp, style, renderCache);
        }

        const frame = new VideoFrame(canvas, {
          timestamp: Math.round(timestamp * 1_000_000),
          duration: frameDurationUs,
        });
        try {
          videoEncoder.encode(frame, {
            keyFrame: frameIndex % (fps * 2) === 0,
          });
        } finally {
          frame.close();
        }

        if (videoEncoder.encodeQueueSize > 4) {
          await waitEncoderDrain(videoEncoder, 2, signal);
        }
      }

      if (fatalEncoderError) throw fatalEncoderError;

      onProgress({
        active: true,
        progress: 99,
        stage: 'Finalizing MP4 metadata...',
        engineLabel: 'WebCodecs MP4',
      });
      await videoEncoder.flush();
      muxer.finalize();

      const mp4Blob = new Blob([target.buffer], { type: 'video/mp4' });
      target = null;
      renderCache.wordWidthCache.clear();
      renderCache.fmWordCache.clear();
      renderCache.cueLayoutCache.clear();

      onProgress({
        active: false,
        progress: 100,
        stage: 'Export ready!',
        engineLabel: 'WebCodecs MP4',
      });
      return {
        blob: mp4Blob,
        extension: 'mp4',
        mimeType: 'video/mp4',
        width,
        height,
        bitrateBps,
      };
    } finally {
      if (videoEncoder.state !== 'closed') {
        videoEncoder.close();
      }
    }
  } finally {
    cleanupMediaAndCanvas();
  }
}
