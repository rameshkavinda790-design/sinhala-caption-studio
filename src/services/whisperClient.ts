import type {
  CaptionSegment,
  WhisperModelId,
  WhisperProgressState,
  WordTiming,
} from '../types/caption';
import { groupWordsToSegments } from '../utils/captionGrouper';

let workerInstance: Worker | null = null;

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('../workers/whisper.worker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return workerInstance;
}

export function terminateWhisperWorker(): void {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
}

export function transcribeWithWhisper(
  modelId: WhisperModelId,
  samples: Float32Array,
  onProgress: (state: WhisperProgressState) => void,
  signal?: AbortSignal
): Promise<{ segments: CaptionSegment[]; backend: 'webgpu' | 'wasm' }> {
  return new Promise((resolve, reject) => {
    const worker = getWorker();
    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const cleanup = () => {
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('error', handleError);
      signal?.removeEventListener('abort', handleAbort);
    };

    const handleAbort = () => {
      cleanup();
      terminateWhisperWorker();
      reject(new DOMException('Offline Whisper transcription cancelled.', 'AbortError'));
    };

    const handleError = (ev: ErrorEvent) => {
      cleanup();
      reject(new Error(ev.message || 'Whisper Web Worker crashed.'));
    };

    const handleMessage = (ev: MessageEvent<Record<string, unknown>>) => {
      const msg = ev.data;
      if (!msg || msg.requestId !== requestId) return;

      if (msg.type === 'progress') {
        onProgress({
          phase: (msg.phase as WhisperProgressState['phase']) ?? 'loading',
          progress: typeof msg.progress === 'number' ? msg.progress : 0,
          file: typeof msg.file === 'string' ? msg.file : undefined,
          backend: msg.backend === 'webgpu' || msg.backend === 'wasm' ? msg.backend : undefined,
          message: typeof msg.message === 'string' ? msg.message : 'Working...',
        });
        return;
      }

      if (msg.type === 'result') {
        cleanup();
        const words = Array.isArray(msg.words) ? (msg.words as WordTiming[]) : [];
        const segments = groupWordsToSegments(words);
        if (segments.length === 0) {
          reject(new Error('No Sinhala speech detected by Whisper.'));
          return;
        }
        const backend = msg.backend === 'webgpu' ? 'webgpu' : 'wasm';
        onProgress({
          phase: 'ready',
          progress: 100,
          backend,
          message: `Completed via ${backend.toUpperCase()}`,
        });
        resolve({ segments, backend });
        return;
      }

      if (msg.type === 'error') {
        cleanup();
        reject(new Error(typeof msg.error === 'string' ? msg.error : 'Whisper failed.'));
      }
    };

    if (signal?.aborted) {
      reject(new DOMException('Cancelled', 'AbortError'));
      return;
    }

    signal?.addEventListener('abort', handleAbort, { once: true });
    worker.addEventListener('message', handleMessage);
    worker.addEventListener('error', handleError);

    // Clone Float32Array buffer before transferring ownership so caller buffer isn't detached unexpectedly
    const copy = new Float32Array(samples);
    worker.postMessage(
      {
        type: 'transcribe',
        requestId,
        modelId,
        samples: copy,
      },
      [copy.buffer]
    );
  });
}
