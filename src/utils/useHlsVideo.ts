import { useEffect, useRef, type RefObject } from 'react';
import Hls from 'hls.js';
import { isNativeCapacitorApp } from './appRuntime.ts';

export interface HlsQualityLevel {
  index: number;
  height: number;
  bitrate: number;
  label: string;
}

export function isHlsStreamUrl(url: string): boolean {
  const clean = url.trim();
  if (/\.m3u8(\?.*)?$/i.test(clean)) return true;
  if (/\/api\/stream\/dm-hls\//i.test(clean)) return true;
  if (/\/api\/stream\/proxy\?.*m3u8/i.test(clean)) return true;
  return false;
}

interface NetworkInformationLike {
  effectiveType?: string;
  downlink?: number;
  saveData?: boolean;
}

export function isSlowNetworkConnection(dataSaver = false): boolean {
  if (dataSaver) return true;
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.effectiveType && /^(slow-2g|2g|3g)$/i.test(conn.effectiveType)) return true;
  if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.8) return true;
  return false;
}

export function getInitialAbrEstimateBps(dataSaver = false): number {
  if (typeof navigator === 'undefined') return 550_000;
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (dataSaver || conn?.saveData) return 260_000;
  if (conn?.effectiveType && /^(slow-2g|2g)$/i.test(conn.effectiveType)) return 220_000;
  if (conn?.effectiveType === '3g') return 360_000;
  if (typeof conn?.downlink === 'number' && conn.downlink > 0) {
    // Convert Mbps -> bps conservatively so playback starts fast and scales up smoothly
    return Math.max(250_000, Math.min(2_500_000, Math.round(conn.downlink * 420_000)));
  }
  return 550_000;
}

function formatHlsLevelLabel(height: number, bitrate: number, index: number): string {
  if (height >= 2160) return '4K · 2160p';
  if (height >= 1440) return '1440p QHD';
  if (height >= 1080) return '1080p Full HD';
  if (height >= 720) return '720p HD';
  if (height >= 480) return '480p SD';
  if (height >= 360) return '360p Saver';
  if (height > 0) return `${height}p`;
  if (bitrate > 0) return `${Math.round(bitrate / 1000)} kbps`;
  return `Level ${index + 1}`;
}

export function useHlsVideo(
  videoRef: RefObject<HTMLVideoElement | null>,
  streamUrl: string,
  enabled: boolean,
  onFatalHlsError?: () => void,
  options?: {
    dataSaver?: boolean;
    selectedLevel?: number;
    onLevelsLoaded?: (levels: HlsQualityLevel[]) => void;
    onActiveLevelChanged?: (levelIndex: number) => void;
  }
) {
  const hlsRef = useRef<Hls | null>(null);
  const onFatalRef = useRef(onFatalHlsError);
  const onLevelsRef = useRef(options?.onLevelsLoaded);
  const onActiveLevelRef = useRef(options?.onActiveLevelChanged);
  const dataSaver = Boolean(options?.dataSaver);
  const selectedLevel = options?.selectedLevel ?? -1;

  useEffect(() => {
    onFatalRef.current = onFatalHlsError;
  }, [onFatalHlsError]);

  useEffect(() => {
    onLevelsRef.current = options?.onLevelsLoaded;
  }, [options?.onLevelsLoaded]);

  useEffect(() => {
    onActiveLevelRef.current = options?.onActiveLevelChanged;
  }, [options?.onActiveLevelChanged]);

  useEffect(() => {
    const el = videoRef.current;
    if (!enabled || !el || !streamUrl || !isHlsStreamUrl(streamUrl)) {
      hlsRef.current = null;
      onLevelsRef.current?.([]);
      return;
    }

    // Prefer Hls.js whenever MSE is supported (Desktop browsers + Android Chrome / Capacitor WebView)
    if (Hls.isSupported()) {
      let networkRetries = 0;
      let mediaRetries = 0;
      const slowNet = isSlowNetworkConnection(dataSaver);
      const hls = new Hls({
        enableWorker: !isNativeCapacitorApp(),
        capLevelToPlayerSize: true,
        // Start from the lowest/fastest bitrate on slow nets or auto-pick based on conservative estimate
        startLevel: slowNet ? 0 : -1,
        abrEwmaDefaultEstimate: getInitialAbrEstimateBps(dataSaver),
        abrBandWidthFactor: 0.82,
        abrBandWidthUpFactor: 0.65,
        abrMaxWithRealBitrate: true,
        maxBufferLength: slowNet ? 16 : 24,
        maxMaxBufferLength: slowNet ? 36 : 60,
        maxBufferHole: 0.8,
        lowLatencyMode: false,
        manifestLoadingTimeOut: 9000,
        levelLoadingTimeOut: 9000,
        fragLoadingTimeOut: 14000,
        fragLoadingMaxRetry: 5,
        fragLoadingRetryDelay: 350,
      });
      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        const parsedLevels: HlsQualityLevel[] = (data.levels ?? [])
          .map((lvl, idx) => ({
            index: idx,
            height: Number(lvl.height) || 0,
            bitrate: Number(lvl.bitrate) || 0,
            label: formatHlsLevelLabel(Number(lvl.height) || 0, Number(lvl.bitrate) || 0, idx),
          }))
          .sort((a, b) => (b.height - a.height) || (b.bitrate - a.bitrate));
        onLevelsRef.current?.(parsedLevels);
        if (selectedLevel >= 0) {
          hls.currentLevel = selectedLevel;
        }
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        onActiveLevelRef.current?.(data.level);
      });

      hls.loadSource(streamUrl);
      hls.attachMedia(el);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 3) {
            networkRetries += 1;
            hls.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
            mediaRetries += 1;
            hls.recoverMediaError();
          } else {
            hls.destroy();
            hlsRef.current = null;
            onFatalRef.current?.();
          }
        }
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    // Native HLS fallback (iOS Safari)
    onLevelsRef.current?.([]);
    if (el.canPlayType('application/vnd.apple.mpegurl')) {
      el.src = streamUrl;
      el.load();
      return;
    }

    el.src = streamUrl;
  }, [videoRef, streamUrl, enabled, dataSaver]);

  // Live manual/auto quality switch without restarting playback
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls) return;
    if (selectedLevel < 0) {
      hls.currentLevel = -1;
      hls.nextLevel = -1;
    } else {
      hls.currentLevel = selectedLevel;
      hls.nextLevel = selectedLevel;
    }
  }, [selectedLevel]);
}
