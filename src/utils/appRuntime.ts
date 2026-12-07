export const DEFAULT_CLOUD_API_ORIGIN =
  'https://ais-pre-hwc6s7nu7qdkx3y4rmbxcn-110169053172.asia-east1.run.app';

const BACKEND_ORIGIN_STORAGE_KEY = 'openframe_backend_url_v1';
const DATA_SAVER_STORAGE_KEY = 'openframe_data_saver_v1';
const API_CACHE_PREFIX = 'openframe_api_cache_v1:';

export type DataSaverMode = 'auto' | 'on' | 'off';

export function isNativeCapacitorApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return window.location.protocol === 'capacitor:';
}

export function getBackendOrigin(): string {
  try {
    const saved = localStorage.getItem(BACKEND_ORIGIN_STORAGE_KEY)?.trim();
    if (saved && /^https?:\/\//i.test(saved)) {
      return saved.replace(/\/+$/, '');
    }
  } catch {
    // Ignore storage read errors
  }
  const envOrigin = (import.meta as unknown as { env?: { VITE_API_BASE_URL?: string } })?.env
    ?.VITE_API_BASE_URL;
  if (envOrigin && /^https?:\/\//i.test(envOrigin)) {
    return envOrigin.replace(/\/+$/, '');
  }
  return DEFAULT_CLOUD_API_ORIGIN;
}

export function apiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (isNativeCapacitorApp()) {
    return `${getBackendOrigin()}${cleanPath}`;
  }
  return cleanPath;
}

export function resolveMediaUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith('/api/') && isNativeCapacitorApp()) {
    return `${getBackendOrigin()}${url}`;
  }
  return url;
}

export function wsUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (isNativeCapacitorApp()) {
    const origin = getBackendOrigin();
    return `${origin.replace(/^http/i, 'ws')}${cleanPath}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${cleanPath}`;
}

export function getSavedDataSaverMode(): DataSaverMode {
  try {
    const v = localStorage.getItem(DATA_SAVER_STORAGE_KEY);
    if (v === 'on' || v === 'off' || v === 'auto') return v;
  } catch {
    // Ignore storage failure
  }
  return 'auto';
}

export function setSavedDataSaverMode(mode: DataSaverMode): void {
  try {
    localStorage.setItem(DATA_SAVER_STORAGE_KEY, mode);
  } catch {
    // Ignore storage failure
  }
}

export function detectSlowNetwork(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (
    navigator as unknown as {
      connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
    }
  ).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g' || conn.effectiveType === '3g') {
    return true;
  }
  if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.5) {
    return true;
  }
  return false;
}

export function isEffectiveDataSaver(mode: DataSaverMode): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return detectSlowNetwork();
}

export function optimizePosterUrl(url: string | undefined, dataSaver: boolean): string | undefined {
  if (!url || !dataSaver) return url;
  // Use YouTube lightweight mqdefault (320x180, ~65% less data than hqdefault/maxresdefault)
  if (url.includes('i.ytimg.com/vi/')) {
    return url.replace(/\/(maxresdefault|sddefault|hqdefault)\.jpg/i, '/mqdefault.jpg');
  }
  return url;
}

export function optimizeEmbedUrl(url: string, dataSaver: boolean): string {
  if (!url || !dataSaver) return url;
  try {
    const parsed = new URL(url, window.location.origin);
    if (
      parsed.hostname.includes('youtube-nocookie.com') ||
      parsed.hostname.includes('youtube.com')
    ) {
      if (!parsed.searchParams.has('vq')) {
        parsed.searchParams.set('vq', 'small');
      }
      return parsed.toString();
    }
    if (parsed.hostname.includes('dailymotion.com')) {
      if (!parsed.searchParams.has('quality')) {
        parsed.searchParams.set('quality', '360');
      }
      return parsed.toString();
    }
  } catch {
    return url;
  }
  return url;
}

export function readApiCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`${API_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: T };
    if (!parsed || typeof parsed.savedAt !== 'number' || !parsed.data) return null;
    // Retain up to 48 hours for offline / slow-net instant startup
    if (Date.now() - parsed.savedAt > 48 * 60 * 60 * 1000) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeApiCache<T>(key: string, data: T): void {
  try {
    localStorage.setItem(
      `${API_CACHE_PREFIX}${key}`,
      JSON.stringify({ savedAt: Date.now(), data })
    );
  } catch {
    // Ignore quota limits
  }
}
