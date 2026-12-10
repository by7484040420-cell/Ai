import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Rocket,
  Search,
  Server,
  Star,
  Trash2,
} from 'lucide-react';
import type {
  AppReleaseInfo,
  DownloadOption,
  EmbedServer,
  MetadataSearchResult,
  VideoCategory,
  VideoItem,
} from '../types/video.ts';
import { isValidHttpsUrl, parseEmbedInput } from '../utils/embedParser.ts';
import {
  OPENFRAME_APP_VERSION,
  apiUrl,
  getBackendOrigin,
  getSavedBackendOrigin,
  setSavedBackendOrigin,
} from '../utils/appRuntime.ts';

interface AdminPanelProps {
  videos: VideoItem[];
  currentRelease?: AppReleaseInfo | null;
  onlineUsersCount?: number;
  onSaveVideo: (video: VideoItem, isEdit: boolean, publishLive?: boolean) => void;
  onDeleteVideo: (id: string) => void;
  onTogglePublished: (id: string) => void;
  onToggleFeatured: (id: string) => void;
  onOpenFeedManager: () => void;
  onReleasePublished?: (release: AppReleaseInfo) => void;
}

type AdminSection = 'importer' | 'editor' | 'catalog' | 'updates';

const CATEGORIES: VideoCategory[] = [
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
];

function createEmptyDraft(): VideoItem {
  return {
    id: `item-${Date.now().toString(36)}`,
    title: '',
    year: String(new Date().getFullYear()),
    imdbId: '',
    rating: '',
    director: '',
    cast: '',
    category: 'Custom',
    duration: '12m',
    channel: 'Catalog Release',
    servers: [],
    downloads: [],
    fallbackGradient: 'from-rose-950/50 via-zinc-900 to-zinc-950',
    description: '',
    addedAt: new Date().toISOString().slice(0, 10),
    published: true,
    featured: false,
    isCustom: true,
  };
}

