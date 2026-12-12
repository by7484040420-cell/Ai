import { useEffect, type RefObject } from 'react';
import Hls from 'hls.js';
import { isNativeCapacitorApp } from './appRuntime.ts';

export function isHlsStreamUrl(url: string): boolean {
  const clean = url.trim();
  if (/\.m3u8(\?.*)?$/i.test(clean)) return true;
  if (/\/api\/stream\/dm-hls\//i.test(clean)) return true;
  if (/\/api\/stream\/proxy\?.*m3u8/i.test(clean)) return true;
  return false;
}

export function useHlsVideo(
  videoRef: RefObject<HTMLVideoElement | null>,
  streamUrl: string,
  enabled: boolean,
  onFatalHlsError?: () => void
) {
  useEffect(() => {
    const el = videoRef.current;
    if (!enabled || !el || !streamUrl) return;

    if (!isHlsStreamUrl(streamUrl)) {
      return;
    }

    // Prefer Hls.js whenever MSE is supported (Desktop browsers + Android Chrome / Capacitor WebView)
    if (Hls.isSupported()) {
      let networkRetries = 0;
      let mediaRetries = 0;
      const hls = new Hls({
        enableWorker: !isNativeCapacitorApp(),
        capLevelToPlayerSize: true,
        startLevel: -1,
        abrEwmaDefaultEstimate: 2_500_000,
        maxBufferLength: 20,
        maxMaxBufferLength: 45,
        maxBufferHole: 0.5,
        lowLatencyMode: false,
        manifestLoadingTimeOut: 8000,
        levelLoadingTimeOut: 8000,
        fragLoadingTimeOut: 12000,
        fragLoadingMaxRetry: 4,
        fragLoadingRetryDelay: 350,
      });
      hls.loadSource(streamUrl);
      hls.attachMedia(el);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
            networkRetries += 1;
            hls.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
            mediaRetries += 1;
            hls.recoverMediaError();
          } else {
            hls.destroy();
            onFatalHlsError?.();
          }
        }
      });

      return () => {
        hls.destroy();
      };
    }

    // Native HLS fallback (iOS Safari)
    if (el.canPlayType('application/vnd.apple.mpegurl')) {
      el.src = streamUrl;
      el.load();
      return;
    }

    el.src = streamUrl;
  }, [videoRef, streamUrl, enabled, onFatalHlsError]);
}
