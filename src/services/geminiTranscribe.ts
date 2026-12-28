import type { CaptionSegment, WordTiming } from '../types/caption';
import { splitAudioIntoWavChunks, uint8ArrayToBase64 } from '../utils/audioExtractor';
import { groupWordsToSegments, synthesizeWordTimings } from '../utils/captionGrouper';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const STORAGE_KEY = 'sinhala_caption_studio_gemini_key';

export interface KeyTestResult {
  ok: boolean;
  message: string;
}

export function loadSavedGeminiKey(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveGeminiKey(apiKey: string): void {
  try {
    const trimmed = apiKey.trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

export function clearGeminiKey(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export async function readClipboardApiKey(): Promise<{
  ok: boolean;
  key?: string;
  message: string;
}> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
    return {
      ok: false,
      message: 'Clipboard paste not supported here — please paste manually into the box.',
    };
  }

  try {
    const pasted = (await navigator.clipboard.readText()).trim();
    if (!pasted) {
      return {
        ok: false,
        message: 'Clipboard is empty — copy your API key in Google AI Studio first.',
      };
    }
    return { ok: true, key: pasted, message: 'API key pasted & saved!' };
  } catch {
    return {
      ok: false,
      message: 'Clipboard permission blocked — please long-press or Ctrl+V in the key box.',
    };
  }
}

/**
 * Verifies the user's Gemini API key directly against Google's Gemini API.
 */
export async function testGeminiApiKey(apiKey: string): Promise<KeyTestResult> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return { ok: false, message: 'Please paste your Gemini API key first.' };
  }

  try {
    const modelRes = await fetch(
      `${GEMINI_API_BASE}/models/gemini-transcribe-1?key=${encodeURIComponent(trimmed)}`,
      { method: 'GET' }
    );

    if (modelRes.ok) {
      return {
        ok: true,
        message: 'API key verified — gemini-transcribe-1 ready!',
      };
    }

    // Fallback check against /models in case model discovery metadata differs by account tier
    const listRes = await fetch(
      `${GEMINI_API_BASE}/models?pageSize=5&key=${encodeURIComponent(trimmed)}`,
      { method: 'GET' }
    );

    if (listRes.ok) {
      return {
        ok: true,
        message: 'API key verified and active.',
      };
    }

    const errJson = await safeParseJson(listRes);
    const errMsg = extractApiError(errJson) || `HTTP ${listRes.status}`;
    return { ok: false, message: `Invalid or restricted key: ${errMsg}` };
  } catch (err) {
    return {
      ok: false,
      message: `Network error checking key: ${
        err instanceof Error ? err.message : 'Unable to reach Gemini API'
      }`,
    };
  }
}

/**
 * Transcribes 16 kHz mono audio into verbatim Sinhala Unicode with word-level
 * timestamps using Gemini Transcribe 1 (`gemini-transcribe-1`).
 */
