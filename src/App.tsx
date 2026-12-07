import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Clapperboard,
  Disc3,
  Film,
  Globe,
  Home,
  Languages,
  Loader2,
  Music,
  Newspaper,
  Play,
  Plus,
  Radio,
  Search,
  Settings,
  Star,
  Trophy,
  Tv,
  Users,
  Zap,
} from 'lucide-react';
import { AddVideoModal } from './components/AddVideoModal.tsx';
import { AdminPanel } from './components/AdminPanel.tsx';
import { CinemaCarouselShelf } from './components/CinemaCarouselShelf.tsx';
import { FeedManagerModal } from './components/FeedManagerModal.tsx';
import { LiveDubStudio } from './components/LiveDubStudio.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { TheaterPlayer } from './components/TheaterPlayer.tsx';
import { VideoCard } from './components/VideoCard.tsx';
import { WatchPartyRoom } from './components/WatchPartyRoom.tsx';
import { STARTER_CATALOG } from './data/starterCatalog.ts';
import type { VideoCategory, VideoItem } from './types/video.ts';
import {
  apiUrl,
  getSavedDataSaverMode,
  isEffectiveDataSaver,
  optimizePosterUrl,
  readApiCache,
  setSavedDataSaverMode,
  writeApiCache,
  type DataSaverMode,
} from './utils/appRuntime.ts';
import { isLiveStreamItem, sanitizeDisplayTitle } from './utils/brandSanitizer.ts';

type ActiveTab = 'browse' | 'party' | 'dub' | 'watchlist' | 'admin';
type CategoryFilter = 'All' | VideoCategory;
type ExplorerMode = 'cricket' | 'news' | 'movies' | 'songs' | 'freemovies' | 'peertube' | 'archive';
type CricketSection = 'cricket_live' | 'cricket_highlights' | 'cricket_news';
type NewsSection = 'news_hindi' | 'news_world' | 'news_business';
type MovieCat =
  | 'all'
  | 'webseries'
  | 'south'
  | 'hollywood'
  | 'thriller'
  | 'action'
  | 'comedy'
  | 'horror'
  | 'anime';
type SongCat = 'all' | 'hindi' | 'bhojpuri' | 'arijit' | 'pawan' | 'khesari' | 'romantic' | 'dj';
type FreeMovieCat = 'hindi' | 'south' | 'hollywood' | 'bollywood' | 'songs' | 'bhojpuri';
type PeerTubeCat = 'all' | 'hindi' | 'action' | 'scifi' | 'animation' | 'documentary';
type ArchiveCollection = 'all' | 'hindi' | 'cartoons' | 'scifi' | 'world';

interface OttShelvesPayload {
  webSeries?: VideoItem[];
  crimeThriller?: VideoItem[];
  hollywoodSciFi?: VideoItem[];
  animeFamily?: VideoItem[];
}

const STORAGE_VIDEOS_KEY = 'openframe_catalog_v2';
const STORAGE_WATCHLIST_KEY = 'openframe_watchlist_v1';

const CATEGORY_DOCK: Array<{
  id: CategoryFilter;
  label: string;
  sub: string;
  explorer?: ExplorerMode;
}> = [
  { id: 'All', label: 'All Spotlight', sub: 'OTT & Live' },
  { id: 'Live Cricket', label: 'Live Cricket', sub: 'Matches & T20', explorer: 'cricket' },
  { id: 'Live News', label: 'Live News', sub: '24x7 TV Desk', explorer: 'news' },
  { id: 'Series', label: 'Web Series', sub: 'Full Seasons', explorer: 'movies' },
  { id: 'Hindi Dub', label: 'Hindi Movies', sub: 'South & Thrillers', explorer: 'movies' },
  { id: 'Sci-Fi', label: 'Hollywood & Sci-Fi', sub: 'Hindi Dubbed', explorer: 'movies' },
  { id: 'Animation', label: 'Anime & Cartoons', sub: 'Hindi Dubbed', explorer: 'movies' },
  { id: 'Hindi Songs', label: 'Hindi Songs', sub: 'Hits & Jukebox', explorer: 'songs' },
  { id: 'Bhojpuri Songs', label: 'Bhojpuri Hits', sub: 'DJ & Video', explorer: 'songs' },
  { id: 'Cricket News', label: 'Cricket News', sub: 'Squad & Updates', explorer: 'cricket' },
  { id: 'Classic', label: 'World Archive', sub: '22,000+ Films', explorer: 'archive' },
];

