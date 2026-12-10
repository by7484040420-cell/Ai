import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Pause, Play, Plus } from 'lucide-react';
import type { VideoItem } from '../types/video.ts';
import { VideoCard } from './VideoCard.tsx';

interface CinemaCarouselShelfProps {
  title: string;
  items: VideoItem[];
  activeVideoId: string | null;
  watchlistIds: string[];
  dataSaver?: boolean;
  autoSlideDefault?: boolean;
  onPlay: (video: VideoItem) => void;
  onToggleSave: (id: string, item?: VideoItem) => void;
  onWatchParty: (video: VideoItem) => void;
  onDownload?: (video: VideoItem) => void;
  onRemove?: (id: string) => void;
  onViewAll?: () => void;
  onLoadMore?: () => void;
  loadingMore?: boolean;
}

export function CinemaCarouselShelf({
  title,
  items,
  activeVideoId,
  watchlistIds,
  dataSaver = false,
  autoSlideDefault = true,
  onPlay,
  onToggleSave,
  onWatchParty,
  onDownload,
  onRemove,
  onViewAll,
  onLoadMore,
  loadingMore = false,
}: CinemaCarouselShelfProps) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const resumeTimerRef = useRef<number | null>(null);

  const [autoSlide, setAutoSlide] = useState<boolean>(() => {
    if (!autoSlideDefault) return false;
    if (typeof window !== 'undefined' && window.matchMedia) {
      return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return true;
  });
  const [isPaused, setIsPaused] = useState(false);

  const clearResumeTimer = useCallback(() => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  }, []);

  const pauseTemporarily = useCallback(() => {
    clearResumeTimer();
    setIsPaused(true);
  }, [clearResumeTimer]);

  const scheduleResume = useCallback(
    (delayMs = 2800) => {
      clearResumeTimer();
      resumeTimerRef.current = window.setTimeout(() => {
        setIsPaused(false);
      }, delayMs);
    },
    [clearResumeTimer]
  );

  useEffect(() => {
    return () => {
      clearResumeTimer();
    };
  }, [clearResumeTimer]);

  useEffect(() => {
    if (!autoSlide || isPaused || items.length <= 2) return;

    const timer = window.setInterval(() => {
      const rail = railRef.current;
      if (!rail) return;
      const maxScroll = rail.scrollWidth - rail.clientWidth;
      if (maxScroll <= 12) return;

      if (rail.scrollLeft >= maxScroll - 24) {
        rail.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        rail.scrollBy({ left: 300, behavior: 'smooth' });
      }
    }, 3400);

    return () => window.clearInterval(timer);
  }, [autoSlide, isPaused, items.length]);

  const slideByDirection = (direction: -1 | 1) => {
    pauseTemporarily();
    scheduleResume(4500);
    const rail = railRef.current;
    if (!rail) return;
    const step = Math.max(280, Math.round(rail.clientWidth * 0.78));
    if (direction === 1 && rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 20) {
      rail.scrollTo({ left: 0, behavior: 'smooth' });
      return;
    }
    if (direction === -1 && rail.scrollLeft <= 12) {
      rail.scrollTo({ left: rail.scrollWidth, behavior: 'smooth' });
      return;
    }
    rail.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  if (items.length === 0) return null;

  return (
    <section
      className="space-y-3.5"
      onMouseEnter={pauseTemporarily}
      onMouseLeave={() => scheduleResume(1200)}
      onTouchStart={pauseTemporarily}
      onTouchEnd={() => scheduleResume(3200)}
      onFocusCapture={pauseTemporarily}
      onBlurCapture={() => scheduleResume(2000)}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="h-5 w-1 rounded-full bg-gradient-to-b from-rose-500 to-amber-500 shrink-0"
            aria-hidden="true"
          />
          <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-white truncate">
            {title}
          </h2>
          <span className="font-mono-tabular text-xs text-zinc-500 shrink-0">
            {items.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setAutoSlide((prev) => !prev)}
            aria-pressed={autoSlide}
            title={autoSlide ? 'Pause auto slide' : 'Start smooth auto slide'}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold transition-all whitespace-nowrap ${
              autoSlide
                ? 'cp-btn-primary'
                : 'cp-btn-glass text-zinc-300'
            }`}
          >
            {autoSlide ? (
              <Pause className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{autoSlide ? 'Sliding' : 'Auto'}</span>
          </button>

          <button
            type="button"
            onClick={() => slideByDirection(-1)}
            aria-label={`Slide ${title} left`}
            className="cp-btn-glass inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-zinc-200"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => slideByDirection(1)}
            aria-label={`Slide ${title} right`}
            className="cp-btn-glass inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-zinc-200"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>

          {onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="cp-btn-glass inline-flex min-h-[36px] items-center gap-1 rounded-xl px-3 text-xs font-semibold text-zinc-200 hover:text-white whitespace-nowrap"
            >
              <span className="hidden sm:inline">Explore</span>
              <ChevronRight className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div
        ref={railRef}
        className="flex gap-4 overflow-x-auto pb-2 snap-x snap-proximity scroll-smooth no-scrollbar"
      >
        {items.map((video) => (
          <div
            key={`${title}-${video.id}`}
            className="w-[210px] sm:w-[calc(33.333%-11px)] lg:w-[calc(25%-12px)] shrink-0 snap-start"
          >
            <VideoCard
              video={video}
              isActive={activeVideoId === video.id}
              isSaved={watchlistIds.includes(video.id)}
              dataSaver={dataSaver}
              onPlay={onPlay}
              onToggleSave={(id) => onToggleSave(id, video)}
              onWatchParty={onWatchParty}
              onDownload={onDownload}
              onRemove={video.isCustom ? onRemove : undefined}
            />
          </div>
        ))}

        {onLoadMore && (
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="flex w-[210px] sm:w-[calc(33.333%-11px)] lg:w-[calc(25%-12px)] shrink-0 snap-start flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-zinc-700/80 cp-card-surface p-5 text-center text-zinc-300 hover:border-rose-500/60 hover:text-white transition-all disabled:opacity-50"
          >
            {loadingMore ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin text-rose-500" aria-hidden="true" />
                <span className="text-xs font-semibold">Loading more...</span>
              </>
            ) : (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl cp-btn-primary">
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-xs font-bold">Load More Videos</span>
                <span className="text-[11px] text-zinc-400">Fetch next batch</span>
              </>
            )}
          </button>
        )}
      </div>
    </section>
  );
}
