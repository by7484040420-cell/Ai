import type { DownloadOption, EmbedServer, VideoItem } from '../types/video.ts';
import { apiUrl, isNativeCapacitorApp } from './appRuntime.ts';
import { sanitizeDisplayTitle } from './brandSanitizer.ts';

export interface ResolvedDownloadTarget {
  downloadable: boolean;
  directUrl?: string;
  proxyDownloadUrl?: string;
  filename?: string;
  quality?: string;
  label?: string;
  reason?: string;
}

export interface DownloadProgressInfo {
  status: 'resolving' | 'downloading' | 'started' | 'completed' | 'error';
  percent: number;
  loadedBytes?: number;
  totalBytes?: number;
  label: string;
}

export interface OfflineSavedFile {
  id: string;
  videoId: string;
  title: string;
  category: string;
  posterUrl?: string;
  duration: string;
  year: string;
  filename: string;
  cacheKey: string;
  bytes: number;
  savedAt: number;
  video: VideoItem;
}

const OFFLINE_CACHE_NAME = 'openframe-offline-media-v1';
const OFFLINE_META_KEY = 'openframe_offline_vault_v1';

export function isSafeDownloadSource(rawUrl: string): boolean {
  const clean = rawUrl.trim();
  if (!clean) return false;
  if (clean.startsWith('/api/')) return true;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeDownloadSlug(title: string): string {
  const clean = sanitizeDisplayTitle(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  return clean || 'openframe-video';
}

export function buildMobileAttachmentUrl(directUrl: string, title: string): string {
  return apiUrl(
    `/api/media/download?url=${encodeURIComponent(directUrl)}&title=${encodeURIComponent(
      sanitizeDisplayTitle(title) || 'openframe-video'
    )}`
  );
}

function isDirectDownloadFileUrl(url: string): boolean {
  if (!url) return false;
  if (url === '/api/dub/demo-video.mp4') return true;
  if (/^\/api\/party\/media\/[a-f0-9-]+\.(mp4|webm)$/i.test(url)) return true;
  if (url.startsWith('/api/stream/proxy?')) {
    try {
      const parsed = new URL(url, 'http://local');
      const inner = parsed.searchParams.get('url') ?? '';
      return /\.(mp4|webm|m4v|mov)(\?.*)?$/i.test(inner);
    } catch {
      return false;
    }
  }
  return /\.(mp4|webm|m4v|mov)(\?.*)?$/i.test(url);
}

export async function resolveVideoDownload(params: {
  url?: string;
  title: string;
  category?: string;
  knownServers?: EmbedServer[];
  knownDownloads?: DownloadOption[];
}): Promise<ResolvedDownloadTarget> {
  const cleanTitle = sanitizeDisplayTitle(params.title || 'openframe-video');
  const slug = sanitizeDownloadSlug(cleanTitle);

  // 1. Check direct video servers on the item (prefer MP4/WebM over HLS)
  const serverDirect = (params.knownServers ?? []).find(
    (s) => s.kind === 'video' && isSafeDownloadSource(s.embedUrl) && isDirectDownloadFileUrl(s.embedUrl)
  );
  if (serverDirect) {
    const ext = serverDirect.embedUrl.toLowerCase().includes('.webm') ? 'webm' : 'mp4';
    return {
      downloadable: true,
      directUrl: serverDirect.embedUrl,
      proxyDownloadUrl: buildMobileAttachmentUrl(serverDirect.embedUrl, cleanTitle),
      filename: `${slug}.${ext}`,
      quality: serverDirect.quality || 'HD',
      label: 'Direct Mobile Download (MP4)',
    };
  }

  // 2. Check attached open-license downloads
  const dlDirect = (params.knownDownloads ?? []).find(
    (d) => isSafeDownloadSource(d.url) && isDirectDownloadFileUrl(d.url)
  );
  if (dlDirect) {
    const ext = dlDirect.url.toLowerCase().includes('.webm') ? 'webm' : 'mp4';
    return {
      downloadable: true,
      directUrl: dlDirect.url,
      proxyDownloadUrl: buildMobileAttachmentUrl(dlDirect.url, cleanTitle),
      filename: `${slug}.${ext}`,
      quality: dlDirect.quality || 'HD',
      label: dlDirect.label || 'Direct MP4 Download',
    };
  }

  // 3. Check primary url directly if local or direct MP4
  const primaryUrl = params.url?.trim() ?? '';
  if (primaryUrl && isSafeDownloadSource(primaryUrl) && isDirectDownloadFileUrl(primaryUrl)) {
    const ext = primaryUrl.toLowerCase().includes('.webm') ? 'webm' : 'mp4';
    return {
      downloadable: true,
      directUrl: primaryUrl,
      proxyDownloadUrl: buildMobileAttachmentUrl(primaryUrl, cleanTitle),
      filename: `${slug}.${ext}`,
      quality: 'HD',
      label: 'Direct Mobile Save (MP4)',
    };
  }

  // 4. Ask backend resolver (PeerTube / Archive.org / open MP4 discovery)
  try {
    const qs = new URLSearchParams();
    if (primaryUrl) qs.set('url', primaryUrl);
    qs.set('title', cleanTitle);
    if (params.category) qs.set('category', params.category);
    const res = await fetch(apiUrl(`/api/media/download-resolve?${qs.toString()}`), {
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      return {
        downloadable: false,
        reason: 'Could not reach download resolver right now.',
      };
    }
    const data = (await res.json()) as ResolvedDownloadTarget;
    if (data.downloadable && data.directUrl && isSafeDownloadSource(data.directUrl)) {
      return {
        ...data,
        proxyDownloadUrl: buildMobileAttachmentUrl(data.directUrl, cleanTitle),
      };
    }
    return {
      downloadable: false,
      reason:
        data.reason ||
        'Direct MP4 file unavailable for external iframe stream. Try an OpenTube, Archive, or uploaded Reel video.',
    };
  } catch {
    return {
      downloadable: false,
      reason: 'Network timeout checking direct MP4 download link.',
    };
  }
}

function triggerAnchorDownload(href: string, filename: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.remove();
  }, 400);
}

async function fetchStreamAsBlob(
  attachmentUrl: string,
  onProgress?: (info: DownloadProgressInfo) => void
): Promise<{ blob: Blob; mime: string }> {
  const res = await fetch(attachmentUrl);
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }

  const mime = res.headers.get('content-type') || 'video/mp4';
  const totalHeader = res.headers.get('content-length');
  const totalBytes = totalHeader ? Number(totalHeader) : 0;

  if (!res.body) {
    const blob = await res.blob();
    return { blob, mime };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loadedBytes += value.byteLength;
      const pct = totalBytes > 0 ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100)) : 50;
      const mb = (loadedBytes / (1024 * 1024)).toFixed(1);
      onProgress?.({
        status: 'downloading',
        percent: pct,
        loadedBytes,
        totalBytes: totalBytes || undefined,
        label: totalBytes > 0 ? `Saving ${pct}% (${mb} MB)...` : `Saving ${mb} MB...`,
      });
    }
  }

  const normalizedChunks = chunks.map((c) => new Uint8Array(c));
  return {
    blob: new Blob(normalizedChunks, { type: mime }),
    mime,
  };
}

