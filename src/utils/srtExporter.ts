import type { CaptionSegment, CaptionStyle } from '../types/caption';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function splitTimeParts(seconds: number): {
  hours: number;
  minutes: number;
  secs: number;
  ms: number;
} {
  const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(clamped * 1000);
  return {
    hours: Math.floor(totalMs / 3600000),
    minutes: Math.floor((totalMs % 3600000) / 60000),
    secs: Math.floor((totalMs % 60000) / 1000),
    ms: totalMs % 1000,
  };
}

function getSortedNonEmpty(segments: CaptionSegment[]): CaptionSegment[] {
  return [...segments]
    .filter((seg) => seg.text.trim().length > 0)
    .sort((a, b) => a.start - b.start);
}

function triggerTextDownload(
  content: string,
  baseFilename: string,
  ext: 'srt' | 'vtt' | 'ass',
  mimeType: string
): void {
  // Prepend UTF-8 BOM (\uFEFF) so Windows video editors auto-detect Sinhala Unicode
  const blob = new Blob(['\uFEFF', content], { type: mimeType });
  const url = URL.createObjectURL(blob);

  const safeName = baseFilename.replace(/\.[^/.]+$/, '') || 'sinhala-captions';
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Formats seconds as valid SubRip timestamp: HH:MM:SS,mmm
 */
export function formatSrtTimestamp(seconds: number): string {
  const { hours, minutes, secs, ms } = splitTimeParts(seconds);
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(secs)},${String(ms).padStart(3, '0')}`;
}

/**
 * Converts CaptionSegment[] into a valid UTF-8 .SRT subtitle document.
 */
export function generateSrtContent(segments: CaptionSegment[]): string {
  const sorted = getSortedNonEmpty(segments);
  return sorted
    .map((seg, index) => {
      const start = formatSrtTimestamp(seg.start);
      const end = formatSrtTimestamp(Math.max(seg.start + 0.1, seg.end));
      return `${index + 1}\n${start} --> ${end}\n${seg.text.trim()}`;
    })
    .join('\n\n')
    .concat(sorted.length > 0 ? '\n' : '');
}

export function downloadSrtFile(segments: CaptionSegment[], baseFilename: string): void {
  triggerTextDownload(
    generateSrtContent(segments),
    baseFilename,
    'srt',
    'application/x-subrip;charset=utf-8'
  );
}

/**
 * Formats seconds as valid WebVTT timestamp: HH:MM:SS.mmm
 */
export function formatVttTimestamp(seconds: number): string {
  const { hours, minutes, secs, ms } = splitTimeParts(seconds);
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(secs)}.${String(ms).padStart(3, '0')}`;
}

/**
 * Converts CaptionSegment[] into a valid UTF-8 WebVTT (.vtt) file for YouTube and web players.
 */
