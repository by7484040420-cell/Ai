import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Film,
  Languages,
  Link2,
  LogIn,
  Maximize2,
  MessageCircle,
  Mic,
  MicOff,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  Share2,
  SlidersHorizontal,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { VideoItem } from '../types/video.ts';
import { parseEmbedInput } from '../utils/embedParser.ts';
import {
  computeLipSyncRate,
  DEMO_SINTEL_CUES,
  getBcp47ForLang,
  getVoicePitchForSpeaker,
  parseSrtOrVtt,
  pickDeviceVoice,
  STARTER_BASE_ENGLISH_CUES,
  translateSubtitleCues,
  WATCH_LANGUAGES,
  type SubtitleCue,
} from '../utils/onDeviceDub.ts';

function formatClockTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface PartyMember {
  peerId: string;
  name: string;
  color: string;
  micEnabled: boolean;
  camEnabled: boolean;
  joinedAt: number;
}

interface PartyChatMessage {
  id: string;
  peerId: string;
  senderName: string;
  senderColor: string;
  text: string;
  createdAt: number;
}

interface WatchPartyRoomProps {
  catalogVideos: VideoItem[];
  initialVideo?: VideoItem | null;
  initialRoomCode?: string | null;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function getOrCreatePeerId(): string {
  try {
    const existing = sessionStorage.getItem('openframe_party_peer_id');
    if (existing) return existing;
    const created = `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    sessionStorage.setItem('openframe_party_peer_id', created);
    return created;
  } catch {
    return `u-${Date.now().toString(36)}`;
  }
}

export function WatchPartyRoom({
  catalogVideos,
  initialVideo,
  initialRoomCode,
}: WatchPartyRoomProps) {
  const defaultMovie = useMemo(() => {
    if (initialVideo && initialVideo.servers.length > 0) return initialVideo;
    return (
      catalogVideos.find((v) => v.servers.some((s) => s.kind === 'video')) ??
      catalogVideos[0] ??
      null
    );
  }, [catalogVideos, initialVideo]);

  const [myPeerId] = useState<string>(getOrCreatePeerId);
  const [displayName, setDisplayName] = useState<string>(() => {
    try {
      return localStorage.getItem('openframe_party_name') || 'Viewer';
    } catch {
      return 'Viewer';
    }
  });
  const [roomCodeInput, setRoomCodeInput] = useState<string>(() =>
    initialRoomCode ? initialRoomCode.toUpperCase() : makeRoomCode()
  );
  const [activeRoomId, setActiveRoomId] = useState<string>(() =>
    initialRoomCode ? initialRoomCode.toUpperCase() : roomCodeInput
  );

  // Compact drawers so Movie + Call + Live Chat are all visible on mobile without scrolling
  const [showRoomSetup, setShowRoomSetup] = useState(false);
  const [showMediaOptions, setShowMediaOptions] = useState(false);
  const [showChatOverlay, setShowChatOverlay] = useState(true);

  const [connState, setConnState] = useState<'connecting' | 'connected' | 'disconnected'>(
    'connecting'
  );
  const [partyError, setPartyError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Authoritative synced room media state
  const [roomVideoId, setRoomVideoId] = useState<string>(defaultMovie?.id ?? 'open-sintel');
  const [roomVideoTitle, setRoomVideoTitle] = useState<string>(defaultMovie?.title ?? 'Sintel');
  const [roomEmbedUrl, setRoomEmbedUrl] = useState<string>(
    defaultMovie?.servers[0]?.embedUrl ?? '/api/dub/demo-video.mp4'
  );
  const [roomKind, setRoomKind] = useState<'video' | 'iframe'>(
    defaultMovie?.servers[0]?.kind ?? 'video'
  );

  const [members, setMembers] = useState<PartyMember[]>([]);
  const [messages, setMessages] = useState<PartyChatMessage[]>([]);
  const [typingPeers, setTypingPeers] = useState<Record<string, string>>({});
  const [chatInput, setChatInput] = useState('');

  // Voice + Video Call state (WebRTC P2P Mesh)
  const [micEnabled, setMicEnabled] = useState(false);
  const [camEnabled, setCamEnabled] = useState(false);
  const [localPreviewStream, setLocalPreviewStream] = useState<MediaStream | null>(null);
  const [voiceMuteOutput, setVoiceMuteOutput] = useState(false);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  // Personal in-room dubbing language
  const [selectedLang, setSelectedLang] = useState('en');
  const [translatedCache, setTranslatedCache] = useState<Record<string, SubtitleCue[]>>({});
  const [translatingLang, setTranslatingLang] = useState<string | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [movieMuted, setMovieMuted] = useState(false);

  // Full Display Watch Party state (Side Chat + Incoming SMS Popups + Resizable S/M/L Call Faces)
  const [isFullDisplay, setIsFullDisplay] = useState(false);
  const [fullDisplayChatOpen, setFullDisplayChatOpen] = useState(false);
  const [showFacesInFullDisplay, setShowFacesInFullDisplay] = useState(true);
  const [faceSize, setFaceSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [unreadFullDisplayCount, setUnreadFullDisplayCount] = useState(0);
  const [toastMessages, setToastMessages] = useState<PartyChatMessage[]>([]);

  // Custom Direct Link or <iframe> input inside Watch Party
  const [customLinkInput, setCustomLinkInput] = useState('');
  const [customTitleInput, setCustomTitleInput] = useState('');
  const [customLinkError, setCustomLinkError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const usedNativeFullscreenRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const fullChatBottomRef = useRef<HTMLDivElement | null>(null);
  const fullChatInputRef = useRef<HTMLInputElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const isRemoteSyncRef = useRef(false);
  const typingTimerRef = useRef<number | null>(null);
  const lastCueIdxRef = useRef<number>(-1);
  const reconnectTimerRef = useRef<number | null>(null);
  const pendingStateRef = useRef<{ isPlaying: boolean; currentTime: number } | null>(null);
  const membersRef = useRef<PartyMember[]>([]);
  const isFullDisplayRef = useRef(false);
  const fullDisplayChatOpenRef = useRef(false);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    isFullDisplayRef.current = isFullDisplay;
  }, [isFullDisplay]);

  useEffect(() => {
    fullDisplayChatOpenRef.current = fullDisplayChatOpen;
    if (fullDisplayChatOpen) {
      setUnreadFullDisplayCount(0);
      setToastMessages([]);
    }
  }, [fullDisplayChatOpen]);

  useEffect(() => {
    try {
      localStorage.setItem('openframe_party_name', displayName);
    } catch {
      // Ignore storage errors
    }
  }, [displayName]);

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('party', activeRoomId);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore URL update errors
    }
  }, [activeRoomId]);

  const inviteUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.searchParams.set('party', activeRoomId);
    return url.toString();
  }, [activeRoomId]);

  const whatsappHref = useMemo(() => {
    const text = `Join my Watch Party on OpenFrame!\nMovie: ${roomVideoTitle}\nRoom Code: ${activeRoomId}\nTap to watch, video call & chat together: ${inviteUrl}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [roomVideoTitle, activeRoomId, inviteUrl]);

  const activeCatalogItem = useMemo(
    () => catalogVideos.find((v) => v.id === roomVideoId) ?? null,
    [catalogVideos, roomVideoId]
  );

  const activeCues: SubtitleCue[] | null = useMemo(() => {
    if (selectedLang === 'en' || roomKind !== 'video') return null;
    if (roomVideoId === 'open-sintel' && DEMO_SINTEL_CUES[selectedLang]) {
      return DEMO_SINTEL_CUES[selectedLang];
    }
    return translatedCache[`${roomVideoId}:${selectedLang}`] ?? null;
  }, [selectedLang, roomKind, roomVideoId, translatedCache]);

  const activeSubtitle = useMemo(() => {
    if (!activeCues) return null;
    return (
      activeCues.find(
        (c) => currentTimeSec >= c.startSec - 0.08 && currentTimeSec <= c.endSec + 0.4
      ) ?? null
    );
  }, [activeCues, currentTimeSec]);

  const cleanupPeerConnection = useCallback((remotePeerId: string) => {
    const pc = peerConnectionsRef.current.get(remotePeerId);
    if (pc) {
      pc.close();
      peerConnectionsRef.current.delete(remotePeerId);
    }
    setRemoteStreams((prev) => {
      if (!prev[remotePeerId]) return prev;
      const next = { ...prev };
      delete next[remotePeerId];
      return next;
    });
  }, []);

  const cleanupAllRtc = useCallback(() => {
    for (const id of Array.from(peerConnectionsRef.current.keys())) {
      cleanupPeerConnection(id);
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    setLocalPreviewStream(null);
    setMicEnabled(false);
    setCamEnabled(false);
  }, [cleanupPeerConnection]);

  const getOrCreatePeerConnection = useCallback(
    (remotePeerId: string): RTCPeerConnection => {
      const existing = peerConnectionsRef.current.get(remotePeerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'rtc:signal',
              targetPeerId: remotePeerId,
              signalType: 'ice',
              payload: event.candidate,
            })
          );
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0];
        if (stream) {
          setRemoteStreams((prev) => ({
            ...prev,
            [remotePeerId]: new MediaStream(stream.getTracks()),
          }));
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeerConnection(remotePeerId);
        }
      };

