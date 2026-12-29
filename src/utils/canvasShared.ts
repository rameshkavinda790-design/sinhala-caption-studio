import type {
  CaptionSegment,
  CaptionStyle,
  ExportQuality,
  WordTiming,
} from '../types/caption';
import { computeLyricMotion, getTypewriterWordReveal } from './captionAnimations';
import { unicodeToFM } from './unicodeToFM';

export const MOBILE_SAFE_BITRATE_BPS = 2_500_000;

export interface CachedCueLayout {
  signature: string;
  lines: Array<Array<{ word: WordTiming; width: number }>>;
  totalBlockH: number;
  widestLineW: number;
}

export interface CanvasRenderCache {
  fontString: string;
  scaleFactor: number;
  fontSizePx: number;
  lineHeight: number;
  maxTextWidth: number;
  centerX: number;
  centerY: number;
  shadowBlurPx: number;
  shadowOffsetYPx: number;
  outlinePx: number;
  neonGlowBlurPx: number;
  spaceW: number;
  wordWidthCache: Map<string, number>;
  fmWordCache: Map<string, string>;
  cueLayoutCache: Map<string, CachedCueLayout>;
}

/**
 * Detects mobile devices (phones/tablets) via User-Agent or small viewport width.
 */
export function isMobileDevice(): boolean {
  if (typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return true;
  }
  if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth <= 768) {
    return true;
  }
  return false;
}

/**
 * Computes export canvas dimensions for video or audio assets.
 * - '720p' (or mobile devices): caps max frame size to 720p (1280x720 / 720x1280) keeping aspect ratio.
 * - '1080p': caps smoothly to <=1080p short edge for desktop low-RAM stability.
 * - 'original' (desktop only): preserves exact native videoWidth x videoHeight (1080p/2K/4K).
 */
export function computeExportDimensions(
  rawWidth: number,
  rawHeight: number,
  quality: ExportQuality,
  forceMobileCap = false
): { width: number; height: number } {
  const safeW = Math.max(2, Math.round(rawWidth));
  const safeH = Math.max(2, Math.round(rawHeight));

  const effectiveQuality: ExportQuality =
    forceMobileCap || quality === '720p' ? '720p' : quality;

  if (effectiveQuality === 'original') {
    return { width: safeW, height: safeH };
  }

  const maxShort = effectiveQuality === '720p' ? 720 : 1080;
  const maxLong = effectiveQuality === '720p' ? 1280 : 1920;

  const shortEdge = Math.min(safeW, safeH);
  const longEdge = Math.max(safeW, safeH);
  const scale = Math.min(1, maxShort / shortEdge, maxLong / longEdge);

  if (scale >= 1) {
    return { width: safeW, height: safeH };
  }

  return {
    width: Math.max(240, Math.round((safeW * scale) / 2) * 2),
    height: Math.max(240, Math.round((safeH * scale) / 2) * 2),
  };
}

/**
 * Scales video bitrate based on resolution & device profile:
 * - Mobile / '720p' Safe Mode: 2.5 Mbps (prevents mobile encoder OOM)
 * - Desktop 4K (2160p+): 40 Mbps
 * - Desktop 2K (1440p):  25 Mbps
 * - Desktop 1080p:       15 Mbps
 * - Desktop <1080p:       8 Mbps
 */
export function computeDynamicVideoBitrate(
  width: number,
  height: number,
  options?: { quality?: ExportQuality; isMobile?: boolean }
): number {
  if (options?.isMobile || options?.quality === '720p') {
    return MOBILE_SAFE_BITRATE_BPS;
  }

  const shortEdge = Math.min(width, height);
  const longEdge = Math.max(width, height);

  if (shortEdge >= 2160 || longEdge >= 3840) {
    return 40_000_000;
  }
  if (shortEdge >= 1440 || longEdge >= 2560) {
    return 25_000_000;
  }
  if (shortEdge >= 1080 || longEdge >= 1920) {
    return 15_000_000;
  }
  return 8_000_000;
}

export function computeCanvasFontSizePx(
  fontSize: number,
  width: number,
  height: number
): number {
  const scaleFactor = Math.min(width, height) / 720;
  return Math.max(1, Number((fontSize * scaleFactor).toFixed(2)));
}

