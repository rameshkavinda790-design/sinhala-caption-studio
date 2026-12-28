import { describe, expect, it } from 'vitest';
import {
  parseGeminiInteractionWords,
  parseOffsetSeconds,
} from '../../services/geminiTranscribe';
import { encodeWav16BitMono, splitAudioIntoWavChunks } from '../audioExtractor';
import {
  computeLyricMotion,
  getTypewriterWordReveal,
  splitGraphemes,
} from '../captionAnimations';
import {
  formatTimecode,
  groupWordsToSegments,
  mergeSegmentWithNext,
  parseTimecode,
  rebuildWordsForEditedText,
  regroupSegmentsByWordsPerLine,
  shiftAllSegments,
} from '../captionGrouper';
import {
  computeCanvasFontSizePx,
  computeCaptionCenter,
  computeDynamicVideoBitrate,
  computeExportDimensions,
} from '../canvasRenderer';
import { convertSinglishToSinhala } from '../singlishConverter';
import {
  formatAssTimestamp,
  formatSrtTimestamp,
  formatVttTimestamp,
  generateAssContent,
  generateSrtContent,
  generateVttContent,
  hexToAssColor,
} from '../srtExporter';
import {
  DEFAULT_CAPTION_STYLE,
  sanitizeCaptionStyle,
  sanitizeCustomStyles,
} from '../styleStorage';
import { ACCENT_THEMES, getAccentThemePreset } from '../themeStorage';

describe('captionGrouper (Sinhala Unicode & timings)', () => {
  it('groups word timings into short CapCut-ready phrases while preserving Sinhala ZWJ', () => {
    const words = [
      { text: 'ශ්‍රී', start: 0.1, end: 0.45 },
      { text: 'ලංකාවේ', start: 0.48, end: 0.95 },
      { text: 'සුන්දර', start: 0.98, end: 1.4 },
      { text: 'තැන්', start: 1.45, end: 1.8 },
      { text: 'බලන්න.', start: 1.82, end: 2.3 },
      { text: 'අද', start: 3.1, end: 3.4 },
      { text: 'අපි', start: 3.45, end: 3.7 },
      { text: 'යමු', start: 3.75, end: 4.1 },
    ];

    const segments = groupWordsToSegments(words);
    expect(segments.length).toBe(2);
    expect(segments[0].text).toBe('ශ්‍රී ලංකාවේ සුන්දර තැන් බලන්න.');
    expect(segments[0].text).toContain('\u200D'); // Sinhala ZWJ preserved
    expect(segments[1].text).toBe('අද අපි යමු');
  });

  it('rebuilds word timings cleanly when a line is edited inline', () => {
    const original = groupWordsToSegments([
      { text: 'හෙලෝ', start: 1.0, end: 1.5 },
      { text: 'යාලුවනේ', start: 1.5, end: 2.2 },
    ])[0];

    const edited = rebuildWordsForEditedText(original, 'ආයුබෝවන් මගේ යාලුවනේ');
    expect(edited.words).toHaveLength(3);
    expect(edited.words[0].start).toBeCloseTo(1.0, 2);
    expect(edited.words[2].end).toBeCloseTo(2.2, 2);
  });

  it('formats and parses timecodes cleanly', () => {
    expect(formatTimecode(65.25)).toBe('01:05.25');
    expect(parseTimecode('01:05.25')).toBeCloseTo(65.25, 2);
    expect(parseTimecode('12.5')).toBeCloseTo(12.5, 2);
  });
});

describe('srtExporter', () => {
  it('formats SRT timestamps including millisecond rollover', () => {
    expect(formatSrtTimestamp(0)).toBe('00:00:00,000');
    expect(formatSrtTimestamp(3661.456)).toBe('01:01:01,456');
    expect(formatSrtTimestamp(1.9999)).toBe('00:00:02,000');
  });

  it('generates valid SRT content for Sinhala subtitles', () => {
    const segments = groupWordsToSegments([
      { text: 'සුභ', start: 0.2, end: 0.6 },
      { text: 'උදෑසනක්!', start: 0.65, end: 1.4 },
    ]);

    const srt = generateSrtContent(segments);
    expect(srt).toContain('1\n00:00:00,200 --> 00:00:01,400\nසුභ උදෑසනක්!');
  });
});