export async function transcribeWithGemini(
  apiKey: string,
  samples: Float32Array,
  sampleRate: number,
  onProgress?: (status: string, percent: number) => void,
  signal?: AbortSignal
): Promise<CaptionSegment[]> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error('Please enter and save a valid Gemini API key first.');
  }

  onProgress?.('Preparing compact 16 kHz WAV audio...', 10);
  const chunks = splitAudioIntoWavChunks(samples, sampleRate, 210);
  const allWords: WordTiming[] = [];

  for (let i = 0; i < chunks.length; i++) {
    if (signal?.aborted) {
      throw new DOMException('Transcription cancelled', 'AbortError');
    }

    const chunk = chunks[i];
    const basePct = 15 + Math.round((i / chunks.length) * 75);
    onProgress?.(
      chunks.length > 1
        ? `Transcribing audio part ${i + 1} of ${chunks.length} with Gemini Transcribe 1...`
        : 'Sending audio to Gemini Transcribe 1...',
      basePct
    );

    const base64Wav = uint8ArrayToBase64(chunk.wavBytes);
    const payload = {
      model: 'gemini-transcribe-1',
      input: [
        {
          type: 'audio',
          data: base64Wav,
          mime_type: 'audio/wav',
        },
      ],
      generation_config: {
        transcription_config: {
          language_codes: ['si-LK'],
          mode: {
            type: 'verbatim',
            timestamp_granularities: ['word'],
          },
        },
      },
    };

    const response = await fetch(`${GEMINI_API_BASE}/interactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmed,
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!response.ok) {
      const errBody = await safeParseJson(response);
      const apiMsg = extractApiError(errBody) || `HTTP ${response.status} ${response.statusText}`;
      throw new Error(`Gemini Transcribe 1 error: ${apiMsg}`);
    }

    let interactionData = (await response.json()) as Record<string, unknown>;

    // Handle asynchronous interaction responses if returned in progress
    if (
      (interactionData.status === 'in_progress' || interactionData.status === 'pending') &&
      typeof interactionData.id === 'string'
    ) {
      interactionData = await pollInteraction(
        interactionData.id,
        trimmed,
        signal,
        (pollStep) => {
          onProgress?.(
            `Processing Sinhala audio (${pollStep})...`,
            Math.min(92, basePct + 8)
          );
        }
      );
    }

    const chunkWords = parseGeminiInteractionWords(
      interactionData,
      chunk.startOffsetSec,
      chunk.durationSec
    );
    allWords.push(...chunkWords);
  }

  onProgress?.('Building Sinhala subtitle segments...', 95);
  const segments = groupWordsToSegments(allWords);
  if (segments.length === 0) {
    throw new Error('No Sinhala speech was detected in this audio file.');
  }

  onProgress?.('Transcription complete!', 100);
  return segments;
}

async function pollInteraction(
  interactionId: string,
  apiKey: string,
  signal: AbortSignal | undefined,
  onPoll: (attempt: number) => void
): Promise<Record<string, unknown>> {
  for (let attempt = 1; attempt <= 90; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Transcription cancelled', 'AbortError');
    }
    onPoll(attempt);
    await new Promise((resolve) => setTimeout(resolve, 2000));

    const res = await fetch(
      `${GEMINI_API_BASE}/interactions/${encodeURIComponent(interactionId)}`,
      {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
        signal,
      }
    );

    if (!res.ok) {
      const errBody = await safeParseJson(res);
      throw new Error(extractApiError(errBody) || `Polling failed (${res.status})`);
    }

    const data = (await res.json()) as Record<string, unknown>;
    if (data.status === 'failed' || data.status === 'cancelled') {
      throw new Error(extractApiError(data) || `Transcription ${String(data.status)}`);
    }
    if (data.status !== 'in_progress' && data.status !== 'pending') {
      return data;
    }
  }

  throw new Error('Timed out waiting for Gemini Transcribe 1 response.');
}

/**
 * Extracts word-level timestamps across all Gemini Interactions API payload shapes
 * (`outputs` annotations, `steps` annotations, or plain `output_text` fallback).
 */
export function parseGeminiInteractionWords(
  payload: Record<string, unknown>,
  offsetSec: number,
  chunkDurationSec: number
): WordTiming[] {
  const words: WordTiming[] = [];

  const collectFromAnnotations = (annotations: unknown) => {
    if (!Array.isArray(annotations)) return;
    for (const rawAnn of annotations) {
      if (!rawAnn || typeof rawAnn !== 'object') continue;
      const ann = rawAnn as Record<string, unknown>;

      // Shape 1: { type: "word_info", text, start_offset, end_offset }
      if (ann.type === 'word_info' && typeof ann.text === 'string') {
        const start = parseOffsetSeconds(ann.start_offset);
        const end = parseOffsetSeconds(ann.end_offset);
        if (start !== null) {
          words.push({
            text: ann.text,
            start: offsetSec + start,
            end: offsetSec + (end !== null && end > start ? end : start + 0.3),
            speaker: typeof ann.speaker === 'string' ? ann.speaker : undefined,
          });
        }
      }

      // Shape 2: { word_info: [ { text, start_offset, end_offset }, ... ] }
      if (Array.isArray(ann.word_info)) {
        for (const item of ann.word_info) {
          if (!item || typeof item !== 'object') continue;
          const w = item as Record<string, unknown>;
          if (typeof w.text === 'string') {
            const start = parseOffsetSeconds(w.start_offset);
            const end = parseOffsetSeconds(w.end_offset);
            if (start !== null) {
              words.push({
                text: w.text,
                start: offsetSec + start,
                end: offsetSec + (end !== null && end > start ? end : start + 0.3),
                speaker: typeof w.speaker === 'string' ? w.speaker : undefined,
              });
            }
          }
        }
      }
    }
  };

  const inspectContentArray = (items: unknown) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const block = item as Record<string, unknown>;
      collectFromAnnotations(block.annotations);
      if (Array.isArray(block.content)) {
        inspectContentArray(block.content);
      }
    }
  };

  inspectContentArray(payload.outputs);
  inspectContentArray(payload.steps);

  if (words.length > 0) {
    return words;
  }

  // Fallback: recover plain transcript text if word annotations were absent
  const plainText = extractPlainTranscriptText(payload);
  if (plainText) {
    return synthesizeWordTimings(plainText, offsetSec, offsetSec + Math.max(1, chunkDurationSec));
  }

  return [];
}

function extractPlainTranscriptText(payload: Record<string, unknown>): string {
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  const collected: string[] = [];
  const walk = (arr: unknown) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.text === 'string' && obj.text.trim()) {
        collected.push(obj.text.trim());
      } else if (typeof obj.content === 'string' && obj.content.trim()) {
        collected.push(obj.content.trim());
      } else if (Array.isArray(obj.content)) {
        walk(obj.content);
      }
    }
  };

  walk(payload.outputs);
  walk(payload.steps);
  return collected.join(' ').trim();
}

export function parseOffsetSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, value);
  }
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(/s$/i, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : null;
  }
  return null;
}

async function safeParseJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function extractApiError(payload: Record<string, unknown> | null): string | null {
  if (!payload) return null;
  const err = payload.error;
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object') {
    const eObj = err as Record<string, unknown>;
    if (typeof eObj.message === 'string') return eObj.message;
  }
  if (typeof payload.message === 'string') return payload.message;
  return null;
}
