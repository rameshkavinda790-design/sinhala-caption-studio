import type { AnimationPreset, WordTiming } from '../types/caption';

export interface LyricMotionFrame {
  opacity: number;
  blurPx: number;
  offsetYPx: number;
  scale: number;
  softGlowRadius: number;
}

const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter('si', { granularity: 'grapheme' })
    : null;

/**
 * Splits Sinhala Unicode strings into true grapheme clusters (keeping vowel signs
 * and ZWJ conjuncts like ශ්‍රී intact so character reveal never breaks glyphs).
 */
export function splitGraphemes(text: string): string[] {
  if (!text) return [];
  const raw = graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(text), (seg) => seg.segment)
    : Array.from(text);

  // Merge Sinhala ZWJ conjuncts (rakaransaya/yansaya such as ශ්‍රී) into a single glyph cluster
  const merged: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    let cluster = raw[i];
    while (cluster.endsWith('\u200D') && i + 1 < raw.length) {
      i += 1;
      cluster += raw[i];
    }
    merged.push(cluster);
  }
  return merged;
}

/**
 * Computes deterministic frame animation values (shared 1:1 between Live Preview
 * and <canvas> video export) for TikTok / Reels lyrics presets.
 */
export function computeLyricMotion(
  preset: AnimationPreset,
  segStart: number,
  segEnd: number,
  currentTime: number,
  fontSizePx: number
): LyricMotionFrame {
  const duration = Math.max(0.25, segEnd - segStart);
  const elapsed = Math.max(0, currentTime - segStart);
  const remaining = Math.max(0, segEnd - currentTime);

  const fadeOutDur = Math.min(0.32, duration * 0.28);
  const fadeOutAlpha =
    remaining < fadeOutDur ? Math.max(0, remaining / Math.max(0.05, fadeOutDur)) : 1;

  if (preset === 'soft-glow') {
    const fadeInDur = Math.min(0.45, duration * 0.4);
    const p = Math.min(1, elapsed / Math.max(0.05, fadeInDur));
    const easedIn = 1 - Math.pow(1 - p, 2);
    return {
      opacity: Number((easedIn * fadeOutAlpha).toFixed(3)),
      blurPx: 0,
      offsetYPx: 0,
      scale: 1,
      softGlowRadius: Number(Math.max(4, fontSizePx * 0.44).toFixed(2)),
    };
  }

  if (preset === 'blur-focus') {
    const focusDur = Math.min(0.48, duration * 0.45);
    const p = Math.min(1, elapsed / Math.max(0.05, focusDur));
    const eased = 1 - Math.pow(1 - p, 3);
    return {
      opacity: Number(((0.18 + eased * 0.82) * fadeOutAlpha).toFixed(3)),
      blurPx: Number(((1 - eased) * Math.max(3, fontSizePx * 0.28)).toFixed(2)),
      offsetYPx: 0,
      scale: Number((1.06 - eased * 0.06).toFixed(4)),
      softGlowRadius: 0,
    };
  }

  if (preset === 'float-up') {
    const floatDur = Math.min(0.65, duration * 0.55);
    const p = Math.min(1, elapsed / Math.max(0.05, floatDur));
    const eased = 1 - Math.pow(1 - p, 3);
    return {
      opacity: Number((eased * fadeOutAlpha).toFixed(3)),
      blurPx: 0,
      offsetYPx: Number(((1 - eased) * (fontSizePx * 0.72)).toFixed(2)),
      scale: 1,
      softGlowRadius: 0,
    };
  }

  return {
    opacity: 1,
    blurPx: 0,
    offsetYPx: 0,
    scale: 1,
    softGlowRadius: 0,
  };
}

/**
 * Reveals Sinhala graphemes smoothly inside a word during Typewriter Reveal.
 */
export function getTypewriterWordReveal(
  word: WordTiming,
  currentTime: number
): { text: string; visible: boolean; lastCharAlpha: number } {
  if (currentTime < word.start) {
    return { text: '', visible: false, lastCharAlpha: 0 };
  }
  const graphemes = splitGraphemes(word.text);
  if (graphemes.length === 0) {
    return { text: '', visible: false, lastCharAlpha: 0 };
  }
  if (currentTime >= word.end) {
    return { text: word.text, visible: true, lastCharAlpha: 1 };
  }

  const span = Math.max(0.08, word.end - word.start);
  const progress = Math.max(0, Math.min(1, (currentTime - word.start) / span));
  const exactPos = progress * graphemes.length;
  const count = Math.max(1, Math.min(graphemes.length, Math.ceil(exactPos)));
  const frac = exactPos - Math.floor(exactPos);
  const lastCharAlpha = count >= graphemes.length && progress > 0.92 ? 1 : Math.max(0.35, frac || 1);

  return {
    text: graphemes.slice(0, count).join(''),
    visible: true,
    lastCharAlpha: Number(lastCharAlpha.toFixed(2)),
  };
}
