import { useEffect, type RefObject } from 'react';
import Hls from 'hls.js';

export function isHlsStreamUrl(url: string): boolean {
  return /\.m3u8(\?.*)?$/i.test(url.trim());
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

    // Native HLS (Android WebView, Safari, iOS)
    if (el.canPlayType('application/vnd.apple.mpegurl')) {
      el.src = streamUrl;
      return;
    }

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        capLevelToPlayerSize: true,
      });
      hls.loadSource(streamUrl);
      hls.attachMedia(el);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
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

    el.src = streamUrl;
  }, [videoRef, streamUrl, enabled, onFatalHlsError]);
}
