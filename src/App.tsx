import { MessageSquare } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EnginePanel } from './components/EnginePanel';
import { ExportPanel } from './components/ExportPanel';
import { Header } from './components/Header';
import { SinhalaApiGuideModal } from './components/SinhalaApiGuideModal';
import { StyleControls } from './components/StyleControls';
import { SubtitleEditor } from './components/SubtitleEditor';
import { UploadZone } from './components/UploadZone';
import { VideoPreview } from './components/VideoPreview';
import {
  loadSavedGeminiKey,
  saveGeminiKey,
  transcribeWithGemini,
} from './services/geminiTranscribe';
import { transcribeWithWhisper } from './services/whisperClient';
import type {
  AccentThemeId,
  CaptionSegment,
  CaptionStyle,
  CustomFontAsset,
  EngineMode,
  MediaAsset,
  WhisperModelId,
  WhisperProgressState,
} from './types/caption';
import { extractMono16kAudio } from './utils/audioExtractor';
import { regroupSegmentsByWordsPerLine } from './utils/captionGrouper';
import {
  deleteStoredCustomFont,
  loadCustomFontsIntoDocument,
  registerCustomFontFile,
} from './utils/customFontStorage';
import { downloadSrtFile } from './utils/srtExporter';
import { loadSavedCaptionStyle, saveCaptionStyle } from './utils/styleStorage';
import {
  applyAccentTheme,
  loadSavedAccentTheme,
  saveAccentTheme,
} from './utils/themeStorage';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [accentTheme, setAccentTheme] = useState<AccentThemeId>(() => loadSavedAccentTheme());
  const [engine, setEngine] = useState<EngineMode>('gemini');
  const [apiKey, setApiKey] = useState<string>(() => loadSavedGeminiKey());
  const [guideOpen, setGuideOpen] = useState(false);

  const [whisperModel, setWhisperModel] = useState<WhisperModelId>(
    'onnx-community/whisper-small'
  );
  const [whisperProgress, setWhisperProgress] = useState<WhisperProgressState>({
    phase: 'idle',
    progress: 0,
    message: '',
  });

  const [media, setMedia] = useState<MediaAsset | null>(null);
  const [segments, setSegments] = useState<CaptionSegment[]>([]);
  const [globalOffsetSec, setGlobalOffsetSec] = useState(0);
  const [style, setStyle] = useState<CaptionStyle>(() => loadSavedCaptionStyle());
  const [customFonts, setCustomFonts] = useState<CustomFontAsset[]>([]);

  useEffect(() => {
    void loadCustomFontsIntoDocument().then((loaded) => {
      setCustomFonts(loaded);
      setStyle((prev) => {
        if (
          prev.fontFamily.startsWith('CustomSinhala_') &&
          !loaded.some((item) => item.family === prev.fontFamily)
        ) {
          return { ...prev, fontFamily: 'Noto Sans Sinhala' };
        }
        return prev;
      });
    });
  }, []);

  const handleUploadCustomFont = useCallback(async (file: File) => {
    const asset = await registerCustomFontFile(file);
    setCustomFonts((prev) => [asset, ...prev]);
    setStyle((prev) => ({ ...prev, fontFamily: asset.family }));
  }, []);

  const handleDeleteCustomFont = useCallback(async (font: CustomFontAsset) => {
    await deleteStoredCustomFont(font);
    setCustomFonts((prev) => prev.filter((item) => item.id !== font.id));
    setStyle((prev) =>
      prev.fontFamily === font.family
        ? { ...prev, fontFamily: 'Noto Sans Sinhala' }
        : prev
    );
  }, []);

  useEffect(() => {
    applyAccentTheme(accentTheme);
    saveAccentTheme(accentTheme);
  }, [accentTheme]);

  useEffect(() => {
    saveCaptionStyle(style);
  }, [style]);

  const handleStyleChange = useCallback(
    (next: CaptionStyle) => {
      if (next.wordsPerLine !== style.wordsPerLine && segments.length > 0) {
        setSegments((prev) => regroupSegmentsByWordsPerLine(prev, next.wordsPerLine));
      }
      setStyle(next);
    },
    [segments.length, style.wordsPerLine]
  );

  const [currentTime, setCurrentTime] = useState(0);
  const [seekTarget, setSeekTarget] = useState<number | null>(null);

  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcribeStatus, setTranscribeStatus] = useState('');
  const [transcribePercent, setTranscribePercent] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Revoke previous Blob URL whenever media changes or unmounts to protect 8GB RAM
  useEffect(() => {
    return () => {
      if (media?.objectUrl) {
        URL.revokeObjectURL(media.objectUrl);
      }
    };
  }, [media]);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const handleFileSelected = useCallback((file: File) => {
    setErrorMessage(null);
    const isVideo =
      file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(file.name);
    const objectUrl = URL.createObjectURL(file);

    const probe = document.createElement(isVideo ? 'video' : 'audio');
    probe.preload = 'metadata';
    probe.src = objectUrl;
    probe.onloadedmetadata = () => {
      const videoProbe = isVideo ? (probe as HTMLVideoElement) : null;
      setMedia({
        file,
        name: file.name,
        sizeBytes: file.size,
        kind: isVideo ? 'video' : 'audio',
        objectUrl,
        duration: Number.isFinite(probe.duration) ? probe.duration : 0,
        width: videoProbe?.videoWidth || undefined,
        height: videoProbe?.videoHeight || undefined,
      });
    };
    probe.onerror = () => {
      setMedia({
        file,
        name: file.name,
        sizeBytes: file.size,
        kind: isVideo ? 'video' : 'audio',
        objectUrl,
        duration: 0,
      });
    };

    setSegments([]);
    setGlobalOffsetSec(0);
    setCurrentTime(0);
    setSeekTarget(0);
  }, []);

  const handleClearMedia = () => {
    setMedia(null);
    setSegments([]);
    setGlobalOffsetSec(0);
    setCurrentTime(0);
    setErrorMessage(null);
  };

  const handleStartTranscribe = async () => {
    if (!media) return;
    setErrorMessage(null);
    setIsTranscribing(true);
    setTranscribePercent(5);
    setTranscribeStatus('Extracting audio track locally...');

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const extracted = await extractMono16kAudio(media.file, (msg) => {
        setTranscribeStatus(msg);
      });

      if (controller.signal.aborted) return;

      if (engine === 'gemini') {
        saveGeminiKey(apiKey);
        const result = await transcribeWithGemini(
          apiKey,
          extracted.samples,
          extracted.sampleRate,
          (status, pct) => {
            setTranscribeStatus(status);
            setTranscribePercent(pct);
          },
          controller.signal
        );
        setSegments(regroupSegmentsByWordsPerLine(result, style.wordsPerLine));
        setGlobalOffsetSec(0);
      } else {
        setTranscribePercent(15);
        setTranscribeStatus('Initializing In-Browser Whisper (Sinhala)...');
        const { segments: result } = await transcribeWithWhisper(
          whisperModel,
          extracted.samples,
          (wp) => {
            setWhisperProgress(wp);
            setTranscribeStatus(wp.message);
            if (wp.phase === 'downloading') {
              setTranscribePercent(Math.max(15, Math.round(wp.progress * 0.7)));
            } else if (wp.phase === 'transcribing') {
              setTranscribePercent(82);
            } else if (wp.phase === 'ready') {
              setTranscribePercent(100);
            }
          },
          controller.signal
        );
        setSegments(regroupSegmentsByWordsPerLine(result, style.wordsPerLine));
        setGlobalOffsetSec(0);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMessage(
          err instanceof Error ? err.message : 'Transcription failed. Please try again.'
        );
      }
    } finally {
      abortControllerRef.current = null;
      setIsTranscribing(false);
    }
  };

  const handleCancelTranscribe = () => {
    abortControllerRef.current?.abort();
    setIsTranscribing(false);
    setTranscribeStatus('');
  };

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <Header
        engine={engine}
        onEngineChange={(next) => {
          setEngine(next);
          setErrorMessage(null);
        }}
        accentTheme={accentTheme}
        onAccentThemeChange={setAccentTheme}
        canInstallPwa={Boolean(installPrompt)}
        onInstallPwa={handleInstallPwa}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-5 sm:px-6">
        <UploadZone
          media={media}
          onFileSelected={handleFileSelected}
          onClearMedia={handleClearMedia}
          disabled={isTranscribing}
        />

        <EnginePanel
          engine={engine}
          apiKey={apiKey}
          onApiKeyChange={(nextKey) => {
            setApiKey(nextKey);
            saveGeminiKey(nextKey);
          }}
          onSaveApiKey={() => saveGeminiKey(apiKey)}
          onOpenGuide={() => setGuideOpen(true)}
          whisperModel={whisperModel}
          onWhisperModelChange={setWhisperModel}
          whisperProgress={whisperProgress}
          hasMedia={Boolean(media)}
          isTranscribing={isTranscribing}
          transcribeStatus={transcribeStatus}
          transcribePercent={transcribePercent}
          errorMessage={errorMessage}
          onStartTranscribe={handleStartTranscribe}
          onCancelTranscribe={handleCancelTranscribe}
        />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left column: Live preview + style controls */}
          <div className="space-y-5 lg:col-span-7">
            <VideoPreview
              media={media}
              segments={segments}
              style={style}
              onPositionChange={(horizontalPosition, verticalPosition) =>
                setStyle((prev) => ({ ...prev, horizontalPosition, verticalPosition }))
              }
              onQuickExportSrt={() =>
                downloadSrtFile(segments, media?.name ?? 'sinhala-captions')
              }
              currentTime={currentTime}
              onTimeUpdate={setCurrentTime}
              seekTarget={seekTarget}
              onSeekHandled={() => setSeekTarget(null)}
            />

            <StyleControls
              style={style}
              onChange={handleStyleChange}
              customFonts={customFonts}
              onUploadCustomFont={handleUploadCustomFont}
              onDeleteCustomFont={handleDeleteCustomFont}
            />
          </div>

          {/* Right column: Inline Sinhala subtitle editor + export */}
          <div className="space-y-5 lg:col-span-5">
            <SubtitleEditor
              segments={segments}
              currentTime={currentTime}
              globalOffsetSec={globalOffsetSec}
              onChangeGlobalOffset={setGlobalOffsetSec}
              onChangeSegments={setSegments}
              onSeekTo={(t) => setSeekTarget(t)}
            />

            <ExportPanel media={media} segments={segments} style={style} />
          </div>
        </div>
      </main>

      <footer className="border-t border-zinc-800/80 bg-zinc-950/90">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-4 text-xs text-zinc-500 sm:flex-row sm:px-6">
          <p className="text-center sm:text-left">
            Sinhala Caption Studio — 100% Client-Side • Zero Server Cost
          </p>

          <button
            type="button"
            data-tally-open="peGxMP"
            data-tally-layout="modal"
            data-tally-width="400"
            data-tally-auto-close="2000"
            data-tally-hide-title="1"
            data-tally-overlay="1"
            style={{ fontFamily: '"Noto Sans Sinhala", sans-serif' }}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:border-accent/50 hover:bg-zinc-800 hover:text-accent-light"
          >
            <MessageSquare className="h-3.5 w-3.5 text-accent" />
            <span>අදහස් / Feedback</span>
          </button>
        </div>
      </footer>

      <SinhalaApiGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onPasteApiKey={(pasted) => {
          setApiKey(pasted);
          saveGeminiKey(pasted);
        }}
      />
    </div>
  );
}

export default App;
