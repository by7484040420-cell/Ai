import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Link2, Loader2, X } from 'lucide-react';
import type { DownloadOption, EmbedServer, VideoCategory, VideoItem } from '../types/video.ts';
import { apiUrl } from '../utils/appRuntime.ts';
import { isValidHttpsUrl, parseEmbedInput } from '../utils/embedParser.ts';

interface AddVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddVideo: (video: VideoItem, publishLive?: boolean) => void;
}

const CATEGORIES: VideoCategory[] = [
  'Live Cricket',
  'Cricket News',
  'Live News',
  'TV Shows',
  'Hindi Dub',
  'Hindi Songs',
  'Bhojpuri Songs',
  'Sci-Fi',
  'Animation',
  'Documentary',
  'Series',
  'Classic',
  'Custom',
];

export function AddVideoModal({ isOpen, onClose, onAddVideo }: AddVideoModalProps) {
  const [rawUrl, setRawUrl] = useState('');
  const [backupDirectUrl, setBackupDirectUrl] = useState('');
  const [title, setTitle] = useState('');
  const [channel, setChannel] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [duration, setDuration] = useState('10:00');
  const [category, setCategory] = useState<VideoCategory>('Custom');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [description, setDescription] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [autoPosterUrl, setAutoPosterUrl] = useState<string | undefined>(undefined);
  const [autoDirectServers, setAutoDirectServers] = useState<EmbedServer[]>([]);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [publishLiveToAll, setPublishLiveToAll] = useState(true);

  const parsedPreview = useMemo(() => {
    if (!rawUrl.trim()) return null;
    return parseEmbedInput(rawUrl);
  }, [rawUrl]);

  useEffect(() => {
    if (!parsedPreview?.ok || parsedPreview.kind === 'video' || parsedPreview.sourceUrl.startsWith('/api/')) {
      setAutoPosterUrl(undefined);
      setAutoDirectServers([]);
      setFetchingMeta(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setFetchingMeta(true);
      try {
        const res = await fetch(
          apiUrl(`/api/stream/metadata?url=${encodeURIComponent(parsedPreview.sourceUrl)}`)
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          title?: string;
          posterUrl?: string;
          duration?: string;
          directServers?: EmbedServer[];
        };
        if (cancelled) return;
        if (data.title) {
          setTitle((prev) => (prev.trim() ? prev : data.title!));
        }
        if (data.duration && data.duration !== 'HD') {
          setDuration((prev) => (prev === '10:00' || !prev.trim() ? data.duration! : prev));
        }
        setAutoPosterUrl(data.posterUrl || undefined);
        setAutoDirectServers(Array.isArray(data.directServers) ? data.directServers : []);
      } catch {
        // Keep manual entry available
      } finally {
        if (!cancelled) setFetchingMeta(false);
      }
    }, 420);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [parsedPreview]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const parsed = parseEmbedInput(rawUrl);
    if (!parsed.ok) {
      setSubmitError(parsed.error);
      return;
    }

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setSubmitError('Please provide a title for this video.');
      return;
    }

    const trimmedDl = downloadUrl.trim();
    const downloads: DownloadOption[] = [];
    if (trimmedDl) {
      if (!trimmedDl.startsWith('/api/') && !isValidHttpsUrl(trimmedDl)) {
        setSubmitError('Optional download link must be a valid HTTPS URL.');
        return;
      }
      downloads.push({
        id: `dl-${Date.now().toString(36)}`,
        label: 'Direct Source File',
        quality: 'HD',
        format: trimmedDl.toLowerCase().includes('.webm') ? 'WebM' : 'MP4 / Page',
        url: trimmedDl,
        license: 'User-Specified Open License',
      });
    }

    const servers: VideoItem['servers'] = [
      ...autoDirectServers,
      {
        id: `srv-${Date.now().toString(36)}`,
        label: `Server ${autoDirectServers.length + 1} · ${parsed.providerLabel.split(' ')[0]}`,
        embedUrl: parsed.embedUrl,
        sourceUrl: parsed.sourceUrl,
        sourceHost: parsed.sourceHost,
        kind: parsed.kind,
        quality: 'HD',
      },
    ];

    const trimmedBackup = backupDirectUrl.trim();
    if (trimmedBackup) {
      const parsedBackup = parseEmbedInput(trimmedBackup);
      if (!parsedBackup.ok) {
        setSubmitError(`Backup direct link invalid: ${parsedBackup.error}`);
        return;
      }
      servers.push({
        id: `srv-backup-${Date.now().toString(36)}`,
        label: parsedBackup.kind === 'video' ? 'Direct Backup' : 'Mirror Backup',
        embedUrl: parsedBackup.embedUrl,
        sourceUrl: parsedBackup.sourceUrl,
        sourceHost: parsedBackup.sourceHost,
        kind: parsedBackup.kind,
        quality: 'HD',
      });
    }

    const newItem: VideoItem = {
      id: `custom-${Date.now().toString(36)}`,
      title: cleanTitle,
      year: year.trim() || String(new Date().getFullYear()),
      category,
      duration: duration.trim() || 'Embed',
      channel: channel.trim() || 'OpenFrame Stream',
      servers,
      downloads,
      posterUrl: autoPosterUrl,
      fallbackGradient: 'from-rose-950/50 via-zinc-900 to-zinc-950',
      description:
        description.trim() ||
        'Added with zero-branding playback and automatic direct backup resolution.',
      addedAt: new Date().toISOString().slice(0, 10),
      published: true,
      isCustom: true,
    };

    onAddVideo(newItem, publishLiveToAll);
    setRawUrl('');
    setBackupDirectUrl('');
    setTitle('');
    setChannel('');
    setYear(String(new Date().getFullYear()));
    setDuration('10:00');
    setDownloadUrl('');
    setDescription('');
    setAutoPosterUrl(undefined);
    setAutoDirectServers([]);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/75 backdrop-blur-sm p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-video-heading"
    >
      <div className="w-full max-w-lg rounded-t-3xl md:rounded-2xl border border-zinc-800 bg-zinc-950 p-6 max-h-[90vh] overflow-y-auto">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-zinc-800 md:hidden" />

        <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-800">
          <div>
            <h2 id="add-video-heading" className="text-lg font-semibold text-zinc-100">
              Quick Add Embed
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              For IMDb API lookup and multi-server mirrors, use the Admin tab.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="embed-url-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Video Link or &lt;iframe&gt; Code
            </label>
            <textarea
              id="embed-url-input"
              rows={2}
              value={rawUrl}
              onChange={(e) => setRawUrl(e.target.value)}
              placeholder="https://.../stream or <iframe src='https://...'></iframe>"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
            />
            {parsedPreview && (
              <div className="mt-2 text-xs">
                {parsedPreview.ok ? (
                  <div className="flex items-start gap-2 text-emerald-400">
                    {fetchingMeta ? (
                      <Loader2 className="h-4 w-4 shrink-0 mt-0.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium">
                        {parsedPreview.providerLabel}
                        {fetchingMeta
                          ? ' · Auto-filling title & checking direct stream...'
                          : autoDirectServers.length > 0
                          ? ` · ${autoDirectServers.length} Direct HLS/MP4 server ready`
                          : ''}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-zinc-400 truncate">
                        {parsedPreview.embedUrl}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-amber-400">{parsedPreview.error}</p>
                )}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="backup-direct-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Backup Direct Video Link (Optional MP4 / M3U8 if iframe blocks)
            </label>
            <input
              id="backup-direct-input"
              type="text"
              value={backupDirectUrl}
              onChange={(e) => setBackupDirectUrl(e.target.value)}
              placeholder="https://.../movie.mp4 or https://.../stream.m3u8"
              className="w-full min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="video-title-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Title
              </label>
              <input
                id="video-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Open Documentary Stream"
                className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="video-channel-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Channel / Studio Name
              </label>
              <input
                id="video-channel-input"
                type="text"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                placeholder="Community Feed"
                className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="video-category-select" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Category
              </label>
              <select
                id="video-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as VideoCategory)}
                className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="video-year-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Year
              </label>
              <input
                id="video-year-input"
                type="text"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="2026"
                className="font-mono-tabular w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="video-duration-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Duration
              </label>
              <input
                id="video-duration-input"
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="10:00"
                className="font-mono-tabular w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="video-dl-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Open-License Download URL (Optional)
            </label>
            <input
              id="video-dl-input"
              type="url"
              value={downloadUrl}
              onChange={(e) => setDownloadUrl(e.target.value)}
              placeholder="https://archive.org/details/..."
              className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="video-desc-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Description (Optional)
            </label>
            <input
              id="video-desc-input"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary for this video"
              className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3.5 py-2.5 text-xs text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={publishLiveToAll}
              onChange={(e) => setPublishLiveToAll(e.target.checked)}
              className="accent-rose-600 h-4 w-4 shrink-0"
            />
            <span>Publish Live to All Users (push automatically to everyone&apos;s app)</span>
          </label>

          {submitError && (
            <p className="text-xs text-rose-400" role="alert">
              {submitError}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-zinc-800 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-900 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-5 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap shrink-0"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save Embed</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
