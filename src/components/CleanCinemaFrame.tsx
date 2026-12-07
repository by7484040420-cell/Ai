import { useState } from 'react';
import { Crop, ShieldCheck } from 'lucide-react';
import { optimizeEmbedUrl } from '../utils/appRuntime.ts';
import { isLiveStreamItem, sanitizeDisplayTitle } from '../utils/brandSanitizer.ts';

interface CleanCinemaFrameProps {
  embedUrl: string;
  title: string;
  category?: string;
  duration?: string;
  dataSaver?: boolean;
  compact?: boolean;
}

export function CleanCinemaFrame({
  embedUrl,
  title,
  category = '',
  duration = '',
  dataSaver = false,
  compact = false,
}: CleanCinemaFrameProps) {
  const [shieldActive, setShieldActive] = useState(true);
  const [tvCornerCrop, setTvCornerCrop] = useState(false);

  const cleanTitle = sanitizeDisplayTitle(title);
  const isLive = isLiveStreamItem(duration, category);
  const src = optimizeEmbedUrl(embedUrl, dataSaver);
  const isYouTubeEmbed =
    embedUrl.includes('youtube-nocookie.com') || embedUrl.includes('youtube.com');

  return (
    <div className="relative h-full w-full overflow-hidden bg-black select-none">
      <iframe
        key={`${embedUrl}-${dataSaver ? 'low' : 'hd'}`}
        src={src}
        title={cleanTitle}
        className={`h-full w-full border-0 transition-transform duration-300 ${
          tvCornerCrop ? 'scale-[1.10]' : 'scale-100'
        }`}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />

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
      {shieldActive && isYouTubeEmbed && (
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