export function generateVttContent(segments: CaptionSegment[]): string {
  const sorted = getSortedNonEmpty(segments);
  if (sorted.length === 0) return 'WEBVTT\n\n';
  const cues = sorted
    .map((seg, index) => {
      const start = formatVttTimestamp(seg.start);
      const end = formatVttTimestamp(Math.max(seg.start + 0.1, seg.end));
      return `${index + 1}\n${start} --> ${end}\n${seg.text.trim()}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${cues}\n`;
}

export function downloadVttFile(segments: CaptionSegment[], baseFilename: string): void {
  triggerTextDownload(
    generateVttContent(segments),
    baseFilename,
    'vtt',
    'text/vtt;charset=utf-8'
  );
}

/**
 * Converts CSS #RRGGBB hex to ASS &HAABBGGRR format (alpha 00 = opaque).
 */
export function hexToAssColor(hex: string, alphaHex = '00'): string {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `&H${alphaHex}FFFFFF`;
  }
  const r = clean.slice(0, 2).toUpperCase();
  const g = clean.slice(2, 4).toUpperCase();
  const b = clean.slice(4, 6).toUpperCase();
  return `&H${alphaHex.toUpperCase()}${b}${g}${r}`;
}

/**
 * Formats seconds as valid ASS timestamp: H:MM:SS.cc (centiseconds)
 */
export function formatAssTimestamp(seconds: number): string {
  const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalCs = Math.round(clamped * 100);
  const hours = Math.floor(totalCs / 360000);
  const minutes = Math.floor((totalCs % 360000) / 6000);
  const secs = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `${hours}:${pad2(minutes)}:${pad2(secs)}.${pad2(cs)}`;
}

/**
 * Generates an Advanced SubStation Alpha (.ass) subtitle file preserving font,
 * weight, colors, outline, shadow, background box, X/Y position, and karaoke timings.
 */
export function generateAssContent(
  segments: CaptionSegment[],
  style: CaptionStyle,
  playRes: { width: number; height: number } = { width: 1280, height: 720 }
): string {
  const sorted = getSortedNonEmpty(segments);
  const resW = Math.max(320, Math.round(playRes.width));
  const resH = Math.max(240, Math.round(playRes.height));
  const scaleFactor = Math.min(resW, resH) / 720;
  const scaledFontSize = Math.max(5, Math.round(style.fontSize * scaleFactor));
  const boldFlag = style.fontWeight >= 700 ? -1 : 0;

  const isKaraoke = style.preset === 'karaoke';
  const primaryColour = isKaraoke
    ? hexToAssColor(style.highlightColor)
    : hexToAssColor(style.textColor);
  const secondaryColour = hexToAssColor(style.textColor);
  const outlineColour =
    style.preset === 'neon' && style.neonGlowBlur > 0
      ? hexToAssColor(style.neonGlowColor)
      : '&H00000000';
  const backColour = style.showBackground ? '&H4809090B' : '&H80000000';
  const borderStyle = style.showBackground ? 3 : 1;
  const outlineWidth =
    style.textOutlineWidth > 0 ? Number((style.textOutlineWidth * scaleFactor).toFixed(1)) : 0;
  const shadowDepth =
    style.textShadowBlur > 0
      ? Number(Math.max(1, (style.textShadowBlur / 4) * scaleFactor).toFixed(1))
      : 0;

  const posX = Math.round((style.horizontalPosition / 100) * resW);
  const posY = Math.round((style.verticalPosition / 100) * resH);

  const header = `[Script Info]
Title: Sinhala Caption Studio Export
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
PlayResX: ${resW}
PlayResY: ${resH}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: SinhalaDefault,${style.fontFamily},${scaledFontSize},${primaryColour},${secondaryColour},${outlineColour},${backColour},${boldFlag},0,0,0,100,100,0,0,${borderStyle},${outlineWidth},${shadowDepth},5,24,24,24,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

  const events = sorted.map((seg) => {
    const start = formatAssTimestamp(seg.start);
    const end = formatAssTimestamp(Math.max(seg.start + 0.1, seg.end));
    const posTag = `{\\an5\\pos(${posX},${posY})}`;

    let bodyText = seg.text.trim().replace(/\r?\n/g, '\\N');
    if (isKaraoke && seg.words.length > 0) {
      bodyText = seg.words
        .map((w) => {
          const cs = Math.max(1, Math.round((w.end - w.start) * 100));
          return `{\\k${cs}}${w.text}`;
        })
        .join(' ');
    }

    return `Dialogue: 0,${start},${end},SinhalaDefault,,0,0,0,,${posTag}${bodyText}`;
  });

  return `${header}\n${events.join('\n')}${events.length > 0 ? '\n' : ''}`;
}

export function downloadAssFile(
  segments: CaptionSegment[],
  baseFilename: string,
  style: CaptionStyle,
  playRes?: { width: number; height: number }
): void {
  triggerTextDownload(
    generateAssContent(segments, style, playRes),
    baseFilename,
    'ass',
    'text/x-ssa;charset=utf-8'
  );
}