describe('audioExtractor (16kHz mono WAV)', () => {
  it('encodes valid RIFF/WAVE header and PCM byte length', () => {
    const samples = new Float32Array(1600); // 0.1s at 16kHz
    samples[0] = 0.5;
    samples[1] = -0.5;

    const wav = encodeWav16BitMono(samples, 16000);
    expect(wav.length).toBe(44 + 1600 * 2);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE');
  });

  it('splits long recordings into bounded chunks with accurate start offsets', () => {
    const samples = new Float32Array(16000 * 10); // 10 seconds
    const chunks = splitAudioIntoWavChunks(samples, 16000, 4);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].startOffsetSec).toBe(0);
    const totalDur = chunks.reduce((sum, c) => sum + c.durationSec, 0);
    expect(totalDur).toBeCloseTo(10, 1);
  });
});

describe('geminiTranscribe response parser', () => {
  it('parses word_info annotations from steps and outputs shapes', () => {
    expect(parseOffsetSeconds('1.250s')).toBe(1.25);

    const payload = {
      outputs: [
        {
          role: 'model',
          annotations: [
            { type: 'word_info', text: 'මම', start_offset: '0.200s', end_offset: '0.500s' },
            { type: 'word_info', text: 'ගෙදර', start_offset: '0.550s', end_offset: '0.950s' },
          ],
        },
      ],
    };

    const words = parseGeminiInteractionWords(payload, 10, 5);
    expect(words).toEqual([
      { text: 'මම', start: 10.2, end: 10.5, speaker: undefined },
      { text: 'ගෙදර', start: 10.55, end: 10.95, speaker: undefined },
    ]);
  });
});

describe('canvasRenderer layout math', () => {
  it('respects minimum 5px font size without clamping up to 18px', () => {
    expect(computeCanvasFontSizePx(5, 1280, 720)).toBe(5);
    expect(computeCanvasFontSizePx(5, 720, 1280)).toBe(5);
    expect(computeCanvasFontSizePx(36, 1280, 720)).toBe(36);
  });

  it('maps X/Y percentage coordinates identically to canvas pixels', () => {
    expect(
      computeCaptionCenter({ horizontalPosition: 20, verticalPosition: 85 }, 1000, 500)
    ).toEqual({ x: 200, y: 425 });
  });

  it('preserves native 1080p/2K/4K resolution in original mode and caps cleanly in 1080p mode', () => {
    expect(computeExportDimensions(2160, 3840, 'original')).toEqual({ width: 2160, height: 3840 });
    expect(computeExportDimensions(2160, 3840, '1080p')).toEqual({ width: 1080, height: 1920 });
    expect(computeExportDimensions(3840, 2160, '1080p')).toEqual({ width: 1920, height: 1080 });
    expect(computeExportDimensions(720, 1280, '1080p')).toEqual({ width: 720, height: 1280 });
  });

  it('scales MediaRecorder bitrate dynamically for 1080p, 2K, and 4K', () => {
    expect(computeDynamicVideoBitrate(1080, 1920)).toBe(15_000_000);
    expect(computeDynamicVideoBitrate(1920, 1080)).toBe(15_000_000);
    expect(computeDynamicVideoBitrate(1440, 2560)).toBe(25_000_000);
    expect(computeDynamicVideoBitrate(2160, 3840)).toBe(40_000_000);
    expect(computeDynamicVideoBitrate(3840, 2160)).toBe(40_000_000);
    expect(computeDynamicVideoBitrate(720, 1280)).toBe(8_000_000);
  });
});

