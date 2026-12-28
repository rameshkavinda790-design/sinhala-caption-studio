import { HelpCircle, Keyboard, Music, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CaptionSegment, CaptionStyle, MediaAsset, WordTiming } from '../types/caption';
import { computeLyricMotion, getTypewriterWordReveal } from '../utils/captionAnimations';
import { formatTimecode } from '../utils/captionGrouper';
import { unicodeToFM } from '../utils/unicodeToFM';

interface VideoPreviewProps {
  media: MediaAsset | null;
  segments: CaptionSegment[];
  style: CaptionStyle;
  onPositionChange: (horizontalPosition: number, verticalPosition: number) => void;
  onQuickExportSrt: () => void;
  currentTime: number;
  onTimeUpdate: (time: number) => void;
  seekTarget: number | null;
  onSeekHandled: () => void;
}

const DEMO_PREVIEW_SEGMENT: CaptionSegment = {
  id: 'demo-preview',
  start: 0,
  end: 10,
  text: 'ආයුබෝවන්! සිංහල උපසිරැසි පෙරදසුන',
  words: [
    { text: 'ආයුබෝවන්!', start: 0, end: 1.4 },
    { text: 'සිංහල', start: 1.4, end: 2.6 },
    { text: 'උපසිරැසි', start: 2.6, end: 4.0 },
    { text: 'පෙරදසුන', start: 4.0, end: 5.5 },
  ],
};

function clampPercent(val: number): number {
  return Math.round(Math.max(5, Math.min(95, val)));
}