export function computeCaptionCenter(
  style: Pick<CaptionStyle, 'horizontalPosition' | 'verticalPosition'>,
  width: number,
  height: number
): { x: number; y: number } {
  return {
    x: (style.horizontalPosition / 100) * width,
    y: (style.verticalPosition / 100) * height,
  };
}

export async function ensureExportFontsReady(
  segments: CaptionSegment[],
  style: CaptionStyle,
  onStatus?: (stage: string) => void
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;

  const isCustomFont = style.fontFamily.startsWith('CustomSinhala_');
  onStatus?.(
    isCustomFont
      ? 'Loading custom Sinhala font...'
      : `Loading "${style.fontFamily}" Sinhala font...`
  );

  if (isCustomFont) {
    for (const face of document.fonts) {
      const normalized = face.family.replace(/^["']|["']$/g, '');
      if (normalized === style.fontFamily) {
        await face.load().catch(() => {});
      }
    }
  } else {
    const sampleText =
      segments
        .slice(0, 3)
        .map((s) => s.text)
        .join(' ')
        .slice(0, 80) || 'සිංහල ABC 123';
    await Promise.all([
      document.fonts
        .load(`${style.fontWeight} ${style.fontSize}px "${style.fontFamily}"`, sampleText)
        .catch(() => {}),
      document.fonts
        .load(`400 ${style.fontSize}px "${style.fontFamily}"`, sampleText)
        .catch(() => {}),
    ]);
  }
  await document.fonts.ready;
}

export function findActiveSegment(segments: CaptionSegment[], time: number): CaptionSegment | null {
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (time >= seg.start && time <= seg.end) {
      return seg;
    }
  }
  return null;
}

export function createAudioPosterGradient(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): CanvasGradient {
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#09090b');
  grad.addColorStop(0.5, '#111827');
  grad.addColorStop(1, '#09090b');
  return grad;
}

export function createRenderCache(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  style: CaptionStyle
): CanvasRenderCache {
  const scaleFactor = Math.min(width, height) / 720;
  const fontSizePx = computeCanvasFontSizePx(style.fontSize, width, height);
  const lineHeight = fontSizePx * 1.42;
  const maxTextWidth = width * 0.88;
  const { x: centerX, y: centerY } = computeCaptionCenter(style, width, height);
  const fontString = `${style.fontWeight} ${fontSizePx}px "${style.fontFamily}", "Noto Sans Sinhala", sans-serif`;

  ctx.save();
  ctx.font = fontString;
  const spaceW = ctx.measureText(' ').width;
  ctx.restore();

  return {
    fontString,
    scaleFactor,
    fontSizePx,
    lineHeight,
    maxTextWidth,
    centerX,
    centerY,
    shadowBlurPx: style.textShadowBlur * scaleFactor,
    shadowOffsetYPx: Math.min(4, style.textShadowBlur * 0.25) * scaleFactor,
    outlinePx: style.textOutlineWidth * scaleFactor,
    neonGlowBlurPx: style.neonGlowBlur * scaleFactor,
    spaceW,
    wordWidthCache: new Map<string, number>(),
    fmWordCache: new Map<string, string>(),
    cueLayoutCache: new Map<string, CachedCueLayout>(),
  };
}

export function drawAudioPosterFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  title: string,
  currentTime: number,
  duration: number,
  gradient: CanvasGradient
): void {
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.fillStyle = 'rgba(250, 204, 21, 0.12)';
  ctx.beginPath();
  ctx.arc(width / 2, height * 0.34, 56, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#facc15';
  ctx.font = '700 38px "Noto Sans Sinhala", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('සි', width / 2, height * 0.34);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '500 20px Inter, "Noto Sans Sinhala", sans-serif';
  ctx.fillText(title.slice(0, 48), width / 2, height * 0.48);

  const barW = width * 0.5;
  const barX = (width - barW) / 2;
  const barY = height * 0.55;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(barX, barY, barW, 4);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(barX, barY, barW * Math.min(1, currentTime / Math.max(0.1, duration)), 4);
  ctx.restore();
}

export function drawStyledSinhalaCaption(
  ctx: CanvasRenderingContext2D,
  segment: CaptionSegment,
  currentTime: number,
  style: CaptionStyle,
  cache: CanvasRenderCache
): void {
  const {
    fontString,
    fontSizePx,
    lineHeight,
    maxTextWidth,
    centerX,
    centerY,
    shadowBlurPx,
    shadowOffsetYPx,
    outlinePx,
    neonGlowBlurPx,
    spaceW,
    wordWidthCache,
    fmWordCache,
    cueLayoutCache,
  } = cache;

  ctx.save();
  ctx.font = fontString;
  ctx.textBaseline = 'middle';

  const baseWords: WordTiming[] =
    segment.words.length > 0
      ? segment.words
      : [{ text: segment.text, start: segment.start, end: segment.end }];

  let popScale = 1;
  let cueCacheKey = segment.id;
  let displayWords: WordTiming[] = baseWords;

  if (style.preset === 'pop') {
    const activeIdx = Math.max(
      0,
      baseWords.findIndex((w) => currentTime >= w.start && currentTime <= w.end)
    );
    const groupIdx = Math.floor(activeIdx / 2);
    const sliceStart = groupIdx * 2;
    cueCacheKey = `${segment.id}:pop:${sliceStart}`;
    displayWords = baseWords.slice(sliceStart, sliceStart + 2);
    const groupStart = displayWords[0]?.start ?? segment.start;
    const elapsed = Math.max(0, currentTime - groupStart);
    popScale = elapsed < 0.14 ? 0.84 + (elapsed / 0.14) * 0.22 : 1.0;
  } else if (style.preset === 'typewriter') {
    const revealed: WordTiming[] = [];
    for (const w of baseWords) {
      const rev = getTypewriterWordReveal(w, currentTime);
      if (rev.visible && rev.text) {
        revealed.push({ ...w, text: rev.text });
      }
    }
    if (revealed.length === 0) {
      ctx.restore();
      return;
    }
    displayWords = revealed;
    cueCacheKey = `${segment.id}:tw:${revealed.map((w) => w.text).join(' ')}`;
  }

  const signature = `${segment.text}|${style.legacyFmFont}|${displayWords.length}`;
  let cachedLayout = cueLayoutCache.get(cueCacheKey);

  if (!cachedLayout || cachedLayout.signature !== signature) {
    // Convert Unicode Sinhala -> FM Legacy ASCII strictly at render/measurement time (cached)
    const renderedWords = style.legacyFmFont
      ? displayWords.map((w) => {
          let mapped = fmWordCache.get(w.text);
          if (mapped === undefined) {
            mapped = unicodeToFM(w.text);
            fmWordCache.set(w.text, mapped);
          }
          return mapped === w.text ? w : { ...w, text: mapped };
        })
      : displayWords;

    const lines: Array<Array<{ word: WordTiming; width: number }>> = [];
    let currentLine: Array<{ word: WordTiming; width: number }> = [];
    let currentLineW = 0;

    for (const w of renderedWords) {
      let wWidth = wordWidthCache.get(w.text);
      if (wWidth === undefined) {
        wWidth = ctx.measureText(w.text).width;
        wordWidthCache.set(w.text, wWidth);
      }
      const needed = currentLine.length === 0 ? wWidth : currentLineW + spaceW + wWidth;
      if (needed > maxTextWidth && currentLine.length > 0) {
        lines.push(currentLine);
        currentLine = [{ word: w, width: wWidth }];
        currentLineW = wWidth;
      } else {
        currentLine.push({ word: w, width: wWidth });
        currentLineW = needed;
      }
    }
    if (currentLine.length > 0) {
      lines.push(currentLine);
    }

    const totalBlockH = lines.length * lineHeight;
    const widestLineW = Math.max(
      ...lines.map((line) =>
        line.reduce((sum, item, idx) => sum + item.width + (idx > 0 ? spaceW : 0), 0)
      )
    );

    cachedLayout = {
      signature,
      lines,
      totalBlockH,
      widestLineW,
    };
    cueLayoutCache.set(cueCacheKey, cachedLayout);
  }

  const { lines, totalBlockH, widestLineW } = cachedLayout;

  const motion = computeLyricMotion(
    style.preset,
    segment.start,
    segment.end,
    currentTime,
    fontSizePx
  );

  ctx.translate(centerX, centerY + motion.offsetYPx);
  const combinedScale = popScale * motion.scale;
  if (combinedScale !== 1) {
    ctx.scale(combinedScale, combinedScale);
  }
  if (motion.opacity < 1) {
    ctx.globalAlpha = motion.opacity;
  }
  if (motion.blurPx > 0.2 && 'filter' in ctx) {
    ctx.filter = `blur(${motion.blurPx}px)`;
  }

  if (style.showBackground) {
    const padX = fontSizePx * 0.55;
    const padY = fontSizePx * 0.3;
    const boxW = widestLineW + padX * 2;
    const boxH = totalBlockH + padY * 1.4;
    ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
    roundRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, Math.min(18, fontSizePx * 0.4));
    ctx.fill();
  }

  ctx.textAlign = 'left';

  lines.forEach((line, lineIdx) => {
    const lineW = line.reduce((sum, item, idx) => sum + item.width + (idx > 0 ? spaceW : 0), 0);
    let cursorX = -lineW / 2;
    const lineY = -totalBlockH / 2 + lineHeight * (lineIdx + 0.5);

    line.forEach(({ word, width: wordW }) => {
      const isActive = currentTime >= word.start && currentTime <= word.end;

      ctx.save();
      const isKaraokeActive = style.preset === 'karaoke' && isActive;

      if (isKaraokeActive) {
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = style.highlightColor;
        const pX = fontSizePx * 0.18;
        const pY = fontSizePx * 0.12;
        roundRect(
          ctx,
          cursorX - pX,
          lineY - fontSizePx * 0.55 - pY,
          wordW + pX * 2,
          fontSizePx * 1.1 + pY * 2,
          Math.min(8, fontSizePx * 0.25)
        );
        ctx.fill();
        ctx.restore();

        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.fillStyle = '#09090b';
      } else if (style.preset === 'neon') {
        ctx.fillStyle = isActive ? style.highlightColor : style.textColor;

        if (shadowBlurPx > 0) {
          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
          ctx.shadowBlur = shadowBlurPx;
          ctx.shadowOffsetY = shadowOffsetYPx;
          ctx.fillText(word.text, cursorX, lineY);
          ctx.restore();
        }

        if (neonGlowBlurPx > 0) {
          const bloomRadii = [
            neonGlowBlurPx * 2.1,
            neonGlowBlurPx,
            Math.max(1, neonGlowBlurPx * 0.35),
          ];
          for (const radius of bloomRadii) {
            ctx.save();
            ctx.shadowColor = style.neonGlowColor;
            ctx.shadowBlur = radius;
            ctx.shadowOffsetY = 0;
            ctx.fillText(word.text, cursorX, lineY);
            ctx.restore();
          }
        }

        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        if (outlinePx > 0) {
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.lineWidth = outlinePx * 2;
          ctx.strokeStyle = '#000000';
          ctx.strokeText(word.text, cursorX, lineY);
        }
      } else if (style.preset === 'soft-glow') {
        ctx.fillStyle = style.textColor;

        if (shadowBlurPx > 0) {
          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
          ctx.shadowBlur = shadowBlurPx;
          ctx.shadowOffsetY = shadowOffsetYPx;
          ctx.fillText(word.text, cursorX, lineY);
          ctx.restore();
        }

        for (const radius of [motion.softGlowRadius * 1.9, motion.softGlowRadius]) {
          ctx.save();
          ctx.shadowColor = style.highlightColor;
          ctx.shadowBlur = radius;
          ctx.shadowOffsetY = 0;
          ctx.fillText(word.text, cursorX, lineY);
          ctx.restore();
        }

        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        if (outlinePx > 0) {
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.lineWidth = outlinePx * 2;
          ctx.strokeStyle = '#000000';
          ctx.strokeText(word.text, cursorX, lineY);
        }
      } else {
        if (shadowBlurPx > 0) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
          ctx.shadowBlur = shadowBlurPx;
          ctx.shadowOffsetY = shadowOffsetYPx;
        } else {
          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        }

        ctx.fillStyle = style.preset === 'pop' && isActive ? style.highlightColor : style.textColor;

        if (outlinePx > 0) {
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.lineWidth = outlinePx * 2;
          ctx.strokeStyle = '#000000';
          ctx.strokeText(word.text, cursorX, lineY);
        }
      }

      ctx.fillText(word.text, cursorX, lineY);
      ctx.restore();

      cursorX += wordW + spaceW;
    });
  });

  if ('filter' in ctx) {
    ctx.filter = 'none';
  }
  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