describe('styleStorage auto-save sanitization', () => {
  it('sanitizes and restores fontWeight, textShadowBlur, and textOutlineWidth safely', () => {
    const valid = sanitizeCaptionStyle({
      fontWeight: 800,
      textShadowBlur: 0,
      textOutlineWidth: 2.5,
      neonGlowBlur: 24,
      neonGlowColor: '#FF2E93',
      fontSize: 12,
    });
    expect(valid.fontWeight).toBe(800);
    expect(valid.textShadowBlur).toBe(0);
    expect(valid.textOutlineWidth).toBe(2.5);
    expect(valid.neonGlowBlur).toBe(24);
    expect(valid.neonGlowColor).toBe('#FF2E93');
    expect(valid.fontSize).toBe(12);

    const invalid = sanitizeCaptionStyle({
      fontFamily: 'Unknown Font',
      fontWeight: 999,
      textShadowBlur: 50,
      textOutlineWidth: -3,
      neonGlowBlur: 90,
      neonGlowColor: 'not-a-hex',
      fontSize: 2,
    });
    expect(invalid.fontFamily).toBe(DEFAULT_CAPTION_STYLE.fontFamily);
    expect(invalid.fontWeight).toBe(DEFAULT_CAPTION_STYLE.fontWeight);
    expect(invalid.textShadowBlur).toBe(20);
    expect(invalid.textOutlineWidth).toBe(0);
    expect(invalid.neonGlowBlur).toBe(40);
    expect(invalid.neonGlowColor).toBe(DEFAULT_CAPTION_STYLE.neonGlowColor);
    expect(invalid.fontSize).toBe(5);

    for (const font of ['Yaldevi', 'Noto Serif Sinhala', 'Stick No Bills', 'Maname'] as const) {
      expect(sanitizeCaptionStyle({ fontFamily: font }).fontFamily).toBe(font);
    }
    for (const preset of ['soft-glow', 'blur-focus', 'float-up', 'typewriter'] as const) {
      expect(sanitizeCaptionStyle({ preset }).preset).toBe(preset);
    }
    expect(sanitizeCaptionStyle({ fontFamily: 'CustomSinhala_m1abc' }).fontFamily).toBe(
      'CustomSinhala_m1abc'
    );
  });

  it('sanitizes custom saved presets (My Styles) and wordsPerLine bounds', () => {
    expect(sanitizeCaptionStyle({ wordsPerLine: 2 }).wordsPerLine).toBe(2);
    expect(sanitizeCaptionStyle({ wordsPerLine: 20 }).wordsPerLine).toBe(8);

    const saved = sanitizeCustomStyles([
      {
        id: 's1',
        name: 'Reels Yellow',
        style: { ...DEFAULT_CAPTION_STYLE, wordsPerLine: 3, fontSize: 42 },
        createdAt: 1000,
      },
      { id: 123, name: '' },
    ]);
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('Reels Yellow');
    expect(saved[0].style.wordsPerLine).toBe(3);
  });
});

describe('singlishConverter', () => {
  it('converts common Singlish words and phonetic syllables while preserving emojis', () => {
    expect(convertSinglishToSinhala('ayubowan kohomada? 🔥')).toBe('ආයුබෝවන් කොහොමද? 🔥');
    expect(convertSinglishToSinhala('mama gedara')).toBe('මම ගෙදර');
    expect(convertSinglishToSinhala('sinhala')).toBe('සිංහල');
  });
});

describe('timing nudge, merge, and regrouping', () => {
  it('nudges timestamps safely and merges consecutive segments', () => {
    const segs = groupWordsToSegments([
      { text: 'එක', start: 0.2, end: 0.6 },
      { text: 'දෙක', start: 1.5, end: 2.0 },
    ]);
    expect(segs).toHaveLength(2);

    const shiftedUp = shiftAllSegments(segs, 0.5);
    expect(shiftedUp[0].start).toBeCloseTo(0.7, 2);

    const shiftedClamped = shiftAllSegments(segs, -1.0);
    expect(shiftedClamped[0].start).toBe(0);

    const merged = mergeSegmentWithNext(segs, segs[0].id);
    expect(merged).toHaveLength(1);
    expect(merged[0].text).toBe('එක දෙක');

    const splitByOne = regroupSegmentsByWordsPerLine(merged, 1);
    expect(splitByOne).toHaveLength(2);
  });
});