function getCategoryIcon(id: CategoryFilter) {
  switch (id) {
    case 'Live Cricket':
      return Trophy;
    case 'Live News':
      return Radio;
    case 'Cricket News':
      return Newspaper;
    case 'Series':
      return Clapperboard;
    case 'Hindi Dub':
    case 'Sci-Fi':
      return Film;
    case 'Hindi Songs':
      return Music;
    case 'Bhojpuri Songs':
      return Disc3;
    case 'Animation':
      return Tv;
    case 'Classic':
      return Globe;
    default:
      return Play;
  }
}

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
          label: 'Server 1 · HD Stream',
          embedUrl: raw.embedUrl,
          sourceUrl: raw.sourceUrl ?? raw.embedUrl,
          sourceHost: 'stream-hd',
          kind: 'iframe' as const,
          quality: 'HD',
        },
      ]
    : [];

  const servers = !raw.isCustom && starter ? starter.servers : rawServers;

  return {
    id: raw.id,
    title: starter ? starter.title : raw.title,
    year: typeof raw.year === 'string' && raw.year ? raw.year : '2026',
    imdbId: typeof raw.imdbId === 'string' ? raw.imdbId : starter?.imdbId,
    rating: typeof raw.rating === 'string' ? raw.rating : starter?.rating,
    director: typeof raw.director === 'string' ? raw.director : starter?.director,
    cast: typeof raw.cast === 'string' ? raw.cast : starter?.cast,
    category: starter?.category ?? raw.category ?? 'Custom',
    duration: starter?.duration ?? (typeof raw.duration === 'string' ? raw.duration : 'HD'),
    channel: starter?.channel ?? 'OpenFrame Broadcast',
    servers,
    downloads: Array.isArray(raw.downloads) ? raw.downloads : [],
    srtUrl: typeof raw.srtUrl === 'string' ? raw.srtUrl : starter?.srtUrl,
    posterUrl: starter?.posterUrl ?? raw.posterUrl,
    fallbackGradient:
      typeof raw.fallbackGradient === 'string'
        ? raw.fallbackGradient
        : 'from-zinc-800 via-zinc-900 to-zinc-950',
    description: starter?.description ?? (typeof raw.description === 'string' ? raw.description : ''),
    addedAt: typeof raw.addedAt === 'string' ? raw.addedAt : new Date().toISOString().slice(0, 10),
    published: raw.published !== false,
    featured: starter?.featured ?? Boolean(raw.featured),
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
            const existingIds = new Set(normalized.map((v) => v.id));
            const newStarterItems = STARTER_CATALOG.filter((s) => !existingIds.has(s.id));
            return [...newStarterItems, ...normalized.filter((n) => !starterMap.has(n.id)), ...normalized.filter((n) => starterMap.has(n.id))];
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
  const [heroIndex, setHeroIndex] = useState(0);
  const [dubTargetVideo, setDubTargetVideo] = useState<VideoItem | null>(null);
  const [partyTargetVideo, setPartyTargetVideo] = useState<VideoItem | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [feedModalOpen, setFeedModalOpen] = useState(false);

  const explorerSectionRef = useRef<HTMLElement | null>(null);

  // Data Saver (Slow-Net) mode
  const [dataSaverMode, setDataSaverMode] = useState<DataSaverMode>(getSavedDataSaverMode);
  const [effectiveDataSaver, setEffectiveDataSaver] = useState<boolean>(() =>
    isEffectiveDataSaver(getSavedDataSaverMode())
  );

  useEffect(() => {
    setSavedDataSaverMode(dataSaverMode);
    setEffectiveDataSaver(isEffectiveDataSaver(dataSaverMode));

    const conn = (
      navigator as unknown as {
        connection?: {
          addEventListener?: (t: string, cb: () => void) => void;
          removeEventListener?: (t: string, cb: () => void) => void;
        };
      }
    ).connection;
    const handleConnChange = () => {
      setEffectiveDataSaver(isEffectiveDataSaver(dataSaverMode));
    };
    conn?.addEventListener?.('change', handleConnChange);
    return () => conn?.removeEventListener?.('change', handleConnChange);
  }, [dataSaverMode]);

  const cycleDataSaverMode = () => {
    setDataSaverMode((prev) => (prev === 'auto' ? 'on' : prev === 'on' ? 'off' : 'auto'));
  };

  const [explorerMode, setExplorerMode] = useState<ExplorerMode>('cricket');

  // Live Cricket & Cricket News state
  const [cricketSection, setCricketSection] = useState<CricketSection>('cricket_live');
  const [cricketSearch, setCricketSearch] = useState('');
  const [cricketStreams, setCricketStreams] = useState<VideoItem[]>(
    () => readApiCache<VideoItem[]>('live:cricket_live:') ?? []
  );
  const [cricketPage, setCricketPage] = useState(1);
  const [cricketHasMore, setCricketHasMore] = useState(true);
  const [cricketLoading, setCricketLoading] = useState(false);
  const [cricketError, setCricketError] = useState<string | null>(null);

  // Live 24x7 News state
  const [newsSection, setNewsSection] = useState<NewsSection>('news_hindi');
  const [newsSearch, setNewsSearch] = useState('');
  const [newsStreams, setNewsStreams] = useState<VideoItem[]>(
    () => readApiCache<VideoItem[]>('live:news_hindi:') ?? []
  );
  const [newsPage, setNewsPage] = useState(1);
  const [newsHasMore, setNewsHasMore] = useState(true);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);

  // Hindi Dubbed Movies state
  const [movieCategory, setMovieCategory] = useState<MovieCat>('all');
  const [movieSearch, setMovieSearch] = useState('');
  const [liveMovies, setLiveMovies] = useState<VideoItem[]>(
    () => readApiCache<VideoItem[]>('yt-movies:all:') ?? []
  );
  const [moviePage, setMoviePage] = useState(1);
  const [movieHasMore, setMovieHasMore] = useState(true);
  const [movieLoading, setMovieLoading] = useState(false);
  const [movieError, setMovieError] = useState<string | null>(null);

  // Hindi & Bhojpuri Songs state
  const [songCategory, setSongCategory] = useState<SongCat>('all');
  const [songSearch, setSongSearch] = useState('');
  const [liveSongs, setLiveSongs] = useState<VideoItem[]>(
    () => readApiCache<VideoItem[]>('yt-songs:all:') ?? []
  );
  const [songPage, setSongPage] = useState(1);
  const [songHasMore, setSongHasMore] = useState(true);
  const [songLoading, setSongLoading] = useState(false);
  const [songError, setSongError] = useState<string | null>(null);

  // Extra Free Movies Hub state
  const [dmCategory, setDmCategory] = useState<FreeMovieCat>('hindi');
  const [dmSearch, setDmSearch] = useState('');
  const [dmMovies, setDmMovies] = useState<VideoItem[]>(
    () => readApiCache<VideoItem[]>('dm-movies:hindi:') ?? []
  );
  const [dmPage, setDmPage] = useState(1);
  const [dmHasMore, setDmHasMore] = useState(true);
  const [dmLoading, setDmLoading] = useState(false);
  const [dmError, setDmError] = useState<string | null>(null);

  // OpenTube / PeerTube Federated Platform state (Ad-Free Iframe + Direct HLS/MP4)
  const [peertubeCat, setPeertubeCat] = useState<PeerTubeCat>('all');
  const [peertubeSearch, setPeertubeSearch] = useState('');
  const [peertubeVideos, setPeertubeVideos] = useState<VideoItem[]>(
    () => readApiCache<VideoItem[]>('pt-videos:all:') ?? []
  );
  const [peertubePage, setPeertubePage] = useState(1);
  const [peertubeHasMore, setPeertubeHasMore] = useState(true);
  const [peertubeLoading, setPeertubeLoading] = useState(false);
  const [peertubeError, setPeertubeError] = useState<string | null>(null);

  // Open Cinema Archive (22,400+ movies & cartoons) state
  const [iaCollection, setIaCollection] = useState<ArchiveCollection>('all');
  const [iaSearch, setIaSearch] = useState('');
  const [iaMovies, setIaMovies] = useState<VideoItem[]>(
    () => readApiCache<VideoItem[]>('ia-movies:all:') ?? []
  );
  const [iaPage, setIaPage] = useState(1);
  const [iaNumFound, setIaNumFound] = useState(0);
  const [iaHasMore, setIaHasMore] = useState(true);
  const [iaLoading, setIaLoading] = useState(false);
  const [iaError, setIaError] = useState<string | null>(null);

  // Curated OTT Multi-Genre Shelves + Live Online Search State
  const [ottShelves, setOttShelves] = useState<OttShelvesPayload>(
    () => readApiCache<OttShelvesPayload>('ott-shelves:v1') ?? {}
  );
  const [onlineSearchResults, setOnlineSearchResults] = useState<VideoItem[]>([]);
  const [onlineSearchLoading, setOnlineSearchLoading] = useState(false);

  const mergeUniqueItems = (prev: VideoItem[], incoming: VideoItem[]) => {
    const map = new Map<string, VideoItem>();
    for (const item of prev) map.set(item.id, item);
    for (const item of incoming) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values());
  };

  const loadLiveHub = async (
    section: CricketSection | NewsSection,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const isNews = section.startsWith('news_');
    const cacheKey = `live:${section}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) {
        if (isNews) setNewsStreams(cached);
        else setCricketStreams(cached);
      }
    }

    if (isNews) {
      setNewsLoading(true);
      setNewsError(null);
    } else {
      setCricketLoading(true);
      setCricketError(null);
    }

    try {
      const params = new URLSearchParams();
      params.set('section', section);
      params.set('page', String(page));
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/live-hub?${params.toString()}`));
      if (!res.ok) throw new Error('Unable to load live broadcast stream.');
      const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
      const fetched = Array.isArray(data.items) ? data.items : [];

      if (isNews) {
        setNewsStreams((prev) => {
          const next = append ? mergeUniqueItems(prev, fetched) : fetched;
          writeApiCache(cacheKey, next.slice(0, 48));
          return next;
        });
        setNewsPage(page);
        setNewsHasMore(Boolean(data.hasMore));
      } else {
        setCricketStreams((prev) => {
          const next = append ? mergeUniqueItems(prev, fetched) : fetched;
          writeApiCache(cacheKey, next.slice(0, 48));
          return next;
        });
        setCricketPage(page);
        setCricketHasMore(Boolean(data.hasMore));
      }
    } catch {
      const fallbackMsg = 'Slow or offline network — showing cached live feeds if available.';
      if (isNews) setNewsError(fallbackMsg);
      else setCricketError(fallbackMsg);
    } finally {
      if (isNews) setNewsLoading(false);
      else setCricketLoading(false);
    }
  };

  const loadHindiMovies = async (
    cat: MovieCat,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const cacheKey = `yt-movies:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setLiveMovies(cached);
    }
    setMovieLoading(true);
    setMovieError(null);
    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/youtube/hindi-movies?${params.toString()}`));
      if (!res.ok) throw new Error('Unable to load Hindi dubbed movies.');
      const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
      const fetched = Array.isArray(data.items) ? data.items : [];
      setLiveMovies((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setMoviePage(page);
      setMovieHasMore(Boolean(data.hasMore));
    } catch {
      setMovieError('Slow or offline network — showing cached movies if available.');
    } finally {
      setMovieLoading(false);
    }
  };

  const loadSongs = async (cat: SongCat, queryText: string, page = 1, append = false) => {
    const cacheKey = `yt-songs:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setLiveSongs(cached);
    }
    setSongLoading(true);
    setSongError(null);
    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/youtube/songs?${params.toString()}`));
      if (!res.ok) throw new Error('Unable to load songs.');
      const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
      const fetched = Array.isArray(data.items) ? data.items : [];
      setLiveSongs((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setSongPage(page);
      setSongHasMore(Boolean(data.hasMore));
    } catch {
      setSongError('Slow or offline network — showing cached songs if available.');
    } finally {
      setSongLoading(false);
    }
  };

  const loadFreeMovies = async (
    cat: FreeMovieCat,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const cacheKey = `dm-movies:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setDmMovies(cached);
    }
    setDmLoading(true);
    setDmError(null);
    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      params.set('limit', effectiveDataSaver ? '12' : '24');
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/free-movies?${params.toString()}`));
      if (!res.ok) throw new Error('Unable to load Free Movies Hub.');
      const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
      const fetched = Array.isArray(data.items) ? data.items : [];
      setDmMovies((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setDmPage(page);
      setDmHasMore(Boolean(data.hasMore));
    } catch {
      setDmError('Slow or offline network — showing cached releases if available.');
    } finally {
      setDmLoading(false);
    }
  };

  const loadArchiveMovies = async (
    queryText: string,
    page = 1,
    append = false,
    collection: ArchiveCollection = iaCollection
  ) => {
    const cacheKey = `ia-movies:${collection}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setIaMovies(cached);
    }
    setIaLoading(true);
    setIaError(null);
    try {
      const params = new URLSearchParams();
      params.set('collection', collection);
      params.set('page', String(page));
      params.set('rows', effectiveDataSaver ? '20' : '48');
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/archive/movies?${params.toString()}`));
      if (!res.ok) throw new Error('Unable to load Cinema Archive films.');
      const data = (await res.json()) as {
        items?: VideoItem[];
        numFound?: number;
        hasMore?: boolean;
      };
      const fetched = Array.isArray(data.items) ? data.items : [];
      setIaMovies((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setIaPage(page);
      if (typeof data.numFound === 'number') setIaNumFound(data.numFound);
      setIaHasMore(Boolean(data.hasMore));
    } catch {
      setIaError('Slow or offline network — showing cached archive films if available.');
    } finally {
      setIaLoading(false);
    }
  };

  const loadPeerTubeVideos = async (
    cat: PeerTubeCat,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const cacheKey = `pt-videos:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setPeertubeVideos(cached);
    }
    setPeertubeLoading(true);
    setPeertubeError(null);
    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      params.set('limit', effectiveDataSaver ? '12' : '24');
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/peertube/videos?${params.toString()}`));
      if (!res.ok) throw new Error('Unable to load OpenTube catalog.');
      const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
      const fetched = Array.isArray(data.items) ? data.items : [];
      setPeertubeVideos((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setPeertubePage(page);
      setPeertubeHasMore(Boolean(data.hasMore));
    } catch {
      setPeertubeError('Slow or offline network — showing cached OpenTube releases if available.');
    } finally {
      setPeertubeLoading(false);
    }
  };

  const loadOttShelves = async () => {
    try {
      const res = await fetch(apiUrl('/api/ott-shelves'));
      if (!res.ok) return;
      const data = (await res.json()) as OttShelvesPayload;
      const payload: OttShelvesPayload = {
        webSeries: Array.isArray(data.webSeries) ? data.webSeries : [],
        crimeThriller: Array.isArray(data.crimeThriller) ? data.crimeThriller : [],
        hollywoodSciFi: Array.isArray(data.hollywoodSciFi) ? data.hollywoodSciFi : [],
        animeFamily: Array.isArray(data.animeFamily) ? data.animeFamily : [],
      };
      setOttShelves(payload);
      writeApiCache('ott-shelves:v1', payload);
    } catch {
      // Fall back silently to starter catalog + localStorage cache
    }
  };

  const handleOnlineCatalogSearch = async (rawQuery: string) => {
    const clean = rawQuery.trim();
    if (clean.length < 2) return;
    setOnlineSearchLoading(true);
    try {
      const encoded = encodeURIComponent(clean);
      const [movieRes, songRes, liveRes, ptRes] = await Promise.allSettled([
        fetch(apiUrl(`/api/youtube/hindi-movies?q=${encoded}&page=1`)).then((r) =>
          r.ok ? (r.json() as Promise<{ items?: VideoItem[] }>) : { items: [] }
        ),
        fetch(apiUrl(`/api/youtube/songs?q=${encoded}&page=1`)).then((r) =>
          r.ok ? (r.json() as Promise<{ items?: VideoItem[] }>) : { items: [] }
        ),
        fetch(apiUrl(`/api/live-hub?section=cricket_highlights&q=${encoded}&page=1`)).then((r) =>
          r.ok ? (r.json() as Promise<{ items?: VideoItem[] }>) : { items: [] }
        ),
        fetch(apiUrl(`/api/peertube/videos?q=${encoded}&page=1`)).then((r) =>
          r.ok ? (r.json() as Promise<{ items?: VideoItem[] }>) : { items: [] }
        ),
      ]);
      const collected: VideoItem[] = [];
      for (const settled of [movieRes, songRes, liveRes, ptRes]) {
        if (settled.status === 'fulfilled' && Array.isArray(settled.value.items)) {
          collected.push(...settled.value.items);
        }
      }
      setOnlineSearchResults((prev) => mergeUniqueItems(collected, prev).slice(0, 60));
    } finally {
      setOnlineSearchLoading(false);
    }
  };

  useEffect(() => {
    void loadLiveHub('cricket_live', '', 1, false);
    void loadLiveHub('news_hindi', '', 1, false);
    void loadHindiMovies('all', '', 1, false);
    void loadSongs('all', '', 1, false);
    void loadPeerTubeVideos('all', '', 1, false);
    void loadOttShelves();
  }, []);

  const handleSelectCategoryDock = (cat: CategoryFilter, targetExplorer?: ExplorerMode) => {
    setCategoryFilter(cat);
    if (targetExplorer === 'cricket') {
      setExplorerMode('cricket');
      const sec: CricketSection = cat === 'Cricket News' ? 'cricket_news' : 'cricket_live';
      setCricketSection(sec);
      void loadLiveHub(sec, '', 1, false);
    } else if (targetExplorer === 'news') {
      setExplorerMode('news');
      void loadLiveHub(newsSection, '', 1, false);
    } else if (targetExplorer === 'movies') {
      setExplorerMode('movies');
      const mc: MovieCat =
        cat === 'Series'
          ? 'webseries'
          : cat === 'Sci-Fi'
          ? 'hollywood'
          : cat === 'Animation'
          ? 'anime'
          : 'all';
      setMovieCategory(mc);
      void loadHindiMovies(mc, '', 1, false);
    } else if (targetExplorer === 'songs') {
      setExplorerMode('songs');
      const sc: SongCat = cat === 'Bhojpuri Songs' ? 'bhojpuri' : 'hindi';
      setSongCategory(sc);
      void loadSongs(sc, '', 1, false);
    } else if (targetExplorer === 'archive') {
      setExplorerMode('archive');
      const col: ArchiveCollection = cat === 'Animation' ? 'cartoons' : 'all';
      setIaCollection(col);
      void loadArchiveMovies('', 1, false, col);
    }
  };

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

  const ottMergedItems = useMemo(
    () => [
      ...(ottShelves.webSeries ?? []),
      ...(ottShelves.crimeThriller ?? []),
      ...(ottShelves.hollywoodSciFi ?? []),
      ...(ottShelves.animeFamily ?? []),
    ],
    [ottShelves]
  );

  const activeVideo = useMemo(
    () =>
      videos.find((v) => v.id === activeVideoId) ??
      cricketStreams.find((v) => v.id === activeVideoId) ??
      newsStreams.find((v) => v.id === activeVideoId) ??
      liveMovies.find((v) => v.id === activeVideoId) ??
      liveSongs.find((v) => v.id === activeVideoId) ??
      ottMergedItems.find((v) => v.id === activeVideoId) ??
      onlineSearchResults.find((v) => v.id === activeVideoId) ??
      peertubeVideos.find((v) => v.id === activeVideoId) ??
      dmMovies.find((v) => v.id === activeVideoId) ??
      iaMovies.find((v) => v.id === activeVideoId) ??
      null,
    [
      videos,
      cricketStreams,
      newsStreams,
      liveMovies,
      liveSongs,
      ottMergedItems,
      onlineSearchResults,
      peertubeVideos,
      dmMovies,
      iaMovies,
      activeVideoId,
    ]
  );

  const partyCatalog = useMemo(() => {
    const map = new Map<string, VideoItem>();
    for (const v of videos.filter((x) => x.published !== false)) map.set(v.id, v);
    for (const c of cricketStreams) if (!map.has(c.id)) map.set(c.id, c);
    for (const n of newsStreams) if (!map.has(n.id)) map.set(n.id, n);
    for (const o of ottMergedItems) if (!map.has(o.id)) map.set(o.id, o);
    for (const m of liveMovies) if (!map.has(m.id)) map.set(m.id, m);
    for (const s of liveSongs) if (!map.has(s.id)) map.set(s.id, s);
    for (const r of onlineSearchResults) if (!map.has(r.id)) map.set(r.id, r);
    for (const p of peertubeVideos) if (!map.has(p.id)) map.set(p.id, p);
    for (const d of dmMovies) if (!map.has(d.id)) map.set(d.id, d);
    for (const a of iaMovies) if (!map.has(a.id)) map.set(a.id, a);
    return Array.from(map.values());
  }, [
    videos,
    cricketStreams,
    newsStreams,
    ottMergedItems,
    liveMovies,
    liveSongs,
    onlineSearchResults,
    peertubeVideos,
    dmMovies,
    iaMovies,
  ]);

  const publishedVideos = useMemo(
    () => videos.filter((v) => v.published !== false),
    [videos]
  );

  // Interactive 4-Spotlight Hero Queue: Live Cricket, 24x7 Live News, Web Series, Cinema
  const heroSpotlights = useMemo(() => {
    const picks: VideoItem[] = [];
    const cricket =
      publishedVideos.find((v) => v.id === 'live-cricket-match-1') ??
      cricketStreams[0] ??
      publishedVideos.find((v) => v.category === 'Live Cricket');
    const news =
      publishedVideos.find((v) => v.id === 'live-news-hindi-24x7') ??
      newsStreams[0] ??
      publishedVideos.find((v) => v.category === 'Live News');
    const series =
      publishedVideos.find((v) => v.id === 'yt-series-asur-s1') ??
      ottShelves.webSeries?.[0] ??
      publishedVideos.find((v) => v.category === 'Series');
    const cinema =
      publishedVideos.find((v) => v.id === 'open-tears-of-steel') ??
      publishedVideos.find((v) => v.category === 'Hindi Dub') ??
      publishedVideos[0];

    for (const candidate of [cricket, news, series, cinema]) {
      if (candidate && !picks.some((p) => p.id === candidate.id)) {
        picks.push(candidate);
      }
    }
    return picks;
  }, [publishedVideos, cricketStreams, newsStreams, ottShelves]);

  const heroVideo = heroSpotlights[heroIndex % Math.max(1, heroSpotlights.length)] ?? publishedVideos[0] ?? null;

  const filteredVideos = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return partyCatalog.filter((item) => {
      if (activeTab === 'watchlist' && !watchlistIds.includes(item.id)) {
        return false;
      }
      if (activeTab === 'browse' && categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (query) {
        const hay = `${item.title} ${item.category} ${item.imdbId ?? ''} ${item.description}`.toLowerCase();
        return hay.includes(query);
      }
      return true;
    });
  }, [partyCatalog, activeTab, watchlistIds, categoryFilter, searchQuery]);

  const showHotstarShelves =
    activeTab === 'browse' && categoryFilter === 'All' && searchQuery.trim().length === 0;

  const customShelfItems = useMemo(
    () => publishedVideos.filter((v) => v.category === 'Custom' || v.isCustom),
    [publishedVideos]
  );

  const handleToggleSave = (id: string, item?: VideoItem) => {
    if (item && !videos.some((x) => x.id === id)) {
      setVideos((prev) => [...prev, item]);
    }
    setWatchlistIds((prev) =>
      prev.includes(id) ? prev.filter((entry) => entry !== id) : [...prev, id]
    );
  };

  // Build 9 Smooth Auto-Sliding OTT & Live Category Shelves
  const slidingShelves = useMemo(() => {
    const cricketItems = mergeUniqueItems(
      publishedVideos.filter((v) => v.category === 'Live Cricket'),
      cricketStreams
    );
    const newsItems = mergeUniqueItems(
      publishedVideos.filter((v) => v.category === 'Live News' || v.category === 'Cricket News'),
      newsStreams
    );
    const seriesItems = mergeUniqueItems(
      publishedVideos.filter((v) => v.category === 'Series'),
      ottShelves.webSeries ?? []
    );
    const southHindiItems = mergeUniqueItems(
      publishedVideos.filter((v) => v.category === 'Hindi Dub'),
      mergeUniqueItems(liveMovies, dmMovies.filter((d) => d.category === 'Hindi Dub'))
    );
    const sciFiItems = mergeUniqueItems(
      publishedVideos.filter((v) => v.category === 'Sci-Fi'),
      ottShelves.hollywoodSciFi ?? []
    );
    const crimeThrillerItems = mergeUniqueItems(
      ottShelves.crimeThriller ?? [],
      publishedVideos.filter((v) => /thriller|crime|mystery|horror|squad|asur|black/i.test(v.title))
    );
    const animeItems = mergeUniqueItems(
      publishedVideos.filter((v) => v.category === 'Animation'),
      ottShelves.animeFamily ?? []
    );
    const musicItems = mergeUniqueItems(
      publishedVideos.filter((v) => v.category === 'Hindi Songs' || v.category === 'Bhojpuri Songs'),
      liveSongs
    );
    const classicDubItems = mergeUniqueItems(
      publishedVideos.filter(
        (v) =>
          v.category === 'Classic' ||
          v.category === 'Documentary' ||
          v.servers.some((s) => s.kind === 'video')
      ),
      iaMovies
    );

    return [
      {
        title: 'Live Cricket & Match Highlights',
        items: cricketItems,
        onViewAll: () => jumpToExplorer('cricket'),
        onLoadMore: cricketHasMore
          ? () => void loadLiveHub(cricketSection, cricketSearch, cricketPage + 1, true)
          : undefined,
        loadingMore: cricketLoading,
      },
      {
        title: '24x7 Live News & Cricket Updates',
        items: newsItems,
        onViewAll: () => jumpToExplorer('news'),
        onLoadMore: newsHasMore
          ? () => void loadLiveHub(newsSection, newsSearch, newsPage + 1, true)
          : undefined,
        loadingMore: newsLoading,
      },
      {
        title: 'Web Series & Full Season Serials',
        items: seriesItems,
        onViewAll: () => {
          setMovieCategory('webseries');
          jumpToExplorer('movies');
          void loadHindiMovies('webseries', '', 1, false);
        },
      },
      {
        title: 'South & Bollywood Blockbusters (Hindi Dubbed)',
        items: southHindiItems,
        onViewAll: () => jumpToExplorer('movies'),
        onLoadMore: movieHasMore
          ? () => void loadHindiMovies(movieCategory, movieSearch, moviePage + 1, true)
          : undefined,
        loadingMore: movieLoading,
      },
      {
        title: 'Hollywood Sci-Fi & Action (Hindi Dubbed)',
        items: sciFiItems,
        onViewAll: () => {
          setMovieCategory('hollywood');
          jumpToExplorer('movies');
          void loadHindiMovies('hollywood', '', 1, false);
        },
      },
      {
        title: 'Crime, Mystery & Suspense Thrillers',
        items: crimeThrillerItems,
        onViewAll: () => {
          setMovieCategory('thriller');
          jumpToExplorer('movies');
          void loadHindiMovies('thriller', '', 1, false);
        },
      },
      {
        title: 'Hindi Dubbed Anime & Family Cartoons',
        items: animeItems,
        onViewAll: () => {
          setMovieCategory('anime');
          jumpToExplorer('movies');
          void loadHindiMovies('anime', '', 1, false);
        },
      },
      {
        title: 'Hindi & Bhojpuri Hit Songs',
        items: musicItems,
        onViewAll: () => jumpToExplorer('songs'),
        onLoadMore: songHasMore
          ? () => void loadSongs(songCategory, songSearch, songPage + 1, true)
          : undefined,
        loadingMore: songLoading,
      },
      {
        title: 'OpenTube Movies & Indie Cinema',
        items: peertubeVideos,
        onViewAll: () => jumpToExplorer('peertube'),
        onLoadMore: peertubeHasMore
          ? () => void loadPeerTubeVideos(peertubeCat, peertubeSearch, peertubePage + 1, true)
          : undefined,
        loadingMore: peertubeLoading,
      },
      {
        title: 'Dub-Ready & Classic World Cinema',
        items: classicDubItems,
        onViewAll: () => jumpToExplorer('archive'),
      },
    ];
  }, [
    publishedVideos,
    cricketStreams,
    newsStreams,
    ottShelves,
    liveMovies,
    dmMovies,
    liveSongs,
    peertubeVideos,
    iaMovies,
    cricketHasMore,
    cricketSection,
    cricketSearch,
    cricketPage,
    cricketLoading,
    newsHasMore,
    newsSection,
    newsSearch,
    newsPage,
    newsLoading,
    movieHasMore,
    movieCategory,
    movieSearch,
    moviePage,
    movieLoading,
    songHasMore,
    songCategory,
    songSearch,
    songPage,
    songLoading,
    peertubeHasMore,
    peertubeCat,
    peertubeSearch,
    peertubePage,
    peertubeLoading,
  ]);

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
    if (!videos.some((x) => x.id === video.id)) {
      setVideos((prev) => [...prev, video]);
    }
    setActiveVideoId(video.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartWatchParty = (video: VideoItem) => {
    setPartyTargetVideo(video);
    setActiveTab('party');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const jumpToExplorer = (mode: ExplorerMode) => {
    setExplorerMode(mode);
    if (mode === 'freemovies' && dmMovies.length === 0) void loadFreeMovies('hindi', '', 1, false);
    if (mode === 'peertube' && peertubeVideos.length === 0) void loadPeerTubeVideos('all', '', 1, false);
    if (mode === 'archive' && iaMovies.length === 0) void loadArchiveMovies('', 1, false, iaCollection);
    if (mode === 'news' && newsStreams.length === 0) void loadLiveHub(newsSection, '', 1, false);
    if (mode === 'cricket' && cricketStreams.length === 0) void loadLiveHub(cricketSection, '', 1, false);
    explorerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100 pb-20 md:pb-12">
      {/* Top Bar Contract: Zone 1 Brand wordmark — Zone 2 5 single-line nav links — Zone 3 1 primary action */}
      <header className="sticky top-0 z-30 border-b border-zinc-900 bg-[#070709]/92 backdrop-blur-md">
        <div className="mx-auto flex h-13 md:h-16 max-w-7xl items-center justify-between gap-8 px-4 md:px-8">
          <button
            type="button"
            onClick={() => {
              setActiveTab('browse');
              setCategoryFilter('All');
              setActiveVideoId(null);
            }}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded"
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
              Discover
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
              Dub Studio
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
              Saved ({watchlistIds.length})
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
              Manage
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex min-h-[38px] md:min-h-[40px] items-center gap-2 rounded-lg bg-rose-600 px-3.5 md:px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Stream</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 pt-5 md:px-8 md:pt-7">
        {activeTab === 'party' ? (
          <WatchPartyRoom
            catalogVideos={partyCatalog}
            initialVideo={partyTargetVideo}
            initialRoomCode={initialPartyCode}
            dataSaver={effectiveDataSaver}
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
            {/* Active Cinema / Broadcast Player */}
            {activeVideo && (
              <TheaterPlayer
                video={activeVideo}
                isSaved={watchlistIds.includes(activeVideo.id)}
                dataSaver={effectiveDataSaver}
                relatedCatalog={partyCatalog}
                watchlistIds={watchlistIds}
                onToggleSave={handleToggleSave}
                onToggleUnavailable={handleToggleUnavailable}
                onOpenAiDub={(v) => {
                  setDubTargetVideo(v);
                  setActiveTab('dub');
                }}
                onStartWatchParty={handleStartWatchParty}
                onPlayVideo={handleSelectVideo}
                onClose={() => setActiveVideoId(null)}
              />
            )}

            {/* Spotlight Showcase Hero with 3-Channel Queue Switcher */}
            {!activeVideo && activeTab === 'browse' && heroVideo && (
              <section
                aria-label="Featured spotlight"
                className="relative overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-950"
              >
                <div className="relative aspect-[16/10] sm:aspect-[16/7] w-full">
                  {heroVideo.posterUrl ? (
                    <img
                      src={optimizePosterUrl(heroVideo.posterUrl, effectiveDataSaver)}
                      alt={sanitizeDisplayTitle(heroVideo.title)}
                      loading="eager"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      className={`h-full w-full bg-gradient-to-br ${heroVideo.fallbackGradient}`}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#070709] via-[#070709]/60 to-transparent" />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#070709]/95 via-[#070709]/45 to-transparent" />

                  <div className="absolute inset-x-0 bottom-0 flex flex-col lg:flex-row lg:items-end justify-between gap-6 p-5 sm:p-8 md:p-10">
                    <div className="max-w-2xl space-y-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                        {isLiveStreamItem(heroVideo.duration, heroVideo.category) && (
                          <>
                            <span className="inline-flex items-center gap-1.5 font-semibold text-rose-400">
                              <span
                                className="h-2 w-2 rounded-full bg-rose-500 animate-pulse"
                                aria-hidden="true"
                              />
                              <span>LIVE NOW</span>
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>{heroVideo.category}</span>
                        <span aria-hidden="true">·</span>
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
                        <span className="font-mono-tabular text-zinc-400">
                          {heroVideo.servers.length}{' '}
                          {heroVideo.servers.length === 1 ? 'feed' : 'feeds'}
                        </span>
                      </div>

                      <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
                        {sanitizeDisplayTitle(heroVideo.title)}
                      </h1>

                      <p className="text-sm text-zinc-300 line-clamp-2 max-w-xl leading-relaxed">
                        {heroVideo.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => handleSelectVideo(heroVideo)}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                          <span>
                            {isLiveStreamItem(heroVideo.duration, heroVideo.category)
                              ? 'Watch Live'
                              : 'Watch Now'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleStartWatchParty(heroVideo)}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/45 px-4 py-2.5 text-sm font-medium text-emerald-200 hover:bg-emerald-950/70 transition-colors whitespace-nowrap shrink-0"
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
                            className={`h-4 w-4 ${
                              watchlistIds.includes(heroVideo.id) ? 'fill-current text-rose-400' : ''
                            }`}
                            aria-hidden="true"
                          />
                          <span>{watchlistIds.includes(heroVideo.id) ? 'Saved' : 'Save'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Up Next / Spotlight Selector Rail */}
                    {heroSpotlights.length > 1 && (
                      <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1 lg:pb-0">
                        {heroSpotlights.map((spot, idx) => {
                          const isSelected = heroIndex % heroSpotlights.length === idx;
                          return (
                            <button
                              key={`hero-spot-${spot.id}`}
                              type="button"
                              onClick={() => setHeroIndex(idx)}
                              className={`group/spot relative w-36 sm:w-40 shrink-0 overflow-hidden rounded-xl border text-left transition-colors ${
                                isSelected
                                  ? 'border-rose-500 bg-zinc-900'
                                  : 'border-zinc-800 bg-zinc-950/80 opacity-75 hover:opacity-100'
                              }`}
                            >
                              <div className="aspect-video w-full overflow-hidden">
                                {spot.posterUrl && (
                                  <img
                                    src={optimizePosterUrl(spot.posterUrl, effectiveDataSaver)}
                                    alt={sanitizeDisplayTitle(spot.title)}
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover"
                                  />
                                )}
                              </div>
                              <div className="px-2.5 py-2 bg-zinc-950/90">
                                <p className="text-[10px] font-medium text-zinc-400 truncate">
                                  {spot.category}
                                </p>
                                <p className="text-xs font-semibold text-zinc-100 truncate">
                                  {sanitizeDisplayTitle(spot.title)}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Category Dock + Workspace Search & Network Utility Bar */}
            <section aria-label="Categories and search" className="space-y-4">
              {activeTab === 'browse' && (
                <div
                  className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1"
                  role="tablist"
                  aria-label="Browse categories"
                >
                  {CATEGORY_DOCK.map((cat) => {
                    const Icon = getCategoryIcon(cat.id);
                    const isSelected = categoryFilter === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => handleSelectCategoryDock(cat.id, cat.explorer)}
                        className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3.5 py-2 text-left transition-colors whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'border-rose-500 bg-rose-600/15 text-white'
                            : 'border-zinc-800/90 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700 hover:text-white'
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isSelected ? 'text-rose-400' : 'text-zinc-400'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="leading-tight">
                          <span className="block text-xs font-semibold">{cat.label}</span>
                          <span className="block text-[10px] text-zinc-400">{cat.sub}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleOnlineCatalogSearch(searchQuery);
                  }}
                  className="flex flex-1 max-w-xl items-center gap-2"
                >
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search any movie, web series, serial, match, or song..."
                      aria-label="Search streams"
                      className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900/80 pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                  {searchQuery.trim().length >= 2 && (
                    <button
                      type="submit"
                      disabled={onlineSearchLoading}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {onlineSearchLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Search className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Search Online</span>
                    </button>
                  )}
                </form>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={cycleDataSaverMode}
                    title="Toggle Low-Data / Slow Network Mode"
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      effectiveDataSaver
                        ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {dataSaverMode === 'auto'
                        ? effectiveDataSaver
                          ? 'Kam Net (Auto)'
                          : 'Auto Net'
                        : dataSaverMode === 'on'
                        ? 'Kam Net ON'
                        : 'HD Mode'}
                    </span>
                  </button>

                  <PWAInstallButton />

                  <button
                    type="button"
                    onClick={() => setFeedModalOpen(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Import Feed</span>
                  </button>
                </div>
              </div>

              {!showHotstarShelves && (
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <h2 className="font-display text-base font-semibold text-zinc-100">
                    {activeTab === 'watchlist' ? 'Saved Watchlist' : `${categoryFilter} Lineup`}
                  </h2>
                  <span className="font-mono-tabular">
                    {filteredVideos.length} {filteredVideos.length === 1 ? 'stream' : 'streams'}
                  </span>
                </div>
              )}
            </section>

            {/* Smooth Auto-Sliding OTT Category Shelves OR Filtered Grid */}
            {showHotstarShelves ? (
              <div className="space-y-9">
                {slidingShelves.map((shelf) => (
                  <CinemaCarouselShelf
                    key={shelf.title}
                    title={shelf.title}
                    items={shelf.items}
                    activeVideoId={activeVideoId}
                    watchlistIds={watchlistIds}
                    dataSaver={effectiveDataSaver}
                    onPlay={handleSelectVideo}
                    onToggleSave={handleToggleSave}
                    onWatchParty={handleStartWatchParty}
                    onRemove={handleRemoveVideo}
                    onViewAll={shelf.onViewAll}
                    onLoadMore={shelf.onLoadMore}
                    loadingMore={shelf.loadingMore}
                  />
                ))}

                {customShelfItems.length > 0 && (
                  <CinemaCarouselShelf
                    title="Your Added Streams"
                    items={customShelfItems}
                    activeVideoId={activeVideoId}
                    watchlistIds={watchlistIds}
                    dataSaver={effectiveDataSaver}
                    onPlay={handleSelectVideo}
                    onToggleSave={handleToggleSave}
                    onWatchParty={handleStartWatchParty}
                    onRemove={handleRemoveVideo}
                    onViewAll={() => setCategoryFilter('Custom')}
                  />
                )}
              </div>
            ) : filteredVideos.length > 0 ? (
              <section
                aria-label="Stream catalog grid"
                className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              >
                {filteredVideos.map((video) => (
                  <VideoCard
                    key={video.id}
                    video={video}
                    isActive={activeVideoId === video.id}
                    isSaved={watchlistIds.includes(video.id)}
                    dataSaver={effectiveDataSaver}
                    onPlay={handleSelectVideo}
                    onToggleSave={handleToggleSave}
                    onWatchParty={handleStartWatchParty}
                    onRemove={video.isCustom ? handleRemoveVideo : undefined}
                  />
                ))}
              </section>
            ) : (
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-10 text-center space-y-3">
                <p className="text-sm font-medium text-zinc-200">
                  {activeTab === 'watchlist'
                    ? 'Your saved watchlist is empty.'
                    : 'No streams matched your current filter.'}
                </p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  {activeTab === 'watchlist'
                    ? 'Tap Save on any movie, live cricket stream, news channel, or song.'
                    : 'Clear your search query or explore live cricket, news, and movies below.'}
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-3">
                  {activeTab === 'watchlist' ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('browse')}
                      className="min-h-[44px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                    >
                      Discover Streams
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

            {/* Unified Live Broadcast & On-Demand Explorer (Zero Third-Party Branding) */}
            {activeTab === 'browse' && (
              <section
                ref={explorerSectionRef}
                aria-label="Live Cricket, News, Movies and Music Explorer"
                className="rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-4 sm:p-6 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExplorerMode('cricket')}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        explorerMode === 'cricket'
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      <Trophy className="h-4 w-4" aria-hidden="true" />
                      <span>Live Cricket</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setExplorerMode('news');
                        if (newsStreams.length === 0) void loadLiveHub(newsSection, '', 1, false);
                      }}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        explorerMode === 'news'
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      <Radio className="h-4 w-4" aria-hidden="true" />
                      <span>Live News 24x7</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setExplorerMode('movies')}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        explorerMode === 'movies'
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      <Film className="h-4 w-4" aria-hidden="true" />
                      <span>Hindi Dub Movies</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setExplorerMode('songs')}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        explorerMode === 'songs'
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      <Music className="h-4 w-4" aria-hidden="true" />
                      <span>Hindi &amp; Bhojpuri Songs</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setExplorerMode('freemovies');
                        if (dmMovies.length === 0) void loadFreeMovies('hindi', '', 1, false);
                      }}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        explorerMode === 'freemovies'
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      <Tv className="h-4 w-4" aria-hidden="true" />
                      <span>Free Cinema Hub</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setExplorerMode('peertube');
                        if (peertubeVideos.length === 0) void loadPeerTubeVideos('all', '', 1, false);
                      }}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        explorerMode === 'peertube'
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      <Clapperboard className="h-4 w-4" aria-hidden="true" />
                      <span>OpenTube Platform</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setExplorerMode('archive');
                        if (iaMovies.length === 0) void loadArchiveMovies('', 1, false, iaCollection);
                      }}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        explorerMode === 'archive'
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      <Globe className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {iaNumFound > 0
                          ? `${iaNumFound.toLocaleString()}+ Cinema Archive`
                          : '22,000+ Cinema Archive'}
                      </span>
                    </button>
                  </div>

                  <p className="text-[11px] text-zinc-400">
                    {effectiveDataSaver
                      ? 'Kam Net Mode active · Low-data playback'
                      : 'Ad-free clean player · Zero external channel logos'}
                  </p>
                </div>

                {/* EXPLORER 1: LIVE CRICKET & CRICKET NEWS */}
                {explorerMode === 'cricket' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['cricket_live', 'Live Cricket Matches'],
                            ['cricket_highlights', 'Match Highlights'],
                            ['cricket_news', 'Cricket News Desk'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setCricketSection(key);
                              setCricketSearch('');
                              void loadLiveHub(key, '', 1, false);
                            }}
                            className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              cricketSection === key
                                ? 'border-rose-500 bg-rose-600 text-white'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void loadLiveHub(cricketSection, cricketSearch, 1, false);
                        }}
                        className="flex items-center gap-2 w-full md:w-auto"
                      >
                        <input
                          type="search"
                          value={cricketSearch}
                          onChange={(e) => setCricketSearch(e.target.value)}
                          placeholder="Search match, team, IPL, T20, Virat..."
                          aria-label="Search cricket streams"
                          className="flex-1 md:w-64 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={cricketLoading}
                          className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {cricketLoading ? 'Loading...' : 'Find'}
                        </button>
                      </form>
                    </div>

                    {cricketError && (
                      <p className="text-xs text-amber-400" role="alert">
                        {cricketError}
                      </p>
                    )}

                    {cricketLoading && cricketStreams.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" aria-hidden="true" />
                        <span>Tuning live cricket broadcasts &amp; highlights...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                          {cricketStreams.map((item) => (
                            <VideoCard
                              key={`cric-${item.id}`}
                              video={item}
                              isActive={activeVideoId === item.id}
                              isSaved={watchlistIds.includes(item.id)}
                              dataSaver={effectiveDataSaver}
                              onPlay={handleSelectVideo}
                              onToggleSave={(id) => {
                                if (!videos.some((x) => x.id === id)) {
                                  setVideos((prev) => [...prev, item]);
                                }
                                handleToggleSave(id);
                              }}
                              onWatchParty={handleStartWatchParty}
                            />
                          ))}
                        </div>

                        {cricketHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={cricketLoading}
                              onClick={() =>
                                void loadLiveHub(
                                  cricketSection,
                                  cricketSearch,
                                  cricketPage + 1,
                                  true
                                )
                              }
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                            >
                              {cricketLoading ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Loading Page {cricketPage + 1}...</span>
                                </>
                              ) : (
                                <span>
                                  Load More Cricket ({cricketStreams.length} loaded · Page{' '}
                                  {cricketPage})
                                </span>
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* EXPLORER 2: 24x7 LIVE NEWS (HINDI, WORLD, BUSINESS) */}
                {explorerMode === 'news' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['news_hindi', 'Hindi Live News 24x7'],
                            ['news_world', 'World Live News'],
                            ['news_business', 'Business & Market Live'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setNewsSection(key);
                              setNewsSearch('');
                              void loadLiveHub(key, '', 1, false);
                            }}
                            className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              newsSection === key
                                ? 'border-rose-500 bg-rose-600 text-white'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void loadLiveHub(newsSection, newsSearch, 1, false);
                        }}
                        className="flex items-center gap-2 w-full md:w-auto"
                      >
                        <input
                          type="search"
                          value={newsSearch}
                          onChange={(e) => setNewsSearch(e.target.value)}
                          placeholder="Search breaking news topic (e.g. Budget, Election, Tech)..."
                          aria-label="Search live news streams"
                          className="flex-1 md:w-64 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={newsLoading}
                          className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {newsLoading ? 'Loading...' : 'Find'}
                        </button>
                      </form>
                    </div>

                    {newsError && (
                      <p className="text-xs text-amber-400" role="alert">
                        {newsError}
                      </p>
                    )}

                    {newsLoading && newsStreams.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" aria-hidden="true" />
                        <span>Connecting 24x7 live news bulletins...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                          {newsStreams.map((item) => (
                            <VideoCard
                              key={`news-${item.id}`}
                              video={item}
                              isActive={activeVideoId === item.id}
                              isSaved={watchlistIds.includes(item.id)}
                              dataSaver={effectiveDataSaver}
                              onPlay={handleSelectVideo}
                              onToggleSave={(id) => {
                                if (!videos.some((x) => x.id === id)) {
                                  setVideos((prev) => [...prev, item]);
                                }
                                handleToggleSave(id);
                              }}
                              onWatchParty={handleStartWatchParty}
                            />
                          ))}
                        </div>

                        {newsHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={newsLoading}
                              onClick={() =>
                                void loadLiveHub(newsSection, newsSearch, newsPage + 1, true)
                              }
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                            >
                              {newsLoading ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Loading Page {newsPage + 1}...</span>
                                </>
                              ) : (
                                <span>
                                  Load More News Streams ({newsStreams.length} loaded · Page{' '}
                                  {newsPage})
                                </span>
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* EXPLORER 3: HINDI DUBBED MOVIES */}
                {explorerMode === 'movies' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['all', 'All Hindi Dub'],
                            ['webseries', 'Web Series'],
                            ['south', 'South Hindi'],
                            ['hollywood', 'Hollywood Sci-Fi'],
                            ['thriller', 'Crime & Thriller'],
                            ['action', 'Action'],
                            ['comedy', 'Comedy'],
                            ['horror', 'Horror'],
                            ['anime', 'Anime Hindi'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setMovieCategory(key);
                              setMovieSearch('');
                              void loadHindiMovies(key, '', 1, false);
                            }}
                            className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              movieCategory === key
                                ? 'border-rose-500 bg-rose-600 text-white'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void loadHindiMovies(movieCategory, movieSearch, 1, false);
                        }}
                        className="flex items-center gap-2 w-full md:w-auto"
                      >
                        <input
                          type="search"
                          value={movieSearch}
                          onChange={(e) => setMovieSearch(e.target.value)}
                          placeholder="Search actor or Hindi movie (e.g. Allu Arjun, Horror)..."
                          aria-label="Search Hindi dubbed movies"
                          className="flex-1 md:w-64 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={movieLoading}
                          className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {movieLoading ? 'Loading...' : 'Find'}
                        </button>
                      </form>
                    </div>

                    {movieError && (
                      <p className="text-xs text-amber-400" role="alert">
                        {movieError}
                      </p>
                    )}

                    {movieLoading && liveMovies.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" aria-hidden="true" />
                        <span>Loading Hindi dubbed full movies...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                          {liveMovies.map((item) => (
                            <VideoCard
                              key={`mov-live-${item.id}`}
                              video={item}
                              isActive={activeVideoId === item.id}
                              isSaved={watchlistIds.includes(item.id)}
                              dataSaver={effectiveDataSaver}
                              onPlay={handleSelectVideo}
                              onToggleSave={(id) => {
                                if (!videos.some((x) => x.id === id)) {
                                  setVideos((prev) => [...prev, item]);
                                }
                                handleToggleSave(id);
                              }}
                              onWatchParty={handleStartWatchParty}
                            />
                          ))}
                        </div>

                        {movieHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={movieLoading}
                              onClick={() =>
                                void loadHindiMovies(
                                  movieCategory,
                                  movieSearch,
                                  moviePage + 1,
                                  true
                                )
                              }
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                            >
                              {movieLoading ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Loading Page {moviePage + 1}...</span>
                                </>
                              ) : (
                                <span>
                                  Load More Hindi Movies ({liveMovies.length} loaded · Page{' '}
                                  {moviePage})
                                </span>
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* EXPLORER 4: HINDI & BHOJPURI SONGS */}
                {explorerMode === 'songs' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['all', 'All Songs'],
                            ['hindi', 'Hindi Songs'],
                            ['bhojpuri', 'Bhojpuri Songs'],
                            ['arijit', 'Arijit Singh'],
                            ['pawan', 'Pawan Singh'],
                            ['khesari', 'Khesari Lal'],
                            ['romantic', 'Romantic'],
                            ['dj', 'DJ Party'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setSongCategory(key);
                              setSongSearch('');
                              void loadSongs(key, '', 1, false);
                            }}
                            className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              songCategory === key
                                ? 'border-rose-500 bg-rose-600 text-white'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void loadSongs(songCategory, songSearch, 1, false);
                        }}
                        className="flex items-center gap-2 w-full md:w-auto"
                      >
                        <input
                          type="search"
                          value={songSearch}
                          onChange={(e) => setSongSearch(e.target.value)}
                          placeholder="Search song, singer (Arijit, Pawan Singh, DJ)..."
                          aria-label="Search Hindi and Bhojpuri songs"
                          className="flex-1 md:w-64 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={songLoading}
                          className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {songLoading ? 'Loading...' : 'Find'}
                        </button>
                      </form>
                    </div>

                    {songError && (
                      <p className="text-xs text-amber-400" role="alert">
                        {songError}
                      </p>
                    )}

                    {songLoading && liveSongs.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" aria-hidden="true" />
                        <span>Loading Hindi &amp; Bhojpuri video songs...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                          {liveSongs.map((songItem) => (
                            <VideoCard
                              key={`song-live-${songItem.id}`}
                              video={songItem}
                              isActive={activeVideoId === songItem.id}
                              isSaved={watchlistIds.includes(songItem.id)}
                              dataSaver={effectiveDataSaver}
                              onPlay={handleSelectVideo}
                              onToggleSave={(id) => {
                                if (!videos.some((x) => x.id === id)) {
                                  setVideos((prev) => [...prev, songItem]);
                                }
                                handleToggleSave(id);
                              }}
                              onWatchParty={handleStartWatchParty}
                            />
                          ))}
                        </div>

                        {songHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={songLoading}
                              onClick={() =>
                                void loadSongs(songCategory, songSearch, songPage + 1, true)
                              }
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                            >
                              {songLoading ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Loading Page {songPage + 1}...</span>
                                </>
                              ) : (
                                <span>
                                  Load More Songs ({liveSongs.length} loaded · Page {songPage})
                                </span>
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* EXPLORER 5: FREE CINEMA HUB */}
                {explorerMode === 'freemovies' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['hindi', 'Full Hindi Movies'],
                            ['south', 'South Hindi Dubbed'],
                            ['hollywood', 'Hollywood Hindi'],
                            ['bollywood', 'Bollywood Classics'],
                            ['songs', 'Hindi Songs'],
                            ['bhojpuri', 'Bhojpuri Videos'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setDmCategory(key);
                              setDmSearch('');
                              void loadFreeMovies(key, '', 1, false);
                            }}
                            className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              dmCategory === key
                                ? 'border-rose-500 bg-rose-600 text-white'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void loadFreeMovies(dmCategory, dmSearch, 1, false);
                        }}
                        className="flex items-center gap-2 w-full md:w-auto"
                      >
                        <input
                          type="search"
                          value={dmSearch}
                          onChange={(e) => setDmSearch(e.target.value)}
                          placeholder="Search free movies or songs (e.g. Action, Comedy)..."
                          aria-label="Search Free Cinema Hub"
                          className="flex-1 md:w-64 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={dmLoading}
                          className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {dmLoading ? 'Loading...' : 'Find'}
                        </button>
                      </form>
                    </div>

                    {dmError && (
                      <p className="text-xs text-amber-400" role="alert">
                        {dmError}
                      </p>
                    )}

                    {dmLoading && dmMovies.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" aria-hidden="true" />
                        <span>Loading extra free movies...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                          {dmMovies.map((dmItem) => (
                            <VideoCard
                              key={`dm-live-${dmItem.id}`}
                              video={dmItem}
                              isActive={activeVideoId === dmItem.id}
                              isSaved={watchlistIds.includes(dmItem.id)}
                              dataSaver={effectiveDataSaver}
                              onPlay={handleSelectVideo}
                              onToggleSave={(id) => {
                                if (!videos.some((x) => x.id === id)) {
                                  setVideos((prev) => [...prev, dmItem]);
                                }
                                handleToggleSave(id);
                              }}
                              onWatchParty={handleStartWatchParty}
                            />
                          ))}
                        </div>

                        {dmHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={dmLoading}
                              onClick={() =>
                                void loadFreeMovies(dmCategory, dmSearch, dmPage + 1, true)
                              }
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                            >
                              {dmLoading ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Loading Page {dmPage + 1}...</span>
                                </>
                              ) : (
                                <span>
                                  Load More Free Movies ({dmMovies.length} loaded · Page {dmPage})
                                </span>
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* EXPLORER 6: OPENTUBE FEDERATED VIDEO & MOVIES PLATFORM (Direct HLS/MP4 + Clean Iframe) */}
                {explorerMode === 'peertube' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['all', 'All OpenTube Movies'],
                            ['hindi', 'Hindi & Indian'],
                            ['action', 'Action & Thriller'],
                            ['scifi', 'Sci-Fi & Fantasy'],
                            ['animation', 'Animation'],
                            ['documentary', 'Documentary'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setPeertubeCat(key);
                              setPeertubeSearch('');
                              void loadPeerTubeVideos(key, '', 1, false);
                            }}
                            className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              peertubeCat === key
                                ? 'border-rose-500 bg-rose-600 text-white'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void loadPeerTubeVideos(peertubeCat, peertubeSearch, 1, false);
                        }}
                        className="flex items-center gap-2 w-full md:w-auto"
                      >
                        <input
                          type="search"
                          value={peertubeSearch}
                          onChange={(e) => setPeertubeSearch(e.target.value)}
                          placeholder="Search OpenTube movies & indie videos..."
                          aria-label="Search OpenTube catalog"
                          className="flex-1 md:w-72 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={peertubeLoading}
                          className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {peertubeLoading ? 'Loading...' : 'Search'}
                        </button>
                      </form>
                    </div>

                    {peertubeError && (
                      <p className="text-xs text-amber-400" role="alert">
                        {peertubeError}
                      </p>
                    )}

                    {peertubeLoading && peertubeVideos.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" aria-hidden="true" />
                        <span>Loading OpenTube movies &amp; direct HLS streams...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                          {peertubeVideos.map((ptItem) => (
                            <VideoCard
                              key={`pt-live-${ptItem.id}`}
                              video={ptItem}
                              isActive={activeVideoId === ptItem.id}
                              isSaved={watchlistIds.includes(ptItem.id)}
                              dataSaver={effectiveDataSaver}
                              onPlay={handleSelectVideo}
                              onToggleSave={(id) => {
                                if (!videos.some((x) => x.id === id)) {
                                  setVideos((prev) => [...prev, ptItem]);
                                }
                                handleToggleSave(id);
                              }}
                              onWatchParty={handleStartWatchParty}
                            />
                          ))}
                        </div>

                        {peertubeHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={peertubeLoading}
                              onClick={() =>
                                void loadPeerTubeVideos(
                                  peertubeCat,
                                  peertubeSearch,
                                  peertubePage + 1,
                                  true
                                )
                              }
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                            >
                              {peertubeLoading ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Loading Page {peertubePage + 1}...</span>
                                </>
                              ) : (
                                <span>Load More OpenTube Movies</span>
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* EXPLORER 7: 22,400+ CINEMA ARCHIVE */}
                {explorerMode === 'archive' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['all', 'Feature Films (22k+)'],
                            ['hindi', 'Hindi & Indian'],
                            ['cartoons', 'Cartoons & Anime'],
                            ['scifi', 'Sci-Fi & Noir'],
                            ['world', 'World Cinema'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setIaCollection(key);
                              setIaSearch('');
                              void loadArchiveMovies('', 1, false, key);
                            }}
                            className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              iaCollection === key
                                ? 'border-rose-500 bg-rose-600 text-white'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void loadArchiveMovies(iaSearch, 1, false, iaCollection);
                        }}
                        className="flex items-center gap-2 w-full md:w-auto"
                      >
                        <input
                          type="search"
                          value={iaSearch}
                          onChange={(e) => setIaSearch(e.target.value)}
                          placeholder="Search 22,000+ movies (e.g. Chaplin, Sci-Fi, Hindi)..."
                          aria-label="Search Cinema Archive"
                          className="flex-1 md:w-72 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={iaLoading}
                          className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {iaLoading ? 'Loading...' : 'Search'}
                        </button>
                      </form>
                    </div>

                    {iaNumFound > 0 && (
                      <p className="text-xs text-zinc-400">
                        Showing {iaMovies.length} of {iaNumFound.toLocaleString()} free cinema archive titles.
                      </p>
                    )}

                    {iaError && (
                      <p className="text-xs text-amber-400" role="alert">
                        {iaError}
                      </p>
                    )}

                    {iaLoading && iaMovies.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" aria-hidden="true" />
                        <span>Loading Cinema Archive films...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                          {iaMovies.map((iaItem) => (
                            <VideoCard
                              key={`ia-live-${iaItem.id}`}
                              video={iaItem}
                              isActive={activeVideoId === iaItem.id}
                              isSaved={watchlistIds.includes(iaItem.id)}
                              dataSaver={effectiveDataSaver}
                              onPlay={handleSelectVideo}
                              onToggleSave={(id) => {
                                if (!videos.some((x) => x.id === id)) {
                                  setVideos((prev) => [...prev, iaItem]);
                                }
                                handleToggleSave(id);
                              }}
                              onWatchParty={handleStartWatchParty}
                            />
                          ))}
                        </div>

                        {iaHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={iaLoading}
                              onClick={() =>
                                void loadArchiveMovies(iaSearch, iaPage + 1, true, iaCollection)
                              }
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                            >
                              {iaLoading ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Loading Page {iaPage + 1}...</span>
                                </>
                              ) : (
                                <span>
                                  Load More Movies ({iaMovies.length} / {iaNumFound.toLocaleString()})
                                </span>
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="mx-auto mt-12 max-w-7xl border-t border-zinc-900 px-4 py-6 text-xs text-zinc-500 md:px-8 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p>OpenFrame — Live Cricket, 24x7 News, Cinema, Songs &amp; Group Watch Party.</p>
        <button
          type="button"
          onClick={() => setFeedModalOpen(true)}
          className="text-left text-zinc-400 hover:text-zinc-200 underline underline-offset-4 whitespace-nowrap shrink-0"
        >
          Manage Portable JSON Feed
        </button>
      </footer>

      {/* Mobile Thumb Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-14 grid-cols-5 border-t border-zinc-800 bg-[#070709]/95 backdrop-blur-md md:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveTab('browse')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] ${
            activeTab === 'browse' ? 'text-rose-500' : 'text-zinc-400'
          }`}
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          <span className="text-[10px] font-medium">Discover</span>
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
          <span className="text-[10px] font-medium">Dub</span>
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
          <span className="text-[10px] font-medium">Manage</span>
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

      <OfflineIndicator />
    </div>
  );
}