export async function downloadToPhoneFiles(params: {
  directUrl: string;
  title: string;
  filename?: string;
  onProgress?: (info: DownloadProgressInfo) => void;
}): Promise<{ ok: boolean; filename: string; message: string }> {
  const { directUrl, title, onProgress } = params;
  if (!isSafeDownloadSource(directUrl)) {
    return { ok: false, filename: '', message: 'Invalid media source URL.' };
  }

  const slug = sanitizeDownloadSlug(title);
  const ext = directUrl.toLowerCase().includes('.webm') ? 'webm' : 'mp4';
  const filename = params.filename || `${slug}.${ext}`;
  const attachmentUrl = buildMobileAttachmentUrl(directUrl, title);

  // Inside Android APK WebView, MainActivity's DownloadListener delegates directly to Android DownloadManager -> Downloads/OpenFrame/
  if (isNativeCapacitorApp()) {
    onProgress?.({
      status: 'started',
      percent: 100,
      label: 'Started in Phone Downloads/OpenFrame',
    });
    triggerAnchorDownload(attachmentUrl, filename);
    return {
      ok: true,
      filename,
      message: `Saving "${filename}" to Phone Downloads/OpenFrame/`,
    };
  }

  // Web & Mobile Browser / PWA: streamed Blob download with live % indicator
  try {
    onProgress?.({
      status: 'downloading',
      percent: 5,
      label: 'Starting file download...',
    });
    const { blob } = await fetchStreamAsBlob(attachmentUrl, onProgress);
    const objectUrl = URL.createObjectURL(blob);
    triggerAnchorDownload(objectUrl, filename);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
    onProgress?.({
      status: 'completed',
      percent: 100,
      label: `Saved ${filename}`,
    });
    return {
      ok: true,
      filename,
      message: `Saved "${filename}" to your device Downloads folder.`,
    };
  } catch {
    // Fallback direct attachment trigger if stream read is blocked
    triggerAnchorDownload(attachmentUrl, filename);
    onProgress?.({
      status: 'started',
      percent: 100,
      label: 'Download triggered in browser',
    });
    return {
      ok: true,
      filename,
      message: `Downloading "${filename}" via browser manager.`,
    };
  }
}

