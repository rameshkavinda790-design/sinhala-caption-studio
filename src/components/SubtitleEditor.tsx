import {
  Clock,
  Combine,
  Languages,
  Plus,
  RotateCcw,
  Scissors,
  Smile,
  Subtitles,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import type { CaptionSegment } from '../types/caption';
import {
  formatTimecode,
  mergeSegmentWithNext,
  parseTimecode,
  rebuildWordsForEditedText,
  shiftAllSegments,
  synthesizeWordTimings,
} from '../utils/captionGrouper';
import { convertSinglishToSinhala } from '../utils/singlishConverter';

interface SubtitleEditorProps {
  segments: CaptionSegment[];
  currentTime: number;
  globalOffsetSec: number;
  onChangeGlobalOffset: (nextOffset: number) => void;
  onChangeSegments: (next: CaptionSegment[]) => void;
  onSeekTo: (time: number) => void;
  embedded?: boolean;
}

const CREATOR_EMOJIS = ['🔥', '😂', '😱', '❤️', '✨', '👇', '💯', '🙏', '🎬', '⚡'];

export function SubtitleEditor({
  segments,
  currentTime,
  globalOffsetSec,
  onChangeGlobalOffset,
  onChangeSegments,
  onSeekTo,
  embedded = false,
}: SubtitleEditorProps) {
  const [editingTime, setEditingTime] = useState<{
    id: string;
    field: 'start' | 'end';
    value: string;
  } | null>(null);
  const [openEmojiRowId, setOpenEmojiRowId] = useState<string | null>(null);
  const [singlishOpen, setSinglishOpen] = useState(false);
  const [singlishInput, setSinglishInput] = useState('');
  const [activeEditId, setActiveEditId] = useState<string | null>(null);

  const convertedSinhala = convertSinglishToSinhala(singlishInput);

  const handleTextChange = (id: string, newText: string) => {
    onChangeSegments(
      segments.map((seg) => (seg.id === id ? rebuildWordsForEditedText(seg, newText) : seg))
    );
  };

  const handleAppendEmoji = (id: string, emoji: string) => {
    const target = segments.find((s) => s.id === id);
    if (!target) return;
    const nextText = target.text.trim() ? `${target.text.trimEnd()} ${emoji}` : emoji;
    handleTextChange(id, nextText);
    setOpenEmojiRowId(null);
  };

  const handleInsertSinglish = () => {
    const textToInsert = convertedSinhala.trim();
    if (!textToInsert) return;

    const target =
      (activeEditId && segments.find((s) => s.id === activeEditId)) ||
      segments.find((s) => currentTime >= s.start && currentTime <= s.end);

    if (target) {
      const updated = target.text.trim()
        ? `${target.text.trimEnd()} ${textToInsert}`
        : textToInsert;
      handleTextChange(target.id, updated);
    } else {
      const lastEnd = segments.length > 0 ? segments[segments.length - 1].end : currentTime;
      const start = Math.max(0, lastEnd + 0.1);
      const end = start + 2.5;
      onChangeSegments([
        ...segments,
        {
          id: `seg-singlish-${Date.now()}`,
          start,
          end,
          text: textToInsert,
          words: synthesizeWordTimings(textToInsert, start, end),
        },
      ]);
    }
    setSinglishInput('');
  };

  const handleNudgeOffset = (delta: number) => {
    if (segments.length === 0) return;
    const nextSegments = shiftAllSegments(segments, delta);
    onChangeSegments(nextSegments);
    onChangeGlobalOffset(Number((globalOffsetSec + delta).toFixed(1)));
  };

  const handleResetOffset = () => {
    if (segments.length === 0 || Math.abs(globalOffsetSec) < 0.01) return;
    const nextSegments = shiftAllSegments(segments, -globalOffsetSec);
    onChangeSegments(nextSegments);
    onChangeGlobalOffset(0);
  };

  const commitTimeEdit = () => {
    if (!editingTime) return;
    const parsed = parseTimecode(editingTime.value);
    if (parsed !== null) {
      onChangeSegments(
        segments
          .map((seg) => {
            if (seg.id !== editingTime.id) return seg;
            const nextStart = editingTime.field === 'start' ? parsed : seg.start;
            const nextEnd =
              editingTime.field === 'end'
                ? Math.max(nextStart + 0.2, parsed)
                : Math.max(nextStart + 0.2, seg.end);
            return {
              ...seg,
              start: nextStart,
              end: nextEnd,
              words: synthesizeWordTimings(seg.text, nextStart, nextEnd),
            };
          })
          .sort((a, b) => a.start - b.start)
      );
    }
    setEditingTime(null);
  };

  const handleSplit = (id: string) => {
    const idx = segments.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const seg = segments[idx];
    const words =
      seg.words.length >= 2
        ? seg.words
        : synthesizeWordTimings(seg.text, seg.start, seg.end);
    if (words.length < 2) return;

    const midWord = Math.ceil(words.length / 2);
    const leftWords = words.slice(0, midWord);
    const rightWords = words.slice(midWord);
    const midTime = Math.max(
      seg.start + 0.1,
      Math.min(seg.end - 0.1, leftWords[leftWords.length - 1].end)
    );

    const first: CaptionSegment = {
      id: `${seg.id}-a`,
      start: seg.start,
      end: midTime,
      text: leftWords.map((w) => w.text).join(' '),
      words: leftWords,
    };
    const second: CaptionSegment = {
      id: `${seg.id}-b-${Date.now()}`,
      start: midTime,
      end: Math.max(midTime + 0.15, seg.end),
      text: rightWords.map((w) => w.text).join(' '),
      words: rightWords,
    };

    const next = [...segments];
    next.splice(idx, 1, first, second);
    onChangeSegments(next);
  };

  const handleMergeNext = (id: string) => {
    onChangeSegments(mergeSegmentWithNext(segments, id));
  };

  const handleDelete = (id: string) => {
    onChangeSegments(segments.filter((s) => s.id !== id));
  };

  const handleAddSegment = () => {
    const lastEnd = segments.length > 0 ? segments[segments.length - 1].end : currentTime;
    const start = Math.max(0, lastEnd + 0.1);
    const end = start + 2.5;
    const defaultText = 'නව සිංහල උපසිරැසිය';
    onChangeSegments([
      ...segments,
      {
        id: `seg-manual-${Date.now()}`,
        start,
        end,
        text: defaultText,
        words: synthesizeWordTimings(defaultText, start, end),
      },
    ]);
  };

  const formattedOffset =
    globalOffsetSec > 0
      ? `+${globalOffsetSec.toFixed(1)}s`
      : `${globalOffsetSec.toFixed(1)}s`;

  return (
    <section
      className={
        embedded
          ? 'flex flex-col'
          : 'flex flex-col rounded-2xl border border-zinc-800 bg-zinc-900/70'
      }
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 ${
          embedded ? 'pb-3' : 'px-4 py-3'
        }`}
      >
        <div className="flex items-center gap-2">
          <Subtitles className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-semibold text-zinc-100">Sinhala Subtitle Editor</h2>
          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
            {segments.length} lines
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSinglishOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              singlishOpen
                ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300'
                : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
            }`}
            title="Type Singlish and convert to Sinhala Unicode"
          >
            <Languages className="h-3.5 w-3.5" />
            <span>Singlish → සිංහල</span>
          </button>

          <button
            type="button"
            onClick={handleAddSegment}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Line</span>
          </button>
        </div>
      </div>

      {/* Optional Singlish Phonetic Quick-Convert Helper */}
      {singlishOpen && (
        <div className="border-b border-zinc-800/80 bg-zinc-950/70 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={singlishInput}
              onChange={(e) => setSinglishInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleInsertSinglish();
                }
              }}
              placeholder="Type Singlish (e.g. ayubowan, kohomada)..."
              aria-label="Singlish phonetic input"
              className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={!convertedSinhala.trim()}
              onClick={handleInsertSinglish}
              className="rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-40"
            >
              Insert
            </button>
          </div>
          {singlishInput.trim() && (
            <p
              className="mt-1.5 text-xs text-emerald-300"
              style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
            >
              Preview: <span className="font-semibold">{convertedSinhala}</span>
            </p>
          )}
        </div>
      )}

      {/* Global Timing Nudge Bar */}
      {segments.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-950/40 px-3.5 py-2 text-xs">
          <span className="font-medium text-zinc-400">Global Offset</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleNudgeOffset(-0.1)}
              className="rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-200 transition hover:border-accent/50 hover:text-accent-light"
            >
              -0.1s
            </button>
            <span className="min-w-[3.2rem] text-center font-mono text-[11px] font-semibold text-accent-light">
              {formattedOffset}
            </span>
            <button
              type="button"
              onClick={() => handleNudgeOffset(0.1)}
              className="rounded-md border border-zinc-700 bg-zinc-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-200 transition hover:border-accent/50 hover:text-accent-light"
            >
              +0.1s
            </button>
            {Math.abs(globalOffsetSec) >= 0.01 && (
              <button
                type="button"
                onClick={handleResetOffset}
                title="Reset global timing offset"
                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-400 transition hover:text-zinc-200"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      )}

      {segments.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <p className="text-sm font-medium text-zinc-300">No Sinhala captions generated yet</p>
          <p className="mt-1 max-w-sm text-xs text-zinc-500">
            Upload your media and click <strong className="text-zinc-300">Transcribe Sinhala</strong>, or click <strong className="text-zinc-300">Add Line</strong> to create captions manually.
          </p>
        </div>
      ) : (
        <div
          className={
            embedded
              ? 'space-y-2.5 pt-3'
              : 'max-h-[480px] space-y-2.5 overflow-y-auto p-3.5'
          }
        >
          {segments.map((seg, index) => {
            const isActive = currentTime >= seg.start && currentTime <= seg.end;
            const startValue =
              editingTime?.id === seg.id && editingTime.field === 'start'
                ? editingTime.value
                : formatTimecode(seg.start);
            const endValue =
              editingTime?.id === seg.id && editingTime.field === 'end'
                ? editingTime.value
                : formatTimecode(seg.end);
            const emojiBarOpen = openEmojiRowId === seg.id;

            return (
              <div
                key={seg.id}
                className={`rounded-xl border p-3 transition ${
                  isActive
                    ? 'border-accent/70 bg-accent/10'
                    : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                }`}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSeekTo(seg.start)}
                      title="Jump preview to this line"
                      className="inline-flex items-center gap-1 rounded-md bg-zinc-800 px-2 py-0.5 text-[11px] font-semibold text-zinc-300 transition hover:bg-accent hover:text-accent-contrast"
                    >
                      <Clock className="h-3 w-3" />
                      <span>#{index + 1}</span>
                    </button>

                    <div className="flex items-center gap-1 font-mono text-xs">
                      <input
                        type="text"
                        aria-label={`Line ${index + 1} start time`}
                        value={startValue}
                        onFocus={() =>
                          setEditingTime({
                            id: seg.id,
                            field: 'start',
                            value: formatTimecode(seg.start),
                          })
                        }
                        onChange={(e) =>
                          setEditingTime({ id: seg.id, field: 'start', value: e.target.value })
                        }
                        onBlur={commitTimeEdit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitTimeEdit();
                        }}
                        className="w-20 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center text-zinc-200 focus:border-accent focus:outline-none"
                      />
                      <span className="text-zinc-600">→</span>
                      <input
                        type="text"
                        aria-label={`Line ${index + 1} end time`}
                        value={endValue}
                        onFocus={() =>
                          setEditingTime({
                            id: seg.id,
                            field: 'end',
                            value: formatTimecode(seg.end),
                          })
                        }
                        onChange={(e) =>
                          setEditingTime({ id: seg.id, field: 'end', value: e.target.value })
                        }
                        onBlur={commitTimeEdit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitTimeEdit();
                        }}
                        className="w-20 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-center text-zinc-200 focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setOpenEmojiRowId(emojiBarOpen ? null : seg.id)}
                      title="Quick-insert emoji"
                      aria-label={`Insert emoji on line ${index + 1}`}
                      className={`rounded-lg p-1.5 transition ${
                        emojiBarOpen
                          ? 'bg-accent/20 text-accent-light'
                          : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
                      }`}
                    >
                      <Smile className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSplit(seg.id)}
                      title="Split into two caption lines"
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                    >
                      <Scissors className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index >= segments.length - 1}
                      onClick={() => handleMergeNext(seg.id)}
                      title="Merge with next line"
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
                    >
                      <Combine className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(seg.id)}
                      title="Delete line"
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-red-500/15 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {emojiBarOpen && (
                  <div className="mb-2 flex flex-wrap items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/90 px-2 py-1.5">
                    {CREATOR_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleAppendEmoji(seg.id, emoji)}
                        className="rounded px-1.5 py-0.5 text-sm transition hover:scale-110 hover:bg-zinc-800"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}

                <textarea
                  rows={2}
                  value={seg.text}
                  onChange={(e) => handleTextChange(seg.id, e.target.value)}
                  onFocus={() => {
                    setActiveEditId(seg.id);
                    onSeekTo(seg.start);
                  }}
                  aria-label={`Edit Sinhala text for line ${index + 1}`}
                  style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
                  className="w-full resize-none rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-sm font-medium leading-relaxed text-zinc-100 focus:border-accent focus:outline-none"
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
