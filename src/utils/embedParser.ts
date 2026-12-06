export interface ParsedEmbedResult {
  ok: true;
  embedUrl: string;
  sourceUrl: string;
  sourceHost: string;
  providerLabel: string;
  kind: 'iframe' | 'video';
}

export interface ParsedEmbedError {
  ok: false;
  error: string;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const VIMEO_ID_RE = /^\d{5,12}$/;

function extractIframeSrc(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed.toLowerCase().includes('<iframe')) {
    return trimmed;
  }
  const match = trimmed.match(/src\s*=\s*["']([^"']+)["']/i);
  return match?.[1]?.trim() ?? '';
}

export function isValidHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseEmbedInput(rawInput: string): ParsedEmbedResult | ParsedEmbedError {
  const candidate = extractIframeSrc(rawInput);
  if (!candidate) {
    return {
      ok: false,
      error: 'Enter a valid HTTPS video link or paste an <iframe> code snippet with a valid src.',
    };
  }

  // Allow relative same-origin API video paths like /api/dub/demo-video.mp4
  if (candidate.startsWith('/api/')) {
    return {
      ok: true,
      embedUrl: candidate,
      sourceUrl: candidate,
      sourceHost: 'local-stream',
      providerLabel: 'Direct MP4 Stream',
      kind: 'video',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      error: 'Invalid URL format. Example: https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Only secure HTTPS embed URLs are permitted.',
    };
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

  // Direct MP4 / WebM video stream
  if (/\.(mp4|webm)(\?.*)?$/i.test(parsed.pathname)) {
    return {
      ok: true,
      embedUrl: parsed.toString(),
      sourceUrl: parsed.toString(),
      sourceHost: host,
      providerLabel: 'Direct Video Stream',
      kind: 'video',
    };
  }

  // YouTube & YouTube No-Cookie normalization
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'youtu.be'
  ) {
    let videoId = '';

    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2] ?? '';
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.split('/')[2] ?? '';
    } else if (parsed.pathname.startsWith('/live/')) {
      videoId = parsed.pathname.split('/')[2] ?? '';
    } else {
      videoId = parsed.searchParams.get('v') ?? '';
    }

    if (!YOUTUBE_ID_RE.test(videoId)) {
      return {
        ok: false,
        error: 'Could not find a valid 11-character YouTube video ID in that link.',
      };
    }

    return {
      ok: true,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1&iv_load_policy=3&playsinline=1`,
      sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
      sourceHost: 'youtube-nocookie.com',
      providerLabel: 'Stream Player',
      kind: 'iframe',
    };
  }

  // Vimeo normalization
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const segments = parsed.pathname.split('/').filter(Boolean);
    const lastSeg = segments[segments.length - 1] ?? '';
    if (!VIMEO_ID_RE.test(lastSeg)) {
      return {
        ok: false,
        error: 'Could not find a valid numeric Vimeo video ID.',
      };
    }

    return {
      ok: true,
      embedUrl: `https://player.vimeo.com/video/${lastSeg}?dnt=1&title=0&byline=0&portrait=0`,
      sourceUrl: `https://vimeo.com/${lastSeg}`,
      sourceHost: 'player.vimeo.com',
      providerLabel: 'Stream Player',
      kind: 'iframe',
    };
  }

  // Internet Archive item details -> convert to embed
  if (host === 'archive.org' && parsed.pathname.startsWith('/details/')) {
    const itemId = parsed.pathname.split('/')[2] ?? '';
    if (itemId) {
      return {
        ok: true,
        embedUrl: `https://archive.org/embed/${encodeURIComponent(itemId)}`,
        sourceUrl: `https://archive.org/details/${encodeURIComponent(itemId)}`,
        sourceHost: 'archive.org',
        providerLabel: 'Internet Archive Embed',
        kind: 'iframe',
      };
    }
  }

  return {
    ok: true,
    embedUrl: parsed.toString(),
    sourceUrl: parsed.toString(),
    sourceHost: host,
    providerLabel: 'External Embed',
    kind: 'iframe',
  };
}
