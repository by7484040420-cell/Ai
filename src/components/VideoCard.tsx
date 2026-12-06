import { useState } from 'react';
import { Bookmark, Download, Film, Play, Slash, Star, Trash2 } from 'lucide-react';
import type { VideoItem } from '../types/video.ts';

interface VideoCardProps {
  video: VideoItem;
  isActive: boolean;
  isSaved: boolean;
  onPlay: (video: VideoItem) => void;
  onToggleSave: (id: string) => void;
  onRemove?: (id: string) => void;
}

export function VideoCard({
  video,
  isActive,
  isSaved,
  onPlay,
  onToggleSave,
  onRemove,
}: VideoCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const serverCount = video.servers.length;
  const downloadCount = video.downloads.length;

  return (
    <article
      className={`group flex flex-col rounded-xl bg-zinc-900/70 border transition-colors duration-200 overflow-hidden ${
        isActive
          ? 'border-rose-600/80 bg-zinc-900'
          : 'border-zinc-800/80 hover:border-zinc-700'
      }`}
    >
      <button
        type="button"
        onClick={() => onPlay(video)}
        className="relative aspect-video w-full overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        aria-label={`Watch ${video.title}`}
      >
        {video.posterUrl && !imgFailed ? (
          <img
            src={video.posterUrl}
            alt={video.title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div
            className={`flex h-full w-full flex-col justify-between bg-gradient-to-br ${video.fallbackGradient} p-4`}
          >
            <div className="flex items-center justify-between text-zinc-400">
              <Film className="h-5 w-5" aria-hidden="true" />
              <span className="font-mono-tabular text-xs">{video.year}</span>
            </div>
            <p className="font-display text-base font-semibold leading-snug text-zinc-100 line-clamp-2">
              {video.title}
            </p>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent opacity-85 transition-opacity group-hover:opacity-95" />

        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white">
            {video.isUnavailable ? (
              <>
                <Slash className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span className="text-amber-300">Embed disabled</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current text-rose-500" aria-hidden="true" />
                <span>{isActive ? 'Playing' : 'Watch'}</span>
              </>
            )}
          </span>
          <span className="font-mono-tabular text-xs text-zinc-300">{video.duration}</span>
        </div>
      </button>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div>
          <button
            type="button"
            onClick={() => onPlay(video)}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded"
          >
            <h3 className="text-sm font-semibold leading-snug text-zinc-100 line-clamp-2 group-hover:text-white">
              {video.title}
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
              {serverCount} {serverCount === 1 ? 'server' : 'servers'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800/80 pt-2">
          <div className="flex items-center gap-2">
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
              <span>{isSaved ? 'Saved' : 'Watchlist'}</span>
            </button>

            {downloadCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 font-mono-tabular">
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>{downloadCount}</span>
              </span>
            )}
          </div>

          {video.isCustom && onRemove && (
            <button
              type="button"
              onClick={() => onRemove(video.id)}
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-rose-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              aria-label={`Remove ${video.title}`}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
