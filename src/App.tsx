import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronRight,
  Home,
  Languages,
  Play,
  Plus,
  Search,
  Settings,
  Star,
  Users,
} from 'lucide-react';
import { AddVideoModal } from './components/AddVideoModal.tsx';
import { AdminPanel } from './components/AdminPanel.tsx';
import { FeedManagerModal } from './components/FeedManagerModal.tsx';
import { LiveDubStudio } from './components/LiveDubStudio.tsx';
import { TheaterPlayer } from './components/TheaterPlayer.tsx';
import { VideoCard } from './components/VideoCard.tsx';
import { WatchPartyRoom } from './components/WatchPartyRoom.tsx';
import { STARTER_CATALOG } from './data/starterCatalog.ts';
import type { VideoCategory, VideoItem } from './types/video.ts';

type ActiveTab = 'browse' | 'party' | 'dub' | 'watchlist' | 'admin';
type CategoryFilter = 'All' | VideoCategory;

const STORAGE_VIDEOS_KEY = 'openframe_catalog_v2';
const STORAGE_WATCHLIST_KEY = 'openframe_watchlist_v1';
const FILTER_OPTIONS: CategoryFilter[] = [
  'All',
  'Sci-Fi',
  'Animation',
  'Documentary',
  'Series',
  'Classic',
  'Custom',
];

const HOTSTAR_SHELVES: Array<{
  title: string;
  filterCategory: CategoryFilter;
  match: (v: VideoItem) => boolean;
}> = [
  {
    title: 'Dub-Ready Streams (Watch in Hindi & Any Language)',
    filterCategory: 'All',
    match: (v) => v.servers.some((s) => s.kind === 'video'),
  },
  {
    title: 'Sci-Fi & Action Cinema',
    filterCategory: 'Sci-Fi',
    match: (v) => v.category === 'Sci-Fi',
  },
  {
    title: 'Animation Studio Picks',
    filterCategory: 'Animation',
    match: (v) => v.category === 'Animation',
  },
  {
    title: 'Classics, Series & Documentaries',
    filterCategory: 'Classic',
    match: (v) =>
      v.category === 'Classic' || v.category === 'Series' || v.category === 'Documentary',
  },
];

function getInitialPartyCode(): string | null {
  try {
    const code = new URLSearchParams(window.location.search).get('party')?.trim();
    return code && code.length >= 4 ? code.toUpperCase() : null;
  } catch {
    return null;
  }
}

function normalizeCatalogItem(
  raw: Partial<VideoItem> & { embedUrl?: string; sourceUrl?: string; sourceHost?: string },
  starterMap: Map<string, VideoItem>
): VideoItem | null {
  if (!raw || typeof raw.id !== 'string' || typeof raw.title !== 'string') {
    return null;
  }
  const starter = starterMap.get(raw.id);
  const rawServers = Array.isArray(raw.servers)
    ? raw.servers
    : typeof raw.embedUrl === 'string' && raw.embedUrl
    ? [
        {
          id: `srv-${raw.id}-1`,
          label: 'Server 1 · Embed',
          embedUrl: raw.embedUrl,
          sourceUrl: raw.sourceUrl ?? raw.embedUrl,
          sourceHost: raw.sourceHost ?? 'embed',
          kind: 'iframe' as const,
          quality: 'HD',
        },
      ]
    : [];

  const servers =
    !raw.isCustom && starter && !rawServers.some((s) => s.kind === 'video')
      ? starter.servers
      : rawServers;

  return {
    id: raw.id,
    title: raw.title,
    year: typeof raw.year === 'string' && raw.year ? raw.year : '2026',
    imdbId: typeof raw.imdbId === 'string' ? raw.imdbId : starter?.imdbId,
    rating: typeof raw.rating === 'string' ? raw.rating : starter?.rating,
    director: typeof raw.director === 'string' ? raw.director : starter?.director,
    cast: typeof raw.cast === 'string' ? raw.cast : starter?.cast,
    category: raw.category ?? 'Custom',
    duration: typeof raw.duration === 'string' ? raw.duration : 'Embed',
    channel: typeof raw.channel === 'string' ? raw.channel : 'Local Feed',
    servers,
    downloads: Array.isArray(raw.downloads) ? raw.downloads : [],
    srtUrl: typeof raw.srtUrl === 'string' ? raw.srtUrl : starter?.srtUrl,
    posterUrl: raw.posterUrl ?? starter?.posterUrl,
    fallbackGradient:
      typeof raw.fallbackGradient === 'string'
        ? raw.fallbackGradient
        : 'from-zinc-800 via-zinc-900 to-zinc-950',
    description: typeof raw.description === 'string' ? raw.description : '',
    addedAt: typeof raw.addedAt === 'string' ? raw.addedAt : new Date().toISOString().slice(0, 10),
    published: raw.published !== false,
    featured: Boolean(raw.featured),
    isCustom: Boolean(raw.isCustom),
    isUnavailable: Boolean(raw.isUnavailable),
  };
}

