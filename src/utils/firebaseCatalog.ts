import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type { VideoCategory, VideoItem } from '../types/video.ts';

export type OttHubKey = 'netflix' | 'hotstar' | 'cinema';

const ALLOWED_VIDEO_CATEGORIES: Set<string> = new Set([
  'Live Cricket',
  'Cricket News',
  'Live News',
  'TV Shows',
  'Study & Live',
  'Hindi Dub',
  'Hindi Songs',
  'Bhojpuri Songs',
  'Sci-Fi',
  'Animation',
  'Documentary',
  'Series',
  'Classic',
  'Custom',
]);

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return cleaned || `item-${Date.now().toString(36)}`;
}

export function inferYearNum(yearStr: string | undefined, title: string): number {
  const fromYear = yearStr?.match(/\b(19\d{2}|20\d{2})\b/)?.[1];
  const fromTitle = title.match(/\b(19\d{2}|20\d{2})\b/)?.[1];
  const parsed = Number(fromYear || fromTitle || '2026');
  if (!Number.isFinite(parsed) || parsed < 1900 || parsed > 2030) return 2026;
  return Math.trunc(parsed);
}

export function inferOttHub(item: Pick<VideoItem, 'title' | 'category' | 'description' | 'channel'>): OttHubKey {
  const hay = `${item.title} ${item.category} ${item.description} ${item.channel}`.toLowerCase();
  if (
    item.category === 'Series' ||
    item.category === 'Sci-Fi' ||
    item.category === 'Documentary' ||
    /\b(netflix|season\s*\d+|s0\d|web\s*series|stranger|squid|money heist|thriller|sci-fi|anime|mystery|crime)\b/i.test(
      hay
    )
  ) {
    return 'netflix';
  }
  if (
    item.category === 'Live Cricket' ||
    item.category === 'TV Shows' ||
    /\b(hotstar|jiohotstar|ipl|cricket|bigg boss|kapil|cid|south|telugu|tamil|bollywood|star|disney|marvel)\b/i.test(
      hay
    )
  ) {
    return 'hotstar';
  }
  return 'cinema';
}

export function inferNetflixHotstarGenre(
  item: Pick<VideoItem, 'title' | 'category' | 'description'>
): string {
  const hay = `${item.title} ${item.category} ${item.description}`.toLowerCase();
  if (item.category === 'Live Cricket' || /\b(cricket|ipl|t20|odi|test match)\b/i.test(hay)) {
    return 'Live Cricket & Sports';
  }
  if (item.category === 'TV Shows' || /\b(bigg boss|kapil|cid|comedy nights|serial|show)\b/i.test(hay)) {
    return 'Hotstar Specials & Shows';
  }
  if (item.category === 'Series' || /\b(season\s*\d+|s0\d|web series|episodes)\b/i.test(hay)) {
    return 'Web Series & Originals';
  }
  if (item.category === 'Animation' || /\b(anime|cartoon|animated|pixar|disney)\b/i.test(hay)) {
    return 'Anime & Kids';
  }
  if (/\b(south|telugu|tamil|kannada|malayalam|tollywood)\b/i.test(hay)) {
    return 'South Hindi Dubbed';
  }
  if (item.category === 'Sci-Fi' || /\b(sci-fi|space|future|multiverse|cyber|alien|marvel|dc)\b/i.test(hay)) {
    return 'Sci-Fi & Fantasy';
  }
  if (/\b(horror|ghost|conjuring|bhoot|haunted|zombie|slasher)\b/i.test(hay)) {
    return 'Horror & Supernatural';
  }
  if (/\b(thriller|crime|mystery|detective|murder|heist|mafia|gangster)\b/i.test(hay)) {
    return 'Crime & Thrillers';
  }
  if (/\b(comedy|funny|laugh|romcom|romantic|love|family)\b/i.test(hay)) {
    return 'Comedy & Romance';
  }
  if (/\b(action|fight|war|commando|mission|stunt|hero)\b/i.test(hay)) {
    return 'Action Blockbusters';
  }
  if (/\b(bollywood|hindi movie|shahrukh|salman|akshay|ranbir|ajay|hrithik)\b/i.test(hay)) {
    return 'Bollywood Hits';
  }
  return 'Trending Cinema';
}