export function listOfflineCopies(): OfflineSavedFile[] {
  try {
    const raw = localStorage.getItem(OFFLINE_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OfflineSavedFile[];
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export function isSavedOffline(videoId: string): boolean {
  return listOfflineCopies().some((entry) => entry.videoId === videoId);
}

export async function saveOfflineCopy(
  video: VideoItem,
  directUrl: string,
  onProgress?: (info: DownloadProgressInfo) => void
): Promise<{ ok: boolean; entry?: OfflineSavedFile; message: string }> {
  if (typeof caches === 'undefined') {
    return { ok: false, message: 'Offline Cache Storage is unavailable in this browser.' };
  }
  if (!isSafeDownloadSource(directUrl)) {
    return { ok: false, message: 'Invalid direct video stream for offline save.' };
  }

  const cleanTitle = sanitizeDisplayTitle(video.title);
  const slug = sanitizeDownloadSlug(cleanTitle);
  const ext = directUrl.toLowerCase().includes('.webm') ? 'webm' : 'mp4';
  const filename = `${slug}.${ext}`;
  const attachmentUrl = buildMobileAttachmentUrl(directUrl, cleanTitle);

  try {
    onProgress?.({
      status: 'downloading',
      percent: 8,
      label: 'Caching video for offline playback...',
    });
    const { blob, mime } = await fetchStreamAsBlob(attachmentUrl, onProgress);
    const cacheKey = `/__offline_media__/${encodeURIComponent(video.id)}.${ext}`;
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    await cache.put(
      cacheKey,
      new Response(blob, {
        status: 200,
        headers: {
          'Content-Type': mime || (ext === 'webm' ? 'video/webm' : 'video/mp4'),
          'Content-Length': String(blob.size),
        },
      })
    );

    const entry: OfflineSavedFile = {
      id: `off-${video.id}`,
      videoId: video.id,
      title: cleanTitle,
      category: video.category,
      posterUrl: video.posterUrl,
      duration: video.duration,
      year: video.year,
      filename,
      cacheKey,
      bytes: blob.size,
      savedAt: Date.now(),
      video: {
        ...video,
        servers: [
          {
            id: `srv-offline-${video.id}`,
            label: 'Offline Cached MP4',
            embedUrl: directUrl,
            sourceUrl: directUrl,
            sourceHost: 'offline-vault',
            kind: 'video',
            quality: 'HD',
          },
          ...video.servers.filter((s) => s.embedUrl !== directUrl),
        ],
      },
    };

    const existing = listOfflineCopies().filter((e) => e.videoId !== video.id);
    localStorage.setItem(OFFLINE_META_KEY, JSON.stringify([entry, ...existing].slice(0, 30)));

    onProgress?.({
      status: 'completed',
      percent: 100,
      label: 'Saved offline inside OpenFrame',
    });
    return { ok: true, entry, message: `"${cleanTitle}" saved for offline viewing.` };
  } catch {
    onProgress?.({
      status: 'error',
      percent: 0,
      label: 'Offline save failed',
    });
    return { ok: false, message: 'Unable to cache this stream offline.' };
  }
}

export async function getOfflinePlaybackBlobUrl(videoId: string): Promise<string | null> {
  if (typeof caches === 'undefined') return null;
  const entry = listOfflineCopies().find((e) => e.videoId === videoId);
  if (!entry) return null;
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const match = await cache.match(entry.cacheKey);
    if (!match) return null;
    const blob = await match.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function removeOfflineCopy(videoId: string): Promise<OfflineSavedFile[]> {
  const current = listOfflineCopies();
  const target = current.find((e) => e.videoId === videoId);
  const next = current.filter((e) => e.videoId !== videoId);
  try {
    localStorage.setItem(OFFLINE_META_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  if (target && typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(OFFLINE_CACHE_NAME);
      await cache.delete(target.cacheKey);
    } catch {
      // Ignore
    }
  }
  return next;
}

export function formatBytesCompact(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