export function AdminPanel({
  videos,
  currentRelease,
  onlineUsersCount = 0,
  onSaveVideo,
  onDeleteVideo,
  onTogglePublished,
  onToggleFeatured,
  onOpenFeedManager,
  onReleasePublished,
}: AdminPanelProps) {
  const [section, setSection] = useState<AdminSection>('importer');

  // Metadata Importer state
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResults, setLookupResults] = useState<MetadataSearchResult[]>([]);
  const [apiInfo, setApiInfo] = useState<{ omdb: boolean; tmdb: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    fetch(apiUrl('/api/dub/status'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { omdbConfigured?: boolean; tmdbConfigured?: boolean } | null) => {
        if (active && data) {
          setApiInfo({
            omdb: Boolean(data.omdbConfigured),
            tmdb: Boolean(data.tmdbConfigured),
          });
        }
      })
      .catch(() => {
        // Ignore silent status check errors
      });
    return () => {
      active = false;
    };
  }, []);

  // Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<VideoItem>(createEmptyDraft);
  const [newServerLabel, setNewServerLabel] = useState('Server 1 · Embed');
  const [newServerQuality, setNewServerQuality] = useState('1080p');
  const [newServerInput, setNewServerInput] = useState('');
  const [newDlLabel, setNewDlLabel] = useState('HD Open Release');
  const [newDlQuality, setNewDlQuality] = useState('1080p');
  const [newDlFormat, setNewDlFormat] = useState('MP4');
  const [newDlLicense, setNewDlLicense] = useState('CC-BY / Public Domain');
  const [newDlUrl, setNewDlUrl] = useState('');
  const [editorMessage, setEditorMessage] = useState<string | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [syncLiveOnSave, setSyncLiveOnSave] = useState(true);

  // App Update Broadcast state
  const [relVersion, setRelVersion] = useState(
    currentRelease?.version || OPENFRAME_APP_VERSION
  );
  const [relTitle, setRelTitle] = useState('New Movies, TV Shows & Features Update');
  const [relNotes, setRelNotes] = useState(
    'New movies, live TV shows (Bigg Boss, Kapil Comedy, CID), and app enhancements are live!'
  );
  const [relApkUrl, setRelApkUrl] = useState(currentRelease?.apkUrl || '');
  const [relForceUpdate, setRelForceUpdate] = useState(true);
  const [relSubmitting, setRelSubmitting] = useState(false);
  const [relFeedback, setRelFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [githubRepoInput, setGithubRepoInput] = useState(currentRelease?.githubRepo || '');
  const [githubBranchInput, setGithubBranchInput] = useState(
    currentRelease?.githubBranch || 'main'
  );
  const [githubSyncing, setGithubSyncing] = useState(false);
  const [githubFeedback, setGithubFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [backendOriginInput, setBackendOriginInput] = useState(
    () => getSavedBackendOrigin() || getBackendOrigin()
  );
  const [backendSavedMsg, setBackendSavedMsg] = useState<string | null>(null);

  // Catalog filter
  const [adminSearch, setAdminSearch] = useState('');

  const handleMetadataSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = lookupQuery.trim();
    if (!q) return;

    setLookupLoading(true);
    setLookupError(null);
    try {
      const res = await fetch(apiUrl(`/api/metadata/lookup?q=${encodeURIComponent(q)}`));
      const raw = await res.text();
      let data: {
        results?: MetadataSearchResult[];
        omdbConfigured?: boolean;
        tmdbConfigured?: boolean;
        error?: string;
      };
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(`Unexpected response from metadata endpoint (HTTP ${res.status}).`);
      }

      if (!res.ok) {
        throw new Error(data.error || `Metadata lookup failed (${res.status})`);
      }

      setApiInfo({
        omdb: Boolean(data.omdbConfigured),
        tmdb: Boolean(data.tmdbConfigured),
      });
      setLookupResults(data.results ?? []);
      if ((data.results ?? []).length === 0) {
        setLookupError('No matching titles found across TVmaze, Internet Archive, or IMDb/TMDb.');
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to query metadata API.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleLoadResultToEditor = (item: MetadataSearchResult) => {
    setEditingId(null);
    setDraft({
      ...createEmptyDraft(),
      title: item.title,
      year: item.year,
      imdbId: item.imdbId ?? '',
      rating: item.rating ?? '',
      director: item.director ?? '',
      cast: item.cast ?? '',
      category: item.category,
      duration: item.duration,
      channel: item.source,
      servers: item.suggestedServers,
      downloads: item.suggestedDownloads,
      srtUrl: item.srtUrl,
      posterUrl: item.posterUrl,
      description: item.description,
    });
    setEditorMessage(`Loaded metadata from ${item.source}. Add or review servers, then save.`);
    setEditorError(null);
    setSection('editor');
  };

  const handleAddServerToDraft = () => {
    setEditorError(null);
    const parsed = parseEmbedInput(newServerInput);
    if (!parsed.ok) {
      setEditorError(parsed.error);
      return;
    }

    const server: EmbedServer = {
      id: `srv-${Date.now().toString(36)}`,
      label: newServerLabel.trim() || `Server ${draft.servers.length + 1}`,
      embedUrl: parsed.embedUrl,
      sourceUrl: parsed.sourceUrl,
      sourceHost: parsed.sourceHost,
      kind: parsed.kind,
      quality: newServerQuality.trim() || 'HD',
    };

    setDraft((prev) => ({
      ...prev,
      servers: [...prev.servers, server],
    }));
    setNewServerInput('');
    setNewServerLabel(`Server ${draft.servers.length + 2} · Mirror`);
  };

  const handleAddDownloadToDraft = () => {
    setEditorError(null);
    const trimmed = newDlUrl.trim();
    if (!trimmed.startsWith('/api/') && !isValidHttpsUrl(trimmed)) {
      setEditorError('Download links must be valid HTTPS URLs.');
      return;
    }

    const dl: DownloadOption = {
      id: `dl-${Date.now().toString(36)}`,
      label: newDlLabel.trim() || 'Direct Download',
      quality: newDlQuality.trim() || '1080p',
      format: newDlFormat.trim() || 'MP4',
      url: trimmed,
      license: newDlLicense.trim() || 'Open License',
    };

    setDraft((prev) => ({
      ...prev,
      downloads: [...prev.downloads, dl],
    }));
    setNewDlUrl('');
  };

  const handleSaveDraft = (e: FormEvent) => {
    e.preventDefault();
    setEditorError(null);
    setEditorMessage(null);

    if (!draft.title.trim()) {
      setEditorError('Title is required.');
      return;
    }
    if (draft.servers.length === 0) {
      setEditorError('Add at least one iframe or video embed server before saving.');
      return;
    }

    const cleanPoster = draft.posterUrl?.trim();
    if (cleanPoster && !isValidHttpsUrl(cleanPoster)) {
      setEditorError('Poster URL must be a valid HTTPS link.');
      return;
    }

    onSaveVideo(
      {
        ...draft,
        title: draft.title.trim(),
        year: draft.year.trim() || '2026',
        posterUrl: cleanPoster || undefined,
      },
      Boolean(editingId),
      syncLiveOnSave
    );

    setEditorMessage(
      editingId
        ? `Updated catalog entry${syncLiveOnSave ? ' and synced live to all users.' : '.'}`
        : `Published new catalog entry${syncLiveOnSave ? ' live to all users.' : '.'}`
    );
    setEditingId(null);
    setDraft(createEmptyDraft());
    setSection('catalog');
  };

  const handleSaveGithubConfig = async (e: FormEvent) => {
    e.preventDefault();
    setGithubSyncing(true);
    setGithubFeedback(null);
    try {
      const res = await fetch(apiUrl('/api/github/config'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          githubRepo: githubRepoInput.trim(),
          githubBranch: githubBranchInput.trim() || 'main',
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        updated?: boolean;
        release?: AppReleaseInfo;
        statusText?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not save GitHub configuration.');
      }
      if (data.updated && data.release) {
        onReleasePublished?.(data.release);
      }
      setGithubFeedback({
        ok: true,
        text: data.statusText || 'GitHub Auto-OTA connected!',
      });
    } catch (err) {
      setGithubFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'GitHub config failed.',
      });
    } finally {
      setGithubSyncing(false);
    }
  };

  const handleSyncGithubNow = async (forceBroadcast = false) => {
    setGithubSyncing(true);
    setGithubFeedback(null);
    try {
      const res = await fetch(apiUrl('/api/github/sync'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: forceBroadcast }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        updated?: boolean;
        release?: AppReleaseInfo;
        statusText?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'GitHub sync failed.');
      }
      if (data.updated && data.release) {
        onReleasePublished?.(data.release);
      }
      setGithubFeedback({
        ok: true,
        text: data.statusText || 'Checked GitHub repository.',
      });
    } catch (err) {
      setGithubFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'GitHub sync failed.',
      });
    } finally {
      setGithubSyncing(false);
    }
  };

  const handlePublishAppUpdate = async (e: FormEvent) => {
    e.preventDefault();
    setRelSubmitting(true);
    setRelFeedback(null);
    try {
      const res = await fetch(apiUrl('/api/app-update'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: relVersion.trim() || OPENFRAME_APP_VERSION,
          title: relTitle.trim(),
          notes: relNotes.trim(),
          apkUrl: relApkUrl.trim() || undefined,
          forceUpdate: relForceUpdate,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        release?: AppReleaseInfo;
        onlineUsersNotified?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.release) {
        throw new Error(data.error || 'Could not publish update.');
      }
      onReleasePublished?.(data.release);
      setRelFeedback({
        ok: true,
        text: `Update v${data.release.version} (Build #${data.release.buildNumber}) pushed live! ${
          data.onlineUsersNotified ?? 0
        } connected users locked until they update, and APK users apply it inside the app with zero reinstall.`,
      });
    } catch (err) {
      setRelFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to push update.',
      });
    } finally {
      setRelSubmitting(false);
    }
  };

  const handleEditExisting = (item: VideoItem) => {
    setEditingId(item.id);
    setDraft(item);
    setEditorMessage(null);
    setEditorError(null);
    setSection('editor');
  };

  const filteredCatalog = videos.filter((v) => {
    if (!adminSearch.trim()) return true;
    const q = adminSearch.toLowerCase();
    return (
      v.title.toLowerCase().includes(q) ||
      (v.imdbId ?? '').toLowerCase().includes(q) ||
      v.category.toLowerCase().includes(q)
    );
  });

  const publishedCount = videos.filter((v) => v.published).length;
  const totalServers = videos.reduce((sum, v) => sum + v.servers.length, 0);
  const totalDownloads = videos.reduce((sum, v) => sum + v.downloads.length, 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Catalog Admin Panel
          </h1>
          <p className="text-sm text-zinc-400">
            Import IMDb/public metadata via API, attach multiple iframe servers and open-license
            downloads, and manage your catalog locally.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenFeedManager}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800 whitespace-nowrap shrink-0 self-start"
        >
          <Database className="h-4 w-4 text-rose-400" aria-hidden="true" />
          <span>Backup / Export JSON</span>
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Total Titles</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-white">{videos.length}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Published</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-400">
            {publishedCount}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Embed Servers</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-white">{totalServers}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Download Mirrors</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-white">{totalDownloads}</p>
        </div>
      </div>

      {/* Section Tabs */}
      <div
        className="flex flex-wrap items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1 w-fit"
        role="tablist"
        aria-label="Admin sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={section === 'importer'}
          onClick={() => setSection('importer')}
          className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            section === 'importer' ? 'bg-rose-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          1. IMDb / API Importer
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'editor'}
          onClick={() => {
            setSection('editor');
          }}
          className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            section === 'editor' ? 'bg-rose-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          2. {editingId ? 'Edit Title' : 'Add / Edit Title'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'catalog'}
          onClick={() => setSection('catalog')}
          className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            section === 'catalog' ? 'bg-rose-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          3. Manage Catalog ({videos.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'updates'}
          onClick={() => setSection('updates')}
          className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            section === 'updates' ? 'bg-rose-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
          <span>4. Push Live App Update</span>
        </button>
      </div>

      {/* TAB 1: IMDb / Public API Importer */}
      {section === 'importer' && (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 sm:p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">
              Import Movie or Series via IMDb ID / Title Search
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Queries TVmaze (free IMDb lookup) and Internet Archive (public-domain movies &amp;
              direct embeds) immediately, plus OMDb and TMDb automatically if `OMDB_API_KEY` or
              `TMDB_API_KEY` is added in Settings &gt; Secrets.
            </p>
          </div>

          <form onSubmit={handleMetadataSearch} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              <input
                type="text"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                placeholder="Enter IMDb ID (e.g. tt0944947) or title (e.g. Sintel, Cosmos, Metropolis)"
                className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-950 pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={lookupLoading || !lookupQuery.trim()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {lookupLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{lookupLoading ? 'Fetching API...' : 'Lookup Metadata'}</span>
            </button>
          </form>

          {apiInfo && (
            <p className="text-xs text-zinc-400">
              Active APIs: TVmaze IMDb + Internet Archive
              {apiInfo.omdb ? ' + OMDb (IMDb)' : ''}
              {apiInfo.tmdb ? ' + TMDb' : ''}
            </p>
          )}

          {lookupError && (
            <p className="text-xs text-amber-300" role="alert">
              {lookupError}
            </p>
          )}

          {lookupResults.length > 0 && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {lookupResults.map((res, idx) => (
                <div
                  key={`${res.source}-${res.title}-${idx}`}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                      <span className="font-medium text-rose-400">{res.source}</span>
                      <span className="font-mono-tabular">
                        {res.year}
                        {res.rating ? ` · ★ ${res.rating}` : ''}
                        {res.imdbId ? ` · ${res.imdbId}` : ''}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-white">{res.title}</h3>
                    <p className="text-xs text-zinc-400 line-clamp-3 leading-relaxed">
                      {res.description || 'No synopsis returned by API.'}
                    </p>
                    {res.suggestedServers.length > 0 && (
                      <p className="text-[11px] text-emerald-400">
                        Includes {res.suggestedServers.length} embed server &amp;{' '}
                        {res.suggestedDownloads.length} open download link
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleLoadResultToEditor(res)}
                    className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Load into Editor</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Add / Edit Title Form */}
      {section === 'editor' && (
        <form
          onSubmit={handleSaveDraft}
          className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 sm:p-6 space-y-6"
        >
          <div className="flex items-center justify-between gap-3 border-b border-zinc-800 pb-4">
            <h2 className="text-base font-semibold text-white">
              {editingId ? `Editing: ${draft.title}` : 'Create New Title Entry'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setDraft(createEmptyDraft());
                }}
                className="text-xs text-zinc-400 hover:text-zinc-200 underline underline-offset-4"
              >
                Reset to New Entry
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Title</label>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="Movie or Series Title"
                className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Year</label>
              <input
                type="text"
                value={draft.year}
                onChange={(e) => setDraft({ ...draft, year: e.target.value })}
                placeholder="2026"
                className="font-mono-tabular w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Category</label>
              <select
                value={draft.category}
                onChange={(e) =>
                  setDraft({ ...draft, category: e.target.value as VideoCategory })
                }
                className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">IMDb ID</label>
              <input
                type="text"
                value={draft.imdbId ?? ''}
                onChange={(e) => setDraft({ ...draft, imdbId: e.target.value })}
                placeholder="tt1727587"
                className="font-mono-tabular w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">IMDb Rating</label>
              <input
                type="text"
                value={draft.rating ?? ''}
                onChange={(e) => setDraft({ ...draft, rating: e.target.value })}
                placeholder="7.8"
                className="font-mono-tabular w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Runtime</label>
              <input
                type="text"
                value={draft.duration}
                onChange={(e) => setDraft({ ...draft, duration: e.target.value })}
                placeholder="15m"
                className="font-mono-tabular w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Director</label>
              <input
                type="text"
                value={draft.director ?? ''}
                onChange={(e) => setDraft({ ...draft, director: e.target.value })}
                placeholder="Director name"
                className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Cast</label>
              <input
                type="text"
                value={draft.cast ?? ''}
                onChange={(e) => setDraft({ ...draft, cast: e.target.value })}
                placeholder="Actor 1, Actor 2"
                className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Poster Image URL (HTTPS, Optional)
              </label>
              <input
                type="url"
                value={draft.posterUrl ?? ''}
                onChange={(e) => setDraft({ ...draft, posterUrl: e.target.value })}
                placeholder="https://..."
                className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Synopsis</label>
              <textarea
                rows={2}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="Brief storyline description..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Multi-Server Embeds Builder */}
          <div className="border-t border-zinc-800 pt-5 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Server className="h-4 w-4 text-rose-400" aria-hidden="true" />
              <span>Embed Servers ({draft.servers.length})</span>
            </h3>

            {draft.servers.length > 0 && (
              <div className="space-y-2">
                {draft.servers.map((srv) => (
                  <div
                    key={srv.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-100">
                        {srv.label} ({srv.quality || 'HD'})
                      </p>
                      <p className="font-mono-tabular text-[11px] text-zinc-400 truncate">
                        {srv.embedUrl}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          servers: prev.servers.filter((s) => s.id !== srv.id),
                        }))
                      }
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-rose-400"
                      aria-label={`Remove ${srv.label}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <input
                type="text"
                value={newServerLabel}
                onChange={(e) => setNewServerLabel(e.target.value)}
                placeholder="Server 1 · HD Stream"
                className="sm:col-span-3 min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
              <input
                type="text"
                value={newServerQuality}
                onChange={(e) => setNewServerQuality(e.target.value)}
                placeholder="1080p"
                className="sm:col-span-2 min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
              <input
                type="text"
                value={newServerInput}
                onChange={(e) => setNewServerInput(e.target.value)}
                placeholder="Stream URL, .mp4 link, or <iframe> code"
                className="sm:col-span-5 min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddServerToDraft}
                className="sm:col-span-2 min-h-[42px] rounded-xl border border-zinc-700 bg-zinc-800 px-3 text-xs font-medium text-white hover:bg-zinc-700 whitespace-nowrap"
              >
                + Add Server
              </button>
            </div>
          </div>

          {/* Open-License Downloads Builder */}
          <div className="border-t border-zinc-800 pt-5 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Download className="h-4 w-4 text-rose-400" aria-hidden="true" />
              <span>Open-License Download Links ({draft.downloads.length})</span>
            </h3>

            {draft.downloads.length > 0 && (
              <div className="space-y-2">
                {draft.downloads.map((dl) => (
                  <div
                    key={dl.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-100">
                        {dl.label} · {dl.quality} · {dl.format} · {dl.license}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-zinc-400 truncate">
                        {dl.url}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          downloads: prev.downloads.filter((d) => d.id !== dl.id),
                        }))
                      }
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-rose-400"
                      aria-label={`Remove ${dl.label}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <input
                type="text"
                value={newDlLabel}
                onChange={(e) => setNewDlLabel(e.target.value)}
                placeholder="Label"
                className="sm:col-span-3 min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
              <input
                type="text"
                value={newDlQuality}
                onChange={(e) => setNewDlQuality(e.target.value)}
                placeholder="1080p"
                className="sm:col-span-2 min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
              <input
                type="text"
                value={newDlFormat}
                onChange={(e) => setNewDlFormat(e.target.value)}
                placeholder="MP4"
                className="sm:col-span-2 min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
              <input
                type="text"
                value={newDlLicense}
                onChange={(e) => setNewDlLicense(e.target.value)}
                placeholder="CC-BY 4.0"
                className="sm:col-span-2 min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
              <input
                type="url"
                value={newDlUrl}
                onChange={(e) => setNewDlUrl(e.target.value)}
                placeholder="https://archive.org/..."
                className="sm:col-span-3 min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleAddDownloadToDraft}
              className="min-h-[40px] rounded-xl border border-zinc-700 bg-zinc-800 px-4 text-xs font-medium text-white hover:bg-zinc-700"
            >
              + Add Download Link
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800 pt-4">
            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.published}
                  onChange={(e) => setDraft({ ...draft, published: e.target.checked })}
                  className="accent-rose-600 h-4 w-4"
                />
                <span>Published on Home</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draft.featured)}
                  onChange={(e) => setDraft({ ...draft, featured: e.target.checked })}
                  className="accent-rose-600 h-4 w-4"
                />
                <span>Featured Hero Banner</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-emerald-300">
                <input
                  type="checkbox"
                  checked={syncLiveOnSave}
                  onChange={(e) => setSyncLiveOnSave(e.target.checked)}
                  className="accent-emerald-500 h-4 w-4"
                />
                <span>Push Live to All Users</span>
              </label>
            </div>

            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-6 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{editingId ? 'Save Changes' : 'Publish Entry'}</span>
            </button>
          </div>

          {editorError && (
            <p className="text-xs text-rose-400" role="alert">
              {editorError}
            </p>
          )}
          {editorMessage && <p className="text-xs text-emerald-400">{editorMessage}</p>}
        </form>
      )}

      {/* TAB 3: Manage Catalog Table */}
      {section === 'catalog' && (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              <input
                type="search"
                value={adminSearch}
                onChange={(e) => setAdminSearch(e.target.value)}
                placeholder="Filter catalog by title, IMDb ID, or genre..."
                className="w-full min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 pl-10 pr-4 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setDraft(createEmptyDraft());
                setSection('editor');
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap shrink-0 self-start"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New Title</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 text-zinc-400">
                <tr>
                  <th className="py-3 pr-4 font-medium">Title</th>
                  <th className="py-3 px-3 font-medium">Year / IMDb</th>
                  <th className="py-3 px-3 font-medium">Category</th>
                  <th className="py-3 px-3 font-medium">Servers</th>
                  <th className="py-3 px-3 font-medium">Downloads</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="py-3 pl-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredCatalog.map((item) => (
                  <tr key={item.id} className="hover:bg-zinc-950/40">
                    <td className="py-3 pr-4 font-medium text-zinc-100 max-w-[220px] truncate">
                      {item.title}
                    </td>
                    <td className="py-3 px-3 font-mono-tabular text-zinc-400 whitespace-nowrap">
                      {item.year}
                      {item.imdbId ? ` · ${item.imdbId}` : ''}
                    </td>
                    <td className="py-3 px-3 text-zinc-300 whitespace-nowrap">{item.category}</td>
                    <td className="py-3 px-3 font-mono-tabular text-zinc-300">
                      {item.servers.length}
                    </td>
                    <td className="py-3 px-3 font-mono-tabular text-zinc-300">
                      {item.downloads.length}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={
                          item.published ? 'text-emerald-400 font-medium' : 'text-zinc-500'
                        }
                      >
                        {item.published ? 'Published' : 'Draft'}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleFeatured(item.id)}
                          title="Set as Hero Featured"
                          aria-label={`Feature ${item.title}`}
                          className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-zinc-800 ${
                            item.featured ? 'text-amber-400' : 'text-zinc-500'
                          }`}
                        >
                          <Star
                            className={`h-4 w-4 ${item.featured ? 'fill-current' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePublished(item.id)}
                          title={item.published ? 'Unpublish' : 'Publish'}
                          aria-label={`Toggle publish for ${item.title}`}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          {item.published ? (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditExisting(item)}
                          title="Edit"
                          aria-label={`Edit ${item.title}`}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white"
                        >
                          <Edit3 className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteVideo(item.id)}
                          title="Delete"
                          aria-label={`Delete ${item.title}`}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: Push Live App & Feature Update Broadcast */}
      {section === 'updates' && (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 sm:p-6 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-800 pb-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Rocket className="h-4.5 w-4.5 text-rose-500" aria-hidden="true" />
                <span>Live App &amp; Feature Update Broadcast</span>
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Push new feature announcements, UI updates, or an updated Android APK link directly to all users. Movies &amp; TV shows published in Admin or Add Stream sync automatically without any reinstall.
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs font-mono-tabular text-zinc-300 shrink-0">
              <div>
                Live Build: <span className="text-emerald-400 font-semibold">v{currentRelease?.version || OPENFRAME_APP_VERSION} (#{currentRelease?.buildNumber || 21})</span>
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">
                Online Users Connected: <span className="text-white font-semibold">{onlineUsersCount}</span>
              </div>
            </div>
          </div>

          <form onSubmit={handlePublishAppUpdate} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Version Number
                </label>
                <input
                  type="text"
                  value={relVersion}
                  onChange={(e) => setRelVersion(e.target.value)}
                  placeholder="2.2.0"
                  required
                  className="font-mono-tabular w-full min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Update Headline
                </label>
                <input
                  type="text"
                  value={relTitle}
                  onChange={(e) => setRelTitle(e.target.value)}
                  placeholder="Added Bigg Boss Live & New Hindi Movies"
                  required
                  className="w-full min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                What&apos;s New (Visible to All Users on Update Banner)
              </label>
              <textarea
                rows={3}
                value={relNotes}
                onChange={(e) => setRelNotes(e.target.value)}
                placeholder="Describe new features, TV shows, movies, or improvements..."
                required
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Optional Updated Android APK Download URL (HTTPS only, for native APK upgrades)
              </label>
              <input
                type="url"
                value={relApkUrl}
                onChange={(e) => setRelApkUrl(e.target.value)}
                placeholder="https://github.com/.../releases/latest/download/OpenFrame.apk"
                className="w-full min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-sm text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={relForceUpdate}
                  onChange={(e) => setRelForceUpdate(e.target.checked)}
                  className="accent-rose-600 h-4 w-4"
                />
                <span>Mandatory Update Lock (APK chalne ke liye user ko Update Now dabana hoga)</span>
              </label>

              <button
                type="submit"
                disabled={relSubmitting}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-6 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
              >
                {relSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Rocket className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{relSubmitting ? 'Broadcasting...' : 'Push Mandatory In-App Update'}</span>
              </button>
            </div>

            {relFeedback && (
              <p
                role="status"
                className={`text-xs rounded-xl border px-3.5 py-2.5 ${
                  relFeedback.ok
                    ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                }`}
              >
                {relFeedback.text}
              </p>
            )}
          </form>

          <div className="border-t border-zinc-800 pt-5 space-y-3">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-white">
                GitHub Auto-OTA Sync (Git Push = Auto Update Inside APK)
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Connect your GitHub repository below. Whenever you push code changes to GitHub, CinePulse builds the live web bundle on branch <span className="font-mono-tabular text-zinc-200">ota-dist</span> and pushes an automatic in-app update to every user&apos;s APK without reinstalling.
              </p>
            </div>

            <form onSubmit={handleSaveGithubConfig} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={githubRepoInput}
                onChange={(e) => setGithubRepoInput(e.target.value)}
                placeholder="owner/repo (e.g. username/cinepulse)"
                className="sm:col-span-6 min-h-[40px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
              <input
                type="text"
                value={githubBranchInput}
                onChange={(e) => setGithubBranchInput(e.target.value)}
                placeholder="main"
                className="sm:col-span-2 min-h-[40px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={githubSyncing}
                className="sm:col-span-2 min-h-[40px] rounded-xl bg-zinc-800 px-3 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 whitespace-nowrap"
              >
                Save Repo
              </button>
              <button
                type="button"
                disabled={githubSyncing}
                onClick={() => void handleSyncGithubNow(true)}
                className="sm:col-span-2 min-h-[40px] rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
              >
                {githubSyncing ? 'Syncing...' : 'Sync GitHub'}
              </button>
            </form>

            {githubFeedback && (
              <p
                role="status"
                className={`text-xs rounded-xl border px-3 py-2 ${
                  githubFeedback.ok
                    ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                }`}
              >
                {githubFeedback.text}
              </p>
            )}
          </div>

          <div className="border-t border-zinc-800 pt-5 space-y-2.5">
            <h3 className="text-xs font-semibold text-white">
              APK Cloud Backend URL (For Native Android App Sync)
            </h3>
            <p className="text-[11px] text-zinc-400">
              Your installed Android APKs connect here for live streams, Watch Party, and instant OTA updates without rebuilding the APK.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={backendOriginInput}
                onChange={(e) => setBackendOriginInput(e.target.value)}
                placeholder="https://your-cinepulse-server.run.app"
                className="flex-1 min-h-[40px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setSavedBackendOrigin(backendOriginInput);
                  setBackendSavedMsg('Backend server URL saved. Reloading catalog...');
                  window.setTimeout(() => setBackendSavedMsg(null), 4000);
                }}
                className="min-h-[40px] rounded-xl border border-zinc-700 bg-zinc-800 px-4 text-xs font-semibold text-white hover:bg-zinc-700 whitespace-nowrap"
              >
                Save Server URL
              </button>
            </div>
            {backendSavedMsg && <p className="text-xs text-emerald-400">{backendSavedMsg}</p>}
          </div>
        </section>
      )}
    </div>
  );
}
