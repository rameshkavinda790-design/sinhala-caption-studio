import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import type { WhisperModelId, WordTiming } from '../types/caption';
import { synthesizeWordTimings } from '../utils/captionGrouper';

// Ensure browser caching is active and prevent redundant local path checks
env.allowLocalModels = false;
env.useBrowserCache = true;

interface TranscribeRequest {
  type: 'transcribe';
  requestId: string;
  modelId: WhisperModelId;
  samples: Float32Array;
}

let cachedPipeline: AutomaticSpeechRecognitionPipeline | null = null;
let cachedModelId: WhisperModelId | null = null;
let cachedBackend: 'webgpu' | 'wasm' = 'wasm';

async function detectBackend(): Promise<'webgpu' | 'wasm'> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    if (gpu) {
      const adapter = await gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // Fallback cleanly to WASM
  }
  return 'wasm';
}

async function getOrCreatePipeline(
  modelId: WhisperModelId,
  onProgress: (payload: Record<string, unknown>) => void
): Promise<{ pipe: AutomaticSpeechRecognitionPipeline; backend: 'webgpu' | 'wasm' }> {
  if (cachedPipeline && cachedModelId === modelId) {
    return { pipe: cachedPipeline, backend: cachedBackend };
  }

  if (cachedPipeline) {
    await cachedPipeline.dispose().catch(() => {});
    cachedPipeline = null;
    cachedModelId = null;
  }

  const backend = await detectBackend();

  const loadWithBackend = async (targetBackend: 'webgpu' | 'wasm') => {
    const dtypeConfig =
      targetBackend === 'webgpu'
        ? ({ encoder_model: 'fp32', decoder_model_merged: 'q4' } as const)
        : ({ encoder_model: 'fp32', decoder_model_merged: 'q8' } as const);

    const pipe = await pipeline('automatic-speech-recognition', modelId, {
      device: targetBackend,
      dtype: dtypeConfig,
      progress_callback: (info: Record<string, unknown>) => {
        onProgress({ ...info, backend: targetBackend });
      },
    });
    return pipe;
  };

  try {
    cachedPipeline = await loadWithBackend(backend);
    cachedBackend = backend;
    cachedModelId = modelId;
    return { pipe: cachedPipeline, backend };
  } catch (err) {
    if (backend === 'webgpu') {
      // Automatic fallback to WASM if WebGPU initialization fails on older drivers
      cachedPipeline = await loadWithBackend('wasm');
      cachedBackend = 'wasm';
      cachedModelId = modelId;
      return { pipe: cachedPipeline, backend: 'wasm' };
    }
    throw err;
  }
}

self.addEventListener('message', async (event: MessageEvent<TranscribeRequest>) => {
  const data = event.data;
  if (!data || data.type !== 'transcribe') return;

  const { requestId, modelId, samples } = data;

  const postStatus = (payload: Record<string, unknown>) => {
    self.postMessage({ requestId, ...payload });
  };

  try {
    postStatus({
      type: 'progress',
      phase: 'downloading',
      progress: 5,
      message: `Loading ${modelId.split('/')[1]} model...`,
    });

    const { pipe, backend } = await getOrCreatePipeline(modelId, (info) => {
      const status = typeof info.status === 'string' ? info.status : '';
      const rawProgress = typeof info.progress === 'number' ? info.progress : undefined;
      const file = typeof info.file === 'string' ? info.file : undefined;

      if (status === 'progress' && rawProgress !== undefined) {
        postStatus({
          type: 'progress',
          phase: 'downloading',
          progress: Math.max(1, Math.min(99, Math.round(rawProgress))),
          file,
          backend,
          message: `Caching ${file ? file.split('/').pop() : 'model weights'} (${Math.round(
            rawProgress
          )}%)...`,
        });
      } else if (status === 'initiate') {
        postStatus({
          type: 'progress',
          phase: 'downloading',
          progress: 8,
          file,
          backend,
          message: `Downloading ${file ? file.split('/').pop() : 'Whisper'}...`,
        });
      } else if (status === 'ready') {
        postStatus({
          type: 'progress',
          phase: 'loading',
          progress: 100,
          backend,
          message: `Model ready (${backend.toUpperCase()})`,
        });
      }
    });

    postStatus({
      type: 'progress',
      phase: 'transcribing',
      progress: 100,
      backend,
      message: `Transcribing Sinhala speech locally via ${backend.toUpperCase()}...`,
    });

    // Strictly enforce Sinhala ('si') and verbatim transcription (never 'translate')
    let result: {
      text: string;
      chunks?: Array<{ text: string; timestamp: [number | null, number | null] }>;
    };

    try {
      result = (await pipe(samples, {
        language: 'si',
        task: 'transcribe',
        return_timestamps: 'word',
        chunk_length_s: 30,
        stride_length_s: 5,
      })) as typeof result;
    } catch {
      // Some quantized ONNX checkpoints lack cross-attention alignment heads for 'word'
      // timestamps; fall back cleanly to segment timestamps and synthesize word timing.
      result = (await pipe(samples, {
        language: 'si',
        task: 'transcribe',
        return_timestamps: true,
        chunk_length_s: 30,
        stride_length_s: 5,
      })) as typeof result;
    }

    const totalDuration = samples.length / 16000;
    const words = normalizeWhisperOutputToWords(result, totalDuration);

    self.postMessage({
      type: 'result',
      requestId,
      backend,
      words,
      fullText: result.text ?? '',
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      requestId,
      error: err instanceof Error ? err.message : 'Whisper transcription failed in browser.',
    });
  }
});

function normalizeWhisperOutputToWords(
  output: {
    text: string;
    chunks?: Array<{ text: string; timestamp: [number | null, number | null] }>;
  },
  totalDuration: number
): WordTiming[] {
  const words: WordTiming[] = [];

  if (Array.isArray(output.chunks) && output.chunks.length > 0) {
    for (let i = 0; i < output.chunks.length; i++) {
      const chunk = output.chunks[i];
      const text = (chunk.text ?? '').trim();
      if (!text) continue;

      const rawStart = chunk.timestamp?.[0];
      const rawEnd = chunk.timestamp?.[1];
      const start = typeof rawStart === 'number' && Number.isFinite(rawStart) ? Math.max(0, rawStart) : 0;
      const nextChunkStart = output.chunks[i + 1]?.timestamp?.[0];
      const fallbackEnd =
        typeof nextChunkStart === 'number' && nextChunkStart > start
          ? nextChunkStart
          : Math.min(totalDuration, start + 1.5);
      const end =
        typeof rawEnd === 'number' && Number.isFinite(rawEnd) && rawEnd > start
          ? rawEnd
          : Math.max(start + 0.15, fallbackEnd);

      const tokens = text.split(/\s+/).filter(Boolean);
      if (tokens.length === 1) {
        words.push({ text: tokens[0], start, end });
      } else {
        words.push(...synthesizeWordTimings(text, start, end));
      }
    }
  } else if (output.text && output.text.trim()) {
    words.push(...synthesizeWordTimings(output.text.trim(), 0, Math.max(1, totalDuration)));
  }

  return words;
}