function toSafeCategory(cat: string): VideoCategory {
  return ALLOWED_VIDEO_CATEGORIES.has(cat) ? (cat as VideoCategory) : 'Hindi Dub';
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Viewer').trim().slice(0, 80);
    const photoUrl = user.photoURL && user.photoURL.startsWith('http') ? user.photoURL.slice(0, 1000) : undefined;
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        ...(photoUrl ? { photoUrl } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        ...(photoUrl ? { photoUrl } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CloudCatalogMovieRecord {
  video: VideoItem;
  yearNum: number;
  ottHub: OttHubKey;
  genre: string;
  top10Rank: number;
}

export async function fetchCloudCatalogMovies(maxDocs = 300): Promise<CloudCatalogMovieRecord[]> {
  const path = 'catalogMovies';
  try {
    const q = query(
      collection(db, path),
      where('published', '==', true),
      limit(Math.max(20, Math.min(400, maxDocs)))
    );
    const snap = await getDocs(q);
    const results: CloudCatalogMovieRecord[] = [];
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      const title = typeof data.title === 'string' ? data.title.trim() : '';
      const embedUrl = typeof data.embedUrl === 'string' ? data.embedUrl.trim() : '';
      if (!title || !embedUrl) continue;
      const yearNum = typeof data.yearNum === 'number' ? data.yearNum : inferYearNum(String(data.year || ''), title);
      const ottHub: OttHubKey =
        data.ottHub === 'netflix' || data.ottHub === 'hotstar' || data.ottHub === 'cinema'
          ? data.ottHub
          : 'cinema';
      const genre = typeof data.genre === 'string' && data.genre ? data.genre : 'Trending Cinema';
      const top10Rank = typeof data.top10Rank === 'number' ? data.top10Rank : 0;
      const streamKind = data.streamKind === 'video' ? 'video' : 'iframe';
      const sourceUrl = typeof data.sourceUrl === 'string' && data.sourceUrl ? data.sourceUrl : embedUrl;
      const sourceHost = typeof data.sourceHost === 'string' && data.sourceHost ? data.sourceHost : 'firebase-cloud';
      const category = toSafeCategory(typeof data.category === 'string' ? data.category : 'Hindi Dub');
      const video: VideoItem = {
        id: String(data.id || d.id),
        title,
        year: typeof data.year === 'string' && data.year ? data.year : String(yearNum),
        imdbId: typeof data.imdbId === 'string' ? data.imdbId : undefined,
        category,
        duration: typeof data.duration === 'string' && data.duration ? data.duration : 'HD',
        channel: typeof data.channel === 'string' && data.channel ? data.channel : 'Firebase Cloud HD',
        servers: [
          {
            id: `srv-fb-${String(data.id || d.id)}`,
            label: streamKind === 'video' ? 'Server 1 · Cloud Direct HD' : 'Server 1 · Cloud HD Stream',
            embedUrl,
            sourceUrl,
            sourceHost,
            kind: streamKind,
            quality: typeof data.quality === 'string' && data.quality ? data.quality : '1080p',
          },
        ],
        downloads: [],
        posterUrl: typeof data.posterUrl === 'string' && data.posterUrl ? data.posterUrl : undefined,
        fallbackGradient: 'from-rose-950/60 via-zinc-900 to-zinc-950',
        description: typeof data.description === 'string' ? data.description : `${title} (${yearNum})`,
        addedAt: new Date().toISOString().slice(0, 10),
        published: data.published !== false,
        featured: Boolean(data.featured),
      };
      results.push({ video, yearNum, ottHub, genre, top10Rank });
    }
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function buildCatalogMoviePayload(video: VideoItem, ownerUid: string, top10Rank = 0) {
  const safeId = sanitizeFirestoreId(video.id);
  const primary = video.servers[0];
  const embedUrl = (primary?.embedUrl || primary?.sourceUrl || '').trim().slice(0, 1200);
  const sourceUrl = (primary?.sourceUrl || embedUrl).trim().slice(0, 1200);
  const sourceHost = (primary?.sourceHost || 'openframe').trim().slice(0, 128) || 'openframe';
  const streamKind = primary?.kind === 'video' ? 'video' : 'iframe';
  const title = (video.title || 'Untitled').trim().slice(0, 220) || 'Untitled';
  const yearNum = inferYearNum(video.year, title);
  const year = (video.year || String(yearNum)).trim().slice(0, 16) || String(yearNum);
  const ottHub = inferOttHub(video);
  const genre = inferNetflixHotstarGenre(video).slice(0, 64);
  const category = (video.category || 'Hindi Dub').trim().slice(0, 48) || 'Hindi Dub';
  const duration = (video.duration || 'HD').trim().slice(0, 32);
  const channel = (video.channel || 'Cloud Cinema').trim().slice(0, 64);
  const posterUrl = video.posterUrl?.trim() ? video.posterUrl.trim().slice(0, 1000) : undefined;
  const description = (video.description || `${title} (${year})`).trim().slice(0, 1200);
  const quality = (primary?.quality || '1080p').trim().slice(0, 32);
  const imdbId = video.imdbId?.trim() ? video.imdbId.trim().slice(0, 32) : undefined;

  return {
    safeId,
    payload: {
      id: safeId,
      title,
      year,
      yearNum,
      ottHub,
      genre,
      category,
      duration,
      channel,
      ...(posterUrl ? { posterUrl } : {}),
      description,
      embedUrl,
      sourceUrl,
      sourceHost,
      streamKind,
      quality,
      ...(imdbId ? { imdbId } : {}),
      top10Rank: Math.max(0, Math.min(10, Math.trunc(top10Rank))),
      published: video.published !== false,
      featured: Boolean(video.featured),
      ownerId: sanitizeFirestoreId(ownerUid),
    },
  };
}

export async function saveSingleMovieToFirebase(
  video: VideoItem,
  adminUid: string
): Promise<string> {
  const { safeId, payload } = buildCatalogMoviePayload(video, adminUid);
  if (!payload.embedUrl) {
    throw new Error('Cannot upload to Firebase without a valid stream URL.');
  }
  const path = `catalogMovies/${safeId}`;
  const ref = doc(db, 'catalogMovies', safeId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const { id: _id, ownerId: _ownerId, ...mutableFields } = payload;
      await updateDoc(ref, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function bulkUploadMoviesToFirebase(
  items: VideoItem[],
  adminUid: string,
  onProgress?: (info: { uploaded: number; skipped: number; total: number }) => void
): Promise<{ uploaded: number; skipped: number }> {
  const validItems = items.filter((it) => Boolean(it.servers?.[0]?.embedUrl));
  if (validItems.length === 0) return { uploaded: 0, skipped: 0 };

  const existingIds = new Set<string>();
  try {
    const snap = await getDocs(query(collection(db, 'catalogMovies'), where('published', '==', true), limit(500)));
    for (const d of snap.docs) existingIds.add(d.id);
  } catch {
    // Proceed cleanly; individual doc writes still enforce rules
  }

  let uploaded = 0;
  let skipped = 0;
  const toCreate: Array<{ safeId: string; payload: Record<string, unknown> }> = [];

  validItems.forEach((it, idx) => {
    const top10 = idx < 10 ? idx + 1 : 0;
    const built = buildCatalogMoviePayload(it, adminUid, top10);
    if (existingIds.has(built.safeId)) {
      skipped += 1;
    } else {
      existingIds.add(built.safeId);
      toCreate.push(built);
    }
  });

  const CHUNK_SIZE = 100;
  for (let i = 0; i < toCreate.length; i += CHUNK_SIZE) {
    const chunk = toCreate.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const entry of chunk) {
      const ref = doc(db, 'catalogMovies', entry.safeId);
      batch.set(ref, {
        ...entry.payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      uploaded += chunk.length;
      onProgress?.({ uploaded, skipped, total: validItems.length });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'catalogMovies');
    }
  }

  onProgress?.({ uploaded, skipped, total: validItems.length });
  return { uploaded, skipped };
}

export async function syncWatchlistToFirebase(
  user: User,
  video: VideoItem,
  saved: boolean
): Promise<void> {
  if (!user.emailVerified) return;
  await ensureUserProfile(user);
  const itemId = sanitizeFirestoreId(video.id);
  const path = `users/${user.uid}/watchlist/${itemId}`;
  const ref = doc(db, 'users', user.uid, 'watchlist', itemId);
  try {
    if (!saved) {
      await deleteDoc(ref);
      return;
    }
    const primary = video.servers[0];
    const embedUrl = (primary?.embedUrl || primary?.sourceUrl || '').trim().slice(0, 1200);
    if (!embedUrl) return;
    const snap = await getDoc(ref);
    const common = {
      title: (video.title || 'Saved Video').trim().slice(0, 220),
      year: (video.year || '2026').trim().slice(0, 16),
      category: (video.category || 'Hindi Dub').trim().slice(0, 48),
      ...(video.posterUrl ? { posterUrl: video.posterUrl.slice(0, 1000) } : {}),
      embedUrl,
      sourceUrl: (primary?.sourceUrl || embedUrl).slice(0, 1200),
      sourceHost: (primary?.sourceHost || 'openframe').slice(0, 128),
      streamKind: primary?.kind === 'video' ? 'video' : 'iframe',
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, common);
    } else {
      await setDoc(ref, {
        videoId: itemId,
        ...common,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudWatchlistIds(user: User): Promise<string[]> {
  const path = `users/${user.uid}/watchlist`;
  try {
    const snap = await getDocs(query(collection(db, 'users', user.uid, 'watchlist'), limit(100)));
    return snap.docs.map((d) => String(d.data().videoId || d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
