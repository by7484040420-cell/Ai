import express, { type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { GoogleGenAI, LiveServerMessage, Modality, Type } from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';

const PORT = Number(process.env.PORT) || 3000;
const DEMO_VIDEO_SOURCE_URL = 'https://media.w3.org/2010/05/sintel/trailer.mp4';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
const LANGUAGE_LABELS: Record<string, string> = {
  hi: 'natural spoken conversational Hindi (Devanagari script)',
  ta: 'natural spoken conversational Tamil',
  te: 'natural spoken conversational Telugu',
  bn: 'natural spoken conversational Bengali',
  mr: 'natural spoken conversational Marathi (Devanagari script)',
  es: 'natural spoken conversational Spanish',
  fr: 'natural spoken conversational French',
};

let cachedDemoVideoBuffer: Buffer | null = null;
let demoVideoFetchPromise: Promise<Buffer> | null = null;

async function getDemoVideoBuffer(): Promise<Buffer> {
  if (cachedDemoVideoBuffer) return cachedDemoVideoBuffer;
  if (!demoVideoFetchPromise) {
    demoVideoFetchPromise = (async () => {
      const res = await fetch(DEMO_VIDEO_SOURCE_URL);
      if (!res.ok) {
        throw new Error(`Failed to fetch demo English video (${res.status}).`);
      }
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      cachedDemoVideoBuffer = buf;
      return buf;
    })().finally(() => {
      demoVideoFetchPromise = null;
    });
  }
  return demoVideoFetchPromise;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return 'Unexpected server error while calling API.';
}

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function mapGenreToCategory(genres: string[]): 'Sci-Fi' | 'Animation' | 'Documentary' | 'Series' | 'Classic' | 'Custom' {
  const joined = genres.join(' ').toLowerCase();
  if (joined.includes('animation') || joined.includes('anime')) return 'Animation';
  if (joined.includes('documentary')) return 'Documentary';
  if (joined.includes('sci-fi') || joined.includes('science fiction') || joined.includes('fantasy')) {
    return 'Sci-Fi';
  }
  if (joined.includes('classic') || joined.includes('horror') || joined.includes('drama')) {
    return 'Classic';
  }
  return 'Custom';
}

function normalizeLookupQuery(raw: string): string {
  const imdbMatch = raw.match(/\b(tt\d{5,})\b/i);
  if (imdbMatch && (raw.includes('http://') || raw.includes('https://') || raw.includes('imdb.com') || raw.includes('omdbapi.com'))) {
    return imdbMatch[1].toLowerCase();
  }
  return raw;
}

function toHttpsUrl(url?: string): string | undefined {
  if (!url || url === 'N/A') return undefined;
  const trimmed = url.trim();
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('http://')) return `https://${trimmed.slice(7)}`;
  return undefined;
}

async function lookupOmdb(query: string, apiKey: string) {
  const isImdbId = /^tt\d{5,}$/i.test(query);
  const url = isImdbId
    ? `https://www.omdbapi.com/?apikey=${encodeURIComponent(apiKey)}&i=${encodeURIComponent(query)}&plot=short`
    : `https://www.omdbapi.com/?apikey=${encodeURIComponent(apiKey)}&t=${encodeURIComponent(query)}&plot=short`;

  const res = await fetch(url);
  if (!res.ok) return [];
  const data = (await res.json()) as {
    Response?: string;
    Title?: string;
    Year?: string;
    imdbID?: string;
    imdbRating?: string;
    Runtime?: string;
    Director?: string;
    Actors?: string;
    Genre?: string;
    Plot?: string;
    Poster?: string;
    Type?: string;
  };
  if (data.Response !== 'True' || !data.Title) return [];

  const genres = (data.Genre ?? '').split(',').map((g) => g.trim());
  const category =
    data.Type === 'series' ? 'Series' : mapGenreToCategory(genres);

  return [
    {
      source: 'OMDb (IMDb)' as const,
      title: data.Title,
      year: (data.Year ?? '2024').slice(0, 4),
      imdbId: data.imdbID,
      rating: data.imdbRating && data.imdbRating !== 'N/A' ? data.imdbRating : undefined,
      duration: data.Runtime && data.Runtime !== 'N/A' ? data.Runtime : 'Feature',
      director: data.Director && data.Director !== 'N/A' ? data.Director : undefined,
      cast: data.Actors && data.Actors !== 'N/A' ? data.Actors : undefined,
      category,
      description: data.Plot && data.Plot !== 'N/A' ? data.Plot : '',
      posterUrl: toHttpsUrl(data.Poster),
      suggestedServers: [],
      suggestedDownloads: [],
    },
  ];
}