export default function App() {
  const [videos, setVideos] = useState<VideoItem[]>(() => {
    const starterMap = new Map(STARTER_CATALOG.map((item) => [item.id, item]));
    try {
      const saved =
        localStorage.getItem(STORAGE_VIDEOS_KEY) ?? localStorage.getItem('openframe_catalog_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Array<Partial<VideoItem>>;
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = parsed
            .map((item) => normalizeCatalogItem(item, starterMap))
            .filter((item): item is VideoItem => item !== null && item.servers.length > 0);
          if (normalized.length > 0) {
            return normalized;
          }
        }
      }
    } catch {
      // Fallback cleanly to starter catalog
    }
    return STARTER_CATALOG;
  });

  const [watchlistIds, setWatchlistIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_WATCHLIST_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as string[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage read failure
    }
    return [];
  });

  const [initialPartyCode] = useState<string | null>(getInitialPartyCode);
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialPartyCode ? 'party' : 'browse');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [dubTargetVideo, setDubTargetVideo] = useState<VideoItem | null>(null);
  const [partyTargetVideo, setPartyTargetVideo] = useState<VideoItem | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [feedModalOpen, setFeedModalOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_VIDEOS_KEY, JSON.stringify(videos));
    } catch {
      // Ignore storage quota failure
    }
  }, [videos]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WATCHLIST_KEY, JSON.stringify(watchlistIds));
    } catch {
      // Ignore storage quota failure
    }
  }, [watchlistIds]);

  const activeVideo = useMemo(
    () => videos.find((v) => v.id === activeVideoId) ?? null,
    [videos, activeVideoId]
  );

  const publishedVideos = useMemo(
    () => videos.filter((v) => v.published !== false),
    [videos]
  );

  const heroVideo = useMemo(
    () => publishedVideos.find((v) => v.featured) ?? publishedVideos[0] ?? null,
    [publishedVideos]
  );

  const filteredVideos = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return publishedVideos.filter((item) => {
      if (activeTab === 'watchlist' && !watchlistIds.includes(item.id)) {
        return false;
      }
      if (activeTab === 'browse' && categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (query) {
        const hosts = item.servers.map((s) => s.sourceHost).join(' ');
        const hay = `${item.title} ${item.channel} ${item.category} ${item.imdbId ?? ''} ${hosts}`.toLowerCase();
        return hay.includes(query);
      }
      return true;
    });
  }, [publishedVideos, activeTab, watchlistIds, categoryFilter, searchQuery]);

  const showHotstarShelves =
    activeTab === 'browse' && categoryFilter === 'All' && searchQuery.trim().length === 0;

  const customShelfItems = useMemo(
    () => publishedVideos.filter((v) => v.category === 'Custom' || v.isCustom),
    [publishedVideos]
  );

  const handleToggleSave = (id: string) => {
    setWatchlistIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleUnavailable = (id: string) => {
    setVideos((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, isUnavailable: !item.isUnavailable } : item
      )
    );
  };

  const handleAddVideo = (newItem: VideoItem) => {
    setVideos((prev) => [newItem, ...prev]);
    setActiveTab('browse');
    setCategoryFilter('All');
    setActiveVideoId(newItem.id);
  };

  const handleSaveAdminVideo = (savedItem: VideoItem, isEdit: boolean) => {
    setVideos((prev) => {
      const clearedFeatured = savedItem.featured
        ? prev.map((v) => ({ ...v, featured: false }))
        : prev;
      if (isEdit) {
        return clearedFeatured.map((v) => (v.id === savedItem.id ? savedItem : v));
      }
      return [savedItem, ...clearedFeatured];
    });
  };

  const handleRemoveVideo = (id: string) => {
    setVideos((prev) => prev.filter((item) => item.id !== id));
    setWatchlistIds((prev) => prev.filter((item) => item !== id));
    if (activeVideoId === id) setActiveVideoId(null);
  };

  const handleTogglePublished = (id: string) => {
    setVideos((prev) =>
      prev.map((item) => (item.id === id ? { ...item, published: !item.published } : item))
    );
  };

  const handleToggleFeatured = (id: string) => {
    setVideos((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, featured: !item.featured } : { ...item, featured: false }
      )
    );
  };

  const handleImportVideos = (imported: VideoItem[], mode: 'merge' | 'replace') => {
    if (mode === 'replace') {
      setVideos(imported);
      setActiveVideoId(imported[0]?.id ?? null);
      return;
    }
    setVideos((prev) => {
      const existingPrimaryUrls = new Set(
        prev.map((v) => v.servers[0]?.embedUrl).filter((url): url is string => Boolean(url))
      );
      const fresh = imported.filter((v) => !existingPrimaryUrls.has(v.servers[0]?.embedUrl ?? ''));
      return [...fresh, ...prev];
    });
  };

  const handleResetDefaults = () => {
    setVideos(STARTER_CATALOG);
    setActiveVideoId(null);
    setCategoryFilter('All');
  };

  const handleSelectVideo = (video: VideoItem) => {
    setActiveVideoId(video.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartWatchParty = (video: VideoItem) => {
    setPartyTargetVideo(video);
    setActiveTab('party');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 pb-20 md:pb-12">
      {/* Top Bar Contract: Brand wordmark — 5 nav links — 1 primary action */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex h-13 md:h-16 max-w-7xl items-center justify-between gap-8 px-4 md:px-8">
          <button
            type="button"
            onClick={() => {
              setActiveTab('browse');
              setActiveVideoId(null);
            }}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded"
          >
            OpenFrame
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('browse')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'browse'
                  ? 'text-white underline underline-offset-8 decoration-rose-500 decoration-2'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Browse
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('party')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'party'
                  ? 'text-white underline underline-offset-8 decoration-rose-500 decoration-2'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Watch Party
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dub')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'dub'
                  ? 'text-white underline underline-offset-8 decoration-rose-500 decoration-2'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              AI Live Dub
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('watchlist')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'watchlist'
                  ? 'text-white underline underline-offset-8 decoration-rose-500 decoration-2'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Watchlist ({watchlistIds.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'admin'
                  ? 'text-white underline underline-offset-8 decoration-rose-500 decoration-2'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Admin
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setFeedModalOpen(true)}
              className="inline-flex min-h-[38px] md:min-h-[40px] items-center gap-2 rounded-lg bg-rose-600 px-3.5 md:px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap shrink-0"
            >
              Import Feed
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 pt-5 md:px-8 md:pt-8">
        {activeTab === 'party' ? (
          <WatchPartyRoom
            catalogVideos={publishedVideos}
            initialVideo={partyTargetVideo}
            initialRoomCode={initialPartyCode}
          />
        ) : activeTab === 'dub' ? (
          <LiveDubStudio catalogVideos={publishedVideos} initialVideo={dubTargetVideo} />
        ) : activeTab === 'admin' ? (
          <AdminPanel
            videos={videos}
            onSaveVideo={handleSaveAdminVideo}
            onDeleteVideo={handleRemoveVideo}
            onTogglePublished={handleTogglePublished}
            onToggleFeatured={handleToggleFeatured}
            onOpenFeedManager={() => setFeedModalOpen(true)}
          />
        ) : (
          <>
            {/* Active Cinema Player */}
            {activeVideo && (
              <TheaterPlayer
                video={activeVideo}
                isSaved={watchlistIds.includes(activeVideo.id)}
                onToggleSave={handleToggleSave}
                onToggleUnavailable={handleToggleUnavailable}
                onOpenAiDub={(v) => {
                  setDubTargetVideo(v);
                  setActiveTab('dub');
                }}
                onStartWatchParty={handleStartWatchParty}
                onClose={() => setActiveVideoId(null)}
              />
            )}

            {/* Hero Feature Showcase (only on Browse when player is closed) */}
            {!activeVideo && activeTab === 'browse' && heroVideo && (
              <section
                aria-label="Featured video"
                className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900"
              >
                <div className="relative aspect-[16/10] sm:aspect-[16/7] w-full">
                  {heroVideo.posterUrl ? (
                    <img
                      src={heroVideo.posterUrl}
                      alt={heroVideo.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      className={`h-full w-full bg-gradient-to-br ${heroVideo.fallbackGradient}`}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/60 to-transparent" />
                  <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/90 via-zinc-950/35 to-transparent" />

                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-8 md:p-10 max-w-2xl space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                      <span className="font-mono-tabular">{heroVideo.year}</span>
                      {heroVideo.rating && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-amber-400 font-mono-tabular">
                            <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                            <span>IMDb {heroVideo.rating}</span>
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{heroVideo.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{heroVideo.duration}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-zinc-400">
                        {heroVideo.servers.length}{' '}
                        {heroVideo.servers.length === 1 ? 'server' : 'servers'}
                      </span>
                    </div>

                    <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
                      {heroVideo.title}
                    </h1>

                    <p className="text-sm text-zinc-300 line-clamp-2 max-w-xl leading-relaxed">
                      {heroVideo.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => handleSelectVideo(heroVideo)}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                        <span>Watch Now</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartWatchParty(heroVideo)}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-sm font-medium text-emerald-200 hover:bg-emerald-950/60 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Users className="h-4 w-4" aria-hidden="true" />
                        <span>Watch Party</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleSave(heroVideo.id)}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900/80 px-4 py-2.5 text-sm font-medium text-zinc-100 hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Bookmark
                          className={`h-4 w-4 ${watchlistIds.includes(heroVideo.id) ? 'fill-current text-rose-400' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{watchlistIds.includes(heroVideo.id) ? 'Saved' : 'Save'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Workspace Controls: Search + Hotstar-Style Category Filter Tabs + Quick Add */}
            <section aria-label="Catalog controls" className="space-y-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search titles, IMDb IDs, genres, or embed hosts..."
                    aria-label="Search videos"
                    className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2.5 overflow-x-auto pb-1 md:pb-0">
                  {activeTab === 'browse' && (
                    <div
                      className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1"
                      role="tablist"
                      aria-label="Video categories"
                    >
                      {FILTER_OPTIONS.map((option) => (
                        <button
                          key={option}
                          type="button"
                          role="tab"
                          aria-selected={categoryFilter === option}
                          onClick={() => setCategoryFilter(option)}
                          className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                            categoryFilter === option
                              ? 'bg-zinc-800 text-white'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setAddModalOpen(true)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Add Embed</span>
                  </button>
                </div>
              </div>

              {!showHotstarShelves && (
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <h2 className="font-display text-base font-semibold text-zinc-100">
                    {activeTab === 'watchlist'
                      ? 'Saved Watchlist'
                      : `${categoryFilter} Catalog`}
                  </h2>
                  <span className="font-mono-tabular">
                    {filteredVideos.length} {filteredVideos.length === 1 ? 'title' : 'titles'}
                  </span>
                </div>
              )}
            </section>

            {/* Hotstar-Style Horizontal Category Shelves OR Filtered Grid */}
            {showHotstarShelves ? (
              <div className="space-y-8">
                {HOTSTAR_SHELVES.map((shelf) => {
                  const shelfItems = publishedVideos.filter(shelf.match);
                  if (shelfItems.length === 0) return null;
                  return (
                    <section key={shelf.title} className="space-y-3.5">
                      <div className="flex items-center justify-between gap-4">
                        <h2 className="font-display text-lg font-semibold tracking-tight text-white">
                          {shelf.title}
                        </h2>
                        {shelf.filterCategory !== 'All' && (
                          <button
                            type="button"
                            onClick={() => setCategoryFilter(shelf.filterCategory)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
                          >
                            <span>View All</span>
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <div className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory">
                        {shelfItems.map((video) => (
                          <div
                            key={`${shelf.title}-${video.id}`}
                            className="w-[260px] sm:w-[285px] shrink-0 snap-start"
                          >
                            <VideoCard
                              video={video}
                              isActive={activeVideoId === video.id}
                              isSaved={watchlistIds.includes(video.id)}
                              onPlay={handleSelectVideo}
                              onToggleSave={handleToggleSave}
                              onRemove={video.isCustom ? handleRemoveVideo : undefined}
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })}

                {customShelfItems.length > 0 && (
                  <section className="space-y-3.5">
                    <div className="flex items-center justify-between gap-4">
                      <h2 className="font-display text-lg font-semibold tracking-tight text-white">
                        Imported &amp; Custom Releases
                      </h2>
                      <button
                        type="button"
                        onClick={() => setCategoryFilter('Custom')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>View All</span>
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory">
                      {customShelfItems.map((video) => (
                        <div
                          key={`custom-${video.id}`}
                          className="w-[260px] sm:w-[285px] shrink-0 snap-start"
                        >
                          <VideoCard
                            video={video}
                            isActive={activeVideoId === video.id}
                            isSaved={watchlistIds.includes(video.id)}
                            onPlay={handleSelectVideo}
                            onToggleSave={handleToggleSave}
                            onRemove={video.isCustom ? handleRemoveVideo : undefined}
                          />
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            ) : filteredVideos.length > 0 ? (
              <section
                aria-label="Video list"
                className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              >
                {filteredVideos.map((video) => (
                  <VideoCard
                    key={video.id}
                    video={video}
                    isActive={activeVideoId === video.id}
                    isSaved={watchlistIds.includes(video.id)}
                    onPlay={handleSelectVideo}
                    onToggleSave={handleToggleSave}
                    onRemove={video.isCustom ? handleRemoveVideo : undefined}
                  />
                ))}
              </section>
            ) : (
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-10 text-center space-y-3">
                <p className="text-sm font-medium text-zinc-200">
                  {activeTab === 'watchlist'
                    ? 'Your watchlist is empty.'
                    : 'No titles matched your current filter.'}
                </p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  {activeTab === 'watchlist'
                    ? 'Save any title from the catalog or import entries via the Admin Panel.'
                    : 'Clear your search query, or import new IMDb titles & iframe servers in Admin.'}
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-3">
                  {activeTab === 'watchlist' ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('browse')}
                      className="min-h-[44px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                    >
                      Browse Catalog
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setCategoryFilter('All');
                      }}
                      className="min-h-[44px] rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="mx-auto mt-12 max-w-7xl border-t border-zinc-900 px-4 py-6 text-xs text-zinc-500 md:px-8 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p>
          Local-first multi-server catalog, lip-timed dubbing &amp; real-time group Watch Party.
        </p>
        <button
          type="button"
          onClick={() => setFeedModalOpen(true)}
          className="text-left text-zinc-400 hover:text-zinc-200 underline underline-offset-4 whitespace-nowrap shrink-0"
        >
          Manage Portable JSON Feed
        </button>
      </footer>

      {/* Mobile Thumb Navigation Bar (56px height -> total mobile sticky height <= 15%) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-14 grid-cols-5 border-t border-zinc-800 bg-zinc-950/95 backdrop-blur-md md:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveTab('browse')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] ${
            activeTab === 'browse' ? 'text-rose-500' : 'text-zinc-400'
          }`}
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          <span className="text-[10px] font-medium">Browse</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('party')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] ${
            activeTab === 'party' ? 'text-rose-500' : 'text-zinc-400'
          }`}
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          <span className="text-[10px] font-medium">Party</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('dub')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] ${
            activeTab === 'dub' ? 'text-rose-500' : 'text-zinc-400'
          }`}
        >
          <Languages className="h-4 w-4" aria-hidden="true" />
          <span className="text-[10px] font-medium">AI Dub</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('watchlist')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] ${
            activeTab === 'watchlist' ? 'text-rose-500' : 'text-zinc-400'
          }`}
        >
          <Bookmark className="h-4 w-4" aria-hidden="true" />
          <span className="text-[10px] font-medium">Saved</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('admin')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] ${
            activeTab === 'admin' ? 'text-rose-500' : 'text-zinc-400'
          }`}
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
          <span className="text-[10px] font-medium">Admin</span>
        </button>
      </nav>

      <AddVideoModal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onAddVideo={handleAddVideo}
      />

      <FeedManagerModal
        isOpen={feedModalOpen}
        videos={videos}
        onClose={() => setFeedModalOpen(false)}
        onImportVideos={handleImportVideos}
        onResetDefaults={handleResetDefaults}
      />
    </div>
  );
}
