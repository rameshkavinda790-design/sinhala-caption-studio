import {
  Download,
  Palette,
  Sparkles,
  Subtitles,
  Type,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EnginePanel } from './components/EnginePanel';
import { ExportPanel } from './components/ExportPanel';
import { FontControls } from './components/FontControls';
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

type EditorTabId = 'media' | 'captions' | 'fonts' | 'style' | 'export';

const STUDIO_TABS: Array<{
  id: EditorTabId;
  label: string;
  mobileLabel: string;
  icon: typeof Sparkles;
}> = [
  { id: 'media', label: 'Media / AI', mobileLabel: 'Media / AI', icon: Sparkles },
  { id: 'captions', label: 'Captions', mobileLabel: 'Captions', icon: Subtitles },
  { id: 'fonts', label: 'Fonts', mobileLabel: 'Fonts', icon: Type },
  { id: 'style', label: 'Style', mobileLabel: 'Style', icon: Palette },
  { id: 'export', label: 'Export', mobileLabel: 'Export', icon: Download },
];

export function App() {
  const [activeTab, setActiveTab] = useState<EditorTabId>('media');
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
        const grouped = regroupSegmentsByWordsPerLine(result, style.wordsPerLine);
        setSegments(grouped);
        setGlobalOffsetSec(0);
        if (grouped.length > 0) setActiveTab('captions');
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
        const grouped = regroupSegmentsByWordsPerLine(result, style.wordsPerLine);
        setSegments(grouped);
        setGlobalOffsetSec(0);
        if (grouped.length > 0) setActiveTab('captions');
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
    <div className="flex h-dvh flex-col overflow-hidden bg-zinc-950 text-zinc-100">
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

      {/* CapCut/InShot-Style Workspace: Top/Left Video Stage + Tabbed Controls Drawer */}
      <main className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col lg:grid lg:grid-cols-12 lg:gap-5 lg:px-5 lg:py-4">
        {/* Video Preview Stage (pinned at top on mobile, left/center on desktop) */}
        <div className="shrink-0 border-b border-zinc-800/80 bg-zinc-950 px-3 py-2 sm:px-4 sm:py-2.5 lg:col-span-7 lg:flex lg:min-h-0 lg:flex-col lg:justify-center lg:border-b-0 lg:bg-transparent lg:p-0">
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
        </div>

        {/* Tabbed Inspector Panel (independently scrollable drawer on mobile, right panel on desktop) */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:col-span-5 lg:rounded-2xl lg:border lg:border-zinc-800 lg:bg-zinc-900/75">
          {/* Desktop Top Tab Navigation */}
          <nav
            role="tablist"
            aria-label="Editor sections"
            className="hidden shrink-0 grid-cols-5 gap-1 border-b border-zinc-800/80 bg-zinc-950/80 p-1.5 lg:grid"
          >
            {STUDIO_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const isExport = tab.id === 'export';
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-[11px] font-semibold transition ${
                    isActive
                      ? isExport
                        ? 'bg-emerald-400 text-zinc-950 shadow-sm'
                        : 'bg-accent text-accent-contrast shadow-sm'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="truncate">{tab.label}</span>
                  {tab.id === 'captions' && segments.length > 0 && (
                    <span
                      className={`absolute right-1.5 top-1 rounded-full px-1 text-[9px] font-bold leading-tight ${
                        isActive
                          ? 'bg-black/25 text-current'
                          : 'bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      {segments.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Active Tab Content (Independently Scrollable) */}
          <div
            role="tabpanel"
            className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-4 lg:p-4"
          >
            {activeTab === 'media' && (
              <div className="space-y-3">
                <UploadZone
                  media={media}
                  onFileSelected={handleFileSelected}
                  onClearMedia={handleClearMedia}
                  disabled={isTranscribing}
                />

                <EnginePanel
                  embedded
                  engine={engine}
                  onEngineChange={(next) => {
                    setEngine(next);
                    setErrorMessage(null);
                  }}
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
              </div>
            )}

            {activeTab === 'captions' && (
              <SubtitleEditor
                embedded
                segments={segments}
                currentTime={currentTime}
                globalOffsetSec={globalOffsetSec}
                onChangeGlobalOffset={setGlobalOffsetSec}
                onChangeSegments={setSegments}
                onSeekTo={(t) => setSeekTarget(t)}
              />
            )}

            {activeTab === 'fonts' && (
              <FontControls
                embedded
                style={style}
                onChange={handleStyleChange}
                customFonts={customFonts}
                onUploadCustomFont={handleUploadCustomFont}
                onDeleteCustomFont={handleDeleteCustomFont}
              />
            )}

            {activeTab === 'style' && (
              <StyleControls
                embedded
                style={style}
                onChange={handleStyleChange}
              />
            )}

            {activeTab === 'export' && (
              <ExportPanel
                embedded
                media={media}
                segments={segments}
                style={style}
              />
            )}
          </div>
        </div>
      </main>

      {/* Mobile Sticky Bottom Navigation Bar (CapCut / InShot Style) */}
      <nav
        role="tablist"
        aria-label="Mobile studio navigation"
        className="grid shrink-0 grid-cols-5 border-t border-zinc-800/90 bg-zinc-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        {STUDIO_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const isExport = tab.id === 'export';
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-1 py-2 text-[10px] font-semibold transition ${
                isActive
                  ? isExport
                    ? 'text-emerald-400'
                    : 'text-accent'
                  : 'text-zinc-400 active:bg-zinc-900'
              }`}
            >
              {isActive && (
                <span
                  className={`absolute top-0 h-0.5 w-8 rounded-full ${
                    isExport ? 'bg-emerald-400' : 'bg-accent'
                  }`}
                />
              )}
              <div className="relative">
                <Icon className="h-4 w-4" />
                {tab.id === 'captions' && segments.length > 0 && (
                  <span
                    className={`absolute -right-2.5 -top-1.5 rounded-full px-1 text-[9px] font-bold leading-tight ${
                      isActive
                        ? 'bg-accent text-accent-contrast'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {segments.length}
                  </span>
                )}
              </div>
              <span className="truncate">{tab.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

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