async function lookupTmdb(query: string, apiKey: string) {
  const res = await fetch(
    `https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(query)}`
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      id: number;
      media_type?: string;
      title?: string;
      name?: string;
      release_date?: string;
      first_air_date?: string;
      vote_average?: number;
      overview?: string;
      backdrop_path?: string | null;
      poster_path?: string | null;
    }>;
  };
  const items = (data.results ?? [])
    .filter((r) => r.media_type === 'movie' || r.media_type === 'tv')
    .slice(0, 4);

  return items.map((r) => ({
    source: 'TMDb' as const,
    title: r.title || r.name || 'Untitled',
    year: (r.release_date || r.first_air_date || '2024').slice(0, 4),
    rating: typeof r.vote_average === 'number' && r.vote_average > 0 ? r.vote_average.toFixed(1) : undefined,
    duration: r.media_type === 'tv' ? 'Series' : 'Feature',
    category: r.media_type === 'tv' ? ('Series' as const) : ('Custom' as const),
    description: r.overview ?? '',
    posterUrl: r.backdrop_path
      ? `https://image.tmdb.org/t/p/w780${r.backdrop_path}`
      : r.poster_path
      ? `https://image.tmdb.org/t/p/w500${r.poster_path}`
      : undefined,
    suggestedServers: [],
    suggestedDownloads: [],
  }));
}

async function lookupTvMaze(query: string) {
  const isImdbId = /^tt\d{5,}$/i.test(query);
  const endpoint = isImdbId
    ? `https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(query)}`
    : `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`;

  const res = await fetch(endpoint);
  if (!res.ok) return [];

  if (isImdbId) {
    const show = (await res.json()) as {
      name?: string;
      premiered?: string;
      runtime?: number;
      averageRuntime?: number;
      genres?: string[];
      summary?: string;
      rating?: { average?: number };
      externals?: { imdb?: string };
      image?: { medium?: string; original?: string };
    };
    if (!show?.name) return [];
    return [
      {
        source: 'TVmaze (IMDb)' as const,
        title: show.name,
        year: (show.premiered ?? '2024').slice(0, 4),
        imdbId: show.externals?.imdb ?? query,
        rating:
          typeof show.rating?.average === 'number' ? show.rating.average.toFixed(1) : undefined,
        duration: `${show.runtime ?? show.averageRuntime ?? 45}m`,
        category: 'Series' as const,
        description: show.summary ? stripHtmlTags(show.summary) : '',
        posterUrl: toHttpsUrl(show.image?.original || show.image?.medium),
        suggestedServers: [],
        suggestedDownloads: [],
      },
    ];
  }

  const list = (await res.json()) as Array<{
    show?: {
      name?: string;
      premiered?: string;
      runtime?: number;
      averageRuntime?: number;
      genres?: string[];
      summary?: string;
      rating?: { average?: number };
      externals?: { imdb?: string };
      image?: { medium?: string; original?: string };
    };
  }>;

  return list.slice(0, 3).flatMap((entry) => {
    const show = entry.show;
    if (!show?.name) return [];
    return [
      {
        source: 'TVmaze (IMDb)' as const,
        title: show.name,
        year: (show.premiered ?? '2024').slice(0, 4),
        imdbId: show.externals?.imdb,
        rating:
          typeof show.rating?.average === 'number' ? show.rating.average.toFixed(1) : undefined,
        duration: `${show.runtime ?? show.averageRuntime ?? 45}m`,
        category: 'Series' as const,
        description: show.summary ? stripHtmlTags(show.summary) : '',
        posterUrl: toHttpsUrl(show.image?.original || show.image?.medium),
        suggestedServers: [],
        suggestedDownloads: [],
      },
    ];
  });
}

