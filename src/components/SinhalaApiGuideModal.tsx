import {
  ArrowLeft,
  ClipboardPaste,
  Copy,
  ExternalLink,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readClipboardApiKey } from '../services/geminiTranscribe';

interface SinhalaApiGuideModalProps {
  open: boolean;
  onClose: () => void;
  onPasteApiKey?: (key: string) => void;
}

export function SinhalaApiGuideModal({
  open,
  onClose,
  onPasteApiKey,
}: SinhalaApiGuideModalProps) {
  const onCloseRef = useRef(onClose);
  const hasPushedHistoryRef = useRef(false);
  const [pasteFeedback, setPasteFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const handleClose = useCallback(() => {
    setPasteFeedback(null);
    if (
      hasPushedHistoryRef.current &&
      typeof window !== 'undefined' &&
      (window.history.state as { sinhalaGuideModal?: boolean } | null)?.sinhalaGuideModal
    ) {
      hasPushedHistoryRef.current = false;
      window.history.back();
      return;
    }
    onCloseRef.current();
  }, []);

  const handleOneTapPaste = async () => {
    const res = await readClipboardApiKey();
    if (res.ok && res.key) {
      onPasteApiKey?.(res.key);
      setPasteFeedback({ ok: true, message: 'API Key එක paste කර save කළා!' });
      setTimeout(() => {
        handleClose();
      }, 650);
    } else {
      setPasteFeedback({ ok: false, message: res.message });
    }
  };

  // Push a clean history entry while open so phone/browser Back button closes only the modal
  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      hasPushedHistoryRef.current = false;
      return;
    }

    const currentState = window.history.state as { sinhalaGuideModal?: boolean } | null;
    if (!currentState?.sinhalaGuideModal) {
      try {
        window.history.pushState(
          {
            ...(currentState && typeof currentState === 'object' ? currentState : {}),
            sinhalaGuideModal: true,
          },
          ''
        );
        hasPushedHistoryRef.current = true;
      } catch {
        hasPushedHistoryRef.current = false;
      }
    } else {
      hasPushedHistoryRef.current = true;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onPopState = () => {
      const nextState = window.history.state as { sinhalaGuideModal?: boolean } | null;
      if (!nextState?.sinhalaGuideModal) {
        hasPushedHistoryRef.current = false;
        setPasteFeedback(null);
        onCloseRef.current();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, handleClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sinhala-guide-title"
      onClick={handleClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Non-Scrolling Modal Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-800 bg-zinc-900 p-4">
          <div className="min-w-0">
            <h2
              id="sinhala-guide-title"
              className="text-base font-bold text-accent-light sm:text-lg"
              style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
            >
              නොමිලේ Gemini API Key එකක් ගන්නේ කොහොමද?
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Free Google AI Studio API Key Guide (පියවර 5 කින් / 5 Easy Steps)
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="වසන්න (Close guide)"
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-accent/50 hover:bg-zinc-700 hover:text-zinc-100"
            style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
          >
            <X className="h-4 w-4" />
            <span>වසන්න</span>
          </button>
        </div>

        {/* Scrollable Middle Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <ol
            className="space-y-3 text-sm leading-relaxed text-zinc-200"
            style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
          >
            {/* Step 1 */}
            <li className="flex gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-contrast">
                1
              </span>
              <div className="space-y-2">
                <p>Google AI Studio වෙබ් අඩවියට යන්න:</p>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-accent-contrast transition hover:bg-accent-hover"
                >
                  <span>Open Google AI Studio (විවෘත කරන්න)</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </li>

            {/* Step 2 */}
            <li className="flex gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-contrast">
                2
              </span>
              <p>ඔබේ Google ගිණුමෙන් (Gmail) Sign in වෙන්න.</p>
            </li>

            {/* Step 3 */}
            <li className="flex gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-contrast">
                3
              </span>
              <div className="space-y-1.5">
                <p>
                  ඉහළ දකුණු කෙළවරේ (top right) ඇති{' '}
                  <strong className="text-accent-light">&ldquo;Create API key&rdquo;</strong>{' '}
                  button එක tap කරන්න.
                </p>
                <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-200">
                  සටහන: එහි <strong className="text-emerald-300">&ldquo;Billing tier: Free tier&rdquo;</strong> ලෙස පෙන්වයි නම් එය සම්පූර්ණයෙන්ම නොමිලේ වේ —{' '}
                  <strong className="text-amber-200">&ldquo;Set up billing&rdquo;</strong> click කරන්න එපා!
                </p>
              </div>
            </li>

            {/* Step 4 */}
            <li className="flex gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-contrast">
                4
              </span>
              <p>
                ඔබේ අලුත් Gemini API Key එක (උදා:{' '}
                <code className="rounded bg-zinc-800 px-1 py-0.5 text-xs text-zinc-300">
                  ...xxxx
                </code>
                ) යටින් පෙනෙන{' '}
                <span className="inline-flex items-center gap-1 rounded bg-zinc-800 px-1.5 py-0.5 text-xs font-semibold text-accent-light">
                  <Copy className="inline h-3 w-3" />
                  <span>Copy icon</span>
                </span>{' '}
                (එක මත එක ඇති කොටු දෙක) tap කර key එක copy කරගන්න.
              </p>
            </li>

            {/* Step 5 */}
            <li className="flex gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-contrast">
                5
              </span>
              <div className="space-y-2">
                <p>
                  නැවත මෙතනට ඇවිත් key එක Paste කරන්න — නැතහොත් පහත button එක tap කරන්න:
                </p>
                {onPasteApiKey && (
                  <button
                    type="button"
                    onClick={() => void handleOneTapPaste()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-accent-contrast transition hover:bg-accent-hover"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    <span>Paste Key (එක පාරින් Paste කරන්න)</span>
                  </button>
                )}
                {pasteFeedback && (
                  <p
                    className={`text-xs font-medium ${
                      pasteFeedback.ok ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {pasteFeedback.message}
                  </p>
                )}
              </div>
            </li>
          </ol>

          <div
            className="space-y-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs leading-relaxed text-emerald-100"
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
        </div>

        {/* Fixed Non-Scrolling Modal Footer */}
        <div className="shrink-0 border-t border-zinc-800 bg-zinc-900 p-4">
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-xs font-bold text-zinc-100 transition hover:border-accent/50 hover:bg-zinc-700"
            style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>හරි, තේරුණා / වසන්න (Got it)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
