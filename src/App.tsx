import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Clapperboard,
  Disc3,
  Download,
  Eye,
  Film,
  Globe,
  GraduationCap,
  HardDrive,
  History,
  Home,
  Languages,
  Loader2,
  MessageCircle,
  Monitor,
  Music,
  Newspaper,
  PlaySquare,
  Plus,
  Radio,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  Star,
  Trash2,
  Trophy,
  Tv,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { AddVideoModal } from './components/AddVideoModal.tsx';
import { AdminPanel } from './components/AdminPanel.tsx';
import { CinemaCarouselShelf } from './components/CinemaCarouselShelf.tsx';
import { FeedManagerModal } from './components/FeedManagerModal.tsx';
import { LiveDubStudio } from './components/LiveDubStudio.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { OpenFrameEmblem } from './components/OpenFrameLogo.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { ReelsFeed } from './components/ReelsFeed.tsx';
import { SocialConnectHub } from './components/SocialConnectHub.tsx';
import { TheaterPlayer } from './components/TheaterPlayer.tsx';
import { VideoCard } from './components/VideoCard.tsx';
import { WatchPartyRoom } from './components/WatchPartyRoom.tsx';
import { WhatsAppCallOverlay } from './components/WhatsAppCallOverlay.tsx';
import { STARTER_CATALOG } from './data/starterCatalog.ts';
import {
  useSocialNetwork,
  type ReelUpdateEvent,
  type SystemSyncEvent,
} from './hooks/useSocialNetwork.ts';
import type { AppReleaseInfo, VideoCategory, VideoItem } from './types/video.ts';
import {
  apiUrl,
  applyAppUpdateReload,
  applyViewportMode,
  closeNativeYoutubePlayer,
  getInstalledBuildNumber,
  getSavedDataSaverMode,
  getSavedDesktopMode,
  getSeenAppBuild,
  hasNativeOtaEngine,
  hasNativeYoutubeEngine,
  isEffectiveDataSaver,
  openNativeYoutubeBackup,
  optimizePosterUrl,
  readApiCache,
  setSavedDataSaverMode,
  setSavedDesktopMode,
  setSeenAppBuild,
  triggerNativeOtaUpdate,
  writeApiCache,
  type DataSaverMode,
} from './utils/appRuntime.ts';
import { isLiveStreamItem, sanitizeDisplayTitle } from './utils/brandSanitizer.ts';
import {
  fetchClientArchiveMovies,
  fetchClientDailymotionVideos,
  fetchClientPeerTubeVideos,
  fetchResilientCatalogFallback,
} from './utils/clientFallbacks.ts';
import {
  downloadToPhoneFiles,
  formatBytesCompact,
  listOfflineCopies,
  removeOfflineCopy,
  resolveVideoDownload,
  type OfflineSavedFile,
} from './utils/mobileDownload.ts';
import {
  clearWatchHistory,
  readWatchHistory,
  recordWatchHistory,
  type WatchHistoryEntry,
} from './utils/watchHistory.ts';

type ActiveTab = 'browse' | 'reels' | 'social' | 'party' | 'library';
type LibrarySubTab = 'watchlist' | 'downloads' | 'dub' | 'admin';
type CategoryFilter = 'All' | VideoCategory;
type ExplorerMode =
  | 'cricket'
  | 'news'
  | 'tvshows'
  | 'study'
  | 'youtube'
  | 'worldtv'
  | 'movies'
  | 'songs'
  | 'freemovies'
  | 'peertube'
  | 'archive';
type CricketSection = 'cricket_live' | 'cricket_highlights' | 'cricket_news';
type NewsSection = 'news_hindi' | 'news_world' | 'news_business';
type TvShowCat =
  | 'all'
  | 'live'
  | 'biggboss'
  | 'kapil'
  | 'cid'
  | 'comedy'
  | 'reality'
  | 'serials';
type StudyCat = 'all' | 'live' | 'upsc' | 'jeeneet' | 'coding' | 'boards' | 'english';
type YtAllCat =
  | 'all'
  | 'live'
  | 'study'
  | 'biggboss'
  | 'movies'
  | 'songs'
  | 'cricket'
  | 'news'
  | 'tech';
type WorldTvCat =
  | 'all'
  | 'movies'
  | 'entertainment'
  | 'music'
  | 'sports'
  | 'news'
  | 'comedy'
  | 'kids';
type MovieCat =
  | 'all'
  | 'webseries'
  | 'south'
  | 'bollywood'
  | 'hollywood'
  | 'thriller'
  | 'action'
  | 'comedy'
  | 'horror'
  | 'punjabi'
  | 'bhojpuri_movies'
  | 'anime';
type SongCat = 'all' | 'hindi' | 'bhojpuri' | 'arijit' | 'pawan' | 'khesari' | 'romantic' | 'dj';
type FreeMovieCat = 'hindi' | 'south' | 'hollywood' | 'bollywood' | 'songs' | 'bhojpuri';
type PeerTubeCat = 'all' | 'hindi' | 'action' | 'scifi' | 'animation' | 'documentary';
type ArchiveCollection = 'all' | 'hindi' | 'cartoons' | 'scifi' | 'world';

interface OttShelvesPayload {
  worldLiveTv?: VideoItem[];
  studyLive?: VideoItem[];
  webSeries?: VideoItem[];
  tvShows?: VideoItem[];
  crimeThriller?: VideoItem[];
  hollywoodSciFi?: VideoItem[];
  animeFamily?: VideoItem[];
}

interface LiveCricketMatchCard {
  id: string;
  leagueId: string;
  leagueName: string;
  shortName: string;
  name: string;
  status: 'live' | 'upcoming' | 'result';
  statusDetail: string;
  summary: string;
  isIpl: boolean;
  competitors: Array<{
    name: string;
    abbreviation: string;
    score: string;
    logo?: string;
  }>;
}