async function fetchArchiveDirectMedia(identifier: string): Promise<{ mp4File?: string; srtFile?: string }> {
  try {
    const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}/files`);
    if (!res.ok) return {};
    const data = (await res.json()) as { result?: Array<{ name?: string; size?: string }> };
    const files = data.result ?? [];

    const mp4Candidates = files.filter((f) => typeof f.name === 'string' && /\.mp4$/i.test(f.name));
    const preferredMp4 =
      mp4Candidates.find((f) => /720p|480p|512kb/i.test(f.name!)) ?? mp4Candidates[0];

    const srtCandidates = files.filter((f) => typeof f.name === 'string' && /\.(srt|vtt)$/i.test(f.name));
    const preferredSrt =
      srtCandidates.find((f) => /\.en\.|\.eng\.|asr/i.test(f.name!)) ?? srtCandidates[0];

    return {
      mp4File: preferredMp4?.name,
      srtFile: preferredSrt?.name,
    };
  } catch {
    return {};
  }
}

async function lookupInternetArchive(query: string) {
  const searchUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
    `${query} AND mediatype:movies`
  )}&fl[]=identifier,title,year,description,runtime&rows=4&output=json`;
  const res = await fetch(searchUrl);
  if (!res.ok) return [];
  const data = (await res.json()) as {
    response?: {
      docs?: Array<{
        identifier?: string;
        title?: string;
        year?: string | number;
        description?: string | string[];
        runtime?: string;
      }>;
    };
  };

  const docs = (data.response?.docs ?? []).filter((d) => d.identifier && d.title);
  const enriched = await Promise.all(
    docs.map(async (d) => {
      const id = d.identifier!;
      const media = await fetchArchiveDirectMedia(id);
      const descRaw = Array.isArray(d.description) ? d.description.join(' ') : d.description ?? '';

      const servers: Array<{
        id: string;
        label: string;
        embedUrl: string;
        sourceUrl: string;
        sourceHost: string;
        kind: 'iframe' | 'video';
        quality: string;
      }> = [];

      if (media.mp4File) {
        const mp4Url = `https://archive.org/download/${encodeURIComponent(id)}/${media.mp4File
          .split('/')
          .map(encodeURIComponent)
          .join('/')}`;
        servers.push({
          id: `srv-ia-mp4-${id}`,
          label: 'Server 1 · Direct MP4 (Dub-Ready)',
          embedUrl: mp4Url,
          sourceUrl: `https://archive.org/details/${encodeURIComponent(id)}`,
          sourceHost: 'archive.org',
          kind: 'video',
          quality: 'MP4',
        });
      }

      servers.push({
        id: `srv-ia-${id}`,
        label: media.mp4File ? 'Server 2 · Archive Embed' : 'Server 1 · Archive Embed',
        embedUrl: `https://archive.org/embed/${encodeURIComponent(id)}`,
        sourceUrl: `https://archive.org/details/${encodeURIComponent(id)}`,
        sourceHost: 'archive.org',
        kind: 'iframe',
        quality: 'SD/HD',
      });

      const srtUrl = media.srtFile
        ? `https://archive.org/download/${encodeURIComponent(id)}/${media.srtFile
            .split('/')
            .map(encodeURIComponent)
            .join('/')}`
        : undefined;

      return {
        source: 'Internet Archive' as const,
        title: String(d.title),
        year: d.year ? String(d.year).slice(0, 4) : 'Public',
        duration: d.runtime ? String(d.runtime) : 'Open Film',
        category: 'Classic' as const,
        description: stripHtmlTags(descRaw).slice(0, 320),
        srtUrl,
        suggestedServers: servers,
        suggestedDownloads: [
          {
            id: `dl-ia-${id}`,
            label: 'Archive.org Files Page',
            quality: 'Original',
            format: 'MP4 / WebM',
            url: `https://archive.org/details/${encodeURIComponent(id)}`,
            license: 'Public Domain / Open License',
          },
        ],
      };
    })
  );

  return enriched;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '24mb' }));

  app.get('/api/dub/status', (_req: Request, res: Response) => {
    res.json({
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      omdbConfigured: Boolean(process.env.OMDB_API_KEY),
      tmdbConfigured: Boolean(process.env.TMDB_API_KEY),
    });
  });

  // Official Movie/Series Metadata Importer (OMDb/TMDb when configured + TVmaze IMDb + Internet Archive Public Domain)
  app.get('/api/metadata/lookup', async (req: Request, res: Response) => {
    const rawInput = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const rawQ = normalizeLookupQuery(rawInput);
    if (!rawQ || rawInput.length > 260) {
      res.status(400).json({ error: 'Enter a movie/series title or IMDb ID (e.g. tt3896198).' });
      return;
    }

    try {
      const omdbKey = process.env.OMDB_API_KEY;
      const tmdbKey = process.env.TMDB_API_KEY;

      const tasks: Promise<unknown[]>[] = [
        lookupTvMaze(rawQ).catch(() => []),
        lookupInternetArchive(rawQ).catch(() => []),
      ];
      if (omdbKey) {
        tasks.unshift(lookupOmdb(rawQ, omdbKey).catch(() => []));
      }
      if (tmdbKey) {
        tasks.unshift(lookupTmdb(rawQ, tmdbKey).catch(() => []));
      }

      const settled = await Promise.all(tasks);
      const results = settled.flat();

      res.json({
        query: rawQ,
        omdbConfigured: Boolean(omdbKey),
        tmdbConfigured: Boolean(tmdbKey),
        results,
      });
    } catch (err) {
      res.status(502).json({ error: getErrorMessage(err) });
    }
  });

  // Safe proxy for Archive.org .srt/.vtt subtitle files (enables direct dubbing on public-domain Archive films)
  app.get('/api/dub/archive-srt', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid subtitle URL.' });
      return;
    }
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 'archive.org' ||
      !parsed.pathname.startsWith('/download/')
    ) {
      res.status(403).json({ error: 'Only archive.org/download/ subtitle files are permitted.' });
      return;
    }

    try {
      const upstream = await fetch(parsed.toString());
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Could not fetch subtitle track from Archive.org.' });
        return;
      }
      const text = await upstream.text();
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.send(text);
    } catch (err) {
      res.status(502).json({ error: getErrorMessage(err) });
    }
  });

  // Batch Lip-Timed Subtitle Cue Translator (uses Gemini for strict duration/syllable matching if configured, else MyMemory)
  app.post('/api/dub/translate-cues', async (req: Request, res: Response) => {
    const targetLang =
      typeof req.body?.targetLang === 'string' && LANGUAGE_LABELS[req.body.targetLang]
        ? req.body.targetLang
        : 'hi';
    const rawCues: unknown[] = Array.isArray(req.body?.cues) ? req.body.cues : [];
    const cues: Array<{ text: string; durationSec?: number }> = rawCues
      .slice(0, 45)
      .filter(
        (c): c is { text: string; durationSec?: number } =>
          Boolean(c && typeof (c as { text?: unknown }).text === 'string')
      );

    if (cues.length === 0) {
      res.status(400).json({ error: 'No subtitle lines provided.' });
      return;
    }

    if (process.env.GEMINI_API_KEY) {
      try {
        const promptLines = cues
          .map(
            (c, idx) =>
              `${idx}: (${Math.max(1, Number(c.durationSec) || 3).toFixed(1)}s) ${c.text}`
          )
          .join('\n');

        const response = await ai.models.generateContent({
          model: 'gemini-3-flash-preview',
          contents: [
            `Translate each numbered movie subtitle line into ${LANGUAGE_LABELS[targetLang]}. CRITICAL FOR LIP-SYNC DUBBING: Keep each translated line concise so its spoken syllable duration naturally fits inside the indicated seconds in parentheses. Return JSON only.\n\n${promptLines}`,
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                translations: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['translations'],
            },
          },
        });

        const parsed = JSON.parse(response.text || '{}') as { translations?: string[] };
        if (Array.isArray(parsed.translations) && parsed.translations.length === cues.length) {
          res.json({ translations: parsed.translations, provider: 'gemini-lip-sync' });
          return;
        }
      } catch {
        // Fall through to MyMemory zero-key translation below
      }
    }

    try {
      const translations = await Promise.all(
        cues.map(async (c) => {
          const mmRes = await fetch(
            `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
              c.text.slice(0, 450)
            )}&langpair=en|${encodeURIComponent(targetLang)}`
          );
          if (!mmRes.ok) return c.text;
          const mmJson = (await mmRes.json()) as {
            responseData?: { translatedText?: string };
          };
          return mmJson.responseData?.translatedText || c.text;
        })
      );
      res.json({ translations, provider: 'mymemory' });
    } catch (err) {
      res.status(502).json({ error: getErrorMessage(err) });
    }
  });

  // Same-origin English open-movie demo video (supports Range requests for mobile & Safari <video>)
  app.get('/api/dub/demo-video.mp4', async (req: Request, res: Response) => {
    try {
      const videoBuffer = await getDemoVideoBuffer();
      const total = videoBuffer.length;
      const rangeHeader = req.headers.range;

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=3600');

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          const start = Number(match[1]);
          const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
          if (start >= total || start > end) {
            res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
            return;
          }
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          res.end(videoBuffer.subarray(start, end + 1));
          return;
        }
      }

      res.setHeader('Content-Length', String(total));
      res.end(videoBuffer);
    } catch (err) {
      res.status(502).json({ error: getErrorMessage(err) });
    }
  });

  // Full-clip AI dubbing (optional Cloud Gemini AI mode)
  app.post('/api/dub/full-video', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
      return;
    }

    const sourceType = req.body?.sourceType === 'upload' ? 'upload' : 'demo';
    const langCode =
      typeof req.body?.targetLang === 'string' && LANGUAGE_LABELS[req.body.targetLang]
        ? req.body.targetLang
        : 'hi';
    const rawVoice = typeof req.body?.voiceName === 'string' ? req.body.voiceName : 'Kore';
    const voiceName = ALLOWED_VOICES.has(rawVoice) ? rawVoice : 'Kore';

    let mediaBase64 = '';
    let mediaMimeType = 'video/mp4';

    try {
      if (sourceType === 'upload') {
        const uploadedBase64 =
          typeof req.body?.videoBase64 === 'string' ? req.body.videoBase64 : '';
        const uploadedMime =
          typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'video/mp4';
        if (!uploadedBase64) {
          res.status(400).json({ error: 'No uploaded video data received.' });
          return;
        }
        if (!uploadedMime.startsWith('video/') && !uploadedMime.startsWith('audio/')) {
          res.status(400).json({ error: 'Unsupported media MIME type.' });
          return;
        }
        mediaBase64 = uploadedBase64;
        mediaMimeType = uploadedMime;
      } else {
        const videoBuffer = await getDemoVideoBuffer();
        mediaBase64 = videoBuffer.toString('base64');
        mediaMimeType = 'video/mp4';
      }

      const targetLanguageDesc = LANGUAGE_LABELS[langCode];
      const analysisResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mediaMimeType,
                data: mediaBase64,
              },
            },
            {
              text: `Listen carefully to the spoken dialogue in this video from start to finish.
Extract every spoken line with accurate timestamps (startSec and endSec in seconds) and translate each line into ${targetLanguageDesc} so it sounds natural when dubbed aloud as cinema voiceover and fits comfortably within the timing of each line.
Do NOT invent lines that are not spoken. Return strictly JSON matching the schema.`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                startSec: { type: Type.NUMBER },
                endSec: { type: Type.NUMBER },
                originalText: { type: Type.STRING },
                translatedText: { type: Type.STRING },
              },
              required: ['startSec', 'endSec', 'originalText', 'translatedText'],
            },
          },
        },
      });

      const rawJson = (analysisResponse.text ?? '[]').trim();
      const parsedSegments = JSON.parse(rawJson) as Array<{
        startSec: number;
        endSec: number;
        originalText: string;
        translatedText: string;
      }>;

      const cleanSegments = parsedSegments
        .filter(
          (s) =>
            s &&
            typeof s.startSec === 'number' &&
            typeof s.translatedText === 'string' &&
            s.translatedText.trim().length > 0
        )
        .slice(0, 20);

      if (cleanSegments.length === 0) {
        res.status(422).json({
          error: 'No spoken dialogue was detected in this video clip to dub.',
        });
        return;
      }

      const dubbedSegments = await Promise.all(
        cleanSegments.map(async (seg) => {
          const ttsResp = await ttsAi.models.generateContent({
            model: 'gemini-3.8-flash-lite-tts',
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: seg.translatedText,
                    speechMetadata: {
                      style: 'Expressive cinema voiceover actor matching dramatic film pacing',
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          });

          const audioBase64 = ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? '';
          return {
            startSec: Number(seg.startSec.toFixed(2)),
            endSec: Number((seg.endSec || seg.startSec + 3).toFixed(2)),
            originalText: seg.originalText,
            translatedText: seg.translatedText,
            audioBase64,
          };
        })
      );

      res.json({
        targetLang: langCode,
        voiceName,
        segments: dubbedSegments.filter((s) => s.audioBase64.length > 0),
      });
    } catch (err) {
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const partyWss = new WebSocketServer({ noServer: true });

  const MAX_PARTY_SIZE = 10;
  const MEMBER_COLORS = [
    '#f43f5e',
    '#38bdf8',
    '#34d399',
    '#fbbf24',
    '#a78bfa',
    '#fb7185',
    '#2dd4bf',
    '#f97316',
    '#60a5fa',
    '#c084fc',
  ];

  interface PartyMemberRecord {
    peerId: string;
    name: string;
    color: string;
    micEnabled: boolean;
    camEnabled: boolean;
    joinedAt: number;
    ws: WebSocket;
  }

  interface PartyChatMessage {
    id: string;
    peerId: string;
    senderName: string;
    senderColor: string;
    text: string;
    createdAt: number;
  }

  interface PartyRoomState {
    roomId: string;
    videoId: string;
    videoTitle: string;
    embedUrl: string;
    kind: 'video' | 'iframe';
    isPlaying: boolean;
    currentTime: number;
    updatedAt: number;
    members: Map<string, PartyMemberRecord>;
    messages: PartyChatMessage[];
  }

  const partyRooms = new Map<string, PartyRoomState>();

  function sanitizeRoomCode(raw: string): string {
    const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    return cleaned.length >= 4 ? cleaned : 'PARTY1';
  }

  function serializeMembers(room: PartyRoomState) {
    return Array.from(room.members.values()).map((m) => ({
      peerId: m.peerId,
      name: m.name,
      color: m.color,
      micEnabled: m.micEnabled,
      camEnabled: m.camEnabled,
      joinedAt: m.joinedAt,
    }));
  }

  function getDriftedTime(room: PartyRoomState): number {
    if (!room.isPlaying) return room.currentTime;
    return Number((room.currentTime + Math.max(0, (Date.now() - room.updatedAt) / 1000)).toFixed(2));
  }

  function broadcastToRoom(room: PartyRoomState, payload: unknown, excludePeerId?: string) {
    const encoded = JSON.stringify(payload);
    for (const member of room.members.values()) {
      if (excludePeerId && member.peerId === excludePeerId) continue;
      if (member.ws.readyState === member.ws.OPEN) {
        member.ws.send(encoded);
      }
    }
  }

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    if (reqUrl.pathname === '/ws/live-dub') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (reqUrl.pathname === '/ws/watch-party') {
      partyWss.handleUpgrade(request, socket, head, (ws) => {
        partyWss.emit('connection', ws, request);
      });
    }
  });

  partyWss.on('connection', (ws: WebSocket) => {
    let joinedRoom: PartyRoomState | null = null;
    let myPeerId = '';

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'party:join') {
        const roomId = sanitizeRoomCode(typeof msg.roomId === 'string' ? msg.roomId : 'PARTY1');
        const requestedPeerId =
          typeof msg.peerId === 'string' && msg.peerId.trim()
            ? msg.peerId.trim().slice(0, 32)
            : `peer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const rawName = typeof msg.name === 'string' ? msg.name.trim().slice(0, 24) : '';
        const cleanName = rawName || 'Guest';

        let room = partyRooms.get(roomId);
        if (!room) {
          const snap = (msg.videoSnapshot ?? {}) as {
            videoId?: string;
            videoTitle?: string;
            embedUrl?: string;
            kind?: 'video' | 'iframe';
          };
          room = {
            roomId,
            videoId: typeof snap.videoId === 'string' ? snap.videoId : 'open-sintel',
            videoTitle: typeof snap.videoTitle === 'string' ? snap.videoTitle : 'Sintel',
            embedUrl:
              typeof snap.embedUrl === 'string' && snap.embedUrl
                ? snap.embedUrl
                : '/api/dub/demo-video.mp4',
            kind: snap.kind === 'iframe' ? 'iframe' : 'video',
            isPlaying: false,
            currentTime: 0,
            updatedAt: Date.now(),
            members: new Map(),
            messages: [],
          };
          partyRooms.set(roomId, room);
        }

        if (!room.members.has(requestedPeerId) && room.members.size >= MAX_PARTY_SIZE) {
          ws.send(
            JSON.stringify({
              type: 'party:error',
              error: `Room ${roomId} is full (max ${MAX_PARTY_SIZE} people).`,
            })
          );
          return;
        }

        // Clean up previous room if switching rooms
        if (joinedRoom && joinedRoom.roomId !== roomId && myPeerId) {
          joinedRoom.members.delete(myPeerId);
          broadcastToRoom(joinedRoom, {
            type: 'party:presence',
            members: serializeMembers(joinedRoom),
          });
        }

        myPeerId = requestedPeerId;
        joinedRoom = room;
        const color = MEMBER_COLORS[room.members.size % MEMBER_COLORS.length];
        const memberRecord: PartyMemberRecord = {
          peerId: myPeerId,
          name: cleanName,
          color,
          micEnabled: Boolean(msg.micEnabled),
          camEnabled: Boolean(msg.camEnabled),
          joinedAt: Date.now(),
          ws,
        };
        room.members.set(myPeerId, memberRecord);

        // Send authoritative full state to joining/reconnecting peer
        ws.send(
          JSON.stringify({
            type: 'party:state',
            roomId: room.roomId,
            peerId: myPeerId,
            videoId: room.videoId,
            videoTitle: room.videoTitle,
            embedUrl: room.embedUrl,
            kind: room.kind,
            isPlaying: room.isPlaying,
            currentTime: getDriftedTime(room),
            members: serializeMembers(room),
            messages: room.messages,
          })
        );

        broadcastToRoom(
          room,
          {
            type: 'party:presence',
            members: serializeMembers(room),
          },
          myPeerId
        );
        return;
      }

      if (!joinedRoom || !myPeerId) return;
      const room = joinedRoom;
      const sender = room.members.get(myPeerId);
      if (!sender) return;

      if (type === 'video:sync') {
        if (typeof msg.videoId === 'string' && typeof msg.embedUrl === 'string') {
          room.videoId = msg.videoId;
          room.videoTitle =
            typeof msg.videoTitle === 'string' ? msg.videoTitle : room.videoTitle;
          room.embedUrl = msg.embedUrl;
          room.kind = msg.kind === 'iframe' ? 'iframe' : 'video';
        }
        if (typeof msg.isPlaying === 'boolean') {
          room.isPlaying = msg.isPlaying;
        }
        if (typeof msg.currentTime === 'number' && Number.isFinite(msg.currentTime)) {
          room.currentTime = Math.max(0, msg.currentTime);
        }
        room.updatedAt = Date.now();

        broadcastToRoom(
          room,
          {
            type: 'video:sync',
            byName: sender.name,
            videoId: room.videoId,
            videoTitle: room.videoTitle,
            embedUrl: room.embedUrl,
            kind: room.kind,
            isPlaying: room.isPlaying,
            currentTime: room.currentTime,
          },
          myPeerId
        );
        return;
      }

      if (type === 'chat:send') {
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 500) : '';
        const id =
          typeof msg.id === 'string' && msg.id
            ? msg.id
            : `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        if (!text) return;
        if (room.messages.some((m) => m.id === id)) return;

        const chatMsg: PartyChatMessage = {
          id,
          peerId: myPeerId,
          senderName: sender.name,
          senderColor: sender.color,
          text,
          createdAt: Date.now(),
        };
        room.messages.push(chatMsg);
        if (room.messages.length > 80) {
          room.messages.splice(0, room.messages.length - 80);
        }

        broadcastToRoom(room, {
          type: 'chat:message',
          message: chatMsg,
        });
        return;
      }

      if (type === 'chat:typing') {
        broadcastToRoom(
          room,
          {
            type: 'chat:typing',
            peerId: myPeerId,
            name: sender.name,
            isTyping: Boolean(msg.isTyping),
          },
          myPeerId
        );
        return;
      }

      if (type === 'voice:state' || type === 'media:state') {
        if (typeof msg.micEnabled === 'boolean') sender.micEnabled = msg.micEnabled;
        if (typeof msg.camEnabled === 'boolean') sender.camEnabled = msg.camEnabled;
        broadcastToRoom(room, {
          type: 'party:presence',
          members: serializeMembers(room),
        });
        return;
      }

      if (type === 'rtc:signal') {
        const targetPeerId = typeof msg.targetPeerId === 'string' ? msg.targetPeerId : '';
        const target = room.members.get(targetPeerId);
        if (target && target.ws.readyState === target.ws.OPEN) {
          target.ws.send(
            JSON.stringify({
              type: 'rtc:signal',
              fromPeerId: myPeerId,
              signalType: msg.signalType,
              payload: msg.payload,
            })
          );
        }
      }
    });

    ws.on('close', () => {
      if (!joinedRoom || !myPeerId) return;
      joinedRoom.members.delete(myPeerId);
      if (joinedRoom.members.size === 0) {
        partyRooms.delete(joinedRoom.roomId);
      } else {
        broadcastToRoom(joinedRoom, {
          type: 'party:presence',
          members: serializeMembers(joinedRoom),
        });
      }
    });
  });

  wss.on('connection', async (clientWs: WebSocket, req) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
        })
      );
      clientWs.close();
      return;
    }

    const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const langParam = reqUrl.searchParams.get('lang') ?? 'hi';
    const voiceParam = reqUrl.searchParams.get('voice') ?? 'mirror';
    const targetLanguageCode = LANGUAGE_LABELS[langParam] ? langParam : 'hi';
    const usePresetVoice = voiceParam !== 'mirror' && ALLOWED_VOICES.has(voiceParam);

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosed = false;

    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live-translate',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode,
            echoTargetLanguage: false,
          },
          ...(usePresetVoice
            ? {
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: voiceParam },
                  },
                },
              }
            : {}),
        },
        callbacks: {
          onopen: () => {
            if (!isClosed && clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ ready: true }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (isClosed || clientWs.readyState !== clientWs.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ inputTranscript: content.inputTranscription.text })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ outputTranscript: content.outputTranscription.text })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
          },
          onerror: (err) => {
            if (!isClosed && clientWs.readyState === clientWs.OPEN) {
              clientWs.send(
                JSON.stringify({
                  error: err?.message || 'Gemini Live translation connection error.',
                })
              );
            }
          },
          onclose: () => {
            if (!isClosed && clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ closed: true }));
              clientWs.close();
            }
          },
        },
      });
    } catch (err) {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify({ error: getErrorMessage(err) }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!session || isClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string };
        if (typeof msg.audio === 'string' && msg.audio.length > 0) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch {
        // Ignore malformed client audio frame
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      try {
        session?.close();
      } catch {
        // Ignore cleanup errors
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
