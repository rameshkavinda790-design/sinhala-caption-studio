import type { CaptionSegment, WordTiming } from '../types/caption';

export interface GroupingOptions {
  maxWordsPerCue?: number;
  maxCharsPerCue?: number;
  maxGapSec?: number;
  maxDurationSec?: number;
}

const SENTENCE_END_RE = /[.?!।|]+$/;

/**
 * Groups word-level timestamps into short, readable CapCut-style Sinhala phrases
 * while preserving Sinhala Unicode combining marks and ZWJ (\u200D) intact.
 */
export function groupWordsToSegments(
  words: WordTiming[],
  options: GroupingOptions = {}
): CaptionSegment[] {
  const maxWords = options.maxWordsPerCue ?? 5;
  const maxChars = options.maxCharsPerCue ?? 38;
  const maxGap = options.maxGapSec ?? 0.65;
  const maxDuration = options.maxDurationSec ?? 3.6;

  const cleaned = words
    .map((w) => ({
      ...w,
      text: w.text.trim(),
      start: Math.max(0, Number.isFinite(w.start) ? w.start : 0),
      end: Math.max(0, Number.isFinite(w.end) ? w.end : 0),
    }))
    .filter((w) => w.text.length > 0)
    .sort((a, b) => a.start - b.start);

  if (cleaned.length === 0) return [];

  // Ensure every word has positive non-zero duration
  for (let i = 0; i < cleaned.length; i++) {
    const w = cleaned[i];
    if (w.end <= w.start) {
      const nextStart = cleaned[i + 1]?.start;
      w.end = nextStart && nextStart > w.start ? Math.min(nextStart, w.start + 0.35) : w.start + 0.35;
    }
  }

  const segments: CaptionSegment[] = [];
  let bucket: WordTiming[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    const text = bucket.map((w) => w.text).join(' ').trim();
    const start = bucket[0].start;
    const end = Math.max(start + 0.25, bucket[bucket.length - 1].end);
    segments.push({
      id: `seg-${segments.length + 1}-${Math.round(start * 1000)}`,
      start,
      end,
      text,
      words: bucket.map((w) => ({ ...w })),
    });
    bucket = [];
  };

  for (let i = 0; i < cleaned.length; i++) {
    const word = cleaned[i];
    if (bucket.length === 0) {
      bucket.push(word);
      continue;
    }

    const prev = bucket[bucket.length - 1];
    const gap = word.start - prev.end;
    const projectedText = [...bucket.map((w) => w.text), word.text].join(' ');
    const projectedDuration = word.end - bucket[0].start;

    const shouldBreak =
      gap > maxGap ||
      bucket.length >= maxWords ||
      projectedText.length > maxChars ||
      projectedDuration > maxDuration ||
      SENTENCE_END_RE.test(prev.text);

    if (shouldBreak) {
      flush();
    }
    bucket.push(word);
  }

  flush();
  return segments;
}

/**
 * Rebuilds word timings when a user edits a caption line inline so Karaoke,
 * Pop-in, and Typewriter animations remain smoothly synchronized.
 */
export function rebuildWordsForEditedText(
  segment: CaptionSegment,
  newText: string
): CaptionSegment {
  const tokens = newText.trim().split(/\s+/).filter(Boolean);
  const safeEnd = Math.max(segment.start + 0.2, segment.end);

  if (tokens.length === 0) {
    return {
      ...segment,
      text: '',
      end: safeEnd,
      words: [],
    };
  }

  // If word count matches previous words, preserve exact word timings and just swap text.
  if (segment.words.length === tokens.length) {
    return {
      ...segment,
      text: tokens.join(' '),
      end: safeEnd,
      words: segment.words.map((w, idx) => ({
        ...w,
        text: tokens[idx],
      })),
    };
  }

  // Otherwise distribute timestamps proportionally by character length.
  const totalWeight = tokens.reduce((sum, t) => sum + Math.max(1, t.length), 0);
  const span = safeEnd - segment.start;
  let cursor = segment.start;

  const words: WordTiming[] = tokens.map((token, idx) => {
    const weight = Math.max(1, token.length) / totalWeight;
    const wordStart = cursor;
    const wordEnd = idx === tokens.length - 1 ? safeEnd : cursor + span * weight;
    cursor = wordEnd;
    return {
      text: token,
      start: wordStart,
      end: Math.max(wordStart + 0.05, wordEnd),
    };
  });

  return {
    ...segment,
    text: tokens.join(' '),
    end: safeEnd,
    words,
  };
}

