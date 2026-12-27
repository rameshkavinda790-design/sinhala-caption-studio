import { FileAudio, FileVideo, UploadCloud, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { MediaAsset } from '../types/caption';
import { formatTimecode } from '../utils/captionGrouper';

interface UploadZoneProps {
  media: MediaAsset | null;
  onFileSelected: (file: File) => void;
  onClearMedia: () => void;
  disabled?: boolean;
}

const ACCEPTED_EXTENSIONS = ['.mp3', '.wav', '.mp4', '.m4a', '.webm', '.ogg'];

export function UploadZone({
  media,
  onFileSelected,
  onClearMedia,
  disabled = false,
}: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || disabled) return;
    const file = files[0];
    onFileSelected(file);
  };

  if (media) {
    const sizeMb = (media.sizeBytes / (1024 * 1024)).toFixed(1);
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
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

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
          >
            Replace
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

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS.join(',')}
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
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
      onClick={() => !disabled && inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      className={`group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
        isDragging
          ? 'border-accent bg-accent/10'
          : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-600 hover:bg-zinc-900/80'
      } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-700/80 bg-zinc-800/80 text-accent transition group-hover:scale-105">
        <UploadCloud className="h-6 w-6" />
      </div>
      <p className="text-sm font-semibold text-zinc-100">
        Drop your Sinhala audio or video here, or{' '}
        <span className="text-accent underline decoration-accent/40 underline-offset-4">
          browse file
        </span>
      </p>
      <p className="mt-1 text-xs text-zinc-400">
        Supports <span className="font-mono text-zinc-300">.mp4</span>,{' '}
        <span className="font-mono text-zinc-300">.mp3</span>, and{' '}
        <span className="font-mono text-zinc-300">.wav</span> — audio is extracted locally in your browser
      </p>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_EXTENSIONS.join(',')}
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