describe('VTT & ASS exporters', () => {
  it('formats WebVTT and styled ASS subtitles accurately', () => {
    expect(formatVttTimestamp(12.345)).toBe('00:00:12.345');
    expect(formatAssTimestamp(65.5)).toBe('0:01:05.50');
    expect(hexToAssColor('#FACC15')).toBe('&H0015CCFA');

    const segs = groupWordsToSegments([
      { text: 'හෙලෝ', start: 0.5, end: 1.1 },
      { text: 'සිංහල', start: 1.1, end: 1.8 },
    ]);

    const vtt = generateVttContent(segs);
    expect(vtt.startsWith('WEBVTT\n\n')).toBe(true);
    expect(vtt).toContain('00:00:00.500 --> 00:00:01.800');

    const ass = generateAssContent(
      segs,
      {
        ...DEFAULT_CAPTION_STYLE,
        textColor: '#38BDF8',
        highlightColor: '#F472B6',
        horizontalPosition: 25,
        verticalPosition: 80,
      },
      { width: 1080, height: 1920 }
    );
    expect(ass).toContain('PlayResX: 1080');
    expect(ass).toContain('PlayResY: 1920');
    expect(ass).toContain('SinhalaDefault,Noto Sans Sinhala');
    expect(ass).toContain('&H00B672F4,&H00F8BD38');
    expect(ass).toContain('{\\an5\\pos(270,1536)}');
    expect(ass).toContain('{\\k60}හෙලෝ {\\k70}සිංහල');
  });
});

describe('themeStorage accent presets', () => {
  it('provides all 5 dark-mode accent themes and falls back safely to amber', () => {
    expect(ACCENT_THEMES.map((t) => t.id)).toEqual([
      'amber',
      'cyan',
      'emerald',
      'purple',
      'rose',
    ]);
    expect(getAccentThemePreset('purple').primary).toBe('#A855F7');
    expect(getAccentThemePreset('rose').primary).toBe('#F43F5E');
    expect(getAccentThemePreset('unknown-theme').id).toBe('amber');
  });
});

describe('captionAnimations (lyrics presets & Sinhala grapheme typewriter)', () => {
  it('splits Sinhala conjuncts and vowel signs into intact graphemes', () => {
    const graphemes = splitGraphemes('ශ්‍රී');
    expect(graphemes).toEqual(['ශ්\u200Dරී']);
    const word = splitGraphemes('කොහොමද');
    expect(word).toEqual(['කො', 'හො', 'ම', 'ද']);
  });

  it('computes Soft Glow Fade, Blur to Focus, Slow Float Up, and Typewriter Reveal frames', () => {
    const soft = computeLyricMotion('soft-glow', 1.0, 4.0, 1.0, 36);
    expect(soft.opacity).toBe(0);
    expect(soft.softGlowRadius).toBeGreaterThan(4);
    expect(computeLyricMotion('soft-glow', 1.0, 4.0, 2.0, 36).opacity).toBe(1);

    const blurStart = computeLyricMotion('blur-focus', 1.0, 4.0, 1.0, 36);
    const blurDone = computeLyricMotion('blur-focus', 1.0, 4.0, 2.0, 36);
    expect(blurStart.blurPx).toBeGreaterThan(5);
    expect(blurDone.blurPx).toBe(0);

    const floatStart = computeLyricMotion('float-up', 1.0, 4.0, 1.0, 36);
    const floatDone = computeLyricMotion('float-up', 1.0, 4.0, 2.0, 36);
    expect(floatStart.offsetYPx).toBeGreaterThan(15);
    expect(floatDone.offsetYPx).toBe(0);

    const twMid = getTypewriterWordReveal({ text: 'කොහොමද', start: 0, end: 2 }, 1.0);
    expect(twMid.visible).toBe(true);
    expect(twMid.text).toBe('කොහො');
    expect(getTypewriterWordReveal({ text: 'කොහොමද', start: 0, end: 2 }, 2.0).text).toBe(
      'කොහොමද'
    );
  });
});
