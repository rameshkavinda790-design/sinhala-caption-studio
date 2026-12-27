import { ExternalLink, ShieldCheck, X } from 'lucide-react';

interface SinhalaApiGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function SinhalaApiGuideModal({ open, onClose }: SinhalaApiGuideModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sinhala-guide-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-zinc-100 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2
              id="sinhala-guide-title"
              className="text-lg font-bold text-accent-light"
              style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
            >
              නොමිලේ Gemini API Key එකක් ගන්නේ කොහොමද?
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Free Google AI Studio API Key Setup Guide (4 Simple Steps)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol
          className="space-y-3 text-sm leading-relaxed text-zinc-200"
          style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
        >
          <li className="flex gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-contrast">
              1
            </span>
            <div className="space-y-2">
              <p>Google AI Studio වෙත යන්න:</p>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-accent-contrast transition hover:bg-accent-hover"
              >
                <span>aistudio.google.com/apikey විවෘත කරන්න</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </li>

          <li className="flex gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-contrast">
              2
            </span>
            <p>ඔබේ Google ගිණුමෙන් Sign in වෙන්න.</p>
          </li>

          <li className="flex gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-contrast">
              3
            </span>
            <p>
              <strong className="text-accent-light">&ldquo;Create API key&rdquo;</strong> button එක click කරලා ලැබෙන key එක copy කරගන්න.
            </p>
          </li>

          <li className="flex gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-contrast">
              4
            </span>
            <p>මෙතන Paste කරලා Save කරන්න.</p>
          </li>
        </ol>

        <div
          className="mt-4 space-y-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs leading-relaxed text-emerald-100"
          style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
        >
          <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>පෞද්ගලිකත්වය සහ ආරක්ෂාව (Privacy Note)</span>
          </div>
          <p>
            ඔබේ API Key එක save වෙන්නේ ඔබේම browser එක ඇතුළත (<code>localStorage</code>) පමණයි — කිසිම බාහිර server එකකට යවන්නේ නැත.
          </p>
          <p className="text-emerald-200/90">
            සටහන: Free-tier භාවිතයේදී Google විසින් සේවා වැඩිදියුණු කිරීම සඳහා audio දත්ත භාවිතා කළ හැකි බැවින්, මෙය YouTube / TikTok / Reels වැනි public content සඳහා වඩාත් සුදුසුයි.
          </p>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700"
          >
            හරි, තේරුණා (Got it)
          </button>
        </div>
      </div>
    </div>
  );
}
