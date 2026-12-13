import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CallMode,
  CallSessionState,
  DirectMessage,
  ReelComment,
  SocialUser,
} from '../types/social.ts';
import type { AdConfig, AppReleaseInfo, DomainConfig, VideoItem } from '../types/video.ts';
import { wsUrl } from '../utils/appRuntime.ts';

const PROFILE_STORAGE_KEY = 'openframe_social_me_v1';
const THREADS_STORAGE_KEY = 'openframe_social_threads_v1';
const FOLLOWS_STORAGE_KEY = 'openframe_social_follows_v1';
const KNOWN_PEERS_STORAGE_KEY = 'openframe_social_known_peers_v1';

const AVATAR_COLORS = [
  '#f43f5e',
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
];

export interface LocalSocialIdentity {
  userId: string;
  displayName: string;
  handle: string;
  avatarColor: string;
}

function getOrCreateIdentity(): LocalSocialIdentity {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalSocialIdentity>;
      if (parsed.userId && parsed.displayName) {
        return {
          userId: parsed.userId,
          displayName: parsed.displayName,
          handle:
            parsed.handle ||
            `@${parsed.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'viewer'}`,
          avatarColor: parsed.avatarColor || AVATAR_COLORS[0],
        };
      }
    }
  } catch {
    // Ignore storage read failure
  }

  const suffix = Math.random().toString(36).slice(2, 6);
  const created: LocalSocialIdentity = {
    userId: `of-${Date.now().toString(36)}-${suffix}`,
    displayName: `Viewer ${suffix.toUpperCase()}`,
    handle: `@viewer_${suffix}`,
    avatarColor: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
  };
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(created));
  } catch {
    // Ignore
  }
  return created;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export interface ReelUpdateEvent {
  type: 'like' | 'comment' | 'created';
  reelId?: string;
  likesCount?: number;
  liked?: boolean;
  actorId?: string;
  comment?: ReelComment;
  commentsCount?: number;
  reel?: unknown;
}

export type SystemSyncEvent =
  | {
      type: 'init_sync';
      catalogRevision: number;
      appRelease?: AppReleaseInfo;
      adConfig?: AdConfig;
      domainConfig?: DomainConfig;
    }
  | { type: 'catalog_upsert'; item: VideoItem; catalogRevision: number }
  | { type: 'catalog_bulk'; items: VideoItem[]; catalogRevision: number }
  | { type: 'catalog_delete'; id: string; catalogRevision: number }
  | { type: 'app_update'; release: AppReleaseInfo }
  | { type: 'ads_update'; adConfig: AdConfig }
  | { type: 'domain_update'; domainConfig: DomainConfig };