      peerConnectionsRef.current.set(remotePeerId, pc);
      return pc;
    },
    [cleanupPeerConnection]
  );

  const callPeer = useCallback(
    async (remotePeerId: string) => {
      try {
        const pc = getOrCreatePeerConnection(remotePeerId);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await pc.setLocalDescription(offer);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'rtc:signal',
              targetPeerId: remotePeerId,
              signalType: 'offer',
              payload: offer,
            })
          );
        }
      } catch {
        // Ignore transient signaling errors
      }
    },
    [getOrCreatePeerConnection]
  );

  const syncLocalTracksToPeers = useCallback(
    async (stream: MediaStream | null) => {
      for (const member of membersRef.current) {
        if (member.peerId === myPeerId) continue;
        const pc = getOrCreatePeerConnection(member.peerId);
        const senders = pc.getSenders();

        if (stream) {
          for (const track of stream.getTracks()) {
            const existingSender = senders.find((s) => s.track?.kind === track.kind);
            if (existingSender) {
              await existingSender.replaceTrack(track);
            } else {
              pc.addTrack(track, stream);
            }
          }
        }
        await callPeer(member.peerId);
      }
    },
    [myPeerId, getOrCreatePeerConnection, callPeer]
  );

  const applyVideoSyncFromServer = useCallback((isPlaying: boolean, currentTime: number) => {
    const el = videoRef.current;
    if (!el) {
      pendingStateRef.current = { isPlaying, currentTime };
      return;
    }

    isRemoteSyncRef.current = true;
    if (Math.abs(el.currentTime - currentTime) > 1.1) {
      el.currentTime = currentTime;
    }
    if (isPlaying && el.paused) {
      void el.play().catch(() => {
        setSyncNotice('Tap Play once on your phone so playback sync can start.');
      });
    } else if (!isPlaying && !el.paused) {
      el.pause();
    }
    window.setTimeout(() => {
      isRemoteSyncRef.current = false;
    }, 350);
  }, []);

  // Connect & auto-reconnect to /ws/watch-party
  useEffect(() => {
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      setConnState('connecting');
      setPartyError(null);

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/watch-party`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        setConnState('connected');
        const snapVideo = catalogVideos.find((v) => v.id === roomVideoId) ?? defaultMovie;
        const snapServer =
          snapVideo?.servers.find((s) => s.kind === 'video') ?? snapVideo?.servers[0];
        ws.send(
          JSON.stringify({
            type: 'party:join',
            roomId: activeRoomId,
            peerId: myPeerId,
            name: displayName.trim() || 'Viewer',
            micEnabled,
            camEnabled,
            videoSnapshot: snapVideo
              ? {
                  videoId: snapVideo.id,
                  videoTitle: snapVideo.title,
                  embedUrl: snapServer?.embedUrl ?? '/api/dub/demo-video.mp4',
                  kind: snapServer?.kind ?? 'video',
                }
              : undefined,
          })
        );
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'party:error') {
          setPartyError(typeof msg.error === 'string' ? msg.error : 'Unable to join room.');
          return;
        }

        if (type === 'party:state') {
          if (typeof msg.videoId === 'string') setRoomVideoId(msg.videoId);
          if (typeof msg.videoTitle === 'string') setRoomVideoTitle(msg.videoTitle);
          if (typeof msg.embedUrl === 'string') setRoomEmbedUrl(msg.embedUrl);
          if (msg.kind === 'video' || msg.kind === 'iframe') setRoomKind(msg.kind);

          const nextMembers = Array.isArray(msg.members) ? (msg.members as PartyMember[]) : [];
          setMembers(nextMembers);
          if (Array.isArray(msg.messages)) {
            setMessages(msg.messages as PartyChatMessage[]);
          }

          if (typeof msg.isPlaying === 'boolean' && typeof msg.currentTime === 'number') {
            applyVideoSyncFromServer(msg.isPlaying, msg.currentTime);
          }

          if (localStreamRef.current) {
            for (const m of nextMembers) {
              if (m.peerId !== myPeerId && myPeerId < m.peerId) {
                void callPeer(m.peerId);
              }
            }
          }
          return;
        }

        if (type === 'party:presence') {
          const nextMembers = Array.isArray(msg.members) ? (msg.members as PartyMember[]) : [];
          setMembers(nextMembers);

          const activeSet = new Set(nextMembers.map((m) => m.peerId));
          for (const existingPeerId of Array.from(peerConnectionsRef.current.keys())) {
            if (!activeSet.has(existingPeerId)) {
              cleanupPeerConnection(existingPeerId);
            }
          }
          if (localStreamRef.current) {
            for (const m of nextMembers) {
              if (
                m.peerId !== myPeerId &&
                myPeerId < m.peerId &&
                !peerConnectionsRef.current.has(m.peerId)
              ) {
                void callPeer(m.peerId);
              }
            }
          }
          return;
        }

        if (type === 'video:sync') {
          if (typeof msg.videoId === 'string') setRoomVideoId(msg.videoId);
          if (typeof msg.videoTitle === 'string') setRoomVideoTitle(msg.videoTitle);
          if (typeof msg.embedUrl === 'string') setRoomEmbedUrl(msg.embedUrl);
          if (msg.kind === 'video' || msg.kind === 'iframe') setRoomKind(msg.kind);

          if (typeof msg.byName === 'string') {
            setSyncNotice(`${msg.byName} synced playback`);
          }
          if (typeof msg.isPlaying === 'boolean' && typeof msg.currentTime === 'number') {
            applyVideoSyncFromServer(msg.isPlaying, msg.currentTime);
          }
          return;
        }

        if (type === 'chat:message' && msg.message) {
          const incoming = msg.message as PartyChatMessage;
          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
          );
          if (isFullDisplayRef.current && !fullDisplayChatOpenRef.current) {
            if (incoming.peerId !== myPeerId) {
              setUnreadFullDisplayCount((c) => c + 1);
            }
            setToastMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev.slice(-2), incoming]
            );
            window.setTimeout(() => {
              setToastMessages((prev) => prev.filter((m) => m.id !== incoming.id));
            }, 6000);
          }
          setTypingPeers((prev) => {
            if (!prev[incoming.peerId]) return prev;
            const next = { ...prev };
            delete next[incoming.peerId];
            return next;
          });
          return;
        }

        if (type === 'chat:typing' && typeof msg.peerId === 'string') {
          const peer = msg.peerId;
          const name = typeof msg.name === 'string' ? msg.name : 'Someone';
          const isTyping = Boolean(msg.isTyping);
          setTypingPeers((prev) => {
            const next = { ...prev };
            if (isTyping) next[peer] = name;
            else delete next[peer];
            return next;
          });
          return;
        }

        if (type === 'rtc:signal' && typeof msg.fromPeerId === 'string') {
          const fromPeerId = msg.fromPeerId;
          const signalType = msg.signalType;
          try {
            const pc = getOrCreatePeerConnection(fromPeerId);
            if (signalType === 'offer' && msg.payload) {
              await pc.setRemoteDescription(
                new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit)
              );
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              ws.send(
                JSON.stringify({
                  type: 'rtc:signal',
                  targetPeerId: fromPeerId,
                  signalType: 'answer',
                  payload: answer,
                })
              );
            } else if (signalType === 'answer' && msg.payload) {
              await pc.setRemoteDescription(
                new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit)
              );
            } else if (signalType === 'ice' && msg.payload) {
              await pc.addIceCandidate(new RTCIceCandidate(msg.payload as RTCIceCandidateInit));
            }
          } catch {
            // Ignore stale signaling race
          }
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setConnState('disconnected');
        reconnectTimerRef.current = window.setTimeout(connect, 2500);
      };
    };

    connect();
    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoomId, myPeerId]);

  useEffect(() => {
    return () => {
      cleanupAllRtc();
      window.speechSynthesis?.cancel();
    };
  }, [cleanupAllRtc]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    if (fullDisplayChatOpen) {
      fullChatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, fullDisplayChatOpen]);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && usedNativeFullscreenRef.current) {
        usedNativeFullscreenRef.current = false;
        setIsFullDisplay(false);
        setFullDisplayChatOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullDisplayRef.current && !document.fullscreenElement) {
        setIsFullDisplay(false);
        setFullDisplayChatOpen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const enterFullDisplay = async () => {
    setUnreadFullDisplayCount(0);
    setIsFullDisplay(true);
    const container = stageWrapperRef.current;
    if (container?.requestFullscreen) {
      try {
        await container.requestFullscreen();
        usedNativeFullscreenRef.current = true;
      } catch {
        usedNativeFullscreenRef.current = false;
      }
    }
  };

  const exitFullDisplay = () => {
    usedNativeFullscreenRef.current = false;
    setIsFullDisplay(false);
    setFullDisplayChatOpen(false);
    setUnreadFullDisplayCount(0);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  };

  const handleTogglePlayPause = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleSeekRelative = (deltaSec: number) => {
    const el = videoRef.current;
    if (!el) return;
    const maxDur = Number.isFinite(el.duration) ? el.duration : durationSec || 0;
    const target = Math.max(0, Math.min(maxDur || el.currentTime + deltaSec, el.currentTime + deltaSec));
    el.currentTime = target;
    setCurrentTimeSec(target);
  };

  const handleScrubVideo = (nextSec: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = nextSec;
    setCurrentTimeSec(nextSec);
  };

  const handleCustomLinkSubmit = (e: FormEvent) => {
    e.preventDefault();
    setCustomLinkError(null);
    const parsed = parseEmbedInput(customLinkInput);
    if (!parsed.ok) {
      setCustomLinkError(parsed.error);
      return;
    }

    const customId = `custom-${Date.now().toString(36)}`;
    const nextTitle = customTitleInput.trim() || 'Shared Watch Party Stream';
    window.speechSynthesis?.cancel();
    setSelectedLang('en');
    setRoomVideoId(customId);
    setRoomVideoTitle(nextTitle);
    setRoomEmbedUrl(parsed.embedUrl);
    setRoomKind(parsed.kind);
    setCurrentTimeSec(0);
    setDurationSec(0);
    setIsVideoPlaying(false);
    emitVideoSync(false, 0, {
      videoId: customId,
      videoTitle: nextTitle,
      embedUrl: parsed.embedUrl,
      kind: parsed.kind,
    });
    setCustomLinkInput('');
    setCustomTitleInput('');
    setShowMediaOptions(false);
    setSyncNotice(`Loaded ${parsed.kind === 'video' ? 'ad-free Direct Stream' : 'Embed Stream'} for everyone.`);
  };

  const emitVideoSync = (
    isPlaying: boolean,
    currentTime: number,
    overrideVideo?: {
      videoId: string;
      videoTitle: string;
      embedUrl: string;
      kind: 'video' | 'iframe';
    }
  ) => {
    if (isRemoteSyncRef.current) return;
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'video:sync',
        isPlaying,
        currentTime,
        ...(overrideVideo ?? {}),
      })
    );
  };

  const broadcastMediaState = (nextMic: boolean, nextCam: boolean) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'media:state',
          micEnabled: nextMic,
          camEnabled: nextCam,
        })
      );
    }
  };

  const handleToggleMic = async () => {
    setPartyError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setPartyError('Voice calling requires HTTPS camera/mic browser permission.');
      return;
    }

    const existingAudio = localStreamRef.current?.getAudioTracks() ?? [];
    if (existingAudio.length === 0) {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        const stream = localStreamRef.current ?? new MediaStream();
        for (const t of audioStream.getAudioTracks()) {
          stream.addTrack(t);
        }
        localStreamRef.current = stream;
        setLocalPreviewStream(new MediaStream(stream.getTracks()));
        setMicEnabled(true);
        broadcastMediaState(true, camEnabled);
        await syncLocalTracksToPeers(stream);
      } catch {
        setPartyError('Mic permission denied. You can still listen, video-watch, and type chat!');
      }
      return;
    }

    const nextMic = !micEnabled;
    for (const track of existingAudio) {
      track.enabled = nextMic;
    }
    setMicEnabled(nextMic);
    broadcastMediaState(nextMic, camEnabled);
  };

  const handleToggleCam = async () => {
    setPartyError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setPartyError('Video calling requires HTTPS camera browser permission.');
      return;
    }

    if (!camEnabled) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 } },
          audio: !micEnabled && (localStreamRef.current?.getAudioTracks().length ?? 0) === 0
            ? { echoCancellation: true, noiseSuppression: true }
            : false,
        });

        const stream = localStreamRef.current ?? new MediaStream();
        for (const oldVid of stream.getVideoTracks()) {
          oldVid.stop();
          stream.removeTrack(oldVid);
        }
        for (const t of camStream.getTracks()) {
          stream.addTrack(t);
        }

        const hasAudioNow = stream.getAudioTracks().some((t) => t.enabled);
        localStreamRef.current = stream;
        setLocalPreviewStream(new MediaStream(stream.getTracks()));
        setCamEnabled(true);
        if (hasAudioNow && !micEnabled) {
          setMicEnabled(true);
        }
        broadcastMediaState(hasAudioNow || micEnabled, true);
        await syncLocalTracksToPeers(stream);
      } catch {
        setPartyError('Camera permission denied. Try Voice Call or Live Chat instead.');
      }
      return;
    }

    // Turn camera off cleanly so hardware camera light shuts off
    if (localStreamRef.current) {
      for (const vidTrack of localStreamRef.current.getVideoTracks()) {
        vidTrack.stop();
        localStreamRef.current.removeTrack(vidTrack);
      }
      setLocalPreviewStream(
        localStreamRef.current.getTracks().length > 0
          ? new MediaStream(localStreamRef.current.getTracks())
          : null
      );
      for (const pc of peerConnectionsRef.current.values()) {
        const vidSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (vidSender) {
          pc.removeTrack(vidSender);
        }
      }
      await syncLocalTracksToPeers(localStreamRef.current);
    }
    setCamEnabled(false);
    broadcastMediaState(micEnabled, false);
  };

  const handleSendChat = (e?: FormEvent, quickEmoji?: string) => {
    e?.preventDefault();
    const text = (quickEmoji ?? chatInput).trim();
    if (!text || wsRef.current?.readyState !== WebSocket.OPEN) return;

    wsRef.current.send(
      JSON.stringify({
        type: 'chat:send',
        id: `msg-${myPeerId}-${Date.now().toString(36)}`,
        text,
      })
    );

    if (!quickEmoji) {
      setChatInput('');
      wsRef.current.send(JSON.stringify({ type: 'chat:typing', isTyping: false }));
    }
  };

  const handleChatInputChange = (val: string) => {
    setChatInput(val);
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'chat:typing', isTyping: val.trim().length > 0 }));
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'chat:typing', isTyping: false }));
      }
    }, 1800);
  };

  const handleRoomMovieSwitch = (videoId: string) => {
    const picked = catalogVideos.find((v) => v.id === videoId);
    if (!picked) return;
    const srv = picked.servers.find((s) => s.kind === 'video') ?? picked.servers[0];
    if (!srv) return;

    window.speechSynthesis?.cancel();
    setSelectedLang('en');
    setRoomVideoId(picked.id);
    setRoomVideoTitle(picked.title);
    setRoomEmbedUrl(srv.embedUrl);
    setRoomKind(srv.kind);
    emitVideoSync(false, 0, {
      videoId: picked.id,
      videoTitle: picked.title,
      embedUrl: srv.embedUrl,
      kind: srv.kind,
    });
  };

  const handleSelectPartyLanguage = async (langCode: string) => {
    window.speechSynthesis?.cancel();
    lastCueIdxRef.current = -1;
    if (langCode === 'en') {
      setSelectedLang('en');
      return;
    }

    const prime = new SpeechSynthesisUtterance(' ');
    prime.volume = 0;
    window.speechSynthesis?.speak(prime);

    if (roomVideoId === 'open-sintel' && DEMO_SINTEL_CUES[langCode]) {
      setSelectedLang(langCode);
      return;
    }

    const cacheKey = `${roomVideoId}:${langCode}`;
    if (!translatedCache[cacheKey]) {
      setTranslatingLang(langCode);
      try {
        let baseCues: SubtitleCue[] | null = null;
        if (activeCatalogItem?.srtUrl) {
          const srtRes = await fetch(
            `/api/dub/archive-srt?url=${encodeURIComponent(activeCatalogItem.srtUrl)}`
          );
          if (srtRes.ok) {
            baseCues = parseSrtOrVtt(await srtRes.text());
          }
        }
        if (!baseCues || baseCues.length === 0) {
          baseCues = STARTER_BASE_ENGLISH_CUES[roomVideoId] ?? null;
        }
        if (!baseCues || baseCues.length === 0) {
          setSyncNotice('No built-in subtitle track for this title; playing original audio.');
          return;
        }
        const translated = await translateSubtitleCues(baseCues, langCode);
        setTranslatedCache((prev) => ({ ...prev, [cacheKey]: translated }));
      } finally {
        setTranslatingLang(null);
      }
    }
    setSelectedLang(langCode);
  };

  const handleVideoTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    const t = el.currentTime;
    setCurrentTimeSec(t);

    if (el.paused || !activeCues || selectedLang === 'en') return;
    const idx = activeCues.findIndex(
      (cue) => t >= cue.startSec - 0.08 && t <= Math.max(cue.endSec + 0.15, cue.startSec + 1.2)
    );
    if (idx !== -1 && idx !== lastCueIdxRef.current) {
      lastCueIdxRef.current = idx;
      window.speechSynthesis?.cancel();
      const cue = activeCues[idx];
      const u = new SpeechSynthesisUtterance(cue.spokenText);
      u.lang = getBcp47ForLang(selectedLang);
      u.pitch = getVoicePitchForSpeaker(cue.speaker);
      u.rate = computeLipSyncRate(cue.spokenText, cue.startSec, cue.endSec, 1.0);
      const v = pickDeviceVoice(selectedLang, cue.speaker);
      if (v) u.voice = v;
      window.speechSynthesis?.speak(u);
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setSyncNotice(`Share this Room Code: ${activeRoomId}`);
    }
  };

  const handleJoinRoomSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = roomCodeInput.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (cleaned.length < 4) {
      setPartyError('Room code must be at least 4 letters/numbers.');
      return;
    }
    cleanupAllRtc();
    setMessages([]);
    setActiveRoomId(cleaned);
    setShowRoomSetup(false);
  };

  const typingList = Object.values(typingPeers);
  const latestTwoMessages = messages.slice(-2);

  return (
    <div className="space-y-4">
      {/* Compact Single-Row Room Status + WhatsApp Invite + Collapsible Room Switcher */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Users className="h-4 w-4 text-rose-500 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-white truncate">
                Room <span className="font-mono-tabular text-rose-400">{activeRoomId}</span> ·{' '}
                <span className="font-mono-tabular">{members.length}/10</span>{' '}
                <span className="text-zinc-400 font-normal">
                  ({connState === 'connected' ? 'Live' : 'Connecting'})
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={handleCopyInvite}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap shrink-0"
            >
              {copiedLink ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedLink ? 'Copied' : 'Link'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowRoomSetup((s) => !s)}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Room</span>
              {showRoomSetup ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Name / Room Code / Join Form */}
        {showRoomSetup && (
          <form
            onSubmit={handleJoinRoomSubmit}
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 border-t border-zinc-800 pt-3"
          >
            <div className="sm:col-span-4">
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your Name (e.g. Rahul / Priya)"
                aria-label="Your display name"
                className="w-full min-h-[40px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-4">
              <input
                type="text"
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                placeholder="Room Code"
                aria-label="Watch party room code"
                className="font-mono-tabular w-full min-h-[40px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 uppercase focus:border-rose-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-4 flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Join Room</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const fresh = makeRoomCode();
                  setRoomCodeInput(fresh);
                  cleanupAllRtc();
                  setMessages([]);
                  setActiveRoomId(fresh);
                  setShowRoomSetup(false);
                }}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-300 hover:bg-zinc-800 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New</span>
              </button>
            </div>
          </form>
        )}

        {partyError && (
          <p className="text-xs text-rose-400" role="alert">
            {partyError}
          </p>
        )}
        {syncNotice && <p className="text-xs text-zinc-400">{syncNotice}</p>}
      </section>

      {/* Main Mobile-First Layout: Video + Call Dock + Video Call Bubbles + Live Typing Chat All On Screen */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
        <section className="lg:col-span-8 space-y-3">
          {/* Unified Video + Call + Side Chat Cinema Wrapper (Goes Full Display with overlays intact!) */}
          <div
            ref={stageWrapperRef}
            className={
              isFullDisplay
                ? 'fixed inset-0 z-50 bg-black flex flex-row overflow-hidden'
                : 'rounded-2xl border border-zinc-800 bg-zinc-900/90 overflow-hidden'
            }
          >
            {/* Primary Video Column */}
            <div
              className={
                isFullDisplay
                  ? 'relative flex-1 min-w-0 h-full bg-black flex flex-col justify-center'
                  : 'w-full'
              }
            >
              <div
                className={
                  isFullDisplay
                    ? 'relative w-full h-full bg-black flex items-center justify-center'
                    : 'relative aspect-video w-full bg-black'
                }
              >
                {roomKind === 'video' ? (
                  <>
                    <video
                      ref={videoRef}
                      key={roomEmbedUrl}
                      src={roomEmbedUrl}
                      playsInline
                      muted={movieMuted}
                      controlsList="nodownload nofullscreen"
                      onClick={handleTogglePlayPause}
                      onLoadedMetadata={(e) => {
                        setDurationSec(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0);
                        if (pendingStateRef.current) {
                          const { isPlaying, currentTime } = pendingStateRef.current;
                          pendingStateRef.current = null;
                          applyVideoSyncFromServer(isPlaying, currentTime);
                        }
                      }}
                      onDurationChange={(e) => {
                        if (Number.isFinite(e.currentTarget.duration)) {
                          setDurationSec(e.currentTarget.duration);
                        }
                      }}
                      onPlay={(e) => {
                        setIsVideoPlaying(true);
                        emitVideoSync(true, e.currentTarget.currentTime);
                      }}
                      onPause={(e) => {
                        setIsVideoPlaying(false);
                        window.speechSynthesis?.cancel();
                        emitVideoSync(false, e.currentTarget.currentTime);
                      }}
                      onSeeked={(e) => {
                        window.speechSynthesis?.cancel();
                        lastCueIdxRef.current = -1;
                        emitVideoSync(!e.currentTarget.paused, e.currentTarget.currentTime);
                      }}
                      onTimeUpdate={handleVideoTimeUpdate}
                      className="h-full w-full object-contain cursor-pointer"
                    />

                    {activeSubtitle && selectedLang !== 'en' && (
                      <div
                        className={`pointer-events-none absolute inset-x-4 flex justify-center ${
                          isFullDisplay ? 'bottom-20' : 'bottom-14'
                        }`}
                      >
                        <div className="rounded-xl bg-black/85 px-3 py-1.5 text-center backdrop-blur-sm border border-zinc-700/60 max-w-lg">
                          <p className="text-xs sm:text-sm font-medium text-white">
                            {activeSubtitle.spokenText}
                          </p>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <iframe
                    key={roomEmbedUrl}
                    src={roomEmbedUrl}
                    title={roomVideoTitle}
                    className="h-full w-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                )}

                {/* Normal Mode Corner Chat Overlay */}
                {!isFullDisplay && showChatOverlay && latestTwoMessages.length > 0 && (
                  <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-1 max-w-[75%]">
                    {latestTwoMessages.map((msg) => (
                      <div
                        key={`ov-${msg.id}`}
                        className="rounded-lg bg-black/70 px-2.5 py-1 text-[11px] text-white backdrop-blur-sm border border-white/10 truncate"
                      >
                        <span className="font-semibold mr-1.5" style={{ color: msg.senderColor }}>
                          {msg.peerId === myPeerId ? 'You' : msg.senderName}:
                        </span>
                        <span>{msg.text}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Normal Mode Floating Full Display Trigger Button */}
                {!isFullDisplay && (
                  <button
                    type="button"
                    onClick={enterFullDisplay}
                    aria-label="Enter Full Display with Chat and Faces"
                    className="absolute right-2.5 top-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/20 bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md hover:bg-rose-600 transition-colors"
                  >
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Full Display</span>
                  </button>
                )}

                {/* FULL DISPLAY OVERLAYS (Stay visible over movie during landscape/fullscreen!) */}
                {isFullDisplay && (
                  <>
                    {/* Top-Left Full Display Bar: Exit + Side Chat Toggle + Movie Title */}
                    <div className="absolute left-3 top-3 z-20 flex flex-wrap items-center gap-1.5 max-w-[55%]">
                      <button
                        type="button"
                        onClick={exitFullDisplay}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/20 bg-black/75 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md hover:bg-zinc-800 whitespace-nowrap"
                      >
                        <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Exit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setFullDisplayChatOpen((open) => !open);
                          window.setTimeout(() => fullChatInputRef.current?.focus(), 80);
                        }}
                        className={`relative inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold backdrop-blur-md transition-colors whitespace-nowrap ${
                          fullDisplayChatOpen
                            ? 'border-rose-500 bg-rose-600 text-white'
                            : 'border-white/20 bg-black/75 text-white hover:bg-zinc-800'
                        }`}
                      >
                        {fullDisplayChatOpen ? (
                          <PanelRightClose className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>Side Chat</span>
                        {!fullDisplayChatOpen && unreadFullDisplayCount > 0 && (
                          <span className="font-mono-tabular rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {unreadFullDisplayCount}
                          </span>
                        )}
                      </button>

                      <span className="hidden sm:inline-block truncate rounded-xl border border-white/10 bg-black/60 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 backdrop-blur-md">
                        {roomVideoTitle}
                      </span>
                    </div>

                    {/* Top-Right Resizable Video/Voice Call Faces Dock inside Full Display */}
                    <div className="absolute right-3 top-3 z-20 flex flex-col items-end gap-1.5 max-w-[44%]">
                      <div className="flex flex-wrap items-center justify-end gap-1 rounded-xl border border-white/15 bg-black/75 p-1 backdrop-blur-md">
                        <button
                          type="button"
                          onClick={handleToggleMic}
                          aria-label={micEnabled ? 'Mute mic' : 'Enable voice call'}
                          className={`inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                            micEnabled
                              ? 'bg-emerald-600 text-white'
                              : 'bg-zinc-800/90 text-zinc-200 hover:bg-zinc-700'
                          }`}
                        >
                          {micEnabled ? (
                            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={handleToggleCam}
                          aria-label={camEnabled ? 'Turn camera off' : 'Enable video call'}
                          className={`inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                            camEnabled
                              ? 'bg-rose-600 text-white'
                              : 'bg-zinc-800/90 text-zinc-200 hover:bg-zinc-700'
                          }`}
                        >
                          {camEnabled ? (
                            <Video className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <VideoOff className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>

                        <div className="h-4 w-px bg-white/15 mx-0.5" aria-hidden="true" />

                        {(['sm', 'md', 'lg'] as const).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => {
                              setFaceSize(sz);
                              setShowFacesInFullDisplay(true);
                            }}
                            title={`Face size ${sz.toUpperCase()}`}
                            className={`min-h-[32px] rounded-lg px-2 text-[10px] font-bold uppercase transition-colors ${
                              faceSize === sz && showFacesInFullDisplay
                                ? 'bg-white text-zinc-950'
                                : 'text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            {sz === 'sm' ? 'S' : sz === 'md' ? 'M' : 'L'}
                          </button>
                        ))}

                        <button
                          type="button"
                          onClick={() => setShowFacesInFullDisplay((v) => !v)}
                          aria-label={showFacesInFullDisplay ? 'Hide call faces' : 'Show call faces'}
                          className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800"
                        >
                          {showFacesInFullDisplay ? (
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      {showFacesInFullDisplay && (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {members.map((member) => {
                            const isMe = member.peerId === myPeerId;
                            const stream = isMe
                              ? localPreviewStream
                              : remoteStreams[member.peerId] ?? null;
                            const hasVideoTrack = Boolean(
                              stream && stream.getVideoTracks().some((t) => t.readyState === 'live')
                            );

                            return (
                              <CallParticipantTile
                                key={`fd-${member.peerId}`}
                                member={member}
                                isMe={isMe}
                                stream={stream}
                                hasVideoTrack={hasVideoTrack}
                                muted={isMe || voiceMuteOutput}
                                size={faceSize}
                              />
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* On-Screen Incoming SMS / Chat Popups inside Full Display (tap to reply!) */}
                    {!fullDisplayChatOpen && toastMessages.length > 0 && (
                      <div className="absolute bottom-16 left-3 z-20 flex flex-col gap-1.5 max-w-[78%] sm:max-w-sm">
                        {toastMessages.map((msg) => (
                          <button
                            key={`toast-${msg.id}`}
                            type="button"
                            onClick={() => {
                              setFullDisplayChatOpen(true);
                              window.setTimeout(() => fullChatInputRef.current?.focus(), 80);
                            }}
                            className="text-left rounded-xl border border-white/15 bg-black/80 px-3 py-2 text-xs text-white backdrop-blur-md shadow-lg hover:border-rose-500/60 transition-colors"
                          >
                            <span
                              className="font-semibold mr-1.5"
                              style={{ color: msg.senderColor }}
                            >
                              {msg.peerId === myPeerId ? 'You' : msg.senderName}:
                            </span>
                            <span className="break-words">{msg.text}</span>
                            <span className="ml-2 text-[10px] text-rose-400 font-medium">
                              Tap to reply
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Custom Bottom Playback Controls Bar inside Full Display */}
                    {roomKind === 'video' && (
                      <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-3 pb-2.5 pt-6">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleTogglePlayPause}
                            aria-label={isVideoPlaying ? 'Pause' : 'Play'}
                            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-rose-600 text-white hover:bg-rose-500 shrink-0"
                          >
                            {isVideoPlaying ? (
                              <Pause className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSeekRelative(-10)}
                            aria-label="Back 10 seconds"
                            className="hidden sm:inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-zinc-900/80 text-zinc-200 hover:bg-zinc-800 shrink-0"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSeekRelative(10)}
                            aria-label="Forward 10 seconds"
                            className="hidden sm:inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-zinc-900/80 text-zinc-200 hover:bg-zinc-800 shrink-0"
                          >
                            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          <input
                            type="range"
                            min={0}
                            max={durationSec || 100}
                            step={0.5}
                            value={Math.min(currentTimeSec, durationSec || 100)}
                            onChange={(e) => handleScrubVideo(Number(e.target.value))}
                            aria-label="Movie timeline"
                            className="flex-1 accent-rose-500 cursor-pointer"
                          />

                          <span className="font-mono-tabular text-[11px] text-zinc-300 whitespace-nowrap shrink-0">
                            {formatClockTime(currentTimeSec)} / {formatClockTime(durationSec)}
                          </span>

                          <button
                            type="button"
                            onClick={() => setMovieMuted((m) => !m)}
                            aria-label={movieMuted ? 'Unmute movie' : 'Mute movie'}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-zinc-900/80 text-zinc-200 hover:bg-zinc-800 shrink-0"
                          >
                            {movieMuted ? (
                              <VolumeX className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                            ) : (
                              <Volume2 className="h-4 w-4 text-white" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Clean Custom Playback Scrubber in Normal Mode (Prevents native video fullscreen hijack) */}
              {!isFullDisplay && roomKind === 'video' && (
                <div className="flex items-center gap-2 border-t border-zinc-800/80 bg-zinc-950 px-3 py-2">
                  <button
                    type="button"
                    onClick={handleTogglePlayPause}
                    aria-label={isVideoPlaying ? 'Pause' : 'Play'}
                    className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-rose-600 text-white hover:bg-rose-500 shrink-0"
                  >
                    {isVideoPlaying ? (
                      <Pause className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    )}
                  </button>

                  <input
                    type="range"
                    min={0}
                    max={durationSec || 100}
                    step={0.5}
                    value={Math.min(currentTimeSec, durationSec || 100)}
                    onChange={(e) => handleScrubVideo(Number(e.target.value))}
                    aria-label="Movie timeline"
                    className="flex-1 accent-rose-500 cursor-pointer"
                  />

                  <span className="font-mono-tabular text-[11px] text-zinc-400 whitespace-nowrap shrink-0">
                    {formatClockTime(currentTimeSec)} / {formatClockTime(durationSec)}
                  </span>

                  <button
                    type="button"
                    onClick={() => setMovieMuted((m) => !m)}
                    aria-label={movieMuted ? 'Unmute movie' : 'Mute movie'}
                    className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 shrink-0"
                  >
                    {movieMuted ? (
                      <VolumeX className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-zinc-200" aria-hidden="true" />
                    )}
                  </button>
                </div>
              )}

              {/* 1-Row Quick Call & Movie Controls Dock (Visible right below video in normal mode) */}
              {!isFullDisplay && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-950/90 px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleToggleMic}
                        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          micEnabled
                            ? 'border-emerald-500 bg-emerald-600 text-white'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                        }`}
                      >
                        {micEnabled ? (
                          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{micEnabled ? 'Voice ON' : 'Voice Call'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleCam}
                        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          camEnabled
                            ? 'border-rose-500 bg-rose-600 text-white'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                        }`}
                      >
                        {camEnabled ? (
                          <Video className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <VideoOff className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{camEnabled ? 'Cam ON' : 'Video Call'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setVoiceMuteOutput((m) => !m)}
                        aria-label="Toggle incoming call sound"
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                      >
                        {voiceMuteOutput ? (
                          <VolumeX className="h-4 w-4 text-zinc-500" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={enterFullDisplay}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/50 whitespace-nowrap"
                      >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Full Display</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowChatOverlay((v) => !v)}
                        className={`min-h-[38px] rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap ${
                          showChatOverlay
                            ? 'border-zinc-600 bg-zinc-800 text-white'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                        }`}
                      >
                        Overlay
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowMediaOptions((v) => !v)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
                      >
                        <Link2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                        <span>Link / Lang</span>
                      </button>
                    </div>
                  </div>

                  {/* Collapsible Movie Switcher, Direct Link / Iframe Paste & Dubbing Language */}
                  {showMediaOptions && (
                    <div className="border-t border-zinc-800 bg-zinc-950/70 p-3.5 space-y-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 shrink-0">
                          <Film className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                          <span>Catalog Movie:</span>
                        </span>
                        <select
                          aria-label="Choose movie for Watch Party"
                          value={roomVideoId}
                          onChange={(e) => handleRoomMovieSwitch(e.target.value)}
                          className="min-h-[38px] flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-100 focus:border-rose-500 focus:outline-none"
                        >
                          {catalogVideos.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.title} ({v.year})
                              {v.servers.some((s) => s.kind === 'video') ? ' · Sync Ready' : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Paste Direct Video URL (.mp4/.webm) or <iframe> Link */}
                      <form
                        onSubmit={handleCustomLinkSubmit}
                        className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                            <Link2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                            <span>Paste Direct MP4 Link or &lt;iframe&gt;</span>
                          </span>
                          <span className="text-[10px] text-emerald-400">
                            Direct MP4 = 0 ads &amp; 0 logos
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            type="text"
                            value={customTitleInput}
                            onChange={(e) => setCustomTitleInput(e.target.value)}
                            placeholder="Title (optional)"
                            aria-label="Custom stream title"
                            className="sm:col-span-3 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                          />
                          <input
                            type="text"
                            value={customLinkInput}
                            onChange={(e) => setCustomLinkInput(e.target.value)}
                            placeholder="https://.../movie.mp4 or <iframe src='...'></iframe>"
                            aria-label="Direct video URL or iframe code"
                            className="sm:col-span-6 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="sm:col-span-3 min-h-[38px] rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
                          >
                            Play Together
                          </button>
                        </div>

                        {customLinkError && (
                          <p className="text-[11px] text-rose-400" role="alert">
                            {customLinkError}
                          </p>
                        )}
                      </form>

                      {roomKind === 'video' && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] text-zinc-400">
                            <span className="inline-flex items-center gap-1">
                              <Languages className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                              <span>Your Audio Language:</span>
                            </span>
                            {translatingLang && <span>Translating...</span>}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {WATCH_LANGUAGES.map((lang) => (
                              <button
                                key={lang.code}
                                type="button"
                                disabled={Boolean(translatingLang)}
                                onClick={() => handleSelectPartyLanguage(lang.code)}
                                className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                                  selectedLang === lang.code
                                    ? 'border-rose-500 bg-rose-600 text-white'
                                    : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                                }`}
                              >
                                {lang.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Right-Side Live Chat Panel INSIDE Full Display (Movie keeps playing on left!) */}
            {isFullDisplay && fullDisplayChatOpen && (
              <aside className="w-[44vw] min-w-[215px] max-w-[330px] sm:w-80 h-full shrink-0 border-l border-zinc-800 bg-zinc-950/92 backdrop-blur-md flex flex-col z-30">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3 py-2.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <MessageCircle className="h-4 w-4 text-rose-400 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold text-white truncate">
                      Chat ({members.length}/10)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFullDisplayChatOpen(false)}
                    aria-label="Hide side chat"
                    className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                  >
                    <PanelRightClose className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                  {messages.length === 0 ? (
                    <p className="text-center text-[11px] text-zinc-500 pt-4">
                      Send a message while watching together!
                    </p>
                  ) : (
                    messages.map((m) => {
                      const isMine = m.peerId === myPeerId;
                      return (
                        <div
                          key={`fd-msg-${m.id}`}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <span
                            className="text-[10px] font-medium mb-0.5"
                            style={{ color: m.senderColor }}
                          >
                            {isMine ? 'You' : m.senderName}
                          </span>
                          <div
                            className={`max-w-[90%] rounded-2xl px-2.5 py-1.5 text-xs leading-snug break-words ${
                              isMine
                                ? 'bg-rose-600 text-white rounded-br-sm'
                                : 'bg-zinc-800 text-zinc-100 rounded-bl-sm'
                            }`}
                          >
                            {m.text}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={fullChatBottomRef} />
                </div>

                {typingList.length > 0 && (
                  <p className="px-3 pb-1 text-[10px] text-zinc-400 truncate">
                    {typingList.join(', ')} typing...
                  </p>
                )}

                <div className="border-t border-zinc-800 p-2 space-y-1.5 bg-zinc-950">
                  <div className="flex items-center gap-1">
                    {['❤️', '😂', '🔥', '👏', '😮'].map((emoji) => (
                      <button
                        key={`fd-em-${emoji}`}
                        type="button"
                        onClick={() => handleSendChat(undefined, emoji)}
                        className="min-h-[30px] flex-1 rounded-lg border border-zinc-800 bg-zinc-900 text-xs hover:bg-zinc-800"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={(e) => handleSendChat(e)} className="flex items-center gap-1.5">
                    <input
                      ref={fullChatInputRef}
                      type="text"
                      value={chatInput}
                      onChange={(e) => handleChatInputChange(e.target.value)}
                      placeholder="Message..."
                      aria-label="Type message in full display"
                      className="flex-1 min-w-0 min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim() || connState !== 'connected'}
                      aria-label="Send message"
                      className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-40 shrink-0"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </form>
                </div>
              </aside>
            )}
          </div>

          {/* Live Video & Voice Call Strip (Shown below player in normal mode; moves inside Full Display overlay when fullscreen!) */}
          {!isFullDisplay && (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {members.map((member) => {
                const isMe = member.peerId === myPeerId;
                const stream = isMe ? localPreviewStream : remoteStreams[member.peerId] ?? null;
                const hasVideoTrack = Boolean(
                  stream && stream.getVideoTracks().some((t) => t.readyState === 'live')
                );

                return (
                  <CallParticipantTile
                    key={member.peerId}
                    member={member}
                    isMe={isMe}
                    stream={stream}
                    hasVideoTrack={hasVideoTrack}
                    muted={isMe || voiceMuteOutput}
                    size="md"
                  />
                );
              })}
            </div>
          )}
        </section>

        {/* Live Typing Chat — Directly visible right below Call Strip on phones & side-by-side on desktop */}
        <aside className="lg:col-span-4 rounded-2xl border border-zinc-800 bg-zinc-900/85 flex flex-col h-[270px] sm:h-[320px] lg:h-[560px] overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-rose-400" aria-hidden="true" />
              <h2 className="text-xs sm:text-sm font-semibold text-white">Live Group Chat</h2>
            </div>
            <span className="font-mono-tabular text-[11px] text-zinc-400">
              {members.length}/10 online
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {messages.length === 0 ? (
              <div className="text-center text-xs text-zinc-500 pt-4 space-y-1">
                <p>Tap WhatsApp above to invite friends or GF/BF.</p>
                <p>Use Full Display for side chat, message popups &amp; call faces!</p>
              </div>
            ) : (
              messages.map((m) => {
                const isMine = m.peerId === myPeerId;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <span
                      className="text-[10px] font-medium mb-0.5"
                      style={{ color: m.senderColor }}
                    >
                      {isMine ? 'You' : m.senderName}
                    </span>
                    <div
                      className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-xs leading-relaxed ${
                        isMine
                          ? 'bg-rose-600 text-white rounded-br-sm'
                          : 'bg-zinc-800 text-zinc-100 rounded-bl-sm'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatBottomRef} />
          </div>

          {typingList.length > 0 && (
            <p className="px-3 pb-1 text-[11px] text-zinc-400">
              {typingList.join(', ')} typing...
            </p>
          )}

          <div className="border-t border-zinc-800 p-2.5 space-y-2 bg-zinc-950/70">
            <div className="flex items-center gap-1">
              {['❤️', '😂', '🔥', '👏', '😮'].map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleSendChat(undefined, emoji)}
                  className="min-h-[32px] flex-1 rounded-lg border border-zinc-800 bg-zinc-900 text-sm hover:bg-zinc-800 transition-colors"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => handleSendChat(e)} className="flex items-center gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => handleChatInputChange(e.target.value)}
                placeholder="Type a message..."
                aria-label="Type a chat message"
                className="flex-1 min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!chatInput.trim() || connState !== 'connected'}
                aria-label="Send message"
                className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-40 transition-colors shrink-0"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </aside>
      </div>
    </div>
  );
}

function CallParticipantTile({
  member,
  isMe,
  stream,
  hasVideoTrack,
  muted,
  size = 'md',
}: {
  member: PartyMember;
  isMe: boolean;
  stream: MediaStream | null;
  hasVideoTrack: boolean;
  muted: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const mediaRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (mediaRef.current) {
      mediaRef.current.srcObject = stream;
    }
  }, [stream]);

  const sizeClass =
    size === 'sm'
      ? 'w-16 h-12 sm:w-20 sm:h-16'
      : size === 'lg'
      ? 'w-36 h-28 sm:w-44 sm:h-36'
      : 'w-24 h-20 sm:w-28 sm:h-24';

  return (
    <div
      className={`relative ${sizeClass} shrink-0 rounded-xl border border-zinc-700/80 bg-zinc-900/95 overflow-hidden flex items-center justify-center shadow-lg transition-all`}
    >
      {stream && (
        <video
          ref={mediaRef}
          autoPlay
          playsInline
          muted={muted}
          className={
            hasVideoTrack && member.camEnabled
              ? `h-full w-full object-cover ${isMe ? '-scale-x-100' : ''}`
              : 'sr-only'
          }
        />
      )}

      {!(hasVideoTrack && member.camEnabled) && (
        <div
          className={`rounded-full flex items-center justify-center font-bold text-white ${
            size === 'sm' ? 'h-6 w-6 text-[10px]' : size === 'lg' ? 'h-12 w-12 text-base' : 'h-9 w-9 text-xs'
          }`}
          style={{ backgroundColor: member.color }}
        >
          {(member.name[0] || 'U').toUpperCase()}
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/90 to-transparent px-1.5 py-1 text-[10px] text-white">
        <span className="truncate">{isMe ? 'You' : member.name}</span>
        {member.micEnabled ? (
          <Mic className="h-3 w-3 text-emerald-400 shrink-0" aria-hidden="true" />
        ) : (
          <MicOff className="h-3 w-3 text-zinc-400 shrink-0" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
