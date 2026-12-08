import { useState } from 'react';
import { Bookmark, Download, Eye, Film, Slash, Star, Trash2, Users } from 'lucide-react';
import type { VideoItem } from '../types/video.ts';
import { optimizePosterUrl } from '../utils/appRuntime.ts';
import { isLiveStreamItem, sanitizeDisplayTitle } from '../utils/brandSanitizer.ts';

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
      className={`group flex flex-col rounded-xl bg-zinc-900/75 border transition-colors duration-200 overflow-hidden ${
        isActive
          ? 'border-rose-500/90 bg-zinc-900'
          : 'border-zinc-800/80 hover:border-zinc-700'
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
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div
            className={`flex h-full w-full flex-col justify-between bg-gradient-to-br ${video.fallbackGradient} p-4`}
          >
            <div className="flex items-center justify-between text-zinc-400">
              <Film className="h-5 w-5" aria-hidden="true" />
              <span className="font-mono-tabular text-xs">{video.year}</span>
            </div>
            <p className="font-display text-sm sm:text-base font-semibold leading-snug text-zinc-100 line-clamp-2">
              {displayTitle}
            </p>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent opacity-90 transition-opacity group-hover:opacity-100" />

        <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-white">
            {video.isUnavailable ? (
              <>
                <Slash className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span className="text-amber-300">Feed paused</span>
              </>
            ) : isLive ? (
              <>
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
                <span className="font-semibold text-rose-300">
                  {isActive ? 'Watching Live' : 'Watch Live'}
                </span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                <span>{isActive ? 'Watching' : 'Watch'}</span>
              </>
            )}
          </span>
          <span className="font-mono-tabular text-[11px] text-zinc-300">
            {isLive ? '24x7' : video.duration}
          </span>
        </div>
      </button>

      <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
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

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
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
            <span>{video.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular text-zinc-500">
              {serverCount} {serverCount === 1 ? 'feed' : 'feeds'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800/80 pt-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleSave(video.id)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 px-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                isSaved
                  ? 'text-rose-400 hover:bg-rose-950/40'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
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
                className="inline-flex min-h-[40px] items-center gap-1.5 px-2.5 text-xs font-medium text-zinc-400 rounded-lg hover:bg-zinc-800 hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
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
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-rose-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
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
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-rose-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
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

