import { FileAudio, FileVideo, Film, Music, UploadCloud, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { MediaAsset } from '../types/caption';
import { formatTimecode } from '../utils/captionGrouper';

interface UploadZoneProps {
  media: MediaAsset | null;
  onFileSelected: (file: File) => void;
  onClearMedia: () => void;
  disabled?: boolean;
}

export function UploadZone({
  media,
  onFileSelected,
  onClearMedia,
  disabled = false,
}: UploadZoneProps) {
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || disabled) return;
    onFileSelected(files[0]);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(e.target.files);
    e.target.value = '';
  };

  const hiddenInputs = (
    <>
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={handleInputChange}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={handleInputChange}
      />
    </>
  );

  if (media) {
    const sizeMb = (media.sizeBytes / (1024 * 1024)).toFixed(1);
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-800 text-accent">
            {media.kind === 'video' ? (
              <FileVideo className="h-5 w-5" />
            ) : (
              <FileAudio className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-zinc-100">{media.name}</p>
            <p className="text-xs text-zinc-400">
              {media.kind.toUpperCase()} • {sizeMb} MB
              {media.duration > 0 ? ` • ${formatTimecode(media.duration)}` : ''}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => videoInputRef.current?.click()}
            title="Replace with a video from Gallery"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-accent/50 hover:bg-zinc-700 disabled:opacity-50"
          >
            <Film className="h-3.5 w-3.5 text-accent" />
            <span>Video</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => audioInputRef.current?.click()}
            title="Replace with an audio file"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-accent/50 hover:bg-zinc-700 disabled:opacity-50"
          >
            <Music className="h-3.5 w-3.5 text-zinc-300" />
            <span>Audio</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onClearMedia}
            aria-label="Remove media file"
            className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {hiddenInputs}
      </div>
    );
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={`group flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-3 py-4 text-center transition sm:px-5 sm:py-5 ${
        isDragging
          ? 'border-accent bg-accent/10'
          : 'border-zinc-800 bg-zinc-950/50 hover:border-zinc-700 hover:bg-zinc-900/70'
      } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
    >
      <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-700/80 bg-zinc-800/80 text-accent transition group-hover:scale-105">
        <UploadCloud className="h-5 w-5" />
      </div>
      <p className="text-xs font-semibold text-zinc-100 sm:text-sm">
        Drop your Sinhala audio or video here
      </p>
      <p className="mt-1 text-[11px] text-zinc-400 sm:text-xs">
        Supports <span className="font-mono text-zinc-300">.mp4</span>,{' '}
        <span className="font-mono text-zinc-300">.mp3</span>, and{' '}
        <span className="font-mono text-zinc-300">.wav</span> — extracted locally in browser
      </p>

      <div className="mt-3 flex w-full max-w-md flex-col gap-2 sm:flex-row sm:justify-center">
        <button
          type="button"
          disabled={disabled}
          onClick={() => videoInputRef.current?.click()}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-accent-contrast shadow-sm transition hover:bg-accent-hover disabled:opacity-50"
        >
          <Film className="h-4 w-4 shrink-0" />
          <span>Select Video (Gallery)</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => audioInputRef.current?.click()}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-xs font-bold text-zinc-100 transition hover:border-accent/50 hover:bg-zinc-700 disabled:opacity-50"
        >
          <Music className="h-4 w-4 shrink-0 text-accent" />
          <span>Select Audio</span>
        </button>
      </div>

      {hiddenInputs}
    </div>
  );
}