export function VideoPreview({
  media,
  segments,
  style,
  onPositionChange,
  onQuickExportSrt,
  currentTime,
  onTimeUpdate,
  seekTarget,
  onSeekHandled,
}: VideoPreviewProps) {
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [shortcutNotice, setShortcutNotice] = useState<string | null>(null);
  const [demoTime, setDemoTime] = useState(1.2);
  const [frameSize, setFrameSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  // When previewing presets before uploading media, replay a brief 2.8s demo timeline once per preset switch
  useEffect(() => {
    if (media) return;
    let rafId = 0;
    const startTs = performance.now();
    const step = (now: number) => {
      const elapsedSec = (now - startTs) / 1000;
      const nextTime = Math.min(2.8, elapsedSec * 1.4);
      setDemoTime(nextTime);
      if (nextTime < 2.8) {
        rafId = requestAnimationFrame(step);
      }
    };
    setDemoTime(0);
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [media, style.preset]);

  // Track exact rendered bounds of the tightly wrapped video/audio stage
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setFrameSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [media]);

  // Sync external seek requests (e.g. clicking a subtitle line in editor)
  useEffect(() => {
    if (seekTarget === null || !mediaRef.current) return;
    mediaRef.current.currentTime = Math.max(0, seekTarget);
    onTimeUpdate(seekTarget);
    onSeekHandled();
  }, [seekTarget, onSeekHandled, onTimeUpdate]);

  // Smooth 60fps time tracking while playing for responsive Karaoke / Pop-in captions
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      if (mediaRef.current) {
        onTimeUpdate(mediaRef.current.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, onTimeUpdate]);

  useEffect(() => {
    setIsPlaying(false);
    setDuration(media?.duration ?? 0);
  }, [media]);

  const activeSegment = useMemo(() => {
    if (segments.length === 0) {
      return media ? null : DEMO_PREVIEW_SEGMENT;
    }
    return segments.find((s) => currentTime >= s.start && currentTime <= s.end) ?? null;
  }, [segments, currentTime, media]);

  const togglePlay = useCallback(() => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  }, []);

  // Global keyboard shortcuts when focus is outside editable fields
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (segments.some((s) => s.text.trim().length > 0)) {
          onQuickExportSrt();
          setShortcutNotice('.SRT downloaded!');
          setTimeout(() => setShortcutNotice(null), 1800);
        }
        return;
      }

      if (!mediaRef.current) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = Math.max(0, mediaRef.current.currentTime - 2);
        mediaRef.current.currentTime = next;
        onTimeUpdate(next);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const maxDur = mediaRef.current.duration || duration || Number.MAX_SAFE_INTEGER;
        const next = Math.min(maxDur, mediaRef.current.currentTime + 2);
        mediaRef.current.currentTime = next;
        onTimeUpdate(next);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [duration, onQuickExportSrt, onTimeUpdate, segments, togglePlay]);

  const toggleMute = () => {
    const el = mediaRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setIsMuted(el.muted);
  };

  const effectiveTime = media ? currentTime : demoTime;

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-xl sm:rounded-2xl">
      {/* Player Stage */}
      <div className="relative flex w-full items-center justify-center overflow-hidden bg-zinc-950 p-1.5 sm:p-2.5 lg:p-3">
        {/* Tightly shrink-wrapped container around the actual video element (zero black bars) */}
        <div
          ref={frameRef}
          className={`relative mx-auto overflow-hidden ${
            media?.kind === 'video'
              ? 'h-fit w-fit max-h-[32dvh] max-w-full rounded-lg sm:max-h-[36dvh] lg:max-h-[calc(100dvh-14.5rem)]'
              : 'flex h-36 w-full items-center justify-center rounded-lg bg-gradient-to-br from-zinc-900 via-zinc-950 to-black sm:h-44 lg:aspect-video lg:h-auto lg:max-h-[calc(100dvh-14.5rem)]'
          }`}
        >
          {media?.kind === 'video' ? (
            <video
              ref={(el) => {
                mediaRef.current = el;
              }}
              src={media.objectUrl}
              playsInline
              onClick={togglePlay}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                setDuration(v.duration || 0);
                requestAnimationFrame(() => {
                  const rect = frameRef.current?.getBoundingClientRect();
                  if (rect && rect.width > 0 && rect.height > 0) {
                    setFrameSize({ width: rect.width, height: rect.height });
                  }
                });
              }}
              onTimeUpdate={(e) => onTimeUpdate(e.currentTarget.currentTime)}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              className="block h-auto w-auto max-h-[32dvh] max-w-full cursor-pointer sm:max-h-[36dvh] lg:max-h-[calc(100dvh-14.5rem)]"
            />
          ) : media?.kind === 'audio' ? (
            <>
              <audio
                ref={(el) => {
                  mediaRef.current = el;
                }}
                src={media.objectUrl}
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
                onTimeUpdate={(e) => onTimeUpdate(e.currentTarget.currentTime)}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
              />
              <div
                onClick={togglePlay}
                className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-3 px-6 text-center"
              >
                <div className="flex h-16 w-16 items-center justify-center rounded-full border border-accent/30 bg-accent/10 text-accent">
                  <Music className="h-7 w-7" />
                </div>
                <div>
                  <p className="max-w-xs truncate text-sm font-semibold text-zinc-200">
                    {media.name}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Audio Mode • Click to {isPlaying ? 'pause' : 'play'}
                  </p>
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                Live Caption Style Preview
              </p>
              <p className="mt-1 text-xs text-zinc-600">
                Drag the Sinhala caption anywhere on screen or use X/Y sliders below
              </p>
            </div>
          )}

          {/* Real-Time Draggable & Animated Sinhala Caption Overlay */}
          {activeSegment && (
            <DraggableCaptionOverlay
              frameRef={frameRef}
              frameSize={frameSize}
              segment={activeSegment}
              currentTime={media ? currentTime : effectiveTime}
              style={style}
              onPositionChange={onPositionChange}
            />
          )}
        </div>
      </div>

      {/* Lightweight Transport Controls */}
      <div className="flex items-center gap-2.5 border-t border-zinc-800/80 bg-zinc-900/90 px-3 py-2 sm:gap-3 sm:px-4 sm:py-2.5">
        <button
          type="button"
          disabled={!media}
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-contrast transition hover:bg-accent-hover disabled:opacity-40"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-4 w-4 fill-current" />
          )}
        </button>

        <span className="w-14 shrink-0 font-mono text-xs text-zinc-300">
          {formatTimecode(currentTime)}
        </span>

        <input
          type="range"
          min={0}
          max={Math.max(0.1, duration || 1)}
          step={0.02}
          disabled={!media}
          value={Math.min(currentTime, duration || 1)}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (mediaRef.current) {
              mediaRef.current.currentTime = next;
            }
            onTimeUpdate(next);
          }}
          aria-label="Seek timeline"
          className="h-1.5 flex-1 cursor-pointer accent-accent disabled:cursor-not-allowed disabled:opacity-40"
        />

        <span className="w-14 shrink-0 text-right font-mono text-xs text-zinc-400">
          {formatTimecode(duration)}
        </span>

        <button
          type="button"
          disabled={!media}
          onClick={toggleMute}
          aria-label={isMuted ? 'Unmute' : 'Mute'}
          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-40"
        >
          {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>

      {/* Keyboard Shortcut Hint Strip (Desktop) */}
      <div className="hidden flex-wrap items-center justify-between gap-2 border-t border-zinc-800/60 bg-zinc-950/90 px-4 py-1.5 text-[11px] text-zinc-500 lg:flex">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            className="inline-flex items-center gap-1 text-zinc-400"
            title="Keyboard shortcuts work anytime you aren't typing in a text field"
          >
            <Keyboard className="h-3 w-3 text-accent/80" />
            <HelpCircle className="h-3 w-3 text-zinc-500" />
          </span>
          <span>
            <kbd className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
              Space
            </kbd>{' '}
            Play/Pause
          </span>
          <span>
            <kbd className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
              ←
            </kbd>{' '}
            <kbd className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
              →
            </kbd>{' '}
            ±2s Seek
          </span>
          <span>
            <kbd className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
              Ctrl/⌘+S
            </kbd>{' '}
            Quick .SRT
          </span>
        </div>
        {shortcutNotice && (
          <span className="font-semibold text-emerald-400">{shortcutNotice}</span>
        )}
      </div>
    </div>
  );
}

