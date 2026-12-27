export interface ExtractedAudio {
  samples: Float32Array;
  sampleRate: number;
  duration: number;
}

export interface WavAudioChunk {
  wavBytes: Uint8Array;
  startOffsetSec: number;
  durationSec: number;
}

const TARGET_SAMPLE_RATE = 16000;

/**
 * Extracts audio from .mp3, .wav, or .mp4 files purely client-side and
 * downsamples to 16 kHz mono Float32Array so memory usage stays low on 8GB RAM laptops.
 */
export async function extractMono16kAudio(
  file: File,
  onStatus?: (message: string) => void
): Promise<ExtractedAudio> {
  onStatus?.('Reading media track into memory...');
  const arrayBuffer = await file.arrayBuffer();

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.');
  }

  const decodeCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    onStatus?.('Decoding audio track...');
    decoded = await decodeCtx.decodeAudioData(arrayBuffer);
  } catch (err) {
    throw new Error(
      `Could not decode audio from "${file.name}". Ensure the file contains a valid audio track (${
        err instanceof Error ? err.message : 'decode error'
      }).`
    );
  } finally {
    await decodeCtx.close().catch(() => {});
  }

  const duration = decoded.duration;
  const targetLength = Math.max(1, Math.ceil(duration * TARGET_SAMPLE_RATE));

  onStatus?.('Downsampling audio to 16 kHz mono...');
  const offlineCtx = new OfflineAudioContext(1, targetLength, TARGET_SAMPLE_RATE);
  const source = offlineCtx.createBufferSource();
  source.buffer = decoded;
  source.connect(offlineCtx.destination);
  source.start(0);

  const rendered = await offlineCtx.startRendering();
  // Copy out channel 0 and let the larger AudioBuffers be garbage-collected immediately.
  const samples = new Float32Array(rendered.getChannelData(0));

  return {
    samples,
    sampleRate: TARGET_SAMPLE_RATE,
    duration,
  };
}

/**
 * Encodes 16 kHz mono Float32 PCM samples into a compact 16-bit PCM WAV buffer.
 */
export function encodeWav16BitMono(
  samples: Float32Array,
  sampleRate = TARGET_SAMPLE_RATE
): Uint8Array {
  const dataLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Splits long audio into ~3.5-minute chunks (with silence-aware boundary search)
 * so inline Gemini API payloads stay lightweight (~6.7 MB WAV max per chunk).
 */
export function splitAudioIntoWavChunks(
  samples: Float32Array,
  sampleRate = TARGET_SAMPLE_RATE,
  maxChunkSeconds = 210
): WavAudioChunk[] {
  const totalSamples = samples.length;
  const maxChunkSamples = Math.floor(maxChunkSeconds * sampleRate);

  if (totalSamples <= maxChunkSamples) {
    return [
      {
        wavBytes: encodeWav16BitMono(samples, sampleRate),
        startOffsetSec: 0,
        durationSec: totalSamples / sampleRate,
      },
    ];
  }

  const chunks: WavAudioChunk[] = [];
  let cursor = 0;
  const searchWindow = Math.floor(sampleRate * 8); // look +-8s for quiet split

  while (cursor < totalSamples) {
    let end = Math.min(totalSamples, cursor + maxChunkSamples);

    if (end < totalSamples) {
      end = findQuietestSplitSample(samples, end - searchWindow, end + Math.floor(searchWindow / 2), sampleRate);
      if (end <= cursor) {
        end = Math.min(totalSamples, cursor + maxChunkSamples);
      }
    }

    const slice = samples.subarray(cursor, end);
    chunks.push({
      wavBytes: encodeWav16BitMono(slice, sampleRate),
      startOffsetSec: cursor / sampleRate,
      durationSec: slice.length / sampleRate,
    });

    cursor = end;
  }

  return chunks;
}

function findQuietestSplitSample(
  samples: Float32Array,
  fromIdx: number,
  toIdx: number,
  sampleRate: number
): number {
  const start = Math.max(0, fromIdx);
  const end = Math.min(samples.length, toIdx);
  const frameSize = Math.floor(sampleRate * 0.05); // 50ms energy window

  let bestIndex = end;
  let lowestEnergy = Number.POSITIVE_INFINITY;

  for (let i = start; i + frameSize <= end; i += frameSize) {
    let sumSq = 0;
    for (let j = 0; j < frameSize; j++) {
      const s = samples[i + j];
      sumSq += s * s;
    }
    if (sumSq < lowestEnergy) {
      lowestEnergy = sumSq;
      bestIndex = i + Math.floor(frameSize / 2);
    }
  }

  return bestIndex;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000; // 32KB slices avoid call stack overflow
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const sub = bytes.subarray(i, i + CHUNK_SIZE);
    parts.push(String.fromCharCode(...sub));
  }
  return btoa(parts.join(''));
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}