interface CricketMatchDetailPayload {
  statusDetail: string;
  session: string;
  venue: string;
  note: string;
  competitors: Array<{ name: string; abbreviation: string; score: string }>;
  matchcards: Array<{
    headline: string;
    players: Array<{
      name: string;
      runs?: string;
      balls?: string;
      fours?: string;
      sixes?: string;
      sr?: string;
      dismissal?: string;
      overs?: string;
      wickets?: string;
      conceded?: string;
      econ?: string;
    }>;
  }>;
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
  { id: 'TV Shows', label: 'TV Shows & Live', sub: 'Bigg Boss · Kapil · CID', explorer: 'tvshows' },
  { id: 'Study & Live', label: 'Live Study', sub: 'UPSC · JEE · Coding', explorer: 'study' },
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
    case 'TV Shows':
      return Tv;
    case 'Study & Live':
      return GraduationCap;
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
      return Eye;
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

function getInitialConnectUserId(): string | null {
  try {
    const id = new URLSearchParams(window.location.search).get('connect')?.trim();
    return id && id.length >= 3 && id.length <= 64 ? id : null;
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
            const staleGeoBlockedIds = new Set([
              'tv-bb-ep93',
              'tv-bb-ep92',
              'tv-bb-ep91',
              'tv-bb-ep89',
              'tv-bb-ep28',
              'tv-bb-ep21',
              'tv-bb-rewind',
              'tv-kkk-s15-10',
              'tv-kkk-s15-18',
              'dm-x9s9i84',
              'dm-xbn0gga',
              'ia-slow-motion-templae',
              'ia-hindi-songs-capcut-templates',
            ]);
            const cleaned = normalized.filter((n) => !staleGeoBlockedIds.has(n.id));
            const existingIds = new Set(cleaned.map((v) => v.id));
            const newStarterItems = STARTER_CATALOG.filter((s) => !existingIds.has(s.id));
            return [
              ...newStarterItems,
              ...cleaned.filter((n) => !starterMap.has(n.id)),
              ...cleaned.filter((n) => starterMap.has(n.id)),
            ];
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
  const [initialConnectUserId] = useState<string | null>(getInitialConnectUserId);
  const [activeTab, setActiveTab] = useState<ActiveTab>(
    initialPartyCode ? 'party' : initialConnectUserId ? 'social' : 'browse'
  );
  const [librarySubTab, setLibrarySubTab] = useState<LibrarySubTab>('watchlist');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [activeSeekSec, setActiveSeekSec] = useState<number | undefined>(undefined);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [heroPaused, setHeroPaused] = useState(false);
  const [dubTargetVideo, setDubTargetVideo] = useState<VideoItem | null>(null);
  const [partyTargetVideo, setPartyTargetVideo] = useState<VideoItem | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [feedModalOpen, setFeedModalOpen] = useState(false);
  const [desktopMode, setDesktopMode] = useState<boolean>(getSavedDesktopMode);
  const [playerFullDisplay, setPlayerFullDisplay] = useState(false);
  const [historyEntries, setHistoryEntries] = useState<WatchHistoryEntry[]>(() =>
    readWatchHistory()
  );
  const [offlineFiles, setOfflineFiles] = useState<OfflineSavedFile[]>(() => listOfflineCopies());
  const [quickDownloadToast, setQuickDownloadToast] = useState<string | null>(null);
  const [latestRelease, setLatestRelease] = useState<AppReleaseInfo | null>(null);
  const [seenBuildNumber, setSeenBuildNumber] = useState<number>(() =>
    Math.max(getSeenAppBuild(), getInstalledBuildNumber())
  );
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [swUpdateReady, setSwUpdateReady] = useState(false);
  const [otaUpdating, setOtaUpdating] = useState(false);
  const [otaProgressPct, setOtaProgressPct] = useState(0);
  const [otaStatusText, setOtaStatusText] = useState<string | null>(null);
  const [otaErrorText, setOtaErrorText] = useState<string | null>(null);
  const [liveSyncNotice, setLiveSyncNotice] = useState<string | null>(null);

  const [lastReelEvent, setLastReelEvent] = useState<ReelUpdateEvent | null>(null);
  const handleReelEvent = useCallback((evt: ReelUpdateEvent) => {
    setLastReelEvent(evt);
  }, []);

  const mergeSharedCatalogItems = useCallback((incoming: VideoItem[], deletedIds?: string[]) => {
    const deleteSet = new Set(deletedIds ?? []);
    if (incoming.length === 0 && deleteSet.size === 0) return;
    setVideos((prev) => {
      const cleanedPrev = deleteSet.size > 0 ? prev.filter((v) => !deleteSet.has(v.id)) : prev;
      const incomingMap = new Map<string, VideoItem>();
      for (const item of incoming) {
        if (!deleteSet.has(item.id) && item.servers.length > 0) {
          incomingMap.set(item.id, item);
        }
      }
      const updated = cleanedPrev.map((v) => incomingMap.get(v.id) ?? v);
      const existingIds = new Set(updated.map((v) => v.id));
      const brandNew = incoming.filter(
        (item) => !existingIds.has(item.id) && !deleteSet.has(item.id) && item.servers.length > 0
      );
      return [...brandNew, ...updated];
    });
  }, []);

  const syncSharedFromServer = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/catalog/shared'), {
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        items?: VideoItem[];
        deletedIds?: string[];
        appRelease?: AppReleaseInfo;
      };
      if (Array.isArray(data.items) || Array.isArray(data.deletedIds)) {
        mergeSharedCatalogItems(data.items ?? [], data.deletedIds);
      }
      if (data.appRelease && typeof data.appRelease.buildNumber === 'number') {
        setLatestRelease(data.appRelease);
      }
    } catch {
      // Ignore offline/network timeout during background sync
    }
  }, [mergeSharedCatalogItems]);

  const handleSystemSyncEvent = useCallback(
    (evt: SystemSyncEvent) => {
      if (evt.type === 'init_sync') {
        if (evt.appRelease) setLatestRelease(evt.appRelease);
        void syncSharedFromServer();
      } else if (evt.type === 'catalog_upsert') {
        mergeSharedCatalogItems([evt.item]);
        setLiveSyncNotice(`New stream live: ${sanitizeDisplayTitle(evt.item.title)}`);
        window.setTimeout(() => setLiveSyncNotice(null), 5000);
      } else if (evt.type === 'catalog_bulk') {
        mergeSharedCatalogItems(evt.items);
        if (evt.items.length > 0) {
          setLiveSyncNotice(`${evt.items.length} new streams added live!`);
          window.setTimeout(() => setLiveSyncNotice(null), 5000);
        }
      } else if (evt.type === 'catalog_delete') {
        mergeSharedCatalogItems([], [evt.id]);
      } else if (evt.type === 'app_update') {
        setLatestRelease(evt.release);
        setUpdateBannerDismissed(false);
      }
    },
    [mergeSharedCatalogItems, syncSharedFromServer]
  );

  const social = useSocialNetwork(handleReelEvent, handleSystemSyncEvent);

  useEffect(() => {
    const win = window as unknown as { __openframeOnSwUpdateAvailable?: () => void };
    win.__openframeOnSwUpdateAvailable = () => {
      setSwUpdateReady(true);
      setUpdateBannerDismissed(false);
    };
    return () => {
      delete win.__openframeOnSwUpdateAvailable;
    };
  }, []);

  const checkLatestReleaseNow = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/app-update'), {
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { release?: AppReleaseInfo };
      if (data.release && typeof data.release.buildNumber === 'number') {
        setLatestRelease(data.release);
        if (data.release.forceUpdate !== false) {
          setUpdateBannerDismissed(false);
        }
      }
    } catch {
      // Ignore transient network check errors
    }
  }, []);

  useEffect(() => {
    void checkLatestReleaseNow();
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkLatestReleaseNow();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    const interval = window.setInterval(() => {
      void checkLatestReleaseNow();
    }, 120_000);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(interval);
    };
  }, [checkLatestReleaseNow]);

  const handleApplyAppUpdate = useCallback(async () => {
    if (otaUpdating) return;
    setOtaErrorText(null);
    setOtaUpdating(true);
    setOtaProgressPct(10);
    setOtaStatusText('Preparing update...');

    if (latestRelease && hasNativeOtaEngine()) {
      const res = await triggerNativeOtaUpdate(latestRelease, (pct, status) => {
        setOtaProgressPct(pct);
        setOtaStatusText(status);
      });
      if (res.ok) {
        setSeenAppBuild(latestRelease.buildNumber);
        setSeenBuildNumber(latestRelease.buildNumber);
        setSwUpdateReady(false);
        setOtaUpdating(false);
        return;
      }
      setOtaUpdating(false);
      setOtaErrorText(res.message || 'Update download failed. Please check internet and tap Update Again.');
      return;
    }

    if (latestRelease) {
      setSeenAppBuild(latestRelease.buildNumber);
      setSeenBuildNumber(latestRelease.buildNumber);
    }
    setSwUpdateReady(false);
    await syncSharedFromServer();
    await applyAppUpdateReload();
  }, [otaUpdating, latestRelease, syncSharedFromServer]);

  useEffect(() => {
    setSavedDesktopMode(desktopMode);
    applyViewportMode({ desktopMode, isFullDisplay: playerFullDisplay });
  }, [desktopMode, playerFullDisplay]);

  useEffect(() => {
    if (initialConnectUserId && !initialPartyCode) {
      social.clearUnreadFor(initialConnectUserId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialConnectUserId, initialPartyCode]);

  const explorerSectionRef = useRef<HTMLElement | null>(null);

  const canStepBack =
    playerFullDisplay ||
    addModalOpen ||
    feedModalOpen ||
    activeVideoId !== null ||
    activeTab !== 'browse' ||
    categoryFilter !== 'All' ||
    searchQuery.trim().length > 0;

  const handleStepBack = useCallback((): boolean => {
    const win = window as unknown as {
      __openframeExitFullDisplay?: () => void;
      __openframeCloseReelsSheet?: () => boolean;
    };

    if (playerFullDisplay || win.__openframeExitFullDisplay) {
      win.__openframeExitFullDisplay?.();
      setPlayerFullDisplay(false);
      return true;
    }
    if (activeTab === 'reels' && win.__openframeCloseReelsSheet?.()) {
      return true;
    }
    if (addModalOpen) {
      setAddModalOpen(false);
      return true;
    }
    if (feedModalOpen) {
      setFeedModalOpen(false);
      return true;
    }
    if (activeVideoId !== null) {
      setActiveVideoId(null);
      setActiveSeekSec(undefined);
      return true;
    }
    if (activeTab === 'social' && social.activeChatPartnerId) {
      social.setActiveChatPartnerId(null);
      return true;
    }
    if (activeTab === 'library' && librarySubTab !== 'watchlist') {
      setLibrarySubTab('watchlist');
      return true;
    }
    if (activeTab !== 'browse') {
      setActiveTab('browse');
      return true;
    }
    if (searchQuery.trim().length > 0) {
      setSearchQuery('');
      return true;
    }
    if (categoryFilter !== 'All') {
      setCategoryFilter('All');
      return true;
    }
    return false;
  }, [
    playerFullDisplay,
    activeTab,
    addModalOpen,
    feedModalOpen,
    activeVideoId,
    social,
    librarySubTab,
    searchQuery,
    categoryFilter,
  ]);

  const stepBackRef = useRef(handleStepBack);
  const canStepBackRef = useRef(canStepBack);
  useEffect(() => {
    stepBackRef.current = handleStepBack;
    canStepBackRef.current = canStepBack;
  }, [handleStepBack, canStepBack]);

  useEffect(() => {
    const win = window as unknown as { __openframeHandleBack?: () => boolean };
    win.__openframeHandleBack = () => stepBackRef.current();
    return () => {
      delete win.__openframeHandleBack;
    };
  }, []);

  useEffect(() => {
    if (canStepBack) {
      const state = window.history.state as { ofGuard?: boolean } | null;
      if (!state?.ofGuard) {
        window.history.pushState({ ofGuard: true }, '');
      }
    }
  }, [canStepBack]);

  useEffect(() => {
    const onPopState = () => {
      const handled = stepBackRef.current();
      if (handled && canStepBackRef.current) {
        window.history.pushState({ ofGuard: true }, '');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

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
    () =>
      readApiCache<VideoItem[]>('live3:cricket_live:') ??
      STARTER_CATALOG.filter((v) => v.category === 'Live Cricket' || v.category === 'Cricket News')
  );
  const [cricketPage, setCricketPage] = useState(1);
  const [cricketHasMore, setCricketHasMore] = useState(true);
  const [cricketLoading, setCricketLoading] = useState(false);
  const [cricketError, setCricketError] = useState<string | null>(null);
  const [cricketLiveCenter, setCricketLiveCenter] = useState<{
    matches: LiveCricketMatchCard[];
    ticker: string[];
    updatedAt?: number;
  } | null>(() => readApiCache('cricket-center-v1'));
  const [cricketCenterLoading, setCricketCenterLoading] = useState(false);
  const [selectedCricketMatch, setSelectedCricketMatch] = useState<LiveCricketMatchCard | null>(null);
  const [cricketMatchDetail, setCricketMatchDetail] = useState<CricketMatchDetailPayload | null>(null);
  const [cricketMatchDetailLoading, setCricketMatchDetailLoading] = useState(false);

  // Live 24x7 News state
  const [newsSection, setNewsSection] = useState<NewsSection>('news_hindi');
  const [newsSearch, setNewsSearch] = useState('');
  const [newsStreams, setNewsStreams] = useState<VideoItem[]>(
    () =>
      readApiCache<VideoItem[]>('live3:news_hindi:') ??
      STARTER_CATALOG.filter((v) => v.category === 'Live News')
  );
  const [newsPage, setNewsPage] = useState(1);
  const [newsHasMore, setNewsHasMore] = useState(true);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);

  // Live TV Shows & Full Episodes Hub (Bigg Boss Direct HLS, Kapil Comedy Live, CID, Taarak Mehta)
  const [tvShowCat, setTvShowCat] = useState<TvShowCat>('all');
  const [tvShowSearch, setTvShowSearch] = useState('');
  const [tvShowStreams, setTvShowStreams] = useState<VideoItem[]>(
    () =>
      readApiCache<VideoItem[]>('tv-shows-v6:all:') ??
      STARTER_CATALOG.filter((v) => v.category === 'TV Shows')
  );
  const [tvShowPage, setTvShowPage] = useState(1);
  const [tvShowHasMore, setTvShowHasMore] = useState(true);
  const [tvShowLoading, setTvShowLoading] = useState(false);
  const [tvShowError, setTvShowError] = useState<string | null>(null);

  // Study & Live Classes Hub (Live 24x7 Classes, UPSC/SSC, JEE/NEET, Coding & AI, Boards, English)
  const [studyCat, setStudyCat] = useState<StudyCat>('all');
  const [studySearch, setStudySearch] = useState('');
  const [studyStreams, setStudyStreams] = useState<VideoItem[]>(
    () =>
      readApiCache<VideoItem[]>('study-v1:all:') ??
      STARTER_CATALOG.filter((v) => v.category === 'Study & Live')
  );
  const [studyPage, setStudyPage] = useState(1);
  const [studyHasMore, setStudyHasMore] = useState(true);
  const [studyLoading, setStudyLoading] = useState(false);
  const [studyError, setStudyError] = useState<string | null>(null);

  // All YouTube Explorer Hub (Movies, Study, Bigg Boss, Live, Songs, Cricket, News, Tech)
  const [ytAllCat, setYtAllCat] = useState<YtAllCat>('all');
  const [ytAllSearch, setYtAllSearch] = useState('');
  const [youtubeAllStreams, setYoutubeAllStreams] = useState<VideoItem[]>(
    () => readApiCache<VideoItem[]>('yt-all-v1:all:') ?? []
  );
  const [ytAllPage, setYtAllPage] = useState(1);
  const [ytAllHasMore, setYtAllHasMore] = useState(true);
  const [ytAllLoading, setYtAllLoading] = useState(false);
  const [ytAllError, setYtAllError] = useState<string | null>(null);

  // World Live TV Hub (100% Zero-Iframe Direct HLS Channels: India & Global Movies, Music, Sports, News)
  const [worldTvCat, setWorldTvCat] = useState<WorldTvCat>('all');
  const [worldTvSearch, setWorldTvSearch] = useState('');
  const [worldTvStreams, setWorldTvStreams] = useState<VideoItem[]>(
    () => readApiCache<VideoItem[]>('world-tv-v1:all:') ?? []
  );
  const [worldTvPage, setWorldTvPage] = useState(1);
  const [worldTvHasMore, setWorldTvHasMore] = useState(true);
  const [worldTvLoading, setWorldTvLoading] = useState(false);
  const [worldTvError, setWorldTvError] = useState<string | null>(null);

  // Hindi Dubbed Movies state
  const [movieCategory, setMovieCategory] = useState<MovieCat>('all');
  const [movieSearch, setMovieSearch] = useState('');
  const [liveMovies, setLiveMovies] = useState<VideoItem[]>(
    () =>
      readApiCache<VideoItem[]>('yt-movies-v3:all:') ??
      STARTER_CATALOG.filter(
        (v) => v.category === 'Hindi Dub' || v.category === 'Sci-Fi' || v.category === 'Series'
      )
  );
  const [moviePage, setMoviePage] = useState(1);
  const [movieHasMore, setMovieHasMore] = useState(true);
  const [movieLoading, setMovieLoading] = useState(false);
  const [movieError, setMovieError] = useState<string | null>(null);

  // Hindi & Bhojpuri Songs state
  const [songCategory, setSongCategory] = useState<SongCat>('all');
  const [songSearch, setSongSearch] = useState('');
  const [liveSongs, setLiveSongs] = useState<VideoItem[]>(
    () =>
      readApiCache<VideoItem[]>('yt-songs-v2:all:') ??
      STARTER_CATALOG.filter((v) => v.category === 'Hindi Songs' || v.category === 'Bhojpuri Songs')
  );
  const [songPage, setSongPage] = useState(1);
  const [songHasMore, setSongHasMore] = useState(true);
  const [songLoading, setSongLoading] = useState(false);
  const [songError, setSongError] = useState<string | null>(null);

  // Extra Free Movies Hub state
  const [dmCategory, setDmCategory] = useState<FreeMovieCat>('hindi');
  const [dmSearch, setDmSearch] = useState('');
  const [dmMovies, setDmMovies] = useState<VideoItem[]>(
    () =>
      readApiCache<VideoItem[]>('dm-movies-v2:hindi:') ??
      STARTER_CATALOG.filter((v) => v.id.startsWith('dm-') || v.category === 'Hindi Dub').slice(0, 48)
  );
  const [dmPage, setDmPage] = useState(1);
  const [dmHasMore, setDmHasMore] = useState(true);
  const [dmLoading, setDmLoading] = useState(false);
  const [dmError, setDmError] = useState<string | null>(null);

  // OpenTube / PeerTube Federated Platform state (Ad-Free Iframe + Direct HLS/MP4)
  const [peertubeCat, setPeertubeCat] = useState<PeerTubeCat>('all');
  const [peertubeSearch, setPeertubeSearch] = useState('');
  const [peertubeVideos, setPeertubeVideos] = useState<VideoItem[]>(
    () =>
      readApiCache<VideoItem[]>('pt-videos-v2:all:') ??
      STARTER_CATALOG.filter((v) => v.id.startsWith('pt-') || v.servers.some((s) => s.kind === 'video'))
  );
  const [peertubePage, setPeertubePage] = useState(1);
  const [peertubeHasMore, setPeertubeHasMore] = useState(true);
  const [peertubeLoading, setPeertubeLoading] = useState(false);
  const [peertubeError, setPeertubeError] = useState<string | null>(null);

  // Open Cinema Archive (22,400+ movies & cartoons) state
  const [iaCollection, setIaCollection] = useState<ArchiveCollection>('all');
  const [iaSearch, setIaSearch] = useState('');
  const [iaMovies, setIaMovies] = useState<VideoItem[]>(
    () =>
      readApiCache<VideoItem[]>('ia-movies-v2:all:') ??
      STARTER_CATALOG.filter((v) => v.id.startsWith('ia-') || v.category === 'Classic')
  );
  const [iaPage, setIaPage] = useState(1);
  const [iaNumFound, setIaNumFound] = useState(22400);
  const [iaHasMore, setIaHasMore] = useState(true);
  const [iaLoading, setIaLoading] = useState(false);
  const [iaError, setIaError] = useState<string | null>(null);

  // Curated OTT Multi-Genre Shelves + Live Online Search State
  const [ottShelves, setOttShelves] = useState<OttShelvesPayload>(
    () =>
      readApiCache<OttShelvesPayload>('ott-shelves:v8') ?? {
        worldLiveTv: [],
        studyLive: STARTER_CATALOG.filter((v) => v.category === 'Study & Live'),
        webSeries: STARTER_CATALOG.filter((v) => v.category === 'Series'),
        tvShows: STARTER_CATALOG.filter((v) => v.category === 'TV Shows'),
        crimeThriller: STARTER_CATALOG.filter((v) =>
          /thriller|crime|mystery|suspense|horror|squad|asur|cid/i.test(
            `${v.title} ${v.description}`
          )
        ),
        hollywoodSciFi: STARTER_CATALOG.filter((v) => v.category === 'Sci-Fi'),
        animeFamily: STARTER_CATALOG.filter((v) => v.category === 'Animation'),
      }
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

  const loadCricketMatchCenter = async () => {
    setCricketCenterLoading(true);
    try {
      const res = await fetch(apiUrl('/api/cricket/live-center'), {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        matches?: LiveCricketMatchCard[];
        ticker?: string[];
        updatedAt?: number;
      };
      if (Array.isArray(data.matches)) {
        const nextPayload = {
          matches: data.matches,
          ticker: Array.isArray(data.ticker) ? data.ticker : [],
          updatedAt: data.updatedAt ?? Date.now(),
        };
        setCricketLiveCenter(nextPayload);
        writeApiCache('cricket-center-v1', nextPayload);
      }
    } catch {
      // Retain cached live cricket matches cleanly when offline
    } finally {
      setCricketCenterLoading(false);
    }
  };

  const loadCricketMatchDetail = async (match: LiveCricketMatchCard) => {
    if (selectedCricketMatch?.id === match.id) {
      setSelectedCricketMatch(null);
      setCricketMatchDetail(null);
      return;
    }
    setSelectedCricketMatch(match);
    setCricketMatchDetail(null);
    setCricketMatchDetailLoading(true);
    try {
      const res = await fetch(
        apiUrl(
          `/api/cricket/match?leagueId=${encodeURIComponent(match.leagueId)}&eventId=${encodeURIComponent(match.id)}`
        ),
        { signal: AbortSignal.timeout(8000) }
      );
      if (res.ok) {
        const data = (await res.json()) as CricketMatchDetailPayload;
        setCricketMatchDetail(data);
      }
    } catch {
      // Keep card open cleanly if detail fails
    } finally {
      setCricketMatchDetailLoading(false);
    }
  };

  const loadLiveHub = async (
    section: CricketSection | NewsSection,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const isNews = section.startsWith('news_');
    const cacheKey = `live3:${section}:${queryText.trim().toLowerCase()}`;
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

    let fetched: VideoItem[] = [];
    let hasMore = page < 8;

    try {
      const params = new URLSearchParams();
      params.set('section', section);
      params.set('page', String(page));
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/live-hub?${params.toString()}`), {
        signal: AbortSignal.timeout(9500),
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
        fetched = Array.isArray(data.items) ? data.items : [];
        if (typeof data.hasMore === 'boolean') hasMore = data.hasMore;
      }
    } catch {
      // Fall through cleanly to CORS client fallback
    }

    if (fetched.length === 0) {
      const fallbackQuery = queryText.trim()
        ? `${queryText.trim()} ${isNews ? 'hindi news live' : 'cricket highlights live'}`
        : section === 'news_hindi'
        ? 'hindi news breaking india'
        : section === 'news_world'
        ? 'world breaking news report'
        : section === 'news_business'
        ? 'stock market business news india'
        : section === 'cricket_news'
        ? 'india cricket news today'
        : 'india cricket match highlights t20';
      fetched = await fetchResilientCatalogFallback({
        query: fallbackQuery,
        category: isNews
          ? 'Live News'
          : section === 'cricket_news'
          ? 'Cricket News'
          : 'Live Cricket',
        minSeconds: 60,
        page,
        starterFilter: (v) =>
          isNews
            ? v.category === 'Live News'
            : v.category === 'Live Cricket' || v.category === 'Cricket News',
      });
      hasMore = fetched.length > 0 && page < 8;
    }

    if (fetched.length > 0) {
      if (isNews) {
        setNewsStreams((prev) => {
          const next = append ? mergeUniqueItems(prev, fetched) : fetched;
          writeApiCache(cacheKey, next.slice(0, 48));
          return next;
        });
        setNewsPage(page);
        setNewsHasMore(hasMore);
      } else {
        setCricketStreams((prev) => {
          const next = append ? mergeUniqueItems(prev, fetched) : fetched;
          writeApiCache(cacheKey, next.slice(0, 48));
          return next;
        });
        setCricketPage(page);
        setCricketHasMore(hasMore);
      }
    } else if (!append) {
      const starterBackup = STARTER_CATALOG.filter((v) =>
        isNews
          ? v.category === 'Live News'
          : v.category === 'Live Cricket' || v.category === 'Cricket News'
      );
      if (isNews) {
        setNewsStreams((prev) => (prev.length > 0 ? prev : starterBackup));
        if (starterBackup.length === 0) {
          setNewsError('Check internet connection and tap Find to refresh live news.');
        }
      } else {
        setCricketStreams((prev) => (prev.length > 0 ? prev : starterBackup));
        if (starterBackup.length === 0) {
          setCricketError('Check internet connection and tap Find to refresh cricket feeds.');
        }
      }
    }

    if (isNews) setNewsLoading(false);
    else setCricketLoading(false);
  };

  const loadTvShows = async (
    cat: TvShowCat,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const cacheKey = `tv-shows-v7:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setTvShowStreams(cached);
    }
    setTvShowLoading(true);
    setTvShowError(null);

    let fetched: VideoItem[] = [];
    let hasMore = page < 12;

    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      if (queryText.trim()) params.set('q', queryText.trim());
      if (hasNativeYoutubeEngine()) params.set('nativeYt', '1');
      const res = await fetch(apiUrl(`/api/tv-shows?${params.toString()}`), {
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
        fetched = Array.isArray(data.items) ? data.items : [];
        if (typeof data.hasMore === 'boolean') hasMore = data.hasMore;
      }
    } catch {
      // Fall through cleanly to resilient fallback
    }

    if (fetched.length === 0) {
      const tvQueries: Record<TvShowCat, string> = {
        all: 'kapil sharma bigg boss cid full episode hindi',
        live: 'kapil sharma show comedy live 24x7',
        biggboss: 'bigg boss 18 full episode',
        kapil: 'the kapil sharma show full episode',
        cid: 'cid full episode hindi crime patrol',
        comedy: 'taarak mehta ka ooltah chashmah comedy episode',
        reality: 'khatron ke khiladi bigg boss full episode',
        serials: 'hindi tv serial full episode',
      };
      const qClean = queryText.trim().toLowerCase();
      fetched = await fetchResilientCatalogFallback({
        query: qClean ? `${queryText.trim()} hindi tv show full episode` : tvQueries[cat],
        category: 'TV Shows',
        minSeconds: 300,
        page,
        starterFilter: (v) => {
          if (v.category !== 'TV Shows') return false;
          const hay = `${v.title} ${v.description}`.toLowerCase();
          if (qClean) return hay.includes(qClean);
          if (cat === 'live') return v.duration === 'LIVE';
          if (cat === 'biggboss') return /bigg boss/i.test(hay) && v.servers.some((s) => s.kind === 'video');
          if (cat === 'kapil') return /kapil/i.test(hay);
          if (cat === 'cid') return /\bcid\b|crime patrol/i.test(hay);
          if (cat === 'comedy') return /comedy|kapil|taarak/i.test(hay);
          if (cat === 'reality') return /bigg boss|khatron|reality/i.test(hay) && v.servers.some((s) => s.kind === 'video');
          if (cat === 'serials') return /taarak|serial|episode/i.test(hay);
          return true;
        },
      });
      hasMore = fetched.length > 0 && page < 12;
    }

    if (cat === 'biggboss' || cat === 'reality') {
      fetched = fetched.filter(
        (v) =>
          v.servers.some((s) => s.kind === 'video') &&
          !v.id.startsWith('yt-tv-') &&
          !v.id.startsWith('yt-all-')
      );
    }

    if (fetched.length > 0) {
      setTvShowStreams((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setTvShowPage(page);
      setTvShowHasMore(hasMore);
    } else if (!append) {
      const starterBackup = STARTER_CATALOG.filter((v) => {
        if (v.category !== 'TV Shows') return false;
        if (cat === 'biggboss') return /bigg boss/i.test(v.title) && v.servers.some((s) => s.kind === 'video');
        return true;
      });
      setTvShowStreams((prev) => (prev.length > 0 ? prev : starterBackup));
      if (starterBackup.length === 0) {
        setTvShowError('Check connection and tap Find to refresh live TV shows.');
      }
    }
    setTvShowLoading(false);
  };

  const loadWorldTv = async (
    cat: WorldTvCat,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const cacheKey = `world-tv-v1:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setWorldTvStreams(cached);
    }
    setWorldTvLoading(true);
    setWorldTvError(null);

    let fetched: VideoItem[] = [];
    let hasMore = page < 12;

    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/world-tv?${params.toString()}`), {
        signal: AbortSignal.timeout(14000),
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
        fetched = Array.isArray(data.items) ? data.items : [];
        if (typeof data.hasMore === 'boolean') hasMore = data.hasMore;
      }
    } catch {
      // Handle offline cleanly below
    }

    if (fetched.length > 0) {
      setWorldTvStreams((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setWorldTvPage(page);
      setWorldTvHasMore(hasMore);
    } else if (!append && worldTvStreams.length === 0) {
      setWorldTvError('Live TV channels need an active internet connection — tap Find to retry.');
    }
    setWorldTvLoading(false);
  };

  const loadHindiMovies = async (
    cat: MovieCat,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const cacheKey = `yt-movies-v3:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setLiveMovies(cached);
    }
    setMovieLoading(true);
    setMovieError(null);

    let fetched: VideoItem[] = [];
    let hasMore = page < 15;

    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      if (queryText.trim()) params.set('q', queryText.trim());
      if (hasNativeYoutubeEngine()) params.set('nativeYt', '1');
      const res = await fetch(apiUrl(`/api/youtube/hindi-movies?${params.toString()}`), {
        signal: AbortSignal.timeout(9500),
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
        fetched = Array.isArray(data.items) ? data.items : [];
        if (typeof data.hasMore === 'boolean') hasMore = data.hasMore;
      }
    } catch {
      // Fall through cleanly to CORS client fallback
    }

    if (fetched.length === 0) {
      const catQueries: Record<MovieCat, string> = {
        all: 'hindi dubbed full movie',
        webseries: 'hindi web series episode',
        south: 'south indian hindi dubbed full movie',
        bollywood: 'bollywood superhit full movie hindi',
        hollywood: 'hollywood hindi dubbed full movie',
        thriller: 'hindi suspense thriller full movie',
        action: 'hindi action full movie',
        comedy: 'hindi comedy full movie',
        horror: 'hindi horror full movie',
        punjabi: 'punjabi comedy full movie hd',
        bhojpuri_movies: 'bhojpuri full movie superhit hd',
        anime: 'anime hindi dubbed movie',
      };
      const outCat =
        cat === 'webseries'
          ? 'Series'
          : cat === 'hollywood'
          ? 'Sci-Fi'
          : cat === 'anime'
          ? 'Animation'
          : 'Hindi Dub';
      const qClean = queryText.trim().toLowerCase();
      fetched = await fetchResilientCatalogFallback({
        query: qClean ? `${queryText.trim()} hindi full movie` : catQueries[cat],
        category: outCat,
        minSeconds: cat === 'webseries' ? 600 : 1200,
        page,
        starterFilter: (v) => {
          const hay = `${v.title} ${v.description}`.toLowerCase();
          if (qClean) return hay.includes(qClean);
          if (cat === 'webseries') return v.category === 'Series';
          if (cat === 'hollywood') return v.category === 'Sci-Fi' || /hollywood/i.test(hay);
          if (cat === 'anime') return v.category === 'Animation';
          if (cat === 'bollywood') return v.category === 'Hindi Dub' && /bollywood|akshay|ajay|salman|shahrukh|90s/i.test(hay);
          if (cat === 'punjabi') return /punjabi|diljit|gippy/i.test(hay);
          if (cat === 'bhojpuri_movies') return /bhojpuri|khesari|pawan|nirahua/i.test(hay);
          if (cat === 'horror') return /horror|bhoot|ghost|haunted|scary/i.test(hay);
          if (cat === 'comedy') return /comedy|funny|laugh/i.test(hay);
          if (cat === 'thriller') return /thriller|crime|suspense|mystery/i.test(hay);
          if (cat === 'action') return /action|fight|khiladi|allu|vijay|prabhas/i.test(hay);
          return v.category === outCat || v.category === 'Hindi Dub' || v.category === 'Series';
        },
      });
      hasMore = fetched.length > 0 && page < 15;
    }

    if (fetched.length > 0) {
      setLiveMovies((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setMoviePage(page);
      setMovieHasMore(hasMore);
    } else if (!append) {
      const starterBackup = STARTER_CATALOG.filter(
        (v) => v.category === 'Hindi Dub' || v.category === 'Series' || v.category === 'Sci-Fi'
      );
      setLiveMovies((prev) => (prev.length > 0 ? prev : starterBackup));
    }
    setMovieLoading(false);
  };

  const loadSongs = async (cat: SongCat, queryText: string, page = 1, append = false) => {
    const cacheKey = `yt-songs-v2:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setLiveSongs(cached);
    }
    setSongLoading(true);
    setSongError(null);

    let fetched: VideoItem[] = [];
    let hasMore = page < 15;

    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/youtube/songs?${params.toString()}`), {
        signal: AbortSignal.timeout(9500),
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
        fetched = Array.isArray(data.items) ? data.items : [];
        if (typeof data.hasMore === 'boolean') hasMore = data.hasMore;
      }
    } catch {
      // Fall through cleanly to CORS client fallback
    }

    if (fetched.length === 0) {
      const songQueries: Record<SongCat, string> = {
        all: 'bollywood hindi bhojpuri video song',
        hindi: 'new hindi video song bollywood',
        bhojpuri: 'bhojpuri superhit video song',
        arijit: 'arijit singh hindi song',
        pawan: 'pawan singh bhojpuri song',
        khesari: 'khesari lal bhojpuri song',
        romantic: 'hindi romantic love song',
        dj: 'hindi bhojpuri dj party song',
      };
      const isBhoj = cat === 'bhojpuri' || cat === 'pawan' || cat === 'khesari';
      const sClean = queryText.trim().toLowerCase();
      fetched = await fetchResilientCatalogFallback({
        query: sClean ? `${queryText.trim()} song` : songQueries[cat],
        category: isBhoj ? 'Bhojpuri Songs' : 'Hindi Songs',
        minSeconds: 60,
        page,
        starterFilter: (v) => {
          const hay = `${v.title} ${v.description}`.toLowerCase();
          if (sClean) return hay.includes(sClean);
          if (cat === 'bhojpuri') return v.category === 'Bhojpuri Songs';
          if (cat === 'hindi') return v.category === 'Hindi Songs';
          if (cat === 'arijit') return /arijit/i.test(hay);
          if (cat === 'pawan') return /pawan/i.test(hay);
          if (cat === 'khesari') return /khesari/i.test(hay);
          if (cat === 'dj') return /dj|party|dance/i.test(hay);
          if (cat === 'romantic') return /romantic|love/i.test(hay);
          return v.category === 'Hindi Songs' || v.category === 'Bhojpuri Songs';
        },
      });
      hasMore = fetched.length > 0 && page < 15;
    }

    if (fetched.length > 0) {
      setLiveSongs((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setSongPage(page);
      setSongHasMore(hasMore);
    } else if (!append) {
      const starterBackup = STARTER_CATALOG.filter(
        (v) => v.category === 'Hindi Songs' || v.category === 'Bhojpuri Songs'
      );
      setLiveSongs((prev) => (prev.length > 0 ? prev : starterBackup));
    }
    setSongLoading(false);
  };

  const loadFreeMovies = async (
    cat: FreeMovieCat,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const cacheKey = `dm-movies-v2:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setDmMovies(cached);
    }
    setDmLoading(true);
    setDmError(null);

    let fetched: VideoItem[] = [];
    let hasMore = page < 25;
    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      params.set('limit', effectiveDataSaver ? '12' : '24');
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/free-movies?${params.toString()}`), {
        signal: AbortSignal.timeout(9000),
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
        fetched = Array.isArray(data.items) ? data.items : [];
        if (typeof data.hasMore === 'boolean') hasMore = data.hasMore;
      }
    } catch {
      // Fallback to direct Dailymotion CORS API
    }

    if (fetched.length === 0) {
      const dmQ: Record<FreeMovieCat, string> = {
        hindi: 'full hindi movie',
        south: 'south indian hindi dubbed full movie',
        hollywood: 'hollywood hindi dubbed full movie',
        bollywood: 'bollywood classic full movie',
        songs: 'hindi video song bollywood',
        bhojpuri: 'bhojpuri song video',
      };
      const isSong = cat === 'songs' || cat === 'bhojpuri';
      fetched = await fetchClientDailymotionVideos(
        queryText.trim() || dmQ[cat] || dmQ.hindi,
        cat === 'bhojpuri' ? 'Bhojpuri Songs' : isSong ? 'Hindi Songs' : 'Hindi Dub',
        isSong ? 60 : 900,
        page,
        effectiveDataSaver ? 12 : 24
      );
      hasMore = fetched.length > 0 && page < 25;
    }

    if (fetched.length > 0) {
      setDmMovies((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setDmPage(page);
      setDmHasMore(hasMore);
    } else if (!append && dmMovies.length === 0) {
      setDmError('Tap Find to refresh free movies.');
    }
    setDmLoading(false);
  };

  const loadArchiveMovies = async (
    queryText: string,
    page = 1,
    append = false,
    collection: ArchiveCollection = iaCollection
  ) => {
    const cacheKey = `ia-movies-v2:${collection}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setIaMovies(cached);
    }
    setIaLoading(true);
    setIaError(null);

    let fetched: VideoItem[] = [];
    let numFound = 0;
    let hasMore = true;

    try {
      const params = new URLSearchParams();
      params.set('collection', collection);
      params.set('page', String(page));
      params.set('rows', effectiveDataSaver ? '20' : '48');
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/archive/movies?${params.toString()}`), {
        signal: AbortSignal.timeout(9500),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          items?: VideoItem[];
          numFound?: number;
          hasMore?: boolean;
        };
        fetched = Array.isArray(data.items) ? data.items : [];
        if (typeof data.numFound === 'number') numFound = data.numFound;
        if (typeof data.hasMore === 'boolean') hasMore = data.hasMore;
      }
    } catch {
      // Fallback to direct Archive.org CORS endpoint
    }

    if (fetched.length === 0) {
      const direct = await fetchClientArchiveMovies(
        collection,
        queryText,
        page,
        effectiveDataSaver ? 20 : 36
      );
      fetched = direct.items;
      numFound = direct.numFound;
      hasMore = direct.hasMore;
    }

    if (fetched.length > 0) {
      setIaMovies((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setIaPage(page);
      if (numFound > 0) setIaNumFound(numFound);
      setIaHasMore(hasMore);
    } else if (!append && iaMovies.length === 0) {
      setIaError('Unable to reach Cinema Archive right now — tap Search to retry.');
    }
    setIaLoading(false);
  };

  const loadPeerTubeVideos = async (
    cat: PeerTubeCat,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const cacheKey = `pt-videos-v2:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setPeertubeVideos(cached);
    }
    setPeertubeLoading(true);
    setPeertubeError(null);

    let fetched: VideoItem[] = [];
    let hasMore = page < 25;

    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      params.set('limit', effectiveDataSaver ? '12' : '24');
      if (queryText.trim()) params.set('q', queryText.trim());
      const res = await fetch(apiUrl(`/api/peertube/videos?${params.toString()}`), {
        signal: AbortSignal.timeout(9000),
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
        fetched = Array.isArray(data.items) ? data.items : [];
        if (typeof data.hasMore === 'boolean') hasMore = data.hasMore;
      }
    } catch {
      // Fallback to direct SepiaSearch CORS API
    }

    if (fetched.length === 0) {
      const ptQ: Record<PeerTubeCat, string> = {
        all: 'full movie film',
        hindi: 'hindi bollywood movie',
        action: 'action thriller full movie',
        scifi: 'sci-fi fantasy short film',
        animation: 'animation short film',
        documentary: 'documentary film',
      };
      fetched = await fetchClientPeerTubeVideos(
        queryText.trim() || ptQ[cat] || ptQ.all,
        cat === 'animation' ? 'Animation' : cat === 'scifi' ? 'Sci-Fi' : 'Hindi Dub',
        cat === 'animation' || cat === 'scifi' ? 120 : 1200,
        page,
        effectiveDataSaver ? 12 : 20
      );
      hasMore = fetched.length > 0 && page < 25;
    }

    if (fetched.length > 0) {
      setPeertubeVideos((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setPeertubePage(page);
      setPeertubeHasMore(hasMore);
    } else if (!append && peertubeVideos.length === 0) {
      setPeertubeError('Tap Search to refresh OpenTube catalog.');
    }
    setPeertubeLoading(false);
  };

  const loadStudyStreams = async (
    cat: StudyCat,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const cacheKey = `study-v1:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setStudyStreams(cached);
    }
    setStudyLoading(true);
    setStudyError(null);

    let fetched: VideoItem[] = [];
    let hasMore = page < 15;

    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      if (queryText.trim()) params.set('q', queryText.trim());
      if (hasNativeYoutubeEngine()) params.set('nativeYt', '1');
      const res = await fetch(apiUrl(`/api/study?${params.toString()}`), {
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
        fetched = Array.isArray(data.items) ? data.items : [];
        if (typeof data.hasMore === 'boolean') hasMore = data.hasMore;
      }
    } catch {
      // Fall through cleanly to starter & client fallback
    }

    if (fetched.length === 0) {
      const studyQueries: Record<StudyCat, string> = {
        all: 'upsc jee neet coding python study hindi class',
        live: 'live study class upsc current affairs ssc',
        upsc: 'upsc ias ssc current affairs hindi',
        jeeneet: 'jee neet physics chemistry biology lecture',
        coding: 'python coding programming tutorial',
        boards: 'class 10 12 ncert maths science hindi',
        english: 'spoken english grammar maths tricks',
      };
      const qClean = queryText.trim().toLowerCase();
      fetched = await fetchResilientCatalogFallback({
        query: qClean ? `${queryText.trim()} study class` : studyQueries[cat],
        category: 'Study & Live',
        minSeconds: 180,
        page,
        starterFilter: (v) => {
          if (v.category !== 'Study & Live') return false;
          const hay = `${v.title} ${v.description}`.toLowerCase();
          if (qClean) return hay.includes(qClean);
          if (cat === 'live') return v.duration === 'LIVE' || /live/i.test(hay);
          if (cat === 'upsc') return /upsc|ssc|current affairs|hindu|polity/i.test(hay);
          if (cat === 'jeeneet') return /jee|neet|physics|chemistry|mole/i.test(hay);
          if (cat === 'coding') return /python|coding|programming|developer|ai/i.test(hay);
          if (cat === 'boards') return /class\s*10|class\s*12|ncert|cbse|board/i.test(hay);
          if (cat === 'english') return /english|spoken|conversation|maths/i.test(hay);
          return true;
        },
      });
      hasMore = fetched.length > 0 && page < 15;
    }

    if (fetched.length > 0) {
      setStudyStreams((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setStudyPage(page);
      setStudyHasMore(hasMore);
    } else if (!append) {
      const starterBackup = STARTER_CATALOG.filter((v) => v.category === 'Study & Live');
      setStudyStreams((prev) => (prev.length > 0 ? prev : starterBackup));
      if (starterBackup.length === 0) {
        setStudyError('Check connection and tap Find to load Live Study classes.');
      }
    }
    setStudyLoading(false);
  };

  const loadYoutubeAll = async (
    cat: YtAllCat,
    queryText: string,
    page = 1,
    append = false
  ) => {
    const cacheKey = `yt-all-v2:${cat}:${queryText.trim().toLowerCase()}`;
    if (page === 1 && !append) {
      const cached = readApiCache<VideoItem[]>(cacheKey);
      if (cached && cached.length > 0) setYoutubeAllStreams(cached);
    }
    setYtAllLoading(true);
    setYtAllError(null);

    let fetched: VideoItem[] = [];
    let hasMore = page < 20;

    try {
      const params = new URLSearchParams();
      params.set('cat', cat);
      params.set('page', String(page));
      if (queryText.trim()) params.set('q', queryText.trim());
      if (hasNativeYoutubeEngine()) params.set('nativeYt', '1');
      const res = await fetch(apiUrl(`/api/youtube/all?${params.toString()}`), {
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: VideoItem[]; hasMore?: boolean };
        fetched = Array.isArray(data.items) ? data.items : [];
        if (typeof data.hasMore === 'boolean') hasMore = data.hasMore;
      }
    } catch {
      // Fall through cleanly
    }

    if (fetched.length === 0) {
      const qClean = queryText.trim().toLowerCase();
      fetched = await fetchResilientCatalogFallback({
        query: qClean || (cat === 'study' ? 'study live class hindi' : cat === 'biggboss' ? 'bigg boss full episode' : 'hindi full movie'),
        category: cat === 'study' ? 'Study & Live' : cat === 'biggboss' ? 'TV Shows' : 'Hindi Dub',
        minSeconds: 120,
        page,
        starterFilter: (v) => {
          const hay = `${v.title} ${v.description}`.toLowerCase();
          if (qClean) return hay.includes(qClean);
          if (cat === 'study') return v.category === 'Study & Live';
          if (cat === 'biggboss') return /bigg boss/i.test(hay);
          if (cat === 'songs') return v.category === 'Hindi Songs' || v.category === 'Bhojpuri Songs';
          if (cat === 'cricket') return v.category === 'Live Cricket' || v.category === 'Cricket News';
          if (cat === 'news') return v.category === 'Live News';
          return true;
        },
      });
      hasMore = fetched.length > 0 && page < 20;
    }

    if (fetched.length > 0) {
      setYoutubeAllStreams((prev) => {
        const next = append ? mergeUniqueItems(prev, fetched) : fetched;
        writeApiCache(cacheKey, next.slice(0, 60));
        return next;
      });
      setYtAllPage(page);
      setYtAllHasMore(hasMore);
    } else if (!append && youtubeAllStreams.length === 0) {
      setYtAllError('Tap Search to refresh All YouTube videos.');
    }
    setYtAllLoading(false);
  };

  const loadOttShelves = async () => {
    try {
      const res = await fetch(apiUrl('/api/ott-shelves'), { signal: AbortSignal.timeout(12000) });
      if (!res.ok) return;
      const data = (await res.json()) as OttShelvesPayload;
      setOttShelves((prev) => {
        const payload: OttShelvesPayload = {
          worldLiveTv: mergeUniqueItems(
            Array.isArray(data.worldLiveTv) ? data.worldLiveTv : [],
            prev.worldLiveTv ?? []
          ),
          studyLive: mergeUniqueItems(
            Array.isArray(data.studyLive) ? data.studyLive : [],
            prev.studyLive ?? []
          ),
          webSeries: mergeUniqueItems(
            Array.isArray(data.webSeries) ? data.webSeries : [],
            prev.webSeries ?? []
          ),
          tvShows: mergeUniqueItems(
            Array.isArray(data.tvShows) ? data.tvShows : [],
            prev.tvShows ?? []
          ),
          crimeThriller: mergeUniqueItems(
            Array.isArray(data.crimeThriller) ? data.crimeThriller : [],
            prev.crimeThriller ?? []
          ),
          hollywoodSciFi: mergeUniqueItems(
            Array.isArray(data.hollywoodSciFi) ? data.hollywoodSciFi : [],
            prev.hollywoodSciFi ?? []
          ),
          animeFamily: mergeUniqueItems(
            Array.isArray(data.animeFamily) ? data.animeFamily : [],
            prev.animeFamily ?? []
          ),
        };
        writeApiCache('ott-shelves:v8', payload);
        return payload;
      });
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
      const nativeParam = hasNativeYoutubeEngine() ? '&nativeYt=1' : '';
      const [ytAllRes, studyRes, movieRes, tvRes, worldTvRes, songRes, liveRes, ptRes] =
        await Promise.allSettled([
          fetch(apiUrl(`/api/youtube/all?q=${encoded}&page=1${nativeParam}`)).then((r) =>
            r.ok ? (r.json() as Promise<{ items?: VideoItem[] }>) : { items: [] }
          ),
          fetch(apiUrl(`/api/study?q=${encoded}&page=1${nativeParam}`)).then((r) =>
            r.ok ? (r.json() as Promise<{ items?: VideoItem[] }>) : { items: [] }
          ),
          fetch(apiUrl(`/api/youtube/hindi-movies?q=${encoded}&page=1${nativeParam}`)).then((r) =>
            r.ok ? (r.json() as Promise<{ items?: VideoItem[] }>) : { items: [] }
          ),
          fetch(apiUrl(`/api/tv-shows?q=${encoded}&page=1${nativeParam}`)).then((r) =>
            r.ok ? (r.json() as Promise<{ items?: VideoItem[] }>) : { items: [] }
          ),
          fetch(apiUrl(`/api/world-tv?q=${encoded}&page=1`)).then((r) =>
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
      for (const settled of [ytAllRes, studyRes, tvRes, worldTvRes, movieRes, songRes, liveRes, ptRes]) {
        if (settled.status === 'fulfilled' && Array.isArray(settled.value.items)) {
          collected.push(...settled.value.items);
        }
      }
      if (collected.length === 0) {
        const directFallback = await fetchResilientCatalogFallback({
          query: clean,
          category: 'Hindi Dub',
          minSeconds: 60,
          page: 1,
        });
        collected.push(...directFallback);
      }
      setOnlineSearchResults((prev) => mergeUniqueItems(collected, prev).slice(0, 80));
    } finally {
      setOnlineSearchLoading(false);
    }
  };

  useEffect(() => {
    void loadCricketMatchCenter();
    void loadLiveHub('cricket_live', '', 1, false);
    void loadLiveHub('news_hindi', '', 1, false);
    void loadTvShows('all', '', 1, false);
    void loadStudyStreams('all', '', 1, false);
    void loadYoutubeAll('all', '', 1, false);
    void loadWorldTv('all', '', 1, false);
    void loadHindiMovies('all', '', 1, false);
    void loadSongs('all', '', 1, false);
    void loadPeerTubeVideos('all', '', 1, false);
    void loadOttShelves();
    void syncSharedFromServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeTab !== 'browse' || !activeVideoId) {
      closeNativeYoutubePlayer();
    }
  }, [activeTab, activeVideoId]);

  useEffect(() => {
    if (activeTab !== 'browse' || activeVideoId !== null || heroPaused) return;
    const id = window.setInterval(() => {
      setHeroIndex((prev) => prev + 1);
    }, 7000);
    return () => window.clearInterval(id);
  }, [activeTab, activeVideoId, heroPaused]);

  useEffect(() => {
    setHeroImgFailed(false);
  }, [heroIndex]);

  useEffect(() => {
    if (activeTab !== 'browse' || explorerMode !== 'cricket') return;
    const id = window.setInterval(() => {
      void loadCricketMatchCenter();
    }, 45000);
    return () => window.clearInterval(id);
  }, [activeTab, explorerMode]);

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
    } else if (targetExplorer === 'tvshows') {
      setExplorerMode('tvshows');
      void loadTvShows(tvShowCat, '', 1, false);
    } else if (targetExplorer === 'study') {
      setExplorerMode('study');
      void loadStudyStreams(studyCat, '', 1, false);
    } else if (targetExplorer === 'youtube') {
      setExplorerMode('youtube');
      void loadYoutubeAll(ytAllCat, '', 1, false);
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
      ...(ottShelves.worldLiveTv ?? []),
      ...(ottShelves.studyLive ?? []),
      ...(ottShelves.tvShows ?? []),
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
      tvShowStreams.find((v) => v.id === activeVideoId) ??
      studyStreams.find((v) => v.id === activeVideoId) ??
      youtubeAllStreams.find((v) => v.id === activeVideoId) ??
      worldTvStreams.find((v) => v.id === activeVideoId) ??
      liveMovies.find((v) => v.id === activeVideoId) ??
      liveSongs.find((v) => v.id === activeVideoId) ??
      ottMergedItems.find((v) => v.id === activeVideoId) ??
      onlineSearchResults.find((v) => v.id === activeVideoId) ??
      peertubeVideos.find((v) => v.id === activeVideoId) ??
      dmMovies.find((v) => v.id === activeVideoId) ??
      iaMovies.find((v) => v.id === activeVideoId) ??
      historyEntries.find((h) => h.video.id === activeVideoId)?.video ??
      offlineFiles.find((o) => o.video.id === activeVideoId)?.video ??
      null,
    [
      videos,
      cricketStreams,
      newsStreams,
      tvShowStreams,
      studyStreams,
      youtubeAllStreams,
      worldTvStreams,
      liveMovies,
      liveSongs,
      ottMergedItems,
      onlineSearchResults,
      peertubeVideos,
      dmMovies,
      iaMovies,
      historyEntries,
      offlineFiles,
      activeVideoId,
    ]
  );

  const partyCatalog = useMemo(() => {
    const map = new Map<string, VideoItem>();
    for (const v of videos.filter((x) => x.published !== false)) map.set(v.id, v);
    for (const w of worldTvStreams) if (!map.has(w.id)) map.set(w.id, w);
    for (const c of cricketStreams) if (!map.has(c.id)) map.set(c.id, c);
    for (const n of newsStreams) if (!map.has(n.id)) map.set(n.id, n);
    for (const tv of tvShowStreams) if (!map.has(tv.id)) map.set(tv.id, tv);
    for (const st of studyStreams) if (!map.has(st.id)) map.set(st.id, st);
    for (const ya of youtubeAllStreams) if (!map.has(ya.id)) map.set(ya.id, ya);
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
    worldTvStreams,
    cricketStreams,
    newsStreams,
    tvShowStreams,
    studyStreams,
    youtubeAllStreams,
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
      if (
        activeTab === 'library' &&
        librarySubTab === 'watchlist' &&
        !watchlistIds.includes(item.id)
      ) {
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
  }, [partyCatalog, activeTab, librarySubTab, watchlistIds, categoryFilter, searchQuery]);

  const isWatchlistView = activeTab === 'library' && librarySubTab === 'watchlist';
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

  // Build 11 Smooth Auto-Sliding OTT, TV Show & Live Category Shelves
  const slidingShelves = useMemo(() => {
    const cricketItems = mergeUniqueItems(
      publishedVideos.filter((v) => v.category === 'Live Cricket'),
      cricketStreams
    );
    const newsItems = mergeUniqueItems(
      publishedVideos.filter((v) => v.category === 'Live News' || v.category === 'Cricket News'),
      newsStreams
    );
    const tvShowItems = mergeUniqueItems(
      mergeUniqueItems(
        publishedVideos.filter((v) => v.category === 'TV Shows'),
        tvShowStreams
      ),
      ottShelves.tvShows ?? []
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

    const worldTvItems = mergeUniqueItems(worldTvStreams, ottShelves.worldLiveTv ?? []);
    const studyItems = mergeUniqueItems(
      mergeUniqueItems(
        publishedVideos.filter((v) => v.category === 'Study & Live'),
        studyStreams
      ),
      ottShelves.studyLive ?? []
    );

    return [
      ...(worldTvItems.length > 0
        ? [
            {
              title: 'World Live TV Channels (Direct · No Iframe)',
              items: worldTvItems,
              onViewAll: () => jumpToExplorer('worldtv'),
              onLoadMore: worldTvHasMore
                ? () => void loadWorldTv(worldTvCat, worldTvSearch, worldTvPage + 1, true)
                : undefined,
              loadingMore: worldTvLoading,
            },
          ]
        : []),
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
        title: 'Bigg Boss, Kapil Comedy Live, CID & TV Shows',
        items: tvShowItems,
        onViewAll: () => jumpToExplorer('tvshows'),
        onLoadMore: tvShowHasMore
          ? () => void loadTvShows(tvShowCat, tvShowSearch, tvShowPage + 1, true)
          : undefined,
        loadingMore: tvShowLoading,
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
        title: 'Live Study & Classes (UPSC · JEE · Coding · Boards)',
        items: studyItems,
        onViewAll: () => jumpToExplorer('study'),
        onLoadMore: studyHasMore
          ? () => void loadStudyStreams(studyCat, studySearch, studyPage + 1, true)
          : undefined,
        loadingMore: studyLoading,
      },
      ...(youtubeAllStreams.length > 0
        ? [
            {
              title: 'All YouTube Explorer (Movies · Study · Live · Shows)',
              items: youtubeAllStreams,
              onViewAll: () => jumpToExplorer('youtube'),
              onLoadMore: ytAllHasMore
                ? () => void loadYoutubeAll(ytAllCat, ytAllSearch, ytAllPage + 1, true)
                : undefined,
              loadingMore: ytAllLoading,
            },
          ]
        : []),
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
    worldTvStreams,
    worldTvHasMore,
    worldTvCat,
    worldTvSearch,
    worldTvPage,
    worldTvLoading,
    cricketStreams,
    newsStreams,
    tvShowStreams,
    studyStreams,
    studyHasMore,
    studyCat,
    studySearch,
    studyPage,
    studyLoading,
    youtubeAllStreams,
    ytAllHasMore,
    ytAllCat,
    ytAllSearch,
    ytAllPage,
    ytAllLoading,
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
    tvShowHasMore,
    tvShowCat,
    tvShowSearch,
    tvShowPage,
    tvShowLoading,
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

  const publishItemLive = (item: VideoItem) => {
    void fetch(apiUrl('/api/catalog/publish'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item }),
    }).catch(() => {
      // Offline devices keep local copy until reconnect
    });
  };

  const handleAddVideo = (newItem: VideoItem, publishLive = true) => {
    setVideos((prev) => [newItem, ...prev]);
    setActiveTab('browse');
    setCategoryFilter('All');
    setActiveVideoId(newItem.id);
    if (publishLive) {
      publishItemLive(newItem);
    }
  };

  const handleSaveAdminVideo = (savedItem: VideoItem, isEdit: boolean, publishLive = true) => {
    setVideos((prev) => {
      const clearedFeatured = savedItem.featured
        ? prev.map((v) => ({ ...v, featured: false }))
        : prev;
      if (isEdit) {
        return clearedFeatured.map((v) => (v.id === savedItem.id ? savedItem : v));
      }
      return [savedItem, ...clearedFeatured];
    });
    if (publishLive) {
      publishItemLive(savedItem);
    }
  };

  const handleRemoveVideo = (id: string) => {
    const target = videos.find((item) => item.id === id);
    setVideos((prev) => prev.filter((item) => item.id !== id));
    setWatchlistIds((prev) => prev.filter((item) => item !== id));
    if (activeVideoId === id) setActiveVideoId(null);
    if (target?.isCustom) {
      void fetch(apiUrl('/api/catalog/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      }).catch(() => {});
    }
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

  const handleImportVideos = (
    imported: VideoItem[],
    mode: 'merge' | 'replace',
    publishLive = true
  ) => {
    if (publishLive && imported.length > 0) {
      void fetch(apiUrl('/api/catalog/bulk-publish'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: imported.slice(0, 50) }),
      }).catch(() => {});
    }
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

  const handleSelectVideo = (video: VideoItem, seekSec?: number) => {
    if (!videos.some((x) => x.id === video.id)) {
      setVideos((prev) => [...prev, video]);
    }
    setActiveSeekSec(seekSec);
    setActiveVideoId(video.id);
    setHistoryEntries(recordWatchHistory(video, seekSec));
    if (activeTab === 'library' && librarySubTab === 'downloads') {
      setActiveTab('browse');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickDownloadVideo = async (video: VideoItem) => {
    setQuickDownloadToast(`Finding direct MP4 for "${sanitizeDisplayTitle(video.title)}"...`);
    try {
      const resolved = await resolveVideoDownload({
        url: video.servers[0]?.sourceUrl || video.servers[0]?.embedUrl,
        title: video.title,
        category: video.category,
        knownServers: video.servers,
        knownDownloads: video.downloads,
      });
      if (!resolved.downloadable || !resolved.directUrl) {
        setQuickDownloadToast(
          resolved.reason || 'Open this movie and paste a Direct MP4 link or pick an Archive/OpenTube stream.'
        );
        window.setTimeout(() => setQuickDownloadToast(null), 4500);
        return;
      }
      const res = await downloadToPhoneFiles({
        directUrl: resolved.directUrl,
        title: video.title,
        filename: resolved.filename,
        onProgress: (info) => setQuickDownloadToast(info.label),
      });
      setQuickDownloadToast(res.message);
      window.setTimeout(() => setQuickDownloadToast(null), 4500);
    } catch {
      setQuickDownloadToast('Could not download this video right now.');
      window.setTimeout(() => setQuickDownloadToast(null), 3500);
    }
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
    if (mode === 'tvshows' && tvShowStreams.length === 0) void loadTvShows(tvShowCat, '', 1, false);
    if (mode === 'study' && studyStreams.length === 0) void loadStudyStreams(studyCat, '', 1, false);
    if (mode === 'youtube' && youtubeAllStreams.length === 0) void loadYoutubeAll(ytAllCat, '', 1, false);
    if (mode === 'worldtv' && worldTvStreams.length === 0) void loadWorldTv(worldTvCat, '', 1, false);
    explorerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen cp-cinema-canvas text-zinc-100 pb-20 md:pb-12">
      {/* Top Bar Contract: Zone 1 Brand wordmark — Zone 2 5 single-line nav links — Zone 3 1 primary action */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#060609]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 md:h-16 max-w-7xl items-center justify-between gap-4 md:gap-8 px-4 md:px-8">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            {canStepBack && (
              <button
                type="button"
                onClick={() => {
                  handleStepBack();
                }}
                aria-label="Go back one step"
                title="Back"
                className="cp-btn-glass inline-flex h-9 w-9 items-center justify-center rounded-xl text-white shrink-0"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setActiveTab('browse');
                setCategoryFilter('All');
                setSearchQuery('');
                setActiveVideoId(null);
              }}
              className="inline-flex items-center gap-2.5 font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded"
            >
              <OpenFrameEmblem className="h-7 w-7 shrink-0" />
              <span className="bg-gradient-to-r from-white via-zinc-100 to-rose-200 bg-clip-text text-transparent">
                CinePulse
              </span>
            </button>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('browse')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                activeTab === 'browse'
                  ? 'text-white underline underline-offset-8 decoration-rose-500 decoration-2'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Discover
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reels')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                activeTab === 'reels'
                  ? 'text-white underline underline-offset-8 decoration-rose-500 decoration-2'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Reels
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('social')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1 transition-colors ${
                activeTab === 'social'
                  ? 'text-white underline underline-offset-8 decoration-rose-500 decoration-2'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <span>Chat &amp; Call</span>
              {social.totalUnreadSms > 0 && (
                <span className="font-mono-tabular rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                  {social.totalUnreadSms}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('party')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                activeTab === 'party'
                  ? 'text-white underline underline-offset-8 decoration-rose-500 decoration-2'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Watch Party
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                activeTab === 'library'
                  ? 'text-white underline underline-offset-8 decoration-rose-500 decoration-2'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Library
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="cp-btn-primary inline-flex min-h-[38px] md:min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Stream</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-4 md:px-8 md:pt-7">
        {(swUpdateReady ||
          (latestRelease &&
            !updateBannerDismissed &&
            latestRelease.buildNumber > seenBuildNumber)) && (
          <div
            role="status"
            className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-rose-500/50 bg-gradient-to-r from-rose-950/75 via-zinc-900 to-zinc-950 px-4 py-3.5 text-xs shadow-lg"
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-xl bg-rose-600 p-2 text-white shrink-0">
                <Rocket className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="space-y-0.5">
                <p className="font-semibold text-white text-sm">
                  {latestRelease?.title || 'New App Update Ready'}{' '}
                  <span className="ml-1 rounded bg-rose-600/25 px-1.5 py-0.5 font-mono-tabular text-[11px] text-rose-300">
                    v{latestRelease?.version ?? 'Latest'}
                  </span>
                </p>
                <p className="text-zinc-300 leading-relaxed">
                  {latestRelease?.notes ||
                    'New TV shows, movies, and latest app features are ready.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {latestRelease?.apkUrl && (
                <a
                  href={latestRelease.apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cp-btn-emerald inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download APK</span>
                </a>
              )}
              <button
                type="button"
                disabled={otaUpdating}
                onClick={() => void handleApplyAppUpdate()}
                className="cp-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-60"
              >
                <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{otaUpdating ? `Updating ${otaProgressPct}%` : 'Update Now'}</span>
              </button>
              {!latestRelease?.forceUpdate && (
                <button
                  type="button"
                  onClick={() => {
                    if (latestRelease) {
                      setSeenAppBuild(latestRelease.buildNumber);
                      setSeenBuildNumber(latestRelease.buildNumber);
                    }
                    setUpdateBannerDismissed(true);
                  }}
                  className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white"
                  aria-label="Dismiss update banner"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        {liveSyncNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-sky-500/40 bg-sky-950/50 px-4 py-2.5 text-xs text-sky-100"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <Tv className="h-4 w-4 text-sky-400 shrink-0" aria-hidden="true" />
              <span>{liveSyncNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setLiveSyncNotice(null)}
              className="text-zinc-400 hover:text-white"
              aria-label="Dismiss live sync notice"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {quickDownloadToast && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-950/50 px-4 py-2.5 text-xs text-emerald-100"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <Download className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{quickDownloadToast}</span>
            </span>
            <button
              type="button"
              onClick={() => setQuickDownloadToast(null)}
              className="text-zinc-400 hover:text-white"
              aria-label="Dismiss download message"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {activeTab === 'library' && (
          <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/90 pb-3">
            <button
              type="button"
              onClick={() => setLibrarySubTab('watchlist')}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                librarySubTab === 'watchlist'
                  ? 'border-rose-500 bg-rose-600 text-white'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Saved ({watchlistIds.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOfflineFiles(listOfflineCopies());
                setLibrarySubTab('downloads');
              }}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                librarySubTab === 'downloads'
                  ? 'border-rose-500 bg-rose-600 text-white'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Downloads ({offlineFiles.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setLibrarySubTab('dub')}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                librarySubTab === 'dub'
                  ? 'border-rose-500 bg-rose-600 text-white'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <Languages className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dub Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setLibrarySubTab('admin')}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                librarySubTab === 'admin'
                  ? 'border-rose-500 bg-rose-600 text-white'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Manage &amp; Feed</span>
            </button>
          </div>
        )}

        {activeTab === 'reels' ? (
          <ReelsFeed
            me={social.me}
            followingIds={social.followingIds}
            users={social.users}
            lastReelEvent={lastReelEvent}
            onToggleFollow={social.toggleFollow}
            onToggleLike={social.toggleLikeReel}
            onAddComment={social.addReelComment}
            onMessageCreator={(creator) => {
              social.clearUnreadFor(creator.userId);
              setActiveTab('social');
            }}
            onCallCreator={(creator, mode) => {
              void social.startCall(creator, mode);
            }}
            onShareReelToUser={(toUserId, reelShare) => {
              social.sendDirectSms(toUserId, 'Shared a reel with you', reelShare);
            }}
          />
        ) : activeTab === 'social' ? (
          <SocialConnectHub
            me={social.me}
            connState={social.connState}
            users={social.users}
            followingIds={social.followingIds}
            threads={social.threads}
            typingByUserId={social.typingByUserId}
            unreadByUserId={social.unreadByUserId}
            activeChatPartnerId={social.activeChatPartnerId}
            onSelectChatPartner={(uid) => {
              if (uid) social.clearUnreadFor(uid);
              else social.setActiveChatPartnerId(null);
            }}
            onUpdateProfile={social.updateProfile}
            onToggleFollow={social.toggleFollow}
            onSendSms={(toUserId, text) => social.sendDirectSms(toUserId, text)}
            onSendTyping={social.sendTyping}
            onStartCall={(peer, mode) => {
              void social.startCall(peer, mode);
            }}
          />
        ) : activeTab === 'party' ? (
          <WatchPartyRoom
            catalogVideos={partyCatalog}
            initialVideo={partyTargetVideo}
            initialRoomCode={initialPartyCode}
            dataSaver={effectiveDataSaver}
            onFullDisplayChange={setPlayerFullDisplay}
          />
        ) : activeTab === 'library' && librarySubTab === 'downloads' ? (
          <section aria-label="Downloads and offline files" className="space-y-6">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    <HardDrive className="h-5 w-5 text-rose-500" aria-hidden="true" />
                    <span>Offline Vault &amp; Mobile Downloads</span>
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Save any Reel, Hindi MP4 movie, or Archive film straight to your phone Downloads folder or store offline inside CinePulse.
                  </p>
                </div>
              </div>

              {offlineFiles.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-zinc-200">No offline videos cached inside app yet.</p>
                  <p className="text-xs text-zinc-400 max-w-md mx-auto">
                    Open any movie or tap the Download icon on a Reel/Movie card to save MP4 files to your phone Downloads folder or cache here for offline viewing.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {offlineFiles.map((entry) => (
                    <article
                      key={entry.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/85 p-4"
                    >
                      <div className="space-y-1.5">
                        <p className="text-sm font-semibold text-white line-clamp-2">{entry.title}</p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono-tabular">
                          <span>{entry.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatBytesCompact(entry.bytes)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.duration}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t border-zinc-800/80">
                        <button
                          type="button"
                          onClick={() => handleSelectVideo(entry.video)}
                          className="flex-1 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Play Offline</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleQuickDownloadVideo(entry.video)}
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                          title="Export MP4 to phone Downloads folder"
                          aria-label={`Save ${entry.title} to mobile files`}
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void removeOfflineCopy(entry.videoId).then(setOfflineFiles);
                          }}
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-rose-400"
                          aria-label={`Delete offline file ${entry.title}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="font-display text-base font-semibold text-white">
                Instant MP4 Mobile Download Ready
              </h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
                {partyCatalog
                  .filter(
                    (v) =>
                      v.servers.some((s) => s.kind === 'video') || v.downloads.length > 0
                  )
                  .slice(0, 12)
                  .map((v) => (
                    <VideoCard
                      key={`dl-ready-${v.id}`}
                      video={v}
                      isActive={activeVideoId === v.id}
                      isSaved={watchlistIds.includes(v.id)}
                      dataSaver={effectiveDataSaver}
                      onPlay={handleSelectVideo}
                      onToggleSave={(id) => handleToggleSave(id, v)}
                      onWatchParty={handleStartWatchParty}
                      onDownload={handleQuickDownloadVideo}
                    />
                  ))}
              </div>
            </div>
          </section>
        ) : activeTab === 'library' && librarySubTab === 'dub' ? (
          <LiveDubStudio catalogVideos={publishedVideos} initialVideo={dubTargetVideo} />
        ) : activeTab === 'library' && librarySubTab === 'admin' ? (
          <AdminPanel
            videos={videos}
            currentRelease={latestRelease}
            onlineUsersCount={social.users.filter((u) => u.online).length}
            onSaveVideo={handleSaveAdminVideo}
            onDeleteVideo={handleRemoveVideo}
            onTogglePublished={handleTogglePublished}
            onToggleFeatured={handleToggleFeatured}
            onOpenFeedManager={() => setFeedModalOpen(true)}
            onReleasePublished={(rel) => {
              setLatestRelease(rel);
              setSeenAppBuild(rel.buildNumber);
              setSeenBuildNumber(rel.buildNumber);
            }}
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
                initialSeekSec={activeSeekSec}
                onToggleSave={handleToggleSave}
                onToggleUnavailable={handleToggleUnavailable}
                onOpenAiDub={(v) => {
                  setDubTargetVideo(v);
                  setLibrarySubTab('dub');
                  setActiveTab('library');
                }}
                onStartWatchParty={handleStartWatchParty}
                onPlayVideo={handleSelectVideo}
                onOfflineVaultChanged={() => setOfflineFiles(listOfflineCopies())}
                onFullDisplayChange={setPlayerFullDisplay}
                hideNativeOverlay={addModalOpen || feedModalOpen || activeTab !== 'browse'}
                onClose={() => {
                  closeNativeYoutubePlayer();
                  setPlayerFullDisplay(false);
                  setActiveVideoId(null);
                  setActiveSeekSec(undefined);
                }}
              />
            )}

            {/* Redesigned 12-Column Editorial Cinema Stage + Tonight's Lineup Switcher */}
            {!activeVideo && activeTab === 'browse' && heroVideo && (
              <section
                aria-label="Featured spotlight"
                onMouseEnter={() => setHeroPaused(true)}
                onMouseLeave={() => setHeroPaused(false)}
                className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch"
              >
                {/* Primary Hero Cinema Frame */}
                <div className="lg:col-span-8 relative overflow-hidden rounded-3xl border border-white/[0.1] bg-zinc-950 shadow-[0_28px_80px_-26px_rgba(225,29,72,0.34)] min-h-[320px] sm:min-h-[400px]">
                  {heroVideo.posterUrl && !heroImgFailed ? (
                    <img
                      src={optimizePosterUrl(heroVideo.posterUrl, effectiveDataSaver)}
                      alt={sanitizeDisplayTitle(heroVideo.title)}
                      loading="eager"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-700"
                    />
                  ) : (
                    <div
                      className={`absolute inset-0 h-full w-full bg-gradient-to-br ${heroVideo.fallbackGradient}`}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#060609] via-[#060609]/60 to-black/15" />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#060609]/95 via-[#060609]/50 to-transparent" />

                  <div className="relative z-10 flex h-full flex-col justify-end p-5 sm:p-8 md:p-9">
                    <div className="max-w-xl space-y-3">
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
                        <span className="font-medium text-zinc-200">{heroVideo.category}</span>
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

                      <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white leading-[1.12] [text-wrap:balance]">
                        {sanitizeDisplayTitle(heroVideo.title)}
                      </h1>

                      <p className="text-xs sm:text-sm text-zinc-300/95 line-clamp-2 leading-relaxed">
                        {heroVideo.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={() => handleSelectVideo(heroVideo)}
                          className="cp-btn-primary inline-flex min-h-[46px] items-center gap-2 rounded-2xl px-6 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {isLiveStreamItem(heroVideo.duration, heroVideo.category)
                              ? 'Watch Live'
                              : 'Watch Now'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleStartWatchParty(heroVideo)}
                          className="cp-btn-emerald inline-flex min-h-[46px] items-center gap-2 rounded-2xl px-4.5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
                        >
                          <Users className="h-4 w-4" aria-hidden="true" />
                          <span>Watch Party</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleSave(heroVideo.id)}
                          className="cp-btn-glass inline-flex min-h-[46px] items-center gap-2 rounded-2xl px-4.5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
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
                  </div>
                </div>

                {/* Right Lineup Switcher Rail (Zero Collision on Artwork) */}
                {heroSpotlights.length > 1 && (
                  <aside className="lg:col-span-4 flex flex-col justify-between rounded-3xl border border-white/[0.08] cp-card-surface p-3.5 sm:p-4">
                    <div className="flex items-center justify-between px-1 pb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="h-4 w-1 rounded-full bg-rose-500" aria-hidden="true" />
                        <h2 className="font-display text-sm font-bold tracking-tight text-white">
                          Tonight&apos;s Spotlight
                        </h2>
                      </div>
                      <span className="font-mono-tabular text-[11px] text-zinc-400">
                        {(heroIndex % heroSpotlights.length) + 1}/{heroSpotlights.length}
                      </span>
                    </div>

                    <div className="flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-visible no-scrollbar">
                      {heroSpotlights.map((spot, idx) => {
                        const isSelected = heroIndex % heroSpotlights.length === idx;
                        const spotLive = isLiveStreamItem(spot.duration, spot.category);
                        return (
                          <button
                            key={`hero-spot-${spot.id}`}
                            type="button"
                            onClick={() => setHeroIndex(idx)}
                            className={`group/spot flex items-center gap-3 w-64 sm:w-72 lg:w-full shrink-0 rounded-2xl border p-2 text-left transition-all ${
                              isSelected
                                ? 'border-rose-500/80 bg-gradient-to-r from-rose-950/60 to-zinc-900/95 shadow-[0_8px_22px_-10px_rgba(225,29,72,0.5)]'
                                : 'border-white/[0.06] bg-zinc-950/60 hover:border-white/20 hover:bg-zinc-900/80'
                            }`}
                          >
                            <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-xl bg-zinc-900">
                              {spot.posterUrl ? (
                                <img
                                  src={optimizePosterUrl(spot.posterUrl, effectiveDataSaver)}
                                  alt={sanitizeDisplayTitle(spot.title)}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover transition-transform duration-300 group-hover/spot:scale-105"
                                />
                              ) : (
                                <div
                                  className={`h-full w-full bg-gradient-to-br ${spot.fallbackGradient}`}
                                />
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-1.5 text-[11px]">
                                <span
                                  className={`font-semibold truncate ${
                                    isSelected ? 'text-rose-300' : 'text-zinc-400'
                                  }`}
                                >
                                  {spot.category}
                                </span>
                                <span aria-hidden="true" className="text-zinc-600">
                                  ·
                                </span>
                                <span className="font-mono-tabular text-zinc-500">
                                  {spotLive ? '24x7' : spot.duration}
                                </span>
                              </div>
                              <p className="text-xs sm:text-[13px] font-semibold text-white line-clamp-2 leading-snug">
                                {sanitizeDisplayTitle(spot.title)}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </aside>
                )}
              </section>
            )}

            {/* Category Dock + Workspace Search & Quick Utility Bar */}
            <section aria-label="Categories and search" className="space-y-3.5">
              {activeTab === 'browse' && (
                <div
                  className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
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
                        className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'cp-btn-primary'
                            : 'cp-btn-glass text-zinc-300'
                        }`}
                      >
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isSelected ? 'text-white' : 'text-rose-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span>{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between rounded-2xl border border-white/[0.07] cp-card-surface p-2.5 sm:p-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleOnlineCatalogSearch(searchQuery);
                  }}
                  className="flex flex-1 items-center gap-2"
                >
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search any movie, Bigg Boss, cricket, study class, or song..."
                      aria-label="Search streams"
                      className="w-full min-h-[44px] rounded-xl border border-white/[0.08] bg-zinc-950/80 pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                  {searchQuery.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="cp-btn-glass inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-300"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                  {searchQuery.trim().length >= 2 && (
                    <button
                      type="submit"
                      disabled={onlineSearchLoading}
                      className="cp-btn-primary inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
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
                    onClick={() => setDesktopMode((v) => !v)}
                    title="Switch between Laptop Widescreen Desktop View and Mobile Touch View"
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
                      desktopMode
                        ? 'cp-btn-primary'
                        : 'cp-btn-glass text-zinc-300'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{desktopMode ? 'Laptop View' : 'Mobile View'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={cycleDataSaverMode}
                    title="Toggle Low-Data / Slow Network Mode"
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
                      effectiveDataSaver
                        ? 'cp-btn-emerald'
                        : 'cp-btn-glass text-zinc-300'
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
                    className="cp-btn-glass inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-zinc-200 whitespace-nowrap shrink-0"
                  >
                    <span>Import Feed</span>
                  </button>
                </div>
              </div>

              {!showHotstarShelves && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] cp-card-surface px-4 py-3 text-xs text-zinc-400">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {categoryFilter !== 'All' && !isWatchlistView && (
                      <button
                        type="button"
                        onClick={() => setCategoryFilter('All')}
                        className="cp-btn-glass inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-zinc-100"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>All Categories</span>
                      </button>
                    )}
                    <h2 className="font-display text-sm sm:text-base font-bold text-white">
                      {isWatchlistView ? 'Saved Watchlist' : `${categoryFilter} Category`}
                    </h2>
                  </div>
                  <span className="font-mono-tabular">
                    {filteredVideos.length} {filteredVideos.length === 1 ? 'stream' : 'streams'}
                  </span>
                </div>
              )}
            </section>

            {/* Smooth Auto-Sliding OTT Category Shelves OR Filtered Grid */}
            {showHotstarShelves ? (
              <div className="space-y-9">
                {historyEntries.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold text-white flex items-center gap-2">
                        <History className="h-4.5 w-4.5 text-rose-500" aria-hidden="true" />
                        <span>Continue Watching</span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => setHistoryEntries(clearWatchHistory())}
                        className="text-xs text-zinc-400 hover:text-zinc-200 whitespace-nowrap"
                      >
                        Clear History
                      </button>
                    </div>
                    <CinemaCarouselShelf
                      title="Recently Watched"
                      items={historyEntries.map((h) => h.video)}
                      activeVideoId={activeVideoId}
                      watchlistIds={watchlistIds}
                      dataSaver={effectiveDataSaver}
                      autoSlideDefault={false}
                      onPlay={(v) => {
                        const hit = historyEntries.find((h) => h.video.id === v.id);
                        handleSelectVideo(v, hit?.progressSec);
                      }}
                      onToggleSave={handleToggleSave}
                      onWatchParty={handleStartWatchParty}
                      onDownload={handleQuickDownloadVideo}
                      onRemove={handleRemoveVideo}
                    />
                  </div>
                )}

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
                    onDownload={handleQuickDownloadVideo}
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
                    onDownload={handleQuickDownloadVideo}
                    onRemove={handleRemoveVideo}
                    onViewAll={() => setCategoryFilter('Custom')}
                  />
                )}
              </div>
            ) : filteredVideos.length > 0 ? (
              <section
                aria-label="Stream catalog grid"
                className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4"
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
                    onDownload={handleQuickDownloadVideo}
                    onRemove={video.isCustom ? handleRemoveVideo : undefined}
                  />
                ))}
              </section>
            ) : (
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-10 text-center space-y-3">
                <p className="text-sm font-medium text-zinc-200">
                  {isWatchlistView
                    ? 'Your saved watchlist is empty.'
                    : 'No streams matched your current filter.'}
                </p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  {isWatchlistView
                    ? 'Tap Save on any movie, live cricket stream, news channel, or song.'
                    : 'Clear your search query or explore live cricket, news, and movies below.'}
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-3">
                  {isWatchlistView ? (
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

            {/* Unified Live Broadcast & On-Demand Explorer */}
            {activeTab === 'browse' && (
              <section
                ref={explorerSectionRef}
                aria-label="Live Cricket, News, Movies and Music Explorer"
                className="rounded-3xl border border-white/[0.08] cp-card-surface p-4 sm:p-6 space-y-5"
              >
                <div className="flex flex-col gap-3 border-b border-white/[0.07] pb-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="h-5 w-1 rounded-full bg-gradient-to-b from-rose-500 to-amber-500" aria-hidden="true" />
                      <h2 className="font-display text-base sm:text-lg font-bold text-white">
                        Broadcast &amp; On-Demand Studio
                      </h2>
                    </div>
                    <span className="text-[11px] text-zinc-400">
                      {effectiveDataSaver ? 'Kam Net Mode active' : 'Direct Clean Player'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    <button
                      type="button"
                      onClick={() => setExplorerMode('cricket')}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        explorerMode === 'cricket' ? 'cp-btn-primary' : 'cp-btn-glass text-zinc-300'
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
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        explorerMode === 'news' ? 'cp-btn-primary' : 'cp-btn-glass text-zinc-300'
                      }`}
                    >
                      <Radio className="h-4 w-4" aria-hidden="true" />
                      <span>Live News 24x7</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setExplorerMode('tvshows');
                        if (tvShowStreams.length === 0) void loadTvShows(tvShowCat, '', 1, false);
                      }}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        explorerMode === 'tvshows' ? 'cp-btn-primary' : 'cp-btn-glass text-zinc-300'
                      }`}
                    >
                      <Tv className="h-4 w-4" aria-hidden="true" />
                      <span>TV Shows &amp; Bigg Boss</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setExplorerMode('study');
                        if (studyStreams.length === 0) void loadStudyStreams(studyCat, '', 1, false);
                      }}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        explorerMode === 'study' ? 'cp-btn-primary' : 'cp-btn-glass text-zinc-300'
                      }`}
                    >
                      <GraduationCap className="h-4 w-4" aria-hidden="true" />
                      <span>Study &amp; Live Classes</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setExplorerMode('youtube');
                        if (youtubeAllStreams.length === 0) void loadYoutubeAll(ytAllCat, '', 1, false);
                      }}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        explorerMode === 'youtube' ? 'cp-btn-primary' : 'cp-btn-glass text-zinc-300'
                      }`}
                    >
                      <PlaySquare className="h-4 w-4" aria-hidden="true" />
                      <span>All YouTube</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setExplorerMode('worldtv');
                        if (worldTvStreams.length === 0) void loadWorldTv(worldTvCat, '', 1, false);
                      }}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        explorerMode === 'worldtv' ? 'cp-btn-primary' : 'cp-btn-glass text-zinc-300'
                      }`}
                    >
                      <Globe className="h-4 w-4" aria-hidden="true" />
                      <span>World Live TV</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setExplorerMode('movies')}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        explorerMode === 'movies' ? 'cp-btn-primary' : 'cp-btn-glass text-zinc-300'
                      }`}
                    >
                      <Film className="h-4 w-4" aria-hidden="true" />
                      <span>Hindi Dub Movies</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setExplorerMode('songs')}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        explorerMode === 'songs' ? 'cp-btn-primary' : 'cp-btn-glass text-zinc-300'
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
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        explorerMode === 'freemovies' ? 'cp-btn-primary' : 'cp-btn-glass text-zinc-300'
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
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        explorerMode === 'peertube' ? 'cp-btn-primary' : 'cp-btn-glass text-zinc-300'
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
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        explorerMode === 'archive' ? 'cp-btn-primary' : 'cp-btn-glass text-zinc-300'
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
                </div>

                {/* EXPLORER 1: LIVE CRICKET & CRICKET NEWS */}
                {explorerMode === 'cricket' && (
                  <div className="space-y-4">
                    {/* Live Cricket & IPL Match Center Scoreboard */}
                    <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/35 via-zinc-950 to-zinc-950 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                            <span>Live Cricket &amp; IPL Match Center</span>
                          </h3>
                          <p className="text-[11px] text-zinc-400">
                            Real-time live scores, scorecards &amp; free Sports TV. Paid JioHotstar/Star Sports IPL telecasts require official rights &amp; subscription.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void loadCricketMatchCenter()}
                          disabled={cricketCenterLoading}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${cricketCenterLoading ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>{cricketCenterLoading ? 'Updating...' : 'Refresh Scores'}</span>
                        </button>
                      </div>

                      {cricketLiveCenter && cricketLiveCenter.matches.length > 0 ? (
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                          {cricketLiveCenter.matches.slice(0, 9).map((m) => {
                            const isSelected = selectedCricketMatch?.id === m.id;
                            return (
                              <div
                                key={`${m.leagueId}-${m.id}`}
                                className={`rounded-xl border p-3 transition-colors space-y-2 ${
                                  isSelected
                                    ? 'border-emerald-500 bg-emerald-950/30'
                                    : 'border-zinc-800/90 bg-zinc-900/75 hover:border-zinc-700'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="truncate font-semibold text-zinc-300">
                                    {m.isIpl ? `IPL / WPL · ${m.leagueName}` : m.leagueName}
                                  </span>
                                  <span
                                    className={`shrink-0 rounded px-1.5 py-0.5 font-semibold uppercase ${
                                      m.status === 'live'
                                        ? 'bg-rose-600/25 text-rose-300'
                                        : m.status === 'upcoming'
                                        ? 'bg-sky-600/20 text-sky-300'
                                        : 'bg-zinc-800 text-zinc-400'
                                    }`}
                                  >
                                    {m.status === 'live' ? 'LIVE' : m.status}
                                  </span>
                                </div>

                                <div className="space-y-1.5">
                                  {m.competitors.map((team, tIdx) => (
                                    <div
                                      key={`${m.id}-t-${tIdx}`}
                                      className="flex items-center justify-between gap-2 text-xs"
                                    >
                                      <span className="inline-flex items-center gap-1.5 font-semibold text-white truncate">
                                        {team.logo && (
                                          <img
                                            src={team.logo}
                                            alt={team.abbreviation}
                                            className="h-4 w-4 rounded-full object-contain bg-zinc-800"
                                            referrerPolicy="no-referrer"
                                          />
                                        )}
                                        <span className="truncate">{team.name}</span>
                                      </span>
                                      <span className="font-mono-tabular font-bold text-emerald-300 shrink-0">
                                        {team.score || '—'}
                                      </span>
                                    </div>
                                  ))}
                                </div>

                                <p className="text-[11px] text-zinc-400 line-clamp-1">
                                  {m.summary || m.statusDetail}
                                </p>

                                <div className="flex items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => void loadCricketMatchDetail(m)}
                                    className="flex-1 min-h-[32px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-800"
                                  >
                                    {isSelected ? 'Hide Scorecard' : 'Live Scorecard'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCricketSection('cricket_highlights');
                                      setCricketSearch(m.shortName);
                                      void loadLiveHub('cricket_highlights', m.shortName, 1, false);
                                    }}
                                    className="flex-1 min-h-[32px] rounded-lg bg-rose-600/90 px-2.5 text-[11px] font-semibold text-white hover:bg-rose-500"
                                  >
                                    Watch Clips
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-zinc-400">
                          {cricketCenterLoading
                            ? 'Fetching live IPL & international cricket scores...'
                            : 'Tap Refresh Scores to load latest live matches.'}
                        </p>
                      )}

                      {selectedCricketMatch && (
                        <div className="rounded-xl border border-zinc-800 bg-zinc-950/95 p-3.5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2">
                            <div>
                              <p className="text-xs font-bold text-white">
                                {selectedCricketMatch.name}
                              </p>
                              <p className="text-[11px] text-zinc-400">
                                {cricketMatchDetail?.venue || selectedCricketMatch.leagueName}
                                {cricketMatchDetail?.statusDetail ? ` · ${cricketMatchDetail.statusDetail}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCricketMatch(null);
                                setCricketMatchDetail(null);
                              }}
                              className="text-xs text-zinc-400 hover:text-white"
                            >
                              Close
                            </button>
                          </div>

                          {cricketMatchDetailLoading ? (
                            <div className="flex items-center gap-2 py-4 text-xs text-zinc-400">
                              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" aria-hidden="true" />
                              <span>Loading full live scorecard...</span>
                            </div>
                          ) : cricketMatchDetail && cricketMatchDetail.matchcards.length > 0 ? (
                            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                              {cricketMatchDetail.matchcards.slice(0, 4).map((card, idx) => (
                                <div key={`mc-${idx}`} className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-2.5 space-y-1.5">
                                  <p className="text-[11px] font-semibold text-emerald-300">
                                    {card.headline}
                                  </p>
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left text-[11px] font-mono-tabular">
                                      <tbody className="divide-y divide-zinc-800/70">
                                        {card.players.slice(0, 8).map((p, pIdx) => (
                                          <tr key={`pl-${pIdx}`}>
                                            <td className="py-1 pr-2 font-sans text-zinc-200 truncate max-w-[130px]">
                                              {p.name}
                                              {p.dismissal && (
                                                <span className="block text-[10px] text-zinc-500 truncate">
                                                  {p.dismissal}
                                                </span>
                                              )}
                                            </td>
                                            {p.runs !== undefined ? (
                                              <>
                                                <td className="py-1 px-1.5 font-semibold text-white">
                                                  {p.runs}({p.balls ?? '-'})
                                                </td>
                                                <td className="py-1 px-1.5 text-zinc-400">
                                                  4s:{p.fours ?? 0} 6s:{p.sixes ?? 0}
                                                </td>
                                                <td className="py-1 pl-1.5 text-right text-zinc-400">
                                                  SR {p.sr ?? '-'}
                                                </td>
                                              </>
                                            ) : (
                                              <>
                                                <td className="py-1 px-1.5 text-zinc-300">
                                                  {p.overs ?? '-'} ov
                                                </td>
                                                <td className="py-1 px-1.5 font-semibold text-emerald-300">
                                                  {p.wickets ?? 0}/{p.conceded ?? 0}
                                                </td>
                                                <td className="py-1 pl-1.5 text-right text-zinc-400">
                                                  Econ {p.econ ?? '-'}
                                                </td>
                                              </>
                                            )}
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-zinc-400">
                              {cricketMatchDetail?.note ||
                                cricketMatchDetail?.statusDetail ||
                                'Detailed batting/bowling scorecard opens once innings begins.'}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['cricket_live', 'Live Sports TV & Matches'],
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
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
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
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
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

                {/* EXPLORER 2B: LIVE TV SHOWS (BIGG BOSS, KAPIL COMEDY LIVE, CID, COMEDY, SERIALS) */}
                {explorerMode === 'tvshows' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['all', 'All TV Shows'],
                            ['live', '24x7 Comedy Live'],
                            ['biggboss', 'Bigg Boss'],
                            ['kapil', 'Kapil Sharma Show'],
                            ['cid', 'CID & Crime Patrol'],
                            ['comedy', 'Comedy & TMKOC'],
                            ['reality', 'Reality Shows'],
                            ['serials', 'Hindi Serials'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setTvShowCat(key);
                              setTvShowSearch('');
                              void loadTvShows(key, '', 1, false);
                            }}
                            className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              tvShowCat === key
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
                          void loadTvShows(tvShowCat, tvShowSearch, 1, false);
                        }}
                        className="flex items-center gap-2 w-full md:w-auto"
                      >
                        <input
                          type="search"
                          value={tvShowSearch}
                          onChange={(e) => setTvShowSearch(e.target.value)}
                          placeholder="Search Bigg Boss, Kapil, CID, episode..."
                          aria-label="Search TV Shows"
                          className="flex-1 md:w-64 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={tvShowLoading}
                          className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {tvShowLoading ? 'Loading...' : 'Find'}
                        </button>
                      </form>
                    </div>

                    {tvShowError && (
                      <p className="text-xs text-amber-400" role="alert">
                        {tvShowError}
                      </p>
                    )}

                    {tvShowLoading && tvShowStreams.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" aria-hidden="true" />
                        <span>Loading Bigg Boss, Kapil Comedy Live, CID &amp; TV Shows...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
                          {tvShowStreams.map((tvItem) => (
                            <VideoCard
                              key={`tv-live-${tvItem.id}`}
                              video={tvItem}
                              isActive={activeVideoId === tvItem.id}
                              isSaved={watchlistIds.includes(tvItem.id)}
                              dataSaver={effectiveDataSaver}
                              onPlay={handleSelectVideo}
                              onToggleSave={(id) => {
                                if (!videos.some((x) => x.id === id)) {
                                  setVideos((prev) => [...prev, tvItem]);
                                }
                                handleToggleSave(id);
                              }}
                              onWatchParty={handleStartWatchParty}
                              onDownload={handleQuickDownloadVideo}
                            />
                          ))}
                        </div>

                        {tvShowHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={tvShowLoading}
                              onClick={() =>
                                void loadTvShows(tvShowCat, tvShowSearch, tvShowPage + 1, true)
                              }
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                            >
                              {tvShowLoading ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Loading Page {tvShowPage + 1}...</span>
                                </>
                              ) : (
                                <span>
                                  Load More TV Shows ({tvShowStreams.length} loaded · Page {tvShowPage})
                                </span>
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* EXPLORER 2C: WORLD LIVE TV CHANNELS (ZERO-IFRAME DIRECT HLS VIA IPTV-ORG) */}
                {explorerMode === 'worldtv' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['all', 'All India & World TV'],
                            ['movies', '24x7 Movies TV'],
                            ['entertainment', 'Entertainment TV'],
                            ['music', 'Music TV Channels'],
                            ['sports', 'Sports TV'],
                            ['news', 'Live News TV'],
                            ['comedy', 'Comedy TV'],
                            ['kids', 'Kids & Cartoons TV'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setWorldTvCat(key);
                              setWorldTvSearch('');
                              void loadWorldTv(key, '', 1, false);
                            }}
                            className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              worldTvCat === key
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
                          void loadWorldTv(worldTvCat, worldTvSearch, 1, false);
                        }}
                        className="flex items-center gap-2 w-full md:w-auto"
                      >
                        <input
                          type="search"
                          value={worldTvSearch}
                          onChange={(e) => setWorldTvSearch(e.target.value)}
                          placeholder="Search channel (e.g. Hindi, Movies, Music, DD Sports)..."
                          aria-label="Search World Live TV channels"
                          className="flex-1 md:w-64 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={worldTvLoading}
                          className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {worldTvLoading ? 'Loading...' : 'Find'}
                        </button>
                      </form>
                    </div>

                    {worldTvError && (
                      <p className="text-xs text-amber-400" role="alert">
                        {worldTvError}
                      </p>
                    )}

                    {worldTvLoading && worldTvStreams.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" aria-hidden="true" />
                        <span>Probing &amp; connecting live zero-iframe TV channels...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
                          {worldTvStreams.map((wtv) => (
                            <VideoCard
                              key={`wtv-${wtv.id}`}
                              video={wtv}
                              isActive={activeVideoId === wtv.id}
                              isSaved={watchlistIds.includes(wtv.id)}
                              dataSaver={effectiveDataSaver}
                              onPlay={handleSelectVideo}
                              onToggleSave={(id) => {
                                if (!videos.some((x) => x.id === id)) {
                                  setVideos((prev) => [...prev, wtv]);
                                }
                                handleToggleSave(id);
                              }}
                              onWatchParty={handleStartWatchParty}
                            />
                          ))}
                        </div>

                        {worldTvHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={worldTvLoading}
                              onClick={() =>
                                void loadWorldTv(worldTvCat, worldTvSearch, worldTvPage + 1, true)
                              }
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                            >
                              {worldTvLoading ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Loading Page {worldTvPage + 1}...</span>
                                </>
                              ) : (
                                <span>
                                  Load More Live TV ({worldTvStreams.length} loaded · Page {worldTvPage})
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
                            ['south', 'South Hindi'],
                            ['bollywood', 'Bollywood Hits'],
                            ['webseries', 'Web Series'],
                            ['hollywood', 'Hollywood Sci-Fi'],
                            ['thriller', 'Crime & Thriller'],
                            ['action', 'Action'],
                            ['comedy', 'Comedy'],
                            ['horror', 'Horror'],
                            ['punjabi', 'Punjabi Hits'],
                            ['bhojpuri_movies', 'Bhojpuri Movies'],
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
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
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
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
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

                {/* EXPLORER 4B: LIVE STUDY & CLASSES (LIVE 24x7, UPSC, JEE/NEET, CODING, BOARDS, ENGLISH) */}
                {explorerMode === 'study' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['all', 'All Study & Live'],
                            ['live', 'Live Classes 24x7'],
                            ['upsc', 'UPSC & SSC'],
                            ['jeeneet', 'JEE & NEET'],
                            ['coding', 'Coding & AI'],
                            ['boards', 'Class 10 & 12'],
                            ['english', 'English & Math'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setStudyCat(key);
                              setStudySearch('');
                              void loadStudyStreams(key, '', 1, false);
                            }}
                            className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              studyCat === key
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
                          void loadStudyStreams(studyCat, studySearch, 1, false);
                        }}
                        className="flex items-center gap-2 w-full md:w-auto"
                      >
                        <input
                          type="search"
                          value={studySearch}
                          onChange={(e) => setStudySearch(e.target.value)}
                          placeholder="Search UPSC, Physics, Python, Class 10, Live..."
                          aria-label="Search Study and Live Classes"
                          className="flex-1 md:w-64 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={studyLoading}
                          className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {studyLoading ? 'Loading...' : 'Find'}
                        </button>
                      </form>
                    </div>

                    {studyError && (
                      <p className="text-xs text-amber-400" role="alert">
                        {studyError}
                      </p>
                    )}

                    {studyLoading && studyStreams.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" aria-hidden="true" />
                        <span>Loading Live Study &amp; Classes (UPSC, JEE, Coding, Boards)...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
                          {studyStreams.map((studyItem) => (
                            <VideoCard
                              key={`study-live-${studyItem.id}`}
                              video={studyItem}
                              isActive={activeVideoId === studyItem.id}
                              isSaved={watchlistIds.includes(studyItem.id)}
                              dataSaver={effectiveDataSaver}
                              onPlay={handleSelectVideo}
                              onToggleSave={(id) => {
                                if (!videos.some((x) => x.id === id)) {
                                  setVideos((prev) => [...prev, studyItem]);
                                }
                                handleToggleSave(id);
                              }}
                              onWatchParty={handleStartWatchParty}
                              onDownload={handleQuickDownloadVideo}
                            />
                          ))}
                        </div>

                        {studyHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={studyLoading}
                              onClick={() =>
                                void loadStudyStreams(studyCat, studySearch, studyPage + 1, true)
                              }
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                            >
                              {studyLoading ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Loading Page {studyPage + 1}...</span>
                                </>
                              ) : (
                                <span>
                                  Load More Study &amp; Live Classes ({studyStreams.length} loaded · Page{' '}
                                  {studyPage})
                                </span>
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* EXPLORER 4C: ALL YOUTUBE HUB (ANY YOUTUBE SEARCH, MOVIES, STUDY, LIVE, BIGG BOSS, SONGS, TECH) */}
                {explorerMode === 'youtube' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['all', 'All YouTube'],
                            ['live', 'Live Now 24x7'],
                            ['study', 'Study & Live'],
                            ['biggboss', 'All Bigg Boss'],
                            ['movies', 'All Movies'],
                            ['songs', 'Songs & DJ'],
                            ['cricket', 'Cricket'],
                            ['news', 'News'],
                            ['tech', 'Tech & AI'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setYtAllCat(key);
                              setYtAllSearch('');
                              void loadYoutubeAll(key, '', 1, false);
                            }}
                            className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                              ytAllCat === key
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
                          void loadYoutubeAll(ytAllCat, ytAllSearch, 1, false);
                        }}
                        className="flex flex-wrap items-center gap-2 w-full md:w-auto"
                      >
                        <input
                          type="search"
                          value={ytAllSearch}
                          onChange={(e) => setYtAllSearch(e.target.value)}
                          placeholder="Search anything on YouTube (Study, Movies, Bigg Boss)..."
                          aria-label="Search All YouTube"
                          className="flex-1 md:w-64 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={ytAllLoading}
                          className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
                        >
                          {ytAllLoading ? 'Loading...' : 'Search'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openNativeYoutubeBackup(ytAllSearch.trim())}
                          title="Open Full YouTube directly inside CinePulse APK as backup"
                          className="min-h-[38px] rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
                        >
                          Full YouTube Backup
                        </button>
                      </form>
                    </div>

                    {ytAllError && (
                      <p className="text-xs text-amber-400" role="alert">
                        {ytAllError}
                      </p>
                    )}

                    {ytAllLoading && youtubeAllStreams.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" aria-hidden="true" />
                        <span>Searching across All YouTube categories...</span>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
                          {youtubeAllStreams.map((ytItem) => (
                            <VideoCard
                              key={`yt-all-${ytItem.id}`}
                              video={ytItem}
                              isActive={activeVideoId === ytItem.id}
                              isSaved={watchlistIds.includes(ytItem.id)}
                              dataSaver={effectiveDataSaver}
                              onPlay={handleSelectVideo}
                              onToggleSave={(id) => {
                                if (!videos.some((x) => x.id === id)) {
                                  setVideos((prev) => [...prev, ytItem]);
                                }
                                handleToggleSave(id);
                              }}
                              onWatchParty={handleStartWatchParty}
                              onDownload={handleQuickDownloadVideo}
                            />
                          ))}
                        </div>

                        {ytAllHasMore && (
                          <div className="flex justify-center pt-2">
                            <button
                              type="button"
                              disabled={ytAllLoading}
                              onClick={() =>
                                void loadYoutubeAll(ytAllCat, ytAllSearch, ytAllPage + 1, true)
                              }
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                            >
                              {ytAllLoading ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  <span>Loading Page {ytAllPage + 1}...</span>
                                </>
                              ) : (
                                <span>
                                  Load More All YouTube ({youtubeAllStreams.length} loaded · Page{' '}
                                  {ytAllPage})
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
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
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
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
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
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 sm:gap-4">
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
      {activeTab !== 'reels' && (
        <footer className="mx-auto mt-12 max-w-7xl border-t border-zinc-900 px-4 py-6 text-xs text-zinc-500 md:px-8 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p>CinePulse — Live Cricket, 24x7 News, Cinema, Songs &amp; Group Watch Party.</p>
          <button
            type="button"
            onClick={() => setFeedModalOpen(true)}
            className="text-left text-zinc-400 hover:text-zinc-200 underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            Manage Portable JSON Feed
          </button>
        </footer>
      )}

      {/* Mobile Thumb Navigation Bar (5 Tabs) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-15 grid-cols-5 border-t border-white/[0.08] bg-[#060609]/92 backdrop-blur-xl md:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveTab('browse')}
          className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
            activeTab === 'browse' ? 'text-rose-400' : 'text-zinc-400'
          }`}
        >
          {activeTab === 'browse' && (
            <span className="absolute top-0 h-0.5 w-8 rounded-full bg-rose-500" aria-hidden="true" />
          )}
          <Home className="h-4.5 w-4.5" aria-hidden="true" />
          <span className="text-[10px] font-semibold">Discover</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reels')}
          className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
            activeTab === 'reels' ? 'text-rose-400' : 'text-zinc-400'
          }`}
        >
          {activeTab === 'reels' && (
            <span className="absolute top-0 h-0.5 w-8 rounded-full bg-rose-500" aria-hidden="true" />
          )}
          <Clapperboard className="h-4.5 w-4.5" aria-hidden="true" />
          <span className="text-[10px] font-semibold">Reels</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('social')}
          className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
            activeTab === 'social' ? 'text-rose-400' : 'text-zinc-400'
          }`}
        >
          {activeTab === 'social' && (
            <span className="absolute top-0 h-0.5 w-8 rounded-full bg-rose-500" aria-hidden="true" />
          )}
          <MessageCircle className="h-4.5 w-4.5" aria-hidden="true" />
          <span className="text-[10px] font-semibold">Chat</span>
          {social.totalUnreadSms > 0 && (
            <span className="font-mono-tabular absolute right-3 top-1.5 rounded-md bg-rose-600 px-1 text-[9px] font-bold leading-tight text-white">
              {social.totalUnreadSms}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('party')}
          className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
            activeTab === 'party' ? 'text-rose-400' : 'text-zinc-400'
          }`}
        >
          {activeTab === 'party' && (
            <span className="absolute top-0 h-0.5 w-8 rounded-full bg-rose-500" aria-hidden="true" />
          )}
          <Users className="h-4.5 w-4.5" aria-hidden="true" />
          <span className="text-[10px] font-semibold">Party</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('library')}
          className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
            activeTab === 'library' ? 'text-rose-400' : 'text-zinc-400'
          }`}
        >
          {activeTab === 'library' && (
            <span className="absolute top-0 h-0.5 w-8 rounded-full bg-rose-500" aria-hidden="true" />
          )}
          <Bookmark className="h-4.5 w-4.5" aria-hidden="true" />
          <span className="text-[10px] font-semibold">Library</span>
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

      <WhatsAppCallOverlay
        callState={social.callState}
        myUserId={social.me.userId}
        localStream={social.localCallStream}
        remoteStream={social.remoteCallStream}
        micMuted={social.micMuted}
        camOff={social.camOff}
        facingMode={social.facingMode}
        threadMessages={
          social.callState.peer ? social.threads[social.callState.peer.userId] ?? [] : []
        }
        onAccept={social.acceptIncomingCall}
        onDecline={social.declineIncomingCall}
        onEnd={social.endCall}
        onToggleMic={social.toggleCallMic}
        onToggleCam={social.toggleCallCam}
        onFlipCamera={social.flipCallCamera}
        onSendInCallSms={(toUserId, text) => social.sendDirectSms(toUserId, text)}
        onClearNotice={social.clearCallNotice}
      />

      {latestRelease &&
        latestRelease.buildNumber > seenBuildNumber &&
        latestRelease.forceUpdate !== false && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="App Update Required"
            className="fixed inset-0 z-[300] flex items-center justify-center bg-[#070709]/96 p-5 backdrop-blur-xl"
          >
            <div className="w-full max-w-md rounded-3xl border border-rose-500/40 bg-zinc-950 p-6 sm:p-8 shadow-[0_28px_90px_-18px_rgba(225,29,72,0.5)] space-y-5 text-center">
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl border border-rose-500/40 bg-zinc-900 shadow-lg shadow-rose-900/30">
                <OpenFrameEmblem className="h-14 w-14" />
              </div>

              <div className="space-y-2">
                <p className="font-mono-tabular text-xs font-semibold tracking-wider text-rose-400">
                  CINEPULSE UPDATE REQUIRED · v{latestRelease.version}
                </p>
                <h2 className="font-display text-2xl font-bold text-white leading-tight [text-wrap:balance]">
                  {latestRelease.title || 'New CinePulse Update Ready'}
                </h2>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  {latestRelease.notes ||
                    'New features, live channels, and improvements are ready. Update now inside the app to continue.'}
                </p>
              </div>

              {otaUpdating && (
                <div className="space-y-2 text-left">
                  <div className="flex items-center justify-between text-xs font-mono-tabular text-zinc-300">
                    <span>{otaStatusText || 'Installing live update...'}</span>
                    <span>{otaProgressPct}%</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-rose-600 to-amber-500 transition-all duration-200"
                      style={{ width: `${Math.max(8, otaProgressPct)}%` }}
                    />
                  </div>
                </div>
              )}

              {otaErrorText && (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-500/40 bg-rose-950/45 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  {otaErrorText}
                </p>
              )}

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={otaUpdating}
                  onClick={() => void handleApplyAppUpdate()}
                  className="cp-btn-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-semibold disabled:opacity-60"
                >
                  {otaUpdating ? (
                    <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Rocket className="h-4.5 w-4.5" aria-hidden="true" />
                  )}
                  <span>
                    {otaUpdating
                      ? `Updating In-App (${otaProgressPct}%)...`
                      : otaErrorText
                      ? 'Retry Update Now'
                      : 'Update Now (No Reinstall Needed)'}
                  </span>
                </button>

                {latestRelease.apkUrl && (
                  <a
                    href={latestRelease.apkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Download Full APK Package</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

      <OfflineIndicator />
    </div>
  );
}
