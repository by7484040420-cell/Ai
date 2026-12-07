import { useState } from 'react';
import { AlertTriangle, Crop, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { optimizeEmbedUrl } from '../utils/appRuntime.ts';
import { isLiveStreamItem, sanitizeDisplayTitle } from '../utils/brandSanitizer.ts';

interface CleanCinemaFrameProps {
  embedUrl: string;
  title: string;
  category?: string;
  duration?: string;
  dataSaver?: boolean;
  compact?: boolean;
  embedBlocked?: boolean;
  resolvingMirror?: boolean;
  onSwitchMirror?: () => void;
}

export function CleanCinemaFrame({
  embedUrl,
  title,
  category = '',
  duration = '',
  dataSaver = false,
  compact = false,
  embedBlocked = false,
  resolvingMirror = false,
  onSwitchMirror,
}: CleanCinemaFrameProps) {
  const [shieldActive, setShieldActive] = useState(true);
  const [tvCornerCrop, setTvCornerCrop] = useState(false);
  const [frameErrored, setFrameErrored] = useState(false);

  const cleanTitle = sanitizeDisplayTitle(title);
  const isLive = isLiveStreamItem(duration, category);
  const src = optimizeEmbedUrl(embedUrl, dataSaver);
  const isYouTubeEmbed =
    embedUrl.includes('youtube-nocookie.com') || embedUrl.includes('youtube.com');

  const showBlockedRecovery = embedBlocked || frameErrored;

  return (
    <div className="relative h-full w-full overflow-hidden bg-black select-none">
      {showBlockedRecovery ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-zinc-950 p-6 text-center">
          {resolvingMirror ? (
            <>
              <Loader2 className="h-9 w-9 animate-spin text-rose-500" aria-hidden="true" />
              <p className="text-sm font-semibold text-white">
                Primary iframe blocked — switching to Direct / Backup stream...
              </p>
            </>
          ) : (
            <>
              <AlertTriangle className="h-9 w-9 text-amber-400" aria-hidden="true" />
              <p className="text-sm font-semibold text-white max-w-md">
                This embed is restricted by the host. Switch to a backup mirror or direct stream.
              </p>
              {onSwitchMirror && (
                <button
                  type="button"
                  onClick={() => {
                    setFrameErrored(false);
                    onSwitchMirror();
                  }}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Auto-Load Working Mirror</span>
                </button>
              )}
            </>
          )}
        </div>
      ) : (
        <iframe
          key={`${embedUrl}-${dataSaver ? 'low' : 'hd'}`}
          src={src}
          title={cleanTitle}
          onError={() => setFrameErrored(true)}
          className={`h-full w-full border-0 transition-transform duration-300 ${
            tvCornerCrop ? 'scale-[1.10]' : 'scale-100'
          }`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      )}

      {/* Top Channel & Uploader Title Shield (Hides external channel logo, name, share & Watch Later) */}
      {shieldActive && (
        <div
          className={`pointer-events-auto absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 bg-gradient-to-b from-black via-black/90 to-transparent px-3.5 ${
            compact ? 'h-10 pt-0.5' : 'h-12 sm:h-14 pt-1'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {isLive && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-rose-400 whitespace-nowrap shrink-0">
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
                <span>LIVE</span>
              </span>
            )}
            <p className="truncate text-xs sm:text-sm font-semibold text-zinc-100 drop-shadow">
              {cleanTitle}
            </p>
          </div>

          {!compact && (
            <div className="flex items-center gap-1.5 shrink-0">
              {onSwitchMirror && (
                <button
                  type="button"
                  onClick={onSwitchMirror}
                  disabled={resolvingMirror}
                  title="Switch to Direct Link or Backup Mirror if video stalls"
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-white/15 bg-black/70 px-2 py-0.5 text-[10px] font-medium text-amber-300 hover:text-white transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {resolvingMirror ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">Backup / Direct</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setTvCornerCrop((v) => !v)}
                title="Crop corner TV watermarks"
                className={`inline-flex min-h-[28px] items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                  tvCornerCrop
                    ? 'border-rose-500/60 bg-rose-600/80 text-white'
                    : 'border-white/15 bg-black/70 text-zinc-300 hover:text-white'
                }`}
              >
                <Crop className="h-3 w-3" aria-hidden="true" />
                <span className="hidden sm:inline">{tvCornerCrop ? 'Crop ON' : 'Crop Logo'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShieldActive(false)}
                title="Clean Cinema Shield active"
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-white/15 bg-black/70 px-2 py-0.5 text-[10px] font-medium text-emerald-300 hover:text-white transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                <span className="hidden sm:inline">Clean</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Bottom-right player watermark & external-click shield (preserves Play/Pause, Seek & Fullscreen) */}
      {shieldActive && isYouTubeEmbed && !showBlockedRecovery && (
        <div
          aria-hidden="true"
          className={`pointer-events-auto absolute z-10 flex items-center justify-center rounded-md bg-zinc-950/95 border border-white/10 ${
            compact
              ? 'bottom-[3px] right-[40px] h-[34px] w-[72px]'
              : 'bottom-[3px] right-[44px] h-[36px] w-[78px]'
          }`}
        >
          <span className="font-display text-[9px] font-bold tracking-[0.16em] text-zinc-300">
            OPENFRAME
          </span>
        </div>
      )}

      {!shieldActive && !compact && (
        <button
          type="button"
          onClick={() => setShieldActive(true)}
          className="absolute right-3 top-3 z-10 inline-flex min-h-[28px] items-center gap-1 rounded-md border border-white/15 bg-black/75 px-2.5 py-1 text-[10px] font-medium text-zinc-300 hover:text-white"
        >
          <ShieldCheck className="h-3 w-3 text-rose-400" aria-hidden="true" />
          <span>Hide Channel/Logo</span>
        </button>
      )}
    </div>
  );
}