export function useSocialNetwork(
  onReelEvent?: (evt: ReelUpdateEvent) => void,
  onSystemEvent?: (evt: SystemSyncEvent) => void
) {
  const [me, setMe] = useState<LocalSocialIdentity>(getOrCreateIdentity);
  const [connState, setConnState] = useState<'connecting' | 'connected' | 'disconnected'>(
    'connecting'
  );
  const [users, setUsers] = useState<SocialUser[]>([]);
  const [followingIds, setFollowingIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FOLLOWS_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as string[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [threads, setThreads] = useState<Record<string, DirectMessage[]>>(() => {
    try {
      const raw = localStorage.getItem(THREADS_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as Record<string, DirectMessage[]>) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const [typingByUserId, setTypingByUserId] = useState<Record<string, boolean>>({});
  const [unreadByUserId, setUnreadByUserId] = useState<Record<string, number>>({});
  const [activeChatPartnerId, setActiveChatPartnerId] = useState<string | null>(null);

  // WhatsApp-style Voice & Video Call state
  const [callState, setCallState] = useState<CallSessionState>({
    status: 'idle',
    callId: '',
    mode: 'audio',
    peer: null,
    startedAt: null,
    notice: null,
  });
  const [localCallStream, setLocalCallStream] = useState<MediaStream | null>(null);
  const [remoteCallStream, setRemoteCallStream] = useState<MediaStream | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');

  const [knownPeers, setKnownPeers] = useState<Record<string, { displayName: string; handle: string; avatarColor: string }>>(() => {
    try {
      const raw = localStorage.getItem(KNOWN_PEERS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  const wsRef = useRef<WebSocket | null>(null);
  const pendingWsQueueRef = useRef<unknown[]>([]);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const ringTimeoutRef = useRef<number | null>(null);
  const callStateRef = useRef<CallSessionState>(callState);
  const meRef = useRef<LocalSocialIdentity>(me);
  const activeChatRef = useRef<string | null>(activeChatPartnerId);
  const onReelEventRef = useRef(onReelEvent);
  const onSystemEventRef = useRef(onSystemEvent);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    meRef.current = me;
  }, [me]);

  useEffect(() => {
    activeChatRef.current = activeChatPartnerId;
  }, [activeChatPartnerId]);

  useEffect(() => {
    onReelEventRef.current = onReelEvent;
  }, [onReelEvent]);

  useEffect(() => {
    onSystemEventRef.current = onSystemEvent;
  }, [onSystemEvent]);

  useEffect(() => {
    try {
      localStorage.setItem(FOLLOWS_STORAGE_KEY, JSON.stringify(followingIds));
    } catch {
      // Ignore
    }
  }, [followingIds]);

  useEffect(() => {
    try {
      localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(threads));
    } catch {
      // Ignore
    }
  }, [threads]);

  useEffect(() => {
    try {
      localStorage.setItem(KNOWN_PEERS_STORAGE_KEY, JSON.stringify(knownPeers));
    } catch {
      // Ignore
    }
  }, [knownPeers]);

  const registerKnownPeer = useCallback(
    (peerId: string, displayName?: string) => {
      if (!peerId || peerId === meRef.current.userId) return;
      const cleanName = displayName?.trim().slice(0, 28);
      setKnownPeers((prev) => {
        const existing = prev[peerId];
        if (existing && (!cleanName || existing.displayName === cleanName)) return prev;
        const resolvedName = cleanName || existing?.displayName || `Friend ${peerId.slice(-4).toUpperCase()}`;
        const slug = resolvedName.toLowerCase().replace(/[^a-z0-9]+/g, '') || peerId.slice(0, 10);
        return {
          ...prev,
          [peerId]: {
            displayName: resolvedName,
            handle: existing?.handle || `@${slug}`,
            avatarColor: existing?.avatarColor || AVATAR_COLORS[peerId.length % AVATAR_COLORS.length],
          },
        };
      });
    },
    []
  );

  const sendWs = useCallback((payload: unknown, queueIfOffline = false) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    if (queueIfOffline) {
      pendingWsQueueRef.current.push(payload);
      if (pendingWsQueueRef.current.length > 40) {
        pendingWsQueueRef.current.shift();
      }
    }
    return false;
  }, []);

  const cleanupCallMedia = useCallback(() => {
    if (ringTimeoutRef.current !== null) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    pendingIceRef.current = [];
    setLocalCallStream(null);
    setRemoteCallStream(null);
    setMicMuted(false);
    setCamOff(false);
  }, []);

  const ensurePeerConnection = useCallback(
    (peerUserId: string, callId: string): RTCPeerConnection => {
      if (pcRef.current) return pcRef.current;
      const pc = new RTCPeerConnection(RTC_CONFIG);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs({
            type: 'call:signal',
            callId,
            toUserId: peerUserId,
            signalType: 'ice',
            payload: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (stream) {
          setRemoteCallStream(new MediaStream(stream.getTracks()));
        } else {
          setRemoteCallStream((prev) => {
            const next = prev ? new MediaStream(prev.getTracks()) : new MediaStream();
            next.addTrack(ev.track);
            return next;
          });
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [sendWs]
  );

  const acquireCallMedia = useCallback(async (mode: CallMode, facing: 'user' | 'environment' = 'user') => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera and microphone require HTTPS permission on this device.');
    }
    let stream: MediaStream;
    let videoAvailable = mode === 'video';
    if (mode === 'video') {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: { facingMode: facing },
        });
      } catch {
        // Fallback gracefully to audio-only if camera fails or is unavailable
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        videoAvailable = false;
      }
    } else {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    }
    localStreamRef.current = stream;
    setLocalCallStream(new MediaStream(stream.getTracks()));
    setMicMuted(false);
    setCamOff(!videoAvailable);
    return stream;
  }, []);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      setConnState('connecting');
      const socket = new WebSocket(wsUrl('/ws/social'));
      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed) return;
        setConnState('connected');
        const currentMe = meRef.current;
        socket.send(
          JSON.stringify({
            type: 'social:auth',
            userId: currentMe.userId,
            displayName: currentMe.displayName,
            handle: currentMe.handle,
            avatarColor: currentMe.avatarColor,
          })
        );
        if (pendingWsQueueRef.current.length > 0) {
          const queued = pendingWsQueueRef.current.splice(0, pendingWsQueueRef.current.length);
          for (const item of queued) {
            try {
              socket.send(JSON.stringify(item));
            } catch {
              // Ignore queued send failure
            }
          }
        }
        if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
        heartbeatTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20_000);
      };

      socket.onmessage = async (event) => {
        if (disposed) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = typeof msg.type === 'string' ? msg.type : '';
        if (type === 'pong') return;

        if (type === 'social:init') {
          if (Array.isArray(msg.users)) {
            const incomingUsers = msg.users as SocialUser[];
            setUsers(incomingUsers);
            for (const u of incomingUsers) {
              if (u.userId && u.userId !== meRef.current.userId && u.displayName) {
                registerKnownPeer(u.userId, u.displayName);
              }
            }
          }
          if (Array.isArray(msg.followingIds)) setFollowingIds(msg.followingIds as string[]);
          if (msg.threads && typeof msg.threads === 'object') {
            const incoming = msg.threads as Record<string, DirectMessage[]>;
            setThreads((prev) => {
              const merged: Record<string, DirectMessage[]> = { ...prev };
              for (const [partner, list] of Object.entries(incoming)) {
                const map = new Map<string, DirectMessage>();
                for (const m of prev[partner] ?? []) map.set(m.id, m);
                for (const m of list) map.set(m.id, m);
                merged[partner] = Array.from(map.values()).sort((a, b) => a.createdAt - b.createdAt);
              }
              return merged;
            });
          }
          if (
            typeof msg.catalogRevision === 'number' ||
            msg.appRelease ||
            msg.adConfig ||
            msg.domainConfig
          ) {
            onSystemEventRef.current?.({
              type: 'init_sync',
              catalogRevision: Number(msg.catalogRevision ?? 0),
              appRelease: (msg.appRelease as AppReleaseInfo | undefined) ?? undefined,
              adConfig: (msg.adConfig as AdConfig | undefined) ?? undefined,
              domainConfig: (msg.domainConfig as DomainConfig | undefined) ?? undefined,
            });
          }
          return;
        }

        if (type === 'catalog:upsert' && msg.item) {
          onSystemEventRef.current?.({
            type: 'catalog_upsert',
            item: msg.item as VideoItem,
            catalogRevision: Number(msg.catalogRevision ?? 0),
          });
          return;
        }

        if (type === 'catalog:bulk' && Array.isArray(msg.items)) {
          onSystemEventRef.current?.({
            type: 'catalog_bulk',
            items: msg.items as VideoItem[],
            catalogRevision: Number(msg.catalogRevision ?? 0),
          });
          return;
        }

        if (type === 'catalog:delete' && typeof msg.id === 'string') {
          onSystemEventRef.current?.({
            type: 'catalog_delete',
            id: msg.id,
            catalogRevision: Number(msg.catalogRevision ?? 0),
          });
          return;
        }

        if (type === 'app:update' && msg.release) {
          onSystemEventRef.current?.({
            type: 'app_update',
            release: msg.release as AppReleaseInfo,
          });
          return;
        }

        if (type === 'ads:update' && msg.adConfig) {
          onSystemEventRef.current?.({
            type: 'ads_update',
            adConfig: msg.adConfig as AdConfig,
          });
          return;
        }

        if (type === 'domain:update' && msg.domainConfig) {
          onSystemEventRef.current?.({
            type: 'domain_update',
            domainConfig: msg.domainConfig as DomainConfig,
          });
          return;
        }

        if (type === 'social:users' && Array.isArray(msg.users)) {
          const incomingUsers = msg.users as SocialUser[];
          setUsers(incomingUsers);
          for (const u of incomingUsers) {
            if (u.userId && u.userId !== meRef.current.userId && u.displayName) {
              registerKnownPeer(u.userId, u.displayName);
            }
          }
          return;
        }

        if (type === 'social:follow_update') {
          if (msg.followerId === meRef.current.userId && Array.isArray(msg.followingIds)) {
            setFollowingIds(msg.followingIds as string[]);
          }
          return;
        }

        if (type === 'reel:like_update') {
          onReelEventRef.current?.({
            type: 'like',
            reelId: String(msg.reelId ?? ''),
            likesCount: Number(msg.likesCount ?? 0),
            liked: Boolean(msg.liked),
            actorId: String(msg.userId ?? ''),
          });
          return;
        }

        if (type === 'reel:comment_added') {
          onReelEventRef.current?.({
            type: 'comment',
            reelId: String(msg.reelId ?? ''),
            comment: msg.comment as ReelComment,
            commentsCount: Number(msg.commentsCount ?? 0),
          });
          return;
        }

        if (type === 'reel:created') {
          onReelEventRef.current?.({
            type: 'created',
            reel: msg.reel,
          });
          return;
        }

        if (type === 'dm:message') {
          const partnerId = typeof msg.partnerId === 'string' ? msg.partnerId : '';
          const message = msg.message as DirectMessage | undefined;
          if (!partnerId || !message?.id) return;

          setThreads((prev) => {
            const existing = prev[partnerId] ?? [];
            if (existing.some((m) => m.id === message.id)) return prev;
            return {
              ...prev,
              [partnerId]: [...existing, message].slice(-120),
            };
          });

          if (message.fromUserId !== meRef.current.userId && activeChatRef.current !== partnerId) {
            setUnreadByUserId((prev) => ({
              ...prev,
              [partnerId]: (prev[partnerId] ?? 0) + 1,
            }));
          }
          return;
        }

        if (type === 'dm:typing') {
          const fromUserId = typeof msg.fromUserId === 'string' ? msg.fromUserId : '';
          if (fromUserId) {
            setTypingByUserId((prev) => ({ ...prev, [fromUserId]: Boolean(msg.isTyping) }));
          }
          return;
        }

        if (type === 'call:incoming') {
          const fromUser = msg.fromUser as CallSessionState['peer'];
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          const mode: CallMode = msg.mode === 'video' ? 'video' : 'audio';
          if (!fromUser || !callId) return;

          if (callStateRef.current.status !== 'idle') {
            sendWs({ type: 'call:decline', callId, toUserId: fromUser.userId });
            return;
          }

          setCallState({
            status: 'ringing_in',
            callId,
            mode,
            peer: fromUser,
            startedAt: null,
            notice: null,
          });
          return;
        }

        if (type === 'call:accepted') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          const cur = callStateRef.current;
          if (!cur.peer || cur.callId !== callId) return;
          if (ringTimeoutRef.current !== null) {
            window.clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          setCallState((prev) => ({
            ...prev,
            status: 'active',
            startedAt: Date.now(),
            notice: null,
          }));
          try {
            const pc = ensurePeerConnection(cur.peer.userId, callId);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs({
              type: 'call:signal',
              callId,
              toUserId: cur.peer.userId,
              signalType: 'offer',
              payload: offer,
            });
          } catch {
            setCallState((prev) => ({
              ...prev,
              notice: 'Could not start WebRTC connection.',
            }));
          }
          return;
        }

        if (type === 'call:signal') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          const fromUserId = typeof msg.fromUserId === 'string' ? msg.fromUserId : '';
          const signalType = msg.signalType;
          const payload = msg.payload;
          const cur = callStateRef.current;
          if (!cur.peer || cur.callId !== callId || cur.peer.userId !== fromUserId) return;

          const pc = ensurePeerConnection(fromUserId, callId);
          try {
            if (signalType === 'offer') {
              await pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
              for (const cand of pendingIceRef.current) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
              pendingIceRef.current = [];
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              sendWs({
                type: 'call:signal',
                callId,
                toUserId: fromUserId,
                signalType: 'answer',
                payload: answer,
              });
            } else if (signalType === 'answer') {
              await pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
              for (const cand of pendingIceRef.current) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
              pendingIceRef.current = [];
            } else if (signalType === 'ice' && payload) {
              if (pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(payload as RTCIceCandidateInit)).catch(() => {});
              } else {
                pendingIceRef.current.push(payload as RTCIceCandidateInit);
              }
            }
          } catch {
            // Ignore transient signaling race
          }
          return;
        }

        if (type === 'call:declined' || type === 'call:ended' || type === 'call:unavailable') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          if (callStateRef.current.callId && callId && callStateRef.current.callId !== callId) return;
          cleanupCallMedia();
          const notice =
            typeof msg.reason === 'string'
              ? msg.reason
              : type === 'call:declined'
              ? 'Call declined.'
              : 'Call ended.';
          setCallState({
            status: 'idle',
            callId: '',
            mode: 'audio',
            peer: null,
            startedAt: null,
            notice,
          });
        }
      };

      socket.onclose = () => {
        if (heartbeatTimer !== null) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (disposed) return;
        setConnState('disconnected');
        reconnectTimer = window.setTimeout(connect, 2000);
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      wsRef.current?.close();
      cleanupCallMedia();
    };
  }, [cleanupCallMedia, ensurePeerConnection, registerKnownPeer, sendWs]);

  const updateProfile = useCallback(
    (displayName: string, handleInput?: string) => {
      const cleanName = displayName.trim().slice(0, 28) || me.displayName;
      const cleanHandleRaw =
        (handleInput ?? `@${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '')}`).trim().slice(0, 28);
      const cleanHandle = cleanHandleRaw.startsWith('@') ? cleanHandleRaw : `@${cleanHandleRaw}`;
      const next: LocalSocialIdentity = {
        ...me,
        displayName: cleanName,
        handle: cleanHandle,
      };
      setMe(next);
      try {
        localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      sendWs({
        type: 'social:auth',
        userId: next.userId,
        displayName: next.displayName,
        handle: next.handle,
        avatarColor: next.avatarColor,
      });
    },
    [me, sendWs]
  );

  const toggleFollow = useCallback(
    (targetUserId: string) => {
      if (!targetUserId || targetUserId === me.userId) return;
      setFollowingIds((prev) =>
        prev.includes(targetUserId)
          ? prev.filter((id) => id !== targetUserId)
          : [...prev, targetUserId]
      );
      sendWs(
        {
          type: 'social:follow',
          targetUserId,
        },
        true
      );
    },
    [me.userId, sendWs]
  );

  const toggleLikeReel = useCallback(
    (reelId: string) => {
      sendWs({ type: 'reel:like', reelId }, true);
    },
    [sendWs]
  );

  const addReelComment = useCallback(
    (reelId: string, text: string) => {
      const clean = text.trim();
      if (!clean) return;
      sendWs(
        {
          type: 'reel:comment',
          id: `cmt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          reelId,
          text: clean,
        },
        true
      );
    },
    [sendWs]
  );

  const sendDirectSms = useCallback(
    (toUserId: string, text: string, reelShare?: DirectMessage['reelShare']) => {
      const clean = text.trim();
      if (!toUserId || (!clean && !reelShare)) return false;
      const id = `dm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const localCopy: DirectMessage = {
        id,
        fromUserId: me.userId,
        toUserId,
        text: clean || `Shared a reel: ${reelShare?.title}`,
        createdAt: Date.now(),
        reelShare,
      };
      setThreads((prev) => ({
        ...prev,
        [toUserId]: [...(prev[toUserId] ?? []), localCopy].slice(-120),
      }));
      sendWs(
        {
          type: 'dm:send',
          id,
          toUserId,
          text: clean,
          reelShare,
        },
        true
      );
      return true;
    },
    [me.userId, sendWs]
  );

  const sendTyping = useCallback(
    (toUserId: string, isTyping: boolean) => {
      sendWs({ type: 'dm:typing', toUserId, isTyping });
    },
    [sendWs]
  );

  const clearUnreadFor = useCallback((partnerId: string) => {
    setActiveChatPartnerId(partnerId);
    setUnreadByUserId((prev) => {
      if (!prev[partnerId]) return prev;
      const next = { ...prev };
      delete next[partnerId];
      return next;
    });
  }, []);

  const startCall = useCallback(
    async (
      peer: Pick<SocialUser, 'userId' | 'displayName' | 'handle' | 'avatarColor'>,
      mode: CallMode
    ) => {
      if (peer.userId === me.userId) return;
      if (wsRef.current?.readyState !== WebSocket.OPEN) {
        setCallState({
          status: 'idle',
          callId: '',
          mode: 'audio',
          peer: null,
          startedAt: null,
          notice: 'Reconnecting live call server — please tap Call again in 1 second.',
        });
        return;
      }
      const callId = `call-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      try {
        await acquireCallMedia(mode, facingMode);
        setCallState({
          status: 'ringing_out',
          callId,
          mode,
          peer,
          startedAt: null,
          notice: null,
        });
        sendWs({
          type: 'call:ring',
          callId,
          toUserId: peer.userId,
          mode,
        });
        if (ringTimeoutRef.current !== null) {
          window.clearTimeout(ringTimeoutRef.current);
        }
        ringTimeoutRef.current = window.setTimeout(() => {
          if (callStateRef.current.callId === callId && callStateRef.current.status === 'ringing_out') {
            sendWs({ type: 'call:hangup', callId, toUserId: peer.userId });
            cleanupCallMedia();
            setCallState({
              status: 'idle',
              callId: '',
              mode: 'audio',
              peer: null,
              startedAt: null,
              notice: 'No answer yet — try sending an SMS or Invite Link.',
            });
          }
        }, 40_000);
      } catch (err) {
        cleanupCallMedia();
        setCallState({
          status: 'idle',
          callId: '',
          mode: 'audio',
          peer: null,
          startedAt: null,
          notice:
            err instanceof Error
              ? err.message
              : 'Allow Microphone / Camera permission to place calls.',
        });
      }
    },
    [me.userId, acquireCallMedia, facingMode, sendWs, cleanupCallMedia]
  );

  const acceptIncomingCall = useCallback(
    async (overrideMode?: CallMode) => {
      const cur = callStateRef.current;
      if (cur.status !== 'ringing_in' || !cur.peer) return;
      const chosenMode = overrideMode ?? cur.mode;
      try {
        await acquireCallMedia(chosenMode, facingMode);
        ensurePeerConnection(cur.peer.userId, cur.callId);
        setCallState((prev) => ({
          ...prev,
          status: 'active',
          mode: chosenMode,
          startedAt: Date.now(),
          notice: null,
        }));
        sendWs({
          type: 'call:accept',
          callId: cur.callId,
          toUserId: cur.peer.userId,
        });
      } catch (err) {
        sendWs({
          type: 'call:decline',
          callId: cur.callId,
          toUserId: cur.peer.userId,
        });
        cleanupCallMedia();
        setCallState({
          status: 'idle',
          callId: '',
          mode: 'audio',
          peer: null,
          startedAt: null,
          notice:
            err instanceof Error ? err.message : 'Mic/Camera permission denied.',
        });
      }
    },
    [acquireCallMedia, facingMode, ensurePeerConnection, sendWs, cleanupCallMedia]
  );

  const declineIncomingCall = useCallback(() => {
    const cur = callStateRef.current;
    if (cur.peer && cur.callId) {
      sendWs({ type: 'call:decline', callId: cur.callId, toUserId: cur.peer.userId });
    }
    cleanupCallMedia();
    setCallState({
      status: 'idle',
      callId: '',
      mode: 'audio',
      peer: null,
      startedAt: null,
      notice: null,
    });
  }, [cleanupCallMedia, sendWs]);

  const endCall = useCallback(() => {
    const cur = callStateRef.current;
    if (cur.peer && cur.callId) {
      sendWs({ type: 'call:hangup', callId: cur.callId, toUserId: cur.peer.userId });
    }
    cleanupCallMedia();
    setCallState({
      status: 'idle',
      callId: '',
      mode: 'audio',
      peer: null,
      startedAt: null,
      notice: null,
    });
  }, [cleanupCallMedia, sendWs]);

  const toggleCallMic = useCallback(() => {
    const tracks = localStreamRef.current?.getAudioTracks() ?? [];
    const nextMuted = !micMuted;
    for (const t of tracks) t.enabled = !nextMuted;
    setMicMuted(nextMuted);
  }, [micMuted]);

  const toggleCallCam = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length === 0) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 720 }, height: { ideal: 1280 } },
        });
        const newTrack = camStream.getVideoTracks()[0];
        if (newTrack) {
          stream.addTrack(newTrack);
          pcRef.current?.addTrack(newTrack, stream);
          setLocalCallStream(new MediaStream(stream.getTracks()));
          setCamOff(false);
          setCallState((prev) => ({ ...prev, mode: 'video' }));
        }
      } catch {
        // Ignore cam upgrade denial
      }
      return;
    }
    const nextOff = !camOff;
    for (const t of videoTracks) t.enabled = !nextOff;
    setCamOff(nextOff);
  }, [camOff, facingMode]);

  const flipCallCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing, width: { ideal: 720 }, height: { ideal: 1280 } },
      });
      const newTrack = camStream.getVideoTracks()[0];
      if (!newTrack) return;
      const oldTracks = stream.getVideoTracks();
      for (const old of oldTracks) {
        old.stop();
        stream.removeTrack(old);
      }
      stream.addTrack(newTrack);
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(newTrack);
      setFacingMode(nextFacing);
      setLocalCallStream(new MediaStream(stream.getTracks()));
      setCamOff(false);
    } catch {
      // Ignore single-camera hardware failure
    }
  }, [facingMode]);

  const clearCallNotice = useCallback(() => {
    setCallState((prev) => ({ ...prev, notice: null }));
  }, []);

  const totalUnreadSms = Object.values(unreadByUserId).reduce((acc, n) => acc + n, 0);

  return {
    me,
    connState,
    users,
    knownPeers,
    followingIds,
    threads,
    typingByUserId,
    unreadByUserId,
    totalUnreadSms,
    activeChatPartnerId,
    setActiveChatPartnerId,
    clearUnreadFor,
    registerKnownPeer,
    updateProfile,
    toggleFollow,
    toggleLikeReel,
    addReelComment,
    sendDirectSms,
    sendTyping,
    callState,
    localCallStream,
    remoteCallStream,
    micMuted,
    camOff,
    facingMode,
    startCall,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    toggleCallMic,
    toggleCallCam,
    flipCallCamera,
    clearCallNotice,
  };
}