interface DraggableCaptionOverlayProps {
  frameRef: React.RefObject<HTMLDivElement | null>;
  frameSize: { width: number; height: number };
  segment: CaptionSegment;
  currentTime: number;
  style: CaptionStyle;
  onPositionChange: (horizontalPosition: number, verticalPosition: number) => void;
}

function DraggableCaptionOverlay({
  frameRef,
  frameSize,
  segment,
  currentTime,
  style,
  onPositionChange,
}: DraggableCaptionOverlayProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startXPercent: number;
    startYPercent: number;
    frameWidth: number;
    frameHeight: number;
  } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const frameRect = frameRef.current?.getBoundingClientRect();
    if (!frameRect || frameRect.width <= 0 || frameRect.height <= 0) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startXPercent: style.horizontalPosition,
      startYPercent: style.verticalPosition,
      frameWidth: frameRect.width,
      frameHeight: frameRect.height,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();

    const deltaXPercent = ((e.clientX - drag.startClientX) / drag.frameWidth) * 100;
    const deltaYPercent = ((e.clientY - drag.startClientY) / drag.frameHeight) * 100;

    onPositionChange(
      clampPercent(drag.startXPercent + deltaXPercent),
      clampPercent(drag.startYPercent + deltaYPercent)
    );
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current || dragStateRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setIsDragging(false);
  };

  const words: WordTiming[] =
    segment.words.length > 0
      ? segment.words
      : [{ text: segment.text, start: segment.start, end: segment.end }];

  // Scales 1:1 with canvasRenderer (`Math.min(width, height) / 720`) from actual rendered video dimensions
  const shortSide =
    frameSize.width > 0 && frameSize.height > 0
      ? Math.min(frameSize.width, frameSize.height)
      : 420;
  const previewScale = shortSide / 720;

  const computedFontPx = Math.max(1, Number((style.fontSize * previewScale).toFixed(2)));
  const shadowBlurPx = Number((style.textShadowBlur * previewScale).toFixed(2));
  const shadowOffsetYPx = Number(
    (Math.min(4, style.textShadowBlur * 0.25) * previewScale).toFixed(2)
  );
  const strokePx = Number((style.textOutlineWidth * 2 * previewScale).toFixed(2));

  const readabilityShadow =
    style.textShadowBlur > 0
      ? `0 ${shadowOffsetYPx}px ${shadowBlurPx}px rgba(0, 0, 0, 0.92)`
      : 'none';

  const outlineStrokeStyle: React.CSSProperties =
    style.textOutlineWidth > 0
      ? {
          WebkitTextStroke: `${strokePx}px #000000`,
          paintOrder: 'stroke fill',
        }
      : {};

  const baseTextStyle: React.CSSProperties = {
    fontFamily: `"${style.fontFamily}", "Noto Sans Sinhala", sans-serif`,
    fontSize: `${computedFontPx}px`,
    fontWeight: style.fontWeight,
    lineHeight: 1.4,
    color: style.textColor,
  };

  // Convert Unicode Sinhala -> FM Legacy ASCII strictly at render time
  const toRenderText = (raw: string) => (style.legacyFmFont ? unicodeToFM(raw) : raw);

  const wrapperPositionStyle: React.CSSProperties = {
    left: `${style.horizontalPosition}%`,
    top: `${style.verticalPosition}%`,
    transform: 'translate(-50%, -50%)',
    touchAction: 'none',
    background: 'transparent',
    border: 'none',
    outline: 'none',
    boxShadow: 'none',
    backdropFilter: 'none',
  };

  const renderWordsContent = () => {
    // Preset 2: Pop-in / Bounce (1-3 words per mini-group)
    if (style.preset === 'pop') {
      const activeIdx = Math.max(
        0,
        words.findIndex((w) => currentTime >= w.start && currentTime <= w.end)
      );
      const groupIdx = Math.floor(activeIdx / 2);
      const miniGroup = words.slice(groupIdx * 2, groupIdx * 2 + 2);
      const popKey = `${segment.id}-pop-${groupIdx}`;

      return (
        <div
          key={popKey}
          className={`animate-caption-pop inline-flex flex-wrap items-center justify-center ${
            style.showBackground ? 'bg-zinc-950/75 backdrop-blur-sm' : ''
          }`}
          style={{
            ...baseTextStyle,
            gap: '0.28em',
            padding: style.showBackground ? '0.22em 0.55em' : undefined,
            borderRadius: style.showBackground ? '0.38em' : undefined,
          }}
        >
          {miniGroup.map((w, idx) => {
            const isActive = currentTime >= w.start && currentTime <= w.end;
            return (
              <span
                key={`${w.text}-${idx}`}
                style={{
                  ...outlineStrokeStyle,
                  color: isActive ? style.highlightColor : style.textColor,
                  textShadow: readabilityShadow,
                }}
              >
                {toRenderText(w.text)}
              </span>
            );
          })}
        </div>
      );
    }

    // Preset 7: Typewriter Reveal (Sinhala grapheme-by-grapheme reveal)
    if (style.preset === 'typewriter') {
      const revealedWords = words
        .map((w) => ({ word: w, reveal: getTypewriterWordReveal(w, currentTime) }))
        .filter((item) => item.reveal.visible);

      if (revealedWords.length === 0) return null;

      return (
        <div
          className={`inline-flex flex-wrap items-center justify-center ${
            style.showBackground ? 'bg-zinc-950/75 backdrop-blur-sm' : ''
          }`}
          style={{
            ...baseTextStyle,
            gap: '0.28em',
            padding: style.showBackground ? '0.22em 0.55em' : undefined,
            borderRadius: style.showBackground ? '0.38em' : undefined,
          }}
        >
          {revealedWords.map(({ word, reveal }, idx) => (
            <span
              key={`${segment.id}-tw-${idx}-${word.start}`}
              style={{
                ...outlineStrokeStyle,
                color: style.textColor,
                textShadow: readabilityShadow,
              }}
            >
              {toRenderText(reveal.text)}
            </span>
          ))}
        </div>
      );
    }

    // Aesthetic Lyrics Presets: Soft Glow Fade, Blur to Focus, Slow Float Up
    if (
      style.preset === 'soft-glow' ||
      style.preset === 'blur-focus' ||
      style.preset === 'float-up'
    ) {
      const motion = computeLyricMotion(
        style.preset,
        segment.start,
        segment.end,
        currentTime,
        computedFontPx
      );

      const lyricShadow =
        style.preset === 'soft-glow'
          ? [
              `0 0 ${motion.softGlowRadius}px ${style.highlightColor}CC`,
              `0 0 ${Number((motion.softGlowRadius * 1.9).toFixed(2))}px ${style.highlightColor}66`,
              ...(style.textShadowBlur > 0 ? [readabilityShadow] : []),
            ].join(', ')
          : readabilityShadow;

      return (
        <div
          className={`inline-flex flex-wrap items-center justify-center ${
            style.showBackground ? 'bg-zinc-950/75 backdrop-blur-sm' : ''
          }`}
          style={{
            ...baseTextStyle,
            gap: '0.28em',
            padding: style.showBackground ? '0.22em 0.55em' : undefined,
            borderRadius: style.showBackground ? '0.38em' : undefined,
            opacity: motion.opacity,
            filter: motion.blurPx > 0.2 ? `blur(${motion.blurPx}px)` : undefined,
            transform: `translateY(${motion.offsetYPx}px) scale(${motion.scale})`,
            willChange: 'transform, opacity, filter',
          }}
        >
          {words.map((w, idx) => (
            <span
              key={`${segment.id}-lyric-${idx}`}
              style={{
                ...outlineStrokeStyle,
                color: style.textColor,
                textShadow: lyricShadow,
              }}
            >
              {toRenderText(w.text)}
            </span>
          ))}
        </div>
      );
    }

    // Preset 1 (Karaoke) & Preset 3 (Glow / Neon)
    return (
      <div
        className={`inline-flex flex-wrap items-center justify-center ${
          style.showBackground ? 'bg-zinc-950/75 backdrop-blur-sm' : ''
        }`}
        style={{
          ...baseTextStyle,
          gap: '0.28em',
          padding: style.showBackground ? '0.22em 0.55em' : undefined,
          borderRadius: style.showBackground ? '0.38em' : undefined,
        }}
      >
        {words.map((w, idx) => {
          const isActive = currentTime >= w.start && currentTime <= w.end;

          if (style.preset === 'neon') {
            const glowPx = Number((style.neonGlowBlur * previewScale).toFixed(2));
            const neonGlow =
              style.neonGlowBlur > 0
                ? [
                    `0 0 ${Math.max(1, Number((glowPx * 0.35).toFixed(2)))}px ${
                      style.neonGlowColor
                    }`,
                    `0 0 ${glowPx}px ${style.neonGlowColor}`,
                    `0 0 ${Number((glowPx * 2.1).toFixed(2))}px ${style.neonGlowColor}`,
                    ...(style.textShadowBlur > 0 ? [readabilityShadow] : []),
                  ].join(', ')
                : readabilityShadow;

            return (
              <span
                key={`${segment.id}-neon-${idx}`}
                className="transition-transform duration-150"
                style={{
                  ...outlineStrokeStyle,
                  color: isActive ? style.highlightColor : style.textColor,
                  textShadow: neonGlow,
                  transform: isActive ? 'scale(1.06)' : 'scale(1)',
                }}
              >
                {toRenderText(w.text)}
              </span>
            );
          }

          return (
            <span
              key={`${segment.id}-kar-${idx}`}
              className="transition-all duration-100"
              style={
                isActive
                  ? {
                      backgroundColor: style.highlightColor,
                      color: '#09090b',
                      padding: '0.04em 0.22em',
                      borderRadius: '0.22em',
                      transform: 'scale(1.06)',
                      textShadow: 'none',
                      WebkitTextStroke: '0px transparent',
                    }
                  : {
                      ...outlineStrokeStyle,
                      color: style.textColor,
                      padding: '0.04em 0.14em',
                      textShadow: readabilityShadow,
                    }
              }
            >
              {toRenderText(w.text)}
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <div
      aria-label="Drag caption to reposition"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClick={(e) => e.stopPropagation()}
      className={`absolute z-20 w-max max-w-[90%] select-none bg-transparent border-0 text-center shadow-none outline-none focus:outline-none ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      style={wrapperPositionStyle}
    >
      {renderWordsContent()}
    </div>
  );
}