/**
 * Breaks raw text without word-level timings into evenly spaced WordTiming entries.
 */
export function synthesizeWordTimings(
  text: string,
  start: number,
  end: number
): WordTiming[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const safeEnd = Math.max(start + 0.3, end);
  const totalWeight = tokens.reduce((sum, t) => sum + Math.max(1, t.length), 0);
  const span = safeEnd - start;
  let cursor = start;

  return tokens.map((token, idx) => {
    const weight = Math.max(1, token.length) / totalWeight;
    const wStart = cursor;
    const wEnd = idx === tokens.length - 1 ? safeEnd : cursor + span * weight;
    cursor = wEnd;
    return {
      text: token,
      start: wStart,
      end: Math.max(wStart + 0.05, wEnd),
    };
  });
}

export function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(clamped * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const centis = Math.floor((totalMs % 1000) / 10);

  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export function parseTimecode(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }

  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;

  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

/**
 * Re-groups existing segments dynamically when the user adjusts Words Per Line.
 */
export function regroupSegmentsByWordsPerLine(
  segments: CaptionSegment[],
  maxWordsPerCue: number
): CaptionSegment[] {
  const allWords: WordTiming[] = [];
  for (const seg of segments) {
    if (seg.words.length > 0) {
      allWords.push(...seg.words);
    } else if (seg.text.trim()) {
      allWords.push(...synthesizeWordTimings(seg.text, seg.start, seg.end));
    }
  }
  return groupWordsToSegments(allWords, { maxWordsPerCue });
}

/**
 * Nudges all segment and word timestamps by `deltaSeconds`, clamped safely >= 0.
 */
export function shiftAllSegments(
  segments: CaptionSegment[],
  deltaSeconds: number
): CaptionSegment[] {
  if (Math.abs(deltaSeconds) < 1e-6) return segments;
  return segments.map((seg) => {
    const span = Math.max(0.2, seg.end - seg.start);
    const nextStart = Math.max(0, Number((seg.start + deltaSeconds).toFixed(3)));
    const nextEnd = Math.max(nextStart + span, Number((seg.end + deltaSeconds).toFixed(3)));
    return {
      ...seg,
      start: nextStart,
      end: nextEnd,
      words: seg.words.map((w) => {
        const wSpan = Math.max(0.05, w.end - w.start);
        const wStart = Math.max(nextStart, Number((w.start + deltaSeconds).toFixed(3)));
        const wEnd = Math.max(wStart + wSpan, Number((w.end + deltaSeconds).toFixed(3)));
        return { ...w, start: wStart, end: wEnd };
      }),
    };
  });
}

/**
 * Merges the cue at `id` with its immediately following cue while preserving word timings.
 */
export function mergeSegmentWithNext(
  segments: CaptionSegment[],
  id: string
): CaptionSegment[] {
  const idx = segments.findIndex((s) => s.id === id);
  if (idx === -1 || idx >= segments.length - 1) return segments;

  const first = segments[idx];
  const second = segments[idx + 1];
  const mergedText = `${first.text.trim()} ${second.text.trim()}`.trim();
  const mergedStart = Math.min(first.start, second.start);
  const mergedEnd = Math.max(mergedStart + 0.25, first.end, second.end);

  const firstWords =
    first.words.length > 0
      ? first.words
      : synthesizeWordTimings(first.text, first.start, first.end);
  const secondWords =
    second.words.length > 0
      ? second.words
      : synthesizeWordTimings(second.text, second.start, second.end);

  const merged: CaptionSegment = {
    id: `${first.id}-m-${Date.now()}`,
    start: mergedStart,
    end: mergedEnd,
    text: mergedText,
    words: [...firstWords, ...secondWords],
  };

  const next = [...segments];
  next.splice(idx, 2, merged);
  return next;
}
