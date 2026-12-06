import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Download,
  ExternalLink,
  FileText,
  Languages,
  Loader2,
  Play,
  RefreshCw,
  Server,
  Star,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { VideoItem } from '../types/video.ts';
import {
  computeLipSyncRate,
  DEMO_SINTEL_CUES,
  getBcp47ForLang,
  getVoicePitchForSpeaker,
  parseSrtOrVtt,
  pickDeviceVoice,
  STARTER_BASE_ENGLISH_CUES,
  translateSubtitleCues,
  WATCH_LANGUAGES,
  type SubtitleCue,
} from '../utils/onDeviceDub.ts';

interface TheaterPlayerProps {
  video: VideoItem;
  isSaved: boolean;
  onToggleSave: (id: string) => void;
  onToggleUnavailable: (id: string) => void;
  onOpenAiDub: (video: VideoItem) => void;
  onStartWatchParty: (video: VideoItem) => void;
  onClose: () => void;
}

export function TheaterPlayer({
  video,
  isSaved,
  onToggleSave,
  onToggleUnavailable,
  onOpenAiDub,
  onStartWatchParty,
  onClose,
}: TheaterPlayerProps) {
  const [selectedServerId, setSelectedServerId] = useState<string>(video.servers[0]?.id ?? '');
  const [selectedLang, setSelectedLang] = useState('en');
  const [lipMatchEnabled, setLipMatchEnabled] = useState(true);
  const [duckOriginal, setDuckOriginal] = useState(true);
  const [translatingLang, setTranslatingLang] = useState<string | null>(null);
  const [dubError, setDubError] = useState<string | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);

  // Per-video base English cues (from uploaded .srt, Archive .srt, or starter English track) + translated cache
  const [uploadedSrtName, setUploadedSrtName] = useState<string | null>(null);
  const [uploadedCues, setUploadedCues] = useState<SubtitleCue[] | null>(null);
  const [archiveBaseCues, setArchiveBaseCues] = useState<SubtitleCue[] | null>(null);
  const [translatedCache, setTranslatedCache] = useState<Record<string, SubtitleCue[]>>({});

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const lastTriggeredIdxRef = useRef<number>(-1);

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    lastTriggeredIdxRef.current = -1;
  }, []);

  useEffect(() => {
    setSelectedServerId(video.servers[0]?.id ?? '');
    setSelectedLang('en');
    setUploadedCues(null);
    setUploadedSrtName(null);
    setArchiveBaseCues(null);
    setTranslatedCache({});
    setDubError(null);
    setCurrentTimeSec(0);
    stopSpeech();
  }, [video.id, video.servers, stopSpeech]);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, [stopSpeech]);

  const activeServer =
    video.servers.find((s) => s.id === selectedServerId) ?? video.servers[0] ?? null;

  const dubReadyServer = useMemo(
    () => video.servers.find((s) => s.kind === 'video') ?? null,
    [video.servers]
  );

  // Active cues for the currently chosen language
  const activeCues: SubtitleCue[] | null = useMemo(() => {
    if (selectedLang === 'en') return null;
    if (uploadedCues && uploadedSrtName) {
      return translatedCache[`upload:${selectedLang}`] ?? uploadedCues;
    }
    if (video.id === 'open-sintel' && DEMO_SINTEL_CUES[selectedLang]) {
      return DEMO_SINTEL_CUES[selectedLang];
    }
    return translatedCache[`auto:${selectedLang}`] ?? null;
  }, [selectedLang, uploadedCues, uploadedSrtName, video.id, translatedCache]);

  const activeSubtitle = useMemo(() => {
    if (!activeCues) return null;
    return (
      activeCues.find(
        (c) => currentTimeSec >= c.startSec - 0.08 && currentTimeSec <= c.endSec + 0.4
      ) ?? null
    );
  }, [activeCues, currentTimeSec]);

  // Adjust original video volume when dubbed language is active
  useEffect(() => {
    const el = videoElRef.current;
    if (!el) return;
    el.volume = selectedLang !== 'en' && activeCues ? (duckOriginal ? 0.1 : 1.0) : 1.0;
  }, [selectedLang, activeCues, duckOriginal]);

  const speakCueWithLipSync = useCallback(
    (cue: SubtitleCue, langCode: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cue.spokenText);
      utterance.lang = getBcp47ForLang(langCode);
      utterance.pitch = getVoicePitchForSpeaker(cue.speaker);
      utterance.rate = lipMatchEnabled
        ? computeLipSyncRate(cue.spokenText, cue.startSec, cue.endSec, 1.0)
        : 1.0;
      const voice = pickDeviceVoice(langCode, cue.speaker);
      if (voice) {
        utterance.voice = voice;
      }
      window.speechSynthesis.speak(utterance);
    },
    [lipMatchEnabled]
  );

  const handleVideoTimeUpdate = () => {
    const el = videoElRef.current;
    if (!el) return;
    const t = el.currentTime;
    setCurrentTimeSec(t);

    if (el.paused || !activeCues || selectedLang === 'en') return;

    // Pre-trigger 80ms early to absorb Web Speech startup delay
    const idx = activeCues.findIndex(
      (cue) => t >= cue.startSec - 0.08 && t <= Math.max(cue.endSec + 0.15, cue.startSec + 1.2)
    );

    if (idx !== -1 && idx !== lastTriggeredIdxRef.current) {
      lastTriggeredIdxRef.current = idx;
      speakCueWithLipSync(activeCues[idx], selectedLang);
      return;
    }

    // Hard window cutoff: stop speaking if we moved past the active dialogue's lip window
    if (
      lastTriggeredIdxRef.current !== -1 &&
      activeCues[lastTriggeredIdxRef.current] &&
      t > activeCues[lastTriggeredIdxRef.current].endSec + 0.45 &&
      idx === -1
    ) {
      window.speechSynthesis?.cancel();
    }
  };

  const handleSelectLanguage = async (langCode: string) => {
    setDubError(null);
    stopSpeech();

    if (langCode === 'en') {
      setSelectedLang('en');
      return;
    }

    if (!activeServer || activeServer.kind !== 'video') {
      if (dubReadyServer) {
        setSelectedServerId(dubReadyServer.id);
      } else {
        setDubError(
          'Third-party iframes block browser audio control. Open Dubbing Studio to load a direct MP4 or local video file.'
        );
        return;
      }
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setDubError('Browser speech synthesis is unavailable in this environment.');
      return;
    }

    // Prime mobile SpeechSynthesis inside user click gesture
    const prime = new SpeechSynthesisUtterance(' ');
    prime.volume = 0;
    window.speechSynthesis.speak(prime);

    // 1. Sintel built-in cues
    if (!uploadedCues && video.id === 'open-sintel' && DEMO_SINTEL_CUES[langCode]) {
      setSelectedLang(langCode);
      void videoElRef.current?.play().catch(() => {});
      return;
    }

    // 2. Uploaded .SRT/.VTT cues
    if (uploadedCues) {
      const cacheKey = `upload:${langCode}`;
      if (!translatedCache[cacheKey]) {
        setTranslatingLang(langCode);
        try {
          const translated = await translateSubtitleCues(uploadedCues, langCode);
          setTranslatedCache((prev) => ({ ...prev, [cacheKey]: translated }));
        } finally {
          setTranslatingLang(null);
        }
      }
      setSelectedLang(langCode);
      void videoElRef.current?.play().catch(() => {});
      return;
    }

    // 3. Cached auto-translated cues
    const autoKey = `auto:${langCode}`;
    if (translatedCache[autoKey]) {
      setSelectedLang(langCode);
      void videoElRef.current?.play().catch(() => {});
      return;
    }

    // 4. Fetch Archive.org .srt if available or fall back to starter scene dialogue track
    setTranslatingLang(langCode);
    try {
      let baseCues = archiveBaseCues;
      if (!baseCues && video.srtUrl) {
        const srtRes = await fetch(`/api/dub/archive-srt?url=${encodeURIComponent(video.srtUrl)}`);
        if (srtRes.ok) {
          const rawSrt = await srtRes.text();
          const parsed = parseSrtOrVtt(rawSrt);
          if (parsed.length > 0) {
            baseCues = parsed;
            setArchiveBaseCues(parsed);
          }
        }
      }

      if (!baseCues) {
        baseCues = STARTER_BASE_ENGLISH_CUES[video.id] ?? null;
      }

      if (!baseCues || baseCues.length === 0) {
        setDubError(
          'No built-in subtitle track for this title yet. Click "Load .SRT / .VTT" below to translate & dub any subtitle file.'
        );
        return;
      }

      const translated = await translateSubtitleCues(baseCues, langCode);
      setTranslatedCache((prev) => ({ ...prev, [autoKey]: translated }));
      setSelectedLang(langCode);
      void videoElRef.current?.play().catch(() => {});
    } catch {
      setDubError('Unable to prepare translated voice track. Try loading a local .srt file.');
    } finally {
      setTranslatingLang(null);
    }
  };

  const handleSubtitleUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const parsed = parseSrtOrVtt(reader.result);
      if (parsed.length === 0) {
        setDubError('Could not read valid timestamps from that .srt or .vtt file.');
        return;
      }
      setUploadedCues(parsed);
      setUploadedSrtName(file.name);
      setTranslatedCache({});
      setSelectedLang('en');
      setDubError(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <section
      aria-label="Video player and details"
      className="rounded-2xl border border-zinc-800 bg-zinc-900/90 overflow-hidden"
    >
      {/* Multi-Server Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950/70 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 mr-1">
            <Server className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Servers:</span>
          </span>
          {video.servers.map((srv, idx) => {
            const isSelected = activeServer?.id === srv.id;
            return (
              <button
                key={srv.id}
                type="button"
                onClick={() => {
                  stopSpeech();
                  setSelectedServerId(srv.id);
                  if (srv.kind !== 'video') setSelectedLang('en');
                }}
                className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'border-rose-500 bg-rose-600 text-white'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                {srv.label || `Server ${idx + 1}`}
                {srv.quality ? ` (${srv.quality})` : ''}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              stopSpeech();
              onStartWatchParty(video);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/60 transition-colors whitespace-nowrap shrink-0"
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Watch Party</span>
          </button>

          <button
            type="button"
            onClick={() => {
              stopSpeech();
              onClose();
            }}
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors"
            aria-label="Close video player"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 16:9 Stage */}
      <div className="relative aspect-video w-full bg-black">
        {!activeServer || video.isUnavailable ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-4 p-6 text-center">
            <AlertTriangle className="h-10 w-10 text-amber-400" aria-hidden="true" />
            <div className="max-w-md space-y-1.5">
              <h2 className="text-lg font-semibold text-zinc-100">
                {activeServer ? 'Embed Disabled or Marked Unavailable' : 'No Embed Server Configured'}
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed">
                {video.servers.length > 1
                  ? 'Try switching to another server above, restore this embed, or open the source page.'
                  : 'This source may have disabled embedding. You can restore it or open the source link externally.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {video.isUnavailable && (
                <button
                  type="button"
                  onClick={() => onToggleUnavailable(video.id)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Try Embed Again</span>
                </button>
              )}
              {activeServer && (
                <a
                  href={activeServer.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white hover:bg-rose-500 transition-colors whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open Source</span>
                </a>
              )}
            </div>
          </div>
        ) : activeServer.kind === 'video' ? (
          <>
            <video
              ref={videoElRef}
              key={activeServer.id}
              src={activeServer.embedUrl}
              controls
              playsInline
              onTimeUpdate={handleVideoTimeUpdate}
              onPause={() => window.speechSynthesis?.cancel()}
              onEnded={() => window.speechSynthesis?.cancel()}
              onSeeked={stopSpeech}
              className="h-full w-full object-contain"
            />

            {activeSubtitle && selectedLang !== 'en' && (
              <div className="pointer-events-none absolute inset-x-4 bottom-14 flex justify-center">
                <div className="rounded-xl bg-black/85 px-4 py-2 text-center backdrop-blur-sm border border-zinc-700/60 max-w-xl">
                  <p className="text-sm font-medium text-white">{activeSubtitle.spokenText}</p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">{activeSubtitle.originalText}</p>
                </div>
              </div>
            )}
          </>
        ) : (
          <iframe
            key={activeServer.id}
            src={activeServer.embedUrl}
            title={`${video.title} — ${activeServer.label}`}
            className="h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        )}
      </div>

      {/* Universal In-Player Language Switcher & Lip-Match Voice Bar */}
      <div className="border-b border-zinc-800 bg-zinc-950/80 px-4 py-4 sm:px-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200 flex items-center gap-2">
              <Languages className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
              <span>Watch in Your Language (Lip-Timed Sync)</span>
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              {activeServer?.kind === 'video'
                ? uploadedSrtName
                  ? `Using uploaded subtitle track: ${uploadedSrtName}`
                  : 'Auto-adapts speaking speed & character pitch to fit actor dialogue windows.'
                : dubReadyServer
                ? 'Switch to the Direct MP4 (Dub-Ready) server or click any language below to dub.'
                : 'External iframe embeds lock audio; use Dubbing Studio with a local MP4 or direct link.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeServer?.kind === 'video' && (
              <>
                <button
                  type="button"
                  onClick={() => setLipMatchEnabled((v) => !v)}
                  className={`min-h-[36px] rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    lipMatchEnabled
                      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {lipMatchEnabled ? 'Lip-Timing Sync: ON' : 'Lip-Timing Sync: OFF'}
                </button>

                <button
                  type="button"
                  onClick={() => setDuckOriginal((d) => !d)}
                  aria-label="Toggle original audio ducking"
                  title={duckOriginal ? 'Original audio at 10%' : 'Original audio at 100%'}
                  className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border transition-colors ${
                    duckOriginal
                      ? 'border-zinc-700 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {duckOriginal ? (
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>

                <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{uploadedSrtName ? 'Change .SRT' : 'Load .SRT / .VTT'}</span>
                  <input
                    type="file"
                    accept=".srt,.vtt,text/vtt"
                    onChange={handleSubtitleUpload}
                    className="sr-only"
                  />
                </label>
              </>
            )}
          </div>
        </div>

        {activeServer?.kind === 'video' || dubReadyServer ? (
          <div className="flex flex-wrap items-center gap-2">
            {WATCH_LANGUAGES.map((lang) => {
              const isCurrent = selectedLang === lang.code;
              const isBusy = translatingLang === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  disabled={Boolean(translatingLang)}
                  onClick={() => handleSelectLanguage(lang.code)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isCurrent
                      ? 'border-rose-500 bg-rose-600 text-white'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800'
                  } disabled:opacity-50`}
                >
                  {isBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : isCurrent ? (
                    <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                  ) : (
                    <Languages className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                  )}
                  <span>{lang.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenAiDub(video)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
            >
              <Languages className="h-4 w-4" aria-hidden="true" />
              <span>Open in Dubbing Studio (Use Local MP4 / Direct URL)</span>
            </button>
          </div>
        )}

        {dubError && (
          <p
            role="alert"
            className="rounded-lg border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-200"
          >
            {dubError}
          </p>
        )}
      </div>

      {/* Movie Metadata & Action Controls */}
      <div className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2 min-w-0">
            <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug">
              {video.title}
            </h2>

            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span className="font-mono-tabular text-zinc-200">{video.year}</span>
              {video.rating && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-amber-400 font-mono-tabular">
                    <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>IMDb {video.rating}</span>
                  </span>
                </>
              )}
              {video.imdbId && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-zinc-500">{video.imdbId}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{video.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{video.duration}</span>
            </div>

            {video.description && (
              <p className="text-sm text-zinc-300 leading-relaxed max-w-3xl">
                {video.description}
              </p>
            )}

            {(video.director || video.cast) && (
              <div className="pt-1 flex flex-wrap gap-x-6 gap-y-1 text-xs text-zinc-400">
                {video.director && (
                  <span>
                    <strong className="text-zinc-200 font-medium">Director:</strong> {video.director}
                  </span>
                )}
                {video.cast && (
                  <span>
                    <strong className="text-zinc-200 font-medium">Cast:</strong> {video.cast}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleSave(video.id)}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                isSaved
                  ? 'border-rose-500/40 bg-rose-950/40 text-rose-300 hover:bg-rose-950/60'
                  : 'border-zinc-700 bg-zinc-800/80 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              <span>{isSaved ? 'Saved' : 'Watchlist'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopSpeech();
                onStartWatchParty(video);
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-950/50 transition-colors whitespace-nowrap shrink-0"
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Watch Party</span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopSpeech();
                onOpenAiDub(video);
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Languages className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
              <span>Full Dub Studio</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleUnavailable(video.id)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{video.isUnavailable ? 'Restore Embed' : 'Mark Unavailable'}</span>
            </button>

            {activeServer && (
              <a
                href={activeServer.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Source</span>
              </a>
            )}
          </div>
        </div>

        {/* Downloads Section */}
        <div className="border-t border-zinc-800 pt-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Open-License Downloads</h3>
            <span className="font-mono-tabular text-xs text-zinc-500">
              {video.downloads.length} {video.downloads.length === 1 ? 'link' : 'links'}
            </span>
          </div>

          {video.downloads.length > 0 ? (
            <div className="divide-y divide-zinc-800/80 rounded-xl border border-zinc-800 bg-zinc-950/60">
              {video.downloads.map((dl) => (
                <div
                  key={dl.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-medium text-zinc-100">{dl.label}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      <span className="font-mono-tabular">{dl.quality}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{dl.format}</span>
                      {dl.size && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{dl.size}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{dl.license}</span>
                    </div>
                  </div>

                  <a
                    href={dl.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-zinc-800 px-4 py-2 text-xs font-medium text-white hover:bg-rose-600 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download</span>
                  </a>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-500">
              No direct download mirrors attached for this entry. Admins can add open-license
              mirrors in the Admin Panel.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
