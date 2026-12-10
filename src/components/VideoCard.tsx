import { useState } from 'react';
import { Bookmark, Download, Film, Play, Slash, Star, Trash2, Users } from 'lucide-react';
import type { VideoItem } from '../types/video.ts';
import { optimizePosterUrl } from '../utils/appRuntime.ts';
import { isLiveStreamItem, sanitizeDisplayTitle } from '../utils/brandSanitizer.ts';
import { OpenFrameEmblem } from './OpenFrameLogo.tsx';

interface VideoCardProps {
  video: VideoItem;
  isActive: boolean;
  isSaved: boolean;
  dataSaver?: boolean;
  onPlay: (video: VideoItem) => void;
  onToggleSave: (id: string) => void;
  onWatchParty?: (video: VideoItem) => void;
  onDownload?: (video: VideoItem) => void;
  onRemove?: (id: string) => void;
}

export function VideoCard({
  video,
  isActive,
  isSaved,
  dataSaver = false,
  onPlay,
  onToggleSave,
  onWatchParty,
  onDownload,
  onRemove,
}: VideoCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const posterSrc = optimizePosterUrl(video.posterUrl, dataSaver);
  const serverCount = video.servers.length;
  const displayTitle = sanitizeDisplayTitle(video.title);
  const isLive = isLiveStreamItem(video.duration, video.category);

  return (
    <article
      className={`group flex flex-col rounded-2xl cp-card-surface border transition-all duration-200 overflow-hidden ${
        isActive
          ? 'border-rose-500 shadow-[0_14px_34px_-12px_rgba(225,29,72,0.5)]'
          : 'border-white/[0.08] hover:border-rose-500/45 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-14px_rgba(0,0,0,0.85)]'
      }`}
    >
      <button
        type="button"
        onClick={() => onPlay(video)}
        className="relative aspect-video w-full overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        aria-label={`Watch ${displayTitle}`}
      >
        {posterSrc && !imgFailed ? (
          <img
            src={posterSrc}
            alt={displayTitle}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
          />
        ) : (
          <div
            className={`flex h-full w-full flex-col justify-between bg-gradient-to-br ${video.fallbackGradient} p-4`}
          >
            <div className="flex items-center justify-between text-zinc-300/80">
              <Film className="h-5 w-5" aria-hidden="true" />
              <span className="font-mono-tabular text-xs">{video.year}</span>
            </div>
            <p className="font-display text-sm sm:text-base font-semibold leading-snug text-zinc-100 line-clamp-2">
              {displayTitle}
            </p>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#08080c] via-black/25 to-transparent opacity-90 transition-opacity group-hover:opacity-95" />

        {/* Centered Signature Play Prism on Hover / Active */}
        <div
          className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-all duration-200 ${
            isActive
              ? 'opacity-100 scale-100'
              : 'opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-400/50 bg-zinc-950/85 shadow-[0_10px_28px_rgba(225,29,72,0.5)] backdrop-blur-md">
            <OpenFrameEmblem className="h-8 w-8" />
          </div>
        </div>

        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-white drop-shadow">
            {video.isUnavailable ? (
              <>
                <Slash className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span className="text-amber-300">Paused</span>
              </>
            ) : isLive ? (
              <>
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
                <span className="text-rose-300">
                  {isActive ? 'Playing Live' : 'Live'}
                </span>
              </>
            ) : (
              <>
                <Play className="h-3 w-3 fill-rose-500 text-rose-500" aria-hidden="true" />
                <span>{isActive ? 'Playing' : 'Play'}</span>
              </>
            )}
          </span>
          <span className="font-mono-tabular text-[11px] font-medium text-zinc-200 drop-shadow">
            {isLive ? '24x7' : video.duration}
          </span>
        </div>
      </button>

      <div className="flex flex-1 flex-col justify-between gap-2.5 p-3 sm:p-3.5">
        <div>
          <button
            type="button"
            onClick={() => onPlay(video)}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded"
          >
            <h3 className="text-xs sm:text-sm font-semibold leading-snug text-zinc-100 line-clamp-2 group-hover:text-white">
              {displayTitle}
            </h3>
          </button>

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
            <span className="font-mono-tabular">{video.year}</span>
            {video.rating && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-amber-400 font-mono-tabular">
                  <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span>{video.rating}</span>
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[100px]">{video.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular text-zinc-500">
              {serverCount} {serverCount === 1 ? 'feed' : 'feeds'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 border-t border-white/[0.06] pt-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleSave(video.id)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 px-3 text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                isSaved
                  ? 'cp-btn-primary'
                  : 'cp-btn-glass text-zinc-300'
              }`}
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>

            {onWatchParty && (
              <button
                type="button"
                onClick={() => onWatchParty(video)}
                className="cp-btn-emerald inline-flex min-h-[38px] items-center gap-1.5 px-3 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                title="Watch together with friends or family"
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Party</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            {onDownload && !isLive && (
              <button
                type="button"
                onClick={() => onDownload(video)}
                className="cp-btn-glass inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-300 hover:text-rose-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                aria-label={`Download ${displayTitle} to mobile`}
                title="Download MP4 to mobile files"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            {video.isCustom && onRemove && (
              <button
                type="button"
                onClick={() => onRemove(video.id)}
                className="cp-btn-glass inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-400 hover:text-rose-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                aria-label={`Remove ${displayTitle}`}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
