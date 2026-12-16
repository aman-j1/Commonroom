import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import './App.css';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:5001';
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/gif,image/webp';
const VIDEO_ACCEPT = 'video/mp4,video/webm,.mp4,.webm';
const DOCUMENT_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv';
const EMOJI_OPTIONS = [
  '😀', '😃', '😄', '😁', '😆', '😂', '🙂', '😉',
  '😊', '😍', '🥰', '😘', '😎', '🤔', '😢', '😭',
  '😡', '👍', '👎', '👏', '🙏', '❤️', '🎉', '🔥',
  '✨', '💯', '🙌', '👋', '✅', '🤝', '☕', '🌟',
];

async function apiRequest(token, path, options = {}) {
  const headers = { ...options.headers };
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${SERVER_URL}${path}`, { ...options, headers });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

function unreadCountMap(entries) {
  return Object.fromEntries(entries.map(({ conversationId, count }) => [conversationId, count]));
}

function Avatar({ person, size = 'normal' }) {
  const [failedUrl, setFailedUrl] = useState('');
  const label = person?.username?.trim() || person?.email || '?';
  const avatarUrl = person?.avatarUrl || '';

  return (
    <span className={`avatar avatar-${size}`}>
      {avatarUrl && failedUrl !== avatarUrl ? (
        <img
          src={avatarUrl.startsWith('/') ? `${SERVER_URL}${avatarUrl}` : avatarUrl}
          alt=""
          onError={() => setFailedUrl(avatarUrl)}
        />
      ) : (
        label.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

function MessageAttachment({ attachment, token }) {
  const [fileUrl, setFileUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const isImage = attachment.mimeType?.startsWith('image/');
  const isVideo = attachment.mimeType?.startsWith('video/');

  useEffect(() => {
    let active = true;
    let objectUrl;

    fetch(`${SERVER_URL}/api/attachments/${attachment.attachmentId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((response) => {
        if (!response.ok) throw new Error('Unable to load attachment');
        return response.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) {
          setFileUrl(objectUrl);
        } else {
          URL.revokeObjectURL(objectUrl);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.attachmentId, token]);

  if (failed) return <span className="attachment-error">Unable to load {attachment.originalName}</span>;
  if (!fileUrl) return <span className="attachment-loading">Loading {attachment.originalName}…</span>;

  return isImage ? (
    <a className="image-attachment" href={fileUrl} target="_blank" rel="noreferrer">
      <img src={fileUrl} alt={attachment.originalName} />
      <span>{attachment.originalName}</span>
    </a>
  ) : isVideo ? (
    <video className="video-attachment" src={fileUrl} controls preload="metadata">
      Video playback is not supported by this browser.
    </video>
  ) : (
    <a className="file-attachment" href={fileUrl} download={attachment.originalName}>
      <span className="file-attachment-icon">↧</span>
      <span className="file-attachment-info">
        <strong>{attachment.originalName}</strong>
        <small>{(attachment.size / 1024 / 1024).toFixed(2)} MB · Download</small>
      </span>
    </a>
  );
}

function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const path = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body = { email, password };
      if (mode === 'register') body.username = username;
      const result = await apiRequest(null, path, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onAuthenticated(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-story">
        <a className="brand brand-light" href="/" aria-label="Commonroom home">
          <span className="brand-mark">c</span> commonroom
        </a>
        <div>
          <p className="eyebrow">A better way to connect</p>
          <h1>Good conversations start here.</h1>
          <p className="story-copy">
            Meet people, build real connections, and keep every conversation in one place.
          </p>
        </div>
        <span className="story-note">Your people, your space.</span>
      </section>

      <section className="auth-panel">
        <div className="auth-form-wrap">
          <p className="eyebrow">{mode === 'login' ? 'Welcome back' : 'Get started'}</p>
          <h2>{mode === 'login' ? 'Sign in to Commonroom' : 'Create your account'}</h2>
          <p className="muted">
            {mode === 'login'
              ? 'Pick up where your conversations left off.'
              : 'Join the conversation and meet your community.'}
          </p>

          <form className="stack-form" onSubmit={submit}>
            {mode === 'register' && (
              <label>
                Username
                <input
                  autoComplete="nickname"
                  required
                  minLength={2}
                  maxLength={32}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="How people will know you"
                />
              </label>
            )}
            <label>
              Email address
              <input
                autoComplete="email"
                required
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </label>
            <label>
              Password
              <input
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={8}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
              />
            </label>
            {error && <p className="notice notice-error">{error}</p>}
            <button className="button button-primary button-wide" disabled={busy}>
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>

          <p className="auth-switch">
            {mode === 'login' ? 'New to Commonroom?' : 'Already have an account?'}{' '}
            <button
              className="text-button"
              onClick={() => {
                setError('');
                setMode(mode === 'login' ? 'register' : 'login');
              }}
            >
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('commonroom-token'));
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(Boolean(token));
  const [activePage, setActivePage] = useState('messages');
  const [people, setPeople] = useState([]);
  const [friends, setFriends] = useState([]);
  const [groups, setGroups] = useState([]);
  const [requests, setRequests] = useState([]);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [presence, setPresence] = useState({});
  const [selectedConversation, setSelectedConversation] = useState('');
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [chatFilter, setChatFilter] = useState('all');
  const [groupDialogOpen, setGroupDialogOpen] = useState(false);
  const [blockTarget, setBlockTarget] = useState(null);
  const [blockBusy, setBlockBusy] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupMemberIds, setGroupMemberIds] = useState([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarFileName, setAvatarFileName] = useState('');
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState([]);
  const [unreadCounts, setUnreadCounts] = useState({});
  const [openMessageMenuId, setOpenMessageMenuId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [peopleVersion, setPeopleVersion] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    () => localStorage.getItem('commonroom-notifications') !== 'off',
  );
  const [detailTab, setDetailTab] = useState('media');
  const [sharedItems, setSharedItems] = useState([]);
  const [sharedOffset, setSharedOffset] = useState(0);
  const [sharedHasMore, setSharedHasMore] = useState(false);
  const [sharedLoading, setSharedLoading] = useState(false);
  const [sharedRevision, setSharedRevision] = useState(0);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [callInfo, setCallInfo] = useState(null);
  const [callMediaReady, setCallMediaReady] = useState(false);
  const [remoteStream, setRemoteStream] = useState(null);
  const [callMuted, setCallMuted] = useState(false);
  const [cameraDisabled, setCameraDisabled] = useState(false);
  const socketRef = useRef(null);
  const bottomRef = useRef(null);
  const mediaInputRef = useRef(null);
  const documentInputRef = useRef(null);
  const messageInputRef = useRef(null);
  const activeConversationRef = useRef('');
  const viewingConversationRef = useRef('');
  const unreadRevisionRef = useRef(0);
  const notificationAudioRef = useRef(null);
  const callInfoRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const localStreamRef = useRef(null);
  const pendingIceRef = useRef([]);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const callTimeoutRef = useRef(null);

  const updateCallInfo = useCallback((next) => {
    callInfoRef.current = next;
    setCallInfo(next);
  }, []);

  const closeCall = useCallback(() => {
    window.clearTimeout(callTimeoutRef.current);
    callTimeoutRef.current = null;
    peerConnectionRef.current?.close();
    peerConnectionRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setRemoteStream(null);
    pendingIceRef.current = [];
    setCallMediaReady(false);
    setCallMuted(false);
    setCameraDisabled(false);
    callInfoRef.current = null;
    setCallInfo(null);
  }, []);

  const sendCallSignal = useCallback((signal, onResult) => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      onResult?.({ error: 'Chat connection is unavailable' });
      return;
    }
    socket.emit('call_signal', signal, onResult);
  }, []);

  function createPeerConnection(call) {
    const iceServers = [
      { urls: import.meta.env.VITE_STUN_URL || 'stun:stun.l.google.com:19302' },
    ];
    if (import.meta.env.VITE_TURN_URL) {
      iceServers.push({
        urls: import.meta.env.VITE_TURN_URL.split(',').map((url) => url.trim()),
        username: import.meta.env.VITE_TURN_USERNAME,
        credential: import.meta.env.VITE_TURN_CREDENTIAL,
      });
    }

    const peerConnection = new RTCPeerConnection({ iceServers });
    peerConnectionRef.current = peerConnection;
    localStreamRef.current?.getTracks().forEach((track) => {
      peerConnection.addTrack(track, localStreamRef.current);
    });
    peerConnection.ontrack = (event) => {
      setRemoteStream(event.streams[0]);
    };
    peerConnection.onicecandidate = (event) => {
      if (!event.candidate) return;
      sendCallSignal({
        conversationId: call.conversationId,
        toUserId: call.peerId,
        callId: call.callId,
        type: 'ice_candidate',
        candidate: event.candidate.toJSON(),
      }, (result) => {
        if (result?.error) setError(result.error);
      });
    };
    peerConnection.onconnectionstatechange = () => {
      if (peerConnection.connectionState === 'connected') {
        window.clearTimeout(callTimeoutRef.current);
        const current = callInfoRef.current;
        if (current?.callId === call.callId) updateCallInfo({ ...current, status: 'active' });
      } else if (peerConnection.connectionState === 'failed') {
        setError('The call could not connect. Check your network or TURN configuration.');
        closeCall();
      }
    };
    return peerConnection;
  }

  const addPendingIceCandidates = useCallback(async (peerConnection, callId) => {
    const candidates = pendingIceRef.current.filter((entry) => entry.callId === callId);
    pendingIceRef.current = pendingIceRef.current.filter((entry) => entry.callId !== callId);
    for (const entry of candidates) {
      await peerConnection.addIceCandidate(new RTCIceCandidate(entry.candidate));
    }
  }, []);

  async function startCall(mediaType) {
    if (!selectedChat || selectedChat.type !== 'direct' || callInfoRef.current) return;
    if (!isPersonOnline(selectedChat)) {
      setError(`${selectedChat.title} is offline.`);
      return;
    }

    const call = {
      callId: crypto.randomUUID(),
      conversationId: selectedConversation,
      peerId: String(selectedChat._id),
      peerName: selectedChat.title,
      peerAvatar: selectedChat.avatarUrl,
      mediaType,
      direction: 'outgoing',
      status: 'calling',
    };
    updateCallInfo(call);
    callTimeoutRef.current = window.setTimeout(() => {
      if (callInfoRef.current?.callId === call.callId) {
        setError('No answer. The call ended.');
        closeCall();
      }
    }, 45000);
    try {
      const stream = await acquireCallMedia(mediaType);
      if (callInfoRef.current?.callId !== call.callId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      localStreamRef.current = stream;
      setCallMediaReady(true);
      updateCallInfo({ ...call, status: 'calling' });
      const peerConnection = createPeerConnection(call);
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);
      sendCallSignal({
        conversationId: call.conversationId,
        toUserId: call.peerId,
        callId: call.callId,
        type: 'offer',
        mediaType,
        sdp: peerConnection.localDescription,
      }, (result) => {
        if (result?.error && callInfoRef.current?.callId === call.callId) {
          setError(result.error);
          closeCall();
        }
      });
    } catch (err) {
      closeCall();
      setError(err.name === 'NotAllowedError'
        ? 'Allow microphone and camera access to start a call.'
        : `Could not start the call: ${err.message}`);
    }
  }

  async function acceptCall() {
    const call = callInfoRef.current;
    if (!call || call.direction !== 'incoming' || !call.offer) return;
    try {
      const stream = await acquireCallMedia(call.mediaType);
      if (callInfoRef.current?.callId !== call.callId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      localStreamRef.current = stream;
      setCallMediaReady(true);
      const peerConnection = createPeerConnection(call);
      await peerConnection.setRemoteDescription(new RTCSessionDescription(call.offer));
      await addPendingIceCandidates(peerConnection, call.callId);
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);
      window.clearTimeout(callTimeoutRef.current);
      updateCallInfo({ ...call, status: 'connecting' });
      sendCallSignal({
        conversationId: call.conversationId,
        toUserId: call.peerId,
        callId: call.callId,
        type: 'answer',
        sdp: peerConnection.localDescription,
      }, (result) => {
        if (result?.error) {
          setError(result.error);
          closeCall();
        }
      });
    } catch (err) {
      setError(err.name === 'NotAllowedError'
        ? 'Allow microphone and camera access to answer the call.'
        : `Could not answer the call: ${err.message}`);
      sendCallSignal({
        conversationId: call.conversationId,
        toUserId: call.peerId,
        callId: call.callId,
        type: 'reject',
      });
      closeCall();
    }
  }

  const rejectCall = useCallback(() => {
    const call = callInfoRef.current;
    if (!call) return;
    sendCallSignal({
      conversationId: call.conversationId,
      toUserId: call.peerId,
      callId: call.callId,
      type: 'reject',
    });
    closeCall();
  }, [closeCall, sendCallSignal]);

  function endCall() {
    const call = callInfoRef.current;
    if (call) {
      sendCallSignal({
        conversationId: call.conversationId,
        toUserId: call.peerId,
        callId: call.callId,
        type: 'hangup',
      });
    }
    closeCall();
  }

  function toggleCallMute() {
    const next = !callMuted;
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    setCallMuted(next);
  }

  function toggleCallCamera() {
    const next = !cameraDisabled;
    localStreamRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = !next;
    });
    setCameraDisabled(next);
  }

  function acquireCallMedia(mediaType) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Calls require HTTPS (or localhost) and browser media support.');
    }
    return navigator.mediaDevices.getUserMedia({
      audio: true,
      video: mediaType === 'video',
    });
  }

  function playNotificationSound() {
    if (localStorage.getItem('commonroom-notifications') === 'off') return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;

      const context = notificationAudioRef.current || new AudioContext();
      notificationAudioRef.current = context;

      const play = () => {
        const now = context.currentTime;
        const gain = context.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.12, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
        gain.connect(context.destination);

        [880, 660].forEach((frequency, index) => {
          const oscillator = context.createOscillator();
          oscillator.type = 'sine';
          oscillator.frequency.setValueAtTime(frequency, now + index * 0.09);
          oscillator.connect(gain);
          oscillator.start(now + index * 0.09);
          oscillator.stop(now + 0.22);
        });
      };

      if (context.state === 'suspended') {
        context.resume().then(play).catch(() => {});
      } else {
        play();
      }
    } catch {
      // Browsers may block audio autoplay; the next user interaction unlocks it.
    }
  }

  useEffect(() => {
    function unlockNotificationAudio() {
      const context = notificationAudioRef.current;
      if (context?.state === 'suspended') context.resume().catch(() => {});
    }

    window.addEventListener('pointerdown', unlockNotificationAudio);
    window.addEventListener('keydown', unlockNotificationAudio);
    return () => {
      window.removeEventListener('pointerdown', unlockNotificationAudio);
      window.removeEventListener('keydown', unlockNotificationAudio);
    };
  }, []);

  useEffect(() => {
    const viewingConversation = activePage === 'messages' ? selectedConversation : '';
    activeConversationRef.current = viewingConversation;
    viewingConversationRef.current = viewingConversation;
  }, [activePage, selectedConversation]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [callInfo, remoteStream]);

  useEffect(() => {
    if (!token) return undefined;

    let active = true;
    apiRequest(token, '/api/auth/me')
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser);
      })
      .catch(() => {
        localStorage.removeItem('commonroom-token');
        if (active) {
          setToken('');
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token || !user) return undefined;
    let active = true;
    const unreadRevision = unreadRevisionRef.current;

    Promise.all([
      apiRequest(token, '/api/people'),
      apiRequest(token, '/api/people/friends'),
      apiRequest(token, '/api/people/requests'),
      apiRequest(token, '/api/messages/unread'),
      apiRequest(token, '/api/groups'),
      apiRequest(token, '/api/people/blocked'),
    ])
      .then(([allPeople, allFriends, allRequests, unread, allGroups, allBlocked]) => {
        if (!active) return;
        setPeople(allPeople);
        setFriends(allFriends);
        setGroups(allGroups);
        setRequests(allRequests);
        setBlockedUsers(allBlocked);
        setPresence((current) => {
          const next = { ...current };
          [...allPeople, ...allFriends, ...allGroups.flatMap((group) => group.members)].forEach(
            (person) => {
              next[String(person._id)] = Boolean(person.isOnline);
            },
          );
          return next;
        });
        if (unreadRevisionRef.current === unreadRevision) {
          setUnreadCounts(unreadCountMap(unread));
        }
        setSelectedConversation((current) =>
          current &&
          [...allFriends, ...allGroups].some((item) => item.conversationId === current)
            ? current
            : '',
        );
      })
      .catch((err) => {
        if (active) setError(err.message);
      });

    return () => {
      active = false;
    };
  }, [token, user, peopleVersion]);

  useEffect(() => {
    if (!token || !user) return undefined;

    const socket = io(SERVER_URL, { auth: { token } });
    socketRef.current = socket;
    socket.on('connect', () => {
      setConnected(true);
      setPeopleVersion((version) => version + 1);
    });
    socket.on('disconnect', () => {
      setConnected(false);
      if (callInfoRef.current) {
        setError('Call signaling disconnected.');
        closeCall();
      }
    });
    socket.on('connect_error', (err) => {
      setConnected(false);
      setError(`Chat connection failed: ${err.message}`);
    });
    socket.on('presence_changed', ({ userId, online }) => {
      setPresence((current) => ({ ...current, [String(userId)]: Boolean(online) }));
    });
    socket.on('receive_message', (incoming) => {
      if (incoming.conversationId !== activeConversationRef.current) return;
      setMessages((current) =>
        current.some((message) => message._id === incoming._id)
          ? current
          : [...current, incoming],
      );
    });
    socket.on('incoming_message', ({ conversationId, message }) => {
      socket.emit('ack_message_delivered', {
        conversationId,
        messageId: message._id,
      });
      playNotificationSound();
      unreadRevisionRef.current += 1;
      const unreadRevision = unreadRevisionRef.current;
      if (viewingConversationRef.current === conversationId) {
        setMessages((current) =>
          current.some((existing) => String(existing._id) === String(message._id))
            ? current
            : [...current, message],
        );
        apiRequest(token, `/api/messages/${encodeURIComponent(conversationId)}/read`, {
          method: 'POST',
        })
          .then(() => {
            if (unreadRevisionRef.current === unreadRevision) {
              setUnreadCounts((current) => ({ ...current, [conversationId]: 0 }));
            }
          })
          .catch((err) => setError(err.message));
      } else {
        setUnreadCounts((current) => ({
          ...current,
          [conversationId]: (current[conversationId] || 0) + 1,
        }));
      }
    });
    socket.on('message_status', ({ messageId, deliveredTo, readBy }) => {
      setMessages((current) =>
        current.map((message) =>
          String(message._id) === String(messageId)
            ? { ...message, deliveredTo, readBy }
            : message,
        ),
      );
    });
    socket.on('message_hidden', ({ conversationId, messageId }) => {
      setMessages((current) =>
        current.filter(
          (message) =>
            message.conversationId !== conversationId || String(message._id) !== messageId,
        ),
      );
      setSharedRevision((revision) => revision + 1);
    });
    socket.on('attachment_hidden', ({ conversationId, messageId, attachmentId }) => {
      setMessages((current) =>
        current.flatMap((message) => {
          if (
            message.conversationId !== conversationId ||
            String(message._id) !== messageId
          ) {
            return [message];
          }
          const attachments = (message.attachments || []).filter(
            (attachment) => String(attachment.attachmentId) !== attachmentId,
          );
          return !message.text && attachments.length === 0
            ? []
            : [{ ...message, attachments }];
        }),
      );
      setSharedRevision((revision) => revision + 1);
    });
    socket.on('conversation_changed', ({ conversationId }) => {
      if (activeConversationRef.current !== conversationId) return;
      apiRequest(token, `/api/messages/${encodeURIComponent(conversationId)}`)
        .then((history) => {
          if (activeConversationRef.current === conversationId) {
            setMessages(history);
            setSharedRevision((revision) => revision + 1);
          }
        })
        .catch((err) => setError(err.message));
    });
    socket.on('unread_counts_updated', () => {
      const unreadRevision = ++unreadRevisionRef.current;
      apiRequest(token, '/api/messages/unread')
        .then((unread) => {
          if (unreadRevisionRef.current === unreadRevision) {
            setUnreadCounts(unreadCountMap(unread));
          }
        })
        .catch((err) => setError(err.message));
    });
    socket.on('message_error', ({ error: messageError }) => setError(messageError));
    socket.on('people_updated', () => setPeopleVersion((version) => version + 1));
    socket.on('groups_updated', () => setPeopleVersion((version) => version + 1));
    socket.on('conversation_blocked', ({ conversationId, blockedBy }) => {
      if (callInfoRef.current?.conversationId === conversationId) closeCall();
      if (activeConversationRef.current === conversationId) {
        setSelectedConversation('');
        setMessages([]);
        setPendingAttachments([]);
        setSharedItems([]);
      }
      setNotice(String(blockedBy) === String(user._id)
        ? 'You blocked this person.'
        : 'This person is no longer available.');
    });
    socket.on('call_signal', async (signal) => {
      try {
        const current = callInfoRef.current;
        if (signal.type === 'offer') {
          if (current) {
            sendCallSignal({
              conversationId: signal.conversationId,
              toUserId: signal.fromUserId,
              callId: signal.callId,
              type: 'reject',
            });
            return;
          }
          const incomingCall = {
            callId: signal.callId,
            conversationId: signal.conversationId,
            peerId: signal.fromUserId,
            peerName: signal.fromUsername,
            mediaType: signal.mediaType,
            direction: 'incoming',
            status: 'ringing',
            offer: signal.sdp,
          };
          updateCallInfo(incomingCall);
          callTimeoutRef.current = window.setTimeout(() => {
            if (callInfoRef.current?.callId === incomingCall.callId) rejectCall();
          }, 60000);
          return;
        }
        if (!current || signal.callId !== current.callId || signal.fromUserId !== current.peerId) {
          if (signal.type === 'ice_candidate' && pendingIceRef.current.length < 64) {
            pendingIceRef.current.push({ callId: signal.callId, candidate: signal.candidate });
          }
          return;
        }
        if (signal.type === 'answer' && current.direction === 'outgoing') {
          const peerConnection = peerConnectionRef.current;
          if (!peerConnection) return;
          window.clearTimeout(callTimeoutRef.current);
          await peerConnection.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          await addPendingIceCandidates(peerConnection, current.callId);
          updateCallInfo({ ...current, status: 'connecting' });
        } else if (signal.type === 'ice_candidate') {
          const peerConnection = peerConnectionRef.current;
          if (peerConnection?.remoteDescription) {
            await peerConnection.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } else {
            pendingIceRef.current.push({ callId: signal.callId, candidate: signal.candidate });
          }
        } else if (signal.type === 'reject') {
          setNotice(`${current.peerName} declined the call.`);
          closeCall();
        } else if (signal.type === 'hangup') {
          setNotice(`${current.peerName} ended the call.`);
          closeCall();
        }
      } catch (err) {
        setError(`Call signaling failed: ${err.message}`);
        closeCall();
      }
    });

    return () => {
      if (callInfoRef.current) closeCall();
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [
    token,
    user,
    addPendingIceCandidates,
    closeCall,
    rejectCall,
    sendCallSignal,
    updateCallInfo,
  ]);

  useEffect(() => {
    if (!token || activePage !== 'messages' || !selectedConversation) return undefined;
    let active = true;
    const unreadRevision = unreadRevisionRef.current;

    apiRequest(token, `/api/messages/${encodeURIComponent(selectedConversation)}/read`, {
      method: 'POST',
    })
      .then(() => {
        if (active && unreadRevisionRef.current === unreadRevision) {
          setUnreadCounts((current) => ({ ...current, [selectedConversation]: 0 }));
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });

    return () => {
      active = false;
    };
  }, [token, activePage, selectedConversation]);

  const selectedFriend = friends.find(
    (friend) => friend.conversationId === selectedConversation,
  );
  const selectedGroup = groups.find(
    (group) => group.conversationId === selectedConversation,
  );
  const selectedChat = selectedFriend
    ? { ...selectedFriend, type: 'direct', title: selectedFriend.username }
    : selectedGroup
      ? { ...selectedGroup, type: 'group', title: selectedGroup.name }
      : null;
  const chatItems = [
    ...friends.map((friend) => ({ ...friend, type: 'direct', title: friend.username })),
    ...groups.map((group) => ({ ...group, type: 'group', title: group.name })),
  ];
  const recipientIds = selectedChat
    ? selectedChat.type === 'group'
      ? selectedChat.members
          .map((member) => String(member._id))
          .filter((memberId) => memberId !== String(user._id))
      : [String(selectedChat._id)]
    : [];
  const isPersonOnline = (person) =>
    Boolean(presence[String(person?._id)] ?? person?.isOnline);

  useEffect(() => {
    if (!token || !selectedConversation) return undefined;

    let active = true;
    apiRequest(token, `/api/messages/${encodeURIComponent(selectedConversation)}`)
      .then((history) => {
        if (active) setMessages(history);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });

    if (connected) {
      socketRef.current?.emit('join_conversation', { conversationId: selectedConversation });
    }

    return () => {
      active = false;
    };
  }, [token, selectedConversation, connected]);

  useEffect(() => {
    if (!token || !selectedConversation) return undefined;

    let active = true;
    apiRequest(token, `/api/messages/${encodeURIComponent(selectedConversation)}/shared?limit=50&offset=0`)
      .then(({ items, hasMore, nextOffset }) => {
        if (!active) return;
        setSharedItems(items);
        setSharedOffset(nextOffset);
        setSharedHasMore(hasMore);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setSharedLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, selectedConversation, messages.length, sharedRevision]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function refreshPeople() {
    const unreadRevision = unreadRevisionRef.current;
    const [allPeople, allFriends, allRequests, unread, allGroups, allBlocked] = await Promise.all([
      apiRequest(token, '/api/people'),
      apiRequest(token, '/api/people/friends'),
      apiRequest(token, '/api/people/requests'),
      apiRequest(token, '/api/messages/unread'),
      apiRequest(token, '/api/groups'),
      apiRequest(token, '/api/people/blocked'),
    ]);
    setPeople(allPeople);
    setFriends(allFriends);
    setGroups(allGroups);
    setRequests(allRequests);
    setBlockedUsers(allBlocked);
    setPresence((current) => {
      const next = { ...current };
      [...allPeople, ...allFriends, ...allGroups.flatMap((group) => group.members)].forEach(
        (person) => {
          next[String(person._id)] = Boolean(person.isOnline);
        },
      );
      return next;
    });
    if (unreadRevisionRef.current === unreadRevision) {
      setUnreadCounts(unreadCountMap(unread));
    }
    setSelectedConversation((current) =>
      current && [...allFriends, ...allGroups].some((item) => item.conversationId === current)
        ? current
        : '',
    );
  }

  function handleAuthenticated(result) {
    localStorage.setItem('commonroom-token', result.token);
    setUser(result.user);
    setToken(result.token);
    setError('');
    setActivePage('messages');
  }

  async function handleLogout() {
    endCall();
    try {
      await apiRequest(token, '/api/auth/logout', { method: 'POST' });
    } catch (err) {
      setError(err.message);
    } finally {
      localStorage.removeItem('commonroom-token');
      setToken('');
      setUser(null);
      setFriends([]);
      setGroups([]);
      setPeople([]);
      setRequests([]);
      setBlockedUsers([]);
      setPresence({});
      setUnreadCounts({});
      setSelectedConversation('');
      setMessages([]);
      setPendingAttachments([]);
    }
  }

  async function sendFriendRequest(personId) {
    setError('');
    setNotice('');
    try {
      await apiRequest(token, `/api/people/requests/${personId}`, { method: 'POST' });
      await refreshPeople();
      setNotice('Your chat request was sent.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function respondToRequest(requestId, action) {
    setError('');
    try {
      await apiRequest(token, `/api/people/requests/${requestId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      await refreshPeople();
      if (action === 'accept') setNotice('You are connected. Say hello!');
    } catch (err) {
      setError(err.message);
    }
  }

  async function blockUser() {
    if (!blockTarget) return;
    setError('');
    setBlockBusy(true);
    try {
      await apiRequest(token, `/api/people/block/${blockTarget._id}`, { method: 'POST' });
      setBlockTarget(null);
      setSelectedConversation('');
      setMessages([]);
      setPendingAttachments([]);
      await refreshPeople();
      setNotice(`${blockTarget.username} was blocked. You can unblock them in settings.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBlockBusy(false);
    }
  }

  async function unblockUser(person) {
    setError('');
    try {
      await apiRequest(token, `/api/people/block/${person._id}`, { method: 'DELETE' });
      await refreshPeople();
      setNotice(`${person.username} was unblocked. Send them a new chat request to reconnect.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function createGroup(event) {
    event.preventDefault();
    setError('');
    setCreatingGroup(true);
    try {
      const result = await apiRequest(token, '/api/groups', {
        method: 'POST',
        body: JSON.stringify({ name: groupName, memberIds: groupMemberIds }),
      });
      setGroups((current) => [
        result.group,
        ...current.filter((group) => group._id !== result.group._id),
      ]);
      setGroupDialogOpen(false);
      setGroupName('');
      setGroupMemberIds([]);
      setActivePage('messages');
      setMessages([]);
      setSelectedConversation(result.group.conversationId);
      setNotice('Your group is ready to chat.');
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingGroup(false);
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const profile = {
      username: form.get('username'),
      about: form.get('about'),
      bio: form.get('bio'),
    };

    try {
      const result = await apiRequest(token, '/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(profile),
      });
      setUser(result.user);
      setNotice('Your profile has been updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function showDeleteDialog(message, attachment = null) {
    setOpenMessageMenuId('');
    setDeleteTarget({ message, attachment });
  }

  async function confirmDelete(scope) {
    if (!deleteTarget) return;
    const { message, attachment } = deleteTarget;
    const path = attachment
      ? `/api/messages/${encodeURIComponent(selectedConversation)}/${message._id}/attachments/${attachment.attachmentId}`
      : `/api/messages/${encodeURIComponent(selectedConversation)}/${message._id}`;
    setDeleteBusy(true);
    try {
      const result = await apiRequest(token, path, {
        method: 'DELETE',
        body: JSON.stringify({ scope }),
      });
      setMessages((current) =>
        current.flatMap((item) => {
          if (String(item._id) !== String(message._id)) return [item];
          if (result.messageHidden || !result.message) return [];
          return [result.message];
        }),
      );
      setDeleteTarget(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleteBusy(false);
    }
  }

  async function uploadAvatar(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setAvatarFileName(file.name);
    setError('');
    setNotice('');
    setAvatarBusy(true);
    const form = new FormData();
    form.append('avatar', file);

    try {
      const result = await apiRequest(token, '/api/auth/avatar', {
        method: 'POST',
        body: form,
      });
      setUser(result.user);
      setNotice('Your profile photo has been updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setAvatarBusy(false);
    }
  }

  async function uploadAttachments(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length || !selectedConversation) return;
    if (files.length + pendingAttachments.length > 5) {
      setError('You can attach up to 5 files to a message.');
      return;
    }
    if (files.some((file) => file.size > 10 * 1024 * 1024)) {
      setError('Each file must be 10 MB or smaller.');
      return;
    }

    setError('');
    setUploadingFiles(true);
    const conversationId = selectedConversation;
    const form = new FormData();
    files.forEach((file) => form.append('files', file));

    try {
      const result = await apiRequest(
        token,
        `/api/attachments/${encodeURIComponent(conversationId)}`,
        { method: 'POST', body: form },
      );
      if (activeConversationRef.current === conversationId) {
        setPendingAttachments((current) => [...current, ...result.attachments]);
      } else {
        setNotice('Files were uploaded for the previous conversation, not attached here.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadingFiles(false);
    }
  }

  function chooseAttachment(type) {
    setAttachmentMenuOpen(false);
    const input = type === 'media' ? mediaInputRef.current : documentInputRef.current;
    input?.click();
  }

  async function loadMoreSharedItems() {
    if (sharedLoading || !sharedHasMore) return;
    setSharedLoading(true);
    try {
      const result = await apiRequest(
        token,
        `/api/messages/${encodeURIComponent(selectedConversation)}/shared?limit=50&offset=${sharedOffset}`,
      );
      setSharedItems((current) => [...current, ...result.items]);
      setSharedOffset(result.nextOffset);
      setSharedHasMore(result.hasMore);
    } catch (err) {
      setError(err.message);
    } finally {
      setSharedLoading(false);
    }
  }

  function insertEmoji(emoji) {
    const input = messageInputRef.current;
    const cursor = input?.selectionStart ?? draft.length;
    const selectionEnd = input?.selectionEnd ?? cursor;
    const nextDraft = `${draft.slice(0, cursor)}${emoji}${draft.slice(selectionEnd)}`;
    setDraft(nextDraft);
    setEmojiPickerOpen(false);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(cursor + emoji.length, cursor + emoji.length);
    });
  }

  function sendMessage(event) {
    event.preventDefault();
    const text = draft.trim();
    if ((!text && pendingAttachments.length === 0) || !selectedConversation || !socketRef.current?.connected) return;
    socketRef.current.emit(
      'send_message',
      {
        conversationId: selectedConversation,
        text,
        attachmentIds: pendingAttachments.map((attachment) => attachment.attachmentId),
      },
      (result) => {
        if (result?.error) {
          setError(result.error);
          return;
        }
        setDraft('');
        setPendingAttachments([]);
      },
    );
  }

  if (authLoading) {
    return <main className="loading-screen">Getting your space ready…</main>;
  }
  if (!token || !user) return <AuthScreen onAuthenticated={handleAuthenticated} />;

  const filteredPeople = people.filter((person) => {
    const query = search.trim().toLowerCase();
    return !query || `${person.username} ${person.about} ${person.bio}`.toLowerCase().includes(query);
  });
  const filteredChatItems = chatItems.filter((item) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [
      item.title,
      item.about,
      ...(item.type === 'group' ? item.members.map((member) => member.username) : []),
    ].join(' ').toLowerCase().includes(query);
    const matchesFilter = chatFilter === 'all'
      || (chatFilter === 'groups' && item.type === 'group')
      || (chatFilter === 'unread' && unreadCounts[item.conversationId] > 0);
    return matchesSearch && matchesFilter;
  });
  const requestByUser = new Map(requests.map((request) => [request._id || request.userId, request]));
  const unreadTotal = Object.values(unreadCounts).reduce((total, count) => total + count, 0);
  const sharedAttachments = sharedItems.flatMap((item) =>
    (item.attachments || []).map((attachment) => ({
      ...attachment,
      messageId: item.messageId,
    })),
  );
  const mediaItems = sharedAttachments.filter((item) =>
    item.mimeType?.startsWith('image/') || item.mimeType?.startsWith('video/'),
  );
  const documentItems = sharedAttachments.filter((item) => !mediaItems.includes(item));
  const sharedLinks = Array.from(new Set(sharedItems.flatMap((item) =>
    item.text?.match(/https?:\/\/[^\s<>()]+/g) || [],
  )));

  return (
    <div className={`commonroom-app page-${activePage} ${selectedChat ? 'has-selected-chat' : ''}`}>
      <aside className="app-rail">
        <a className="rail-brand" href="/" aria-label="Commonroom home">c</a>
        <nav className="rail-navigation" aria-label="Main navigation">
          <button
            type="button"
            className={`rail-button ${activePage === 'messages' ? 'active' : ''}`}
            aria-label="Chats"
            title="Chats"
            onClick={() => setActivePage('messages')}
          >
            <span aria-hidden="true">▤</span>
            {unreadTotal > 0 && <span className="rail-unread">{unreadTotal > 99 ? '99+' : unreadTotal}</span>}
          </button>
          <button
            type="button"
            className={`rail-button ${activePage === 'people' ? 'active' : ''}`}
            aria-label="Find people"
            title="Find people"
            onClick={() => setActivePage('people')}
          >
            <span aria-hidden="true">♧</span>
            {requests.filter((request) => request.direction === 'incoming').length > 0 && (
              <span className="rail-unread">
                {requests.filter((request) => request.direction === 'incoming').length}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`rail-button ${activePage === 'settings' ? 'active' : ''}`}
            aria-label="Settings"
            title="Settings"
            onClick={() => setActivePage('settings')}
          >
            <span aria-hidden="true">⚙</span>
          </button>
        </nav>
        <div className="rail-bottom">
          <span
            className={`connection-indicator ${connected ? 'connected' : ''}`}
            title={connected ? 'Connected to Commonroom' : 'Reconnecting to Commonroom'}
          />
          <button
            className="rail-profile"
            type="button"
            aria-label={`Profile settings for ${user.username}`}
            onClick={() => setActivePage('settings')}
          >
            <Avatar person={user} size="small" />
          </button>
          <button className="rail-button rail-logout" type="button" aria-label="Sign out" title="Sign out" onClick={handleLogout}>
            <span aria-hidden="true">↗</span>
          </button>
        </div>
      </aside>

      <aside className="chat-sidebar">
        <header className="chat-sidebar-header">
          <div>
            <span className="sidebar-kicker">COMMONROOM</span>
            <h1>{activePage === 'messages' ? 'Chats' : activePage === 'people' ? 'People' : 'Settings'}</h1>
          </div>
          {activePage === 'messages' && (
            <div className="sidebar-header-actions">
              <button
                type="button"
                className="sidebar-action"
                aria-label="Find people"
                title="Find people"
                onClick={() => setActivePage('people')}
              >
                ♧
              </button>
              <button
                type="button"
                className="sidebar-action"
                aria-label="Create group"
                title="Create group"
                onClick={() => setGroupDialogOpen(true)}
              >
                ＋
              </button>
            </div>
          )}
        </header>
        <label className="chat-search">
          <span aria-hidden="true">⌕</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={activePage === 'people' ? 'Search people' : 'Search chats'}
            aria-label={activePage === 'people' ? 'Search people' : 'Search chats'}
          />
          {search && (
            <button type="button" aria-label="Clear search" onClick={() => setSearch('')}>×</button>
          )}
        </label>

        {activePage === 'messages' && (
          <>
            <div className="chat-filters" role="group" aria-label="Filter chats">
              {[
                ['all', 'All'],
                ['unread', 'Unread'],
                ['groups', 'Groups'],
              ].map(([filter, label]) => (
                <button
                  type="button"
                  key={filter}
                  className={chatFilter === filter ? 'active' : ''}
                  onClick={() => setChatFilter(filter)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="chat-list">
              {filteredChatItems.map((item) => {
                const unreadCount = unreadCounts[item.conversationId] || 0;
                const onlineMembers = item.type === 'group'
                  ? item.members.filter(isPersonOnline).length
                  : 0;
                const avatarPerson = item.type === 'group'
                  ? { username: item.name, avatarUrl: item.avatarUrl }
                  : item;
                return (
                  <button
                    type="button"
                    className={`chat-item ${selectedConversation === item.conversationId ? 'selected' : ''}`}
                    key={item.conversationId}
                    onClick={() => {
                      setActivePage('messages');
                      setMessages([]);
                      setPendingAttachments([]);
                      setSelectedConversation(item.conversationId);
                    }}
                  >
                    <span className="chat-item-avatar">
                      <Avatar person={avatarPerson} />
                      {item.type === 'direct' && (
                        <span className={`presence-dot ${isPersonOnline(item) ? 'online' : 'offline'}`} />
                      )}
                    </span>
                    <span className="chat-item-details">
                      <span className="chat-item-title">
                        <strong>{item.title}</strong>
                        {unreadCount > 0 && (
                          <span className="nav-count unread-count">
                            {unreadCount > 99 ? '99+' : unreadCount}
                          </span>
                        )}
                      </span>
                      <span className="chat-item-subtitle">
                        {item.type === 'group'
                          ? `${onlineMembers} online · ${item.memberCount} members`
                          : isPersonOnline(item) ? 'Online' : item.about || 'Offline'}
                      </span>
                    </span>
                  </button>
                );
              })}
              {filteredChatItems.length === 0 && (
                <div className="chat-list-empty">
                  {friends.length === 0 && groups.length === 0
                    ? 'Your chats will appear here. Find people or create a group to get started.'
                    : 'No chats match this filter.'}
                  <button type="button" onClick={() => setActivePage('people')}>Find people</button>
                </div>
              )}
            </div>
          </>
        )}
        {activePage === 'people' && (
          <div className="sidebar-info">
            <span className="sidebar-info-icon">♧</span>
            <strong>Meet your community</strong>
            <p>Send a chat request. Once it’s accepted, you can message each other.</p>
            <span>{people.length} members</span>
          </div>
        )}
        {activePage === 'settings' && (
          <div className="settings-sidebar-profile">
            <Avatar person={user} size="profile" />
            <strong>{user.username}</strong>
            <span>{user.email}</span>
            <span className={`profile-presence ${connected ? 'connected' : ''}`}>
              <span /> {connected ? 'Connected' : 'Reconnecting'}
            </span>
          </div>
        )}
      </aside>

      <main className="main-workspace">
        {(error || notice) && (
          <div className={`notice ${error ? 'notice-error' : 'notice-success'}`} role="status">
            <span>{error || notice}</span>
            <button
              className="notice-close"
              aria-label="Dismiss notification"
              onClick={() => {
                setError('');
                setNotice('');
              }}
            >
              ×
            </button>
          </div>
        )}

        {activePage === 'messages' && selectedChat && (
          <section className="chat-panel">
            <header className="chat-heading">
              <button
                type="button"
                className="chat-back-button"
                aria-label="Back to chats"
                onClick={() => {
                  setSelectedConversation('');
                  setMessages([]);
                  setPendingAttachments([]);
                }}
              >
                ‹
              </button>
              <span className="chat-heading-avatar">
                <Avatar
                  person={selectedChat.type === 'group'
                    ? { username: selectedChat.name, avatarUrl: selectedChat.avatarUrl }
                    : selectedChat}
                />
                {selectedChat.type === 'direct' && (
                  <span className={`presence-dot ${isPersonOnline(selectedChat) ? 'online' : 'offline'}`} />
                )}
              </span>
              <div className="chat-heading-title">
                <h2>{selectedChat.title}</h2>
                <span className="muted">
                  {selectedChat.type === 'group'
                    ? `${recipientIds.filter((memberId) =>
                        isPersonOnline(selectedChat.members.find((member) => String(member._id) === memberId))
                      ).length} online · ${selectedChat.memberCount} members`
                    : isPersonOnline(selectedChat) ? 'Online' : 'Offline'}
                </span>
              </div>
              <div className="chat-heading-tools">
                <span className="chat-private-label">
                  {selectedChat.type === 'group' ? 'Group conversation' : 'Private conversation'}
                </span>
                <button
                  type="button"
                  className="chat-tool-button"
                  aria-label="Start voice call"
                  title={selectedChat.type === 'direct' ? 'Voice call' : 'Calls are only available in direct chats'}
                  disabled={selectedChat.type !== 'direct' || Boolean(callInfo) || !connected}
                  onClick={() => startCall('audio')}
                >
                  ☏
                </button>
                <button
                  type="button"
                  className="chat-tool-button"
                  aria-label="Start video call"
                  title={selectedChat.type === 'direct' ? 'Video call' : 'Calls are only available in direct chats'}
                  disabled={selectedChat.type !== 'direct' || Boolean(callInfo) || !connected}
                  onClick={() => startCall('video')}
                >
                  ▷
                </button>
                <button
                  type="button"
                  className="chat-tool-button"
                  aria-label="Toggle conversation details"
                  title="Conversation details"
                  onClick={() => setDetailsOpen((open) => !open)}
                >
                  ⋮
                </button>
              </div>
            </header>
            <div className="message-list">
              {messages.length === 0 ? (
                <div className="conversation-empty">
                  <span className="empty-sparkle">✳</span>
                  <h3>Start with hello</h3>
                  <p>This is the beginning of your conversation in {selectedChat.title}.</p>
                </div>
              ) : (
                messages.map((message) => {
                  const ownMessage = String(message.senderUser) === String(user._id);
                  const senderPerson = selectedChat.type === 'group'
                    ? selectedChat.members.find((member) =>
                        String(member._id) === String(message.senderUser)
                      )
                    : selectedChat;
                  const readBy = (message.readBy || []).map(String);
                  const deliveredTo = (message.deliveredTo || []).map(String);
                  const messageState = recipientIds.length > 0 && recipientIds.every((id) => readBy.includes(id))
                    ? 'read'
                    : recipientIds.length > 0 && recipientIds.every((id) => deliveredTo.includes(id))
                      ? 'delivered'
                      : 'sent';
                  return (
                    <article className={`message ${ownMessage ? 'message-own' : ''}`} key={message._id}>
                      {!ownMessage && selectedChat.type === 'group' && (
                        <Avatar person={senderPerson || { username: message.sender }} size="tiny" />
                      )}
                      <div className="message-content">
                        {!ownMessage && selectedChat.type === 'group' && <strong>{message.sender}</strong>}
                        {message.deletedForEveryone ? (
                          <p className="deleted-message">This message was deleted</p>
                        ) : (
                          <>
                            {message.text && <p>{message.text}</p>}
                            {message.attachments?.map((attachment) => (
                              <span className="message-attachment-row" key={attachment.attachmentId}>
                                <MessageAttachment attachment={attachment} token={token} />
                                <button
                                  className="delete-attachment-button"
                                  type="button"
                                  onClick={() => showDeleteDialog(message, attachment)}
                                >
                                  Remove file
                                </button>
                              </span>
                            ))}
                          </>
                        )}
                        <div className="message-meta">
                          <time>
                            {message.createdAt
                              ? new Date(message.createdAt).toLocaleTimeString([], {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })
                              : ''}
                          </time>
                          {ownMessage && !message.deletedForEveryone && (
                            <span className={`message-ticks ${messageState}`} title={
                              messageState === 'read'
                                ? 'Read'
                                : messageState === 'delivered' ? 'Delivered' : 'Sent'
                            }>
                              {messageState === 'sent' ? '✓' : '✓✓'}
                            </span>
                          )}
                        </div>
                        <div className="message-actions">
                          <button
                            className="message-menu-toggle"
                            type="button"
                            aria-label="Message options"
                            aria-expanded={openMessageMenuId === String(message._id)}
                            onClick={() =>
                              setOpenMessageMenuId((current) =>
                                current === String(message._id) ? '' : String(message._id),
                              )
                            }
                          >
                            <span aria-hidden="true">⋮</span>
                          </button>
                          {openMessageMenuId === String(message._id) && (
                            <div className="message-menu">
                              <button type="button" onClick={() => showDeleteDialog(message)}>
                                Delete message
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>
            {pendingAttachments.length > 0 && (
              <div className="pending-attachments">
                {pendingAttachments.map((attachment) => (
                  <span className="pending-attachment" key={attachment.attachmentId}>
                    {attachment.originalName}
                    <button
                      type="button"
                      aria-label={`Remove ${attachment.originalName}`}
                      onClick={() => setPendingAttachments((current) =>
                        current.filter((item) => item.attachmentId !== attachment.attachmentId)
                      )}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <form className="composer" onSubmit={sendMessage}>
              <input
                ref={mediaInputRef}
                className="file-input-hidden"
                type="file"
                multiple
                accept={`${IMAGE_ACCEPT},${VIDEO_ACCEPT}`}
                onChange={uploadAttachments}
              />
              <input
                ref={documentInputRef}
                className="file-input-hidden"
                type="file"
                multiple
                accept={DOCUMENT_ACCEPT}
                onChange={uploadAttachments}
              />
              <div className="attachment-picker">
                <button
                  className="attach-button"
                  type="button"
                  aria-label="Add media or documents"
                  aria-expanded={attachmentMenuOpen}
                  title="Add media or documents"
                  disabled={uploadingFiles || pendingAttachments.length >= 5}
                  onClick={() => {
                    setEmojiPickerOpen(false);
                    setAttachmentMenuOpen((open) => !open);
                  }}
                >
                  {uploadingFiles ? '…' : '＋'}
                </button>
                {attachmentMenuOpen && (
                  <div className="attachment-menu" role="menu">
                    <button type="button" role="menuitem" onClick={() => chooseAttachment('media')}>
                      <span aria-hidden="true">▧</span> Photos &amp; videos
                    </button>
                    <button type="button" role="menuitem" onClick={() => chooseAttachment('documents')}>
                      <span aria-hidden="true">▤</span> Documents
                    </button>
                  </div>
                )}
              </div>
              <div className="composer-input-wrap">
                <input
                  ref={messageInputRef}
                  value={draft}
                  className="message-input"
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={`Message ${selectedChat.title}…`}
                  maxLength={4000}
                  aria-label="Message"
                />
                <button
                  type="button"
                  className="emoji-button"
                  aria-label="Add emoji"
                  aria-expanded={emojiPickerOpen}
                  onClick={() => {
                    setAttachmentMenuOpen(false);
                    setEmojiPickerOpen((open) => !open);
                  }}
                >
                  ☺
                </button>
                {emojiPickerOpen && (
                  <div className="emoji-picker" role="group" aria-label="Choose an emoji">
                    {EMOJI_OPTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        aria-label={`Insert ${emoji}`}
                        onClick={() => insertEmoji(emoji)}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                className="button button-primary"
                disabled={
                  !connected ||
                  uploadingFiles ||
                  (!draft.trim() && pendingAttachments.length === 0)
                }
              >
                Send <span>↑</span>
              </button>
            </form>
            {detailsOpen && (
              <aside className="chat-details">
                <div className="chat-details-profile">
                  <Avatar
                    person={selectedChat.type === 'group'
                      ? { username: selectedChat.name, avatarUrl: selectedChat.avatarUrl }
                      : selectedChat}
                    size="profile"
                  />
                  <h3>{selectedChat.title}</h3>
                  <span>{selectedChat.type === 'group'
                    ? `${selectedChat.memberCount} members`
                    : selectedChat.about || 'Commonroom member'}
                  </span>
                </div>
                <div className="details-section">
                  <div className="details-row">
                    <span>Notifications</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={notificationsEnabled}
                      className={`notification-toggle ${notificationsEnabled ? 'active' : ''}`}
                      onClick={() => {
                        const next = !notificationsEnabled;
                        setNotificationsEnabled(next);
                        localStorage.setItem('commonroom-notifications', next ? 'on' : 'off');
                      }}
                    >
                      <span />
                    </button>
                  </div>
                </div>
                <div className="details-section">
                  <div className="details-heading">
                    <strong>Members</strong>
                    <span>{selectedChat.type === 'group'
                      ? selectedChat.memberCount
                      : 2}
                    </span>
                  </div>
                  <div className="member-stack">
                    {(selectedChat.type === 'group'
                      ? selectedChat.members
                      : [user, selectedChat]
                    ).slice(0, 5).map((member) => (
                      <Avatar key={member._id || member.username} person={member} size="small" />
                    ))}
                  </div>
                </div>
                <div className="details-section shared-items-section">
                  <div className="detail-tabs" role="tablist" aria-label="Shared conversation items">
                    {[
                      ['media', 'Media', mediaItems.length],
                      ['links', 'Links', sharedLinks.length],
                      ['documents', 'Documents', documentItems.length],
                    ].map(([tab, label, count]) => (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={detailTab === tab}
                        className={detailTab === tab ? 'active' : ''}
                        onClick={() => setDetailTab(tab)}
                      >
                        {label}<span>{count}</span>
                      </button>
                    ))}
                  </div>
                  {detailTab === 'media' && (
                    mediaItems.length ? (
                      <div className="shared-grid">
                        {mediaItems.map((attachment) => (
                          <MessageAttachment
                            key={attachment.attachmentId}
                            attachment={attachment}
                            token={token}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="shared-empty">{sharedLoading ? 'Loading media…' : 'No media shared yet.'}</p>
                    )
                  )}
                  {detailTab === 'links' && (
                    sharedLinks.length ? (
                      <div className="shared-link-list">
                        {sharedLinks.map((link) => (
                          <a href={link} target="_blank" rel="noreferrer" key={link}>
                            <span aria-hidden="true">↗</span>
                            <div>
                              <strong>{link.replace(/^https?:\/\//, '').split('/')[0]}</strong>
                              <small>{link}</small>
                            </div>
                          </a>
                        ))}
                      </div>
                    ) : (
                      <p className="shared-empty">{sharedLoading ? 'Loading links…' : 'No links shared yet.'}</p>
                    )
                  )}
                  {detailTab === 'documents' && (
                    documentItems.length ? (
                      <div className="shared-document-list">
                        {documentItems.map((attachment) => (
                          <MessageAttachment
                            key={attachment.attachmentId}
                            attachment={attachment}
                            token={token}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="shared-empty">{sharedLoading ? 'Loading documents…' : 'No documents shared yet.'}</p>
                    )
                  )}
                  {sharedHasMore && (
                    <button
                      type="button"
                      className="shared-load-more"
                      disabled={sharedLoading}
                      onClick={loadMoreSharedItems}
                    >
                      {sharedLoading ? 'Loading…' : 'Load more'}
                    </button>
                  )}
                </div>
                {selectedChat.type === 'direct' && (
                  <div className="details-section block-user-section">
                    <button type="button" onClick={() => setBlockTarget(selectedChat)}>
                      Block {selectedChat.title}
                    </button>
                    <small>They won’t be able to message or call you.</small>
                  </div>
                )}
              </aside>
            )}
          </section>
        )}

        {activePage === 'messages' && !selectedChat && (
          <section className="welcome-panel">
            <div className="welcome-illustration" aria-hidden="true">
              <span className="welcome-orbit" />
              <span className="welcome-sparkle">✳</span>
              <span className="welcome-dot" />
            </div>
            <p className="eyebrow">YOUR COMMUNITY, ALL IN ONE PLACE</p>
            <h2>Welcome, {user.username}</h2>
            <p>
              {chatItems.length
                ? 'Select a conversation to catch up, or start a new group with your friends.'
                : 'Start a conversation by connecting with people in your community.'}
            </p>
            <div className="welcome-actions">
              <button className="button button-primary" onClick={() => setActivePage('people')}>
                Find people <span>→</span>
              </button>
              {friends.length > 0 && (
                <button className="button button-outline" onClick={() => setGroupDialogOpen(true)}>
                  Create a group
                </button>
              )}
            </div>
            <div className="welcome-connection">
              <span className={`connection-indicator ${connected ? 'connected' : ''}`} />
              {connected ? 'You’re connected' : 'Reconnecting to Commonroom'}
            </div>
          </section>
        )}

        {activePage === 'people' && (
          <section className="people-page">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">COMMUNITY</p>
                <h2>Find your people</h2>
                <p className="muted">Send a request. You can chat once they accept.</p>
              </div>
              <span className="people-total">{people.length} members</span>
            </div>

            {requests.some((request) => request.direction === 'incoming') && (
              <section className="requests-section">
                <h3>Chat requests <span>{requests.filter((r) => r.direction === 'incoming').length}</span></h3>
                {requests.filter((request) => request.direction === 'incoming').map((request) => (
                  <div className="request-card" key={request.requestId}>
                    <Avatar person={request} />
                    <div className="person-info">
                      <strong>{request.username}</strong>
                      <span>{request.about || 'Commonroom member'}</span>
                      {request.bio && <small>{request.bio}</small>}
                    </div>
                    <div className="request-actions">
                      <button className="button button-primary button-small" onClick={() => respondToRequest(request.requestId, 'accept')}>
                        Accept
                      </button>
                      <button className="button button-quiet button-small" onClick={() => respondToRequest(request.requestId, 'reject')}>
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {requests.some((request) => request.direction === 'outgoing') && (
              <p className="pending-note">
                {requests.filter((request) => request.direction === 'outgoing').length} request(s) waiting for a reply
              </p>
            )}

            <div className="people-grid">
              {filteredPeople.map((person) => {
                const isFriend = friends.some((friend) => friend._id === person._id);
                const request = requestByUser.get(person._id);
                let action;
                if (isFriend) {
                  action = <span className="connected-label">Connected</span>;
                } else if (request?.direction === 'incoming') {
                  action = (
                    <button className="button button-primary button-small" onClick={() => respondToRequest(request.requestId, 'accept')}>
                      Accept request
                    </button>
                  );
                } else if (request?.direction === 'outgoing') {
                  action = <span className="pending-label">Request sent</span>;
                } else {
                  action = (
                    <button className="button button-outline button-small" onClick={() => sendFriendRequest(person._id)}>
                      + Add friend
                    </button>
                  );
                }

                return (
                  <article className="person-card" key={person._id}>
                    <span className="person-avatar-wrap">
                      <Avatar person={person} size="large" />
                      <span className={`presence-dot ${isPersonOnline(person) ? 'online' : 'offline'}`} />
                    </span>
                    <div className="person-info">
                      <strong>{person.username}</strong>
                      <span>{person.about || 'Commonroom member'}</span>
                      {person.bio && <small>{person.bio}</small>}
                    </div>
                    {action}
                  </article>
                );
              })}
              {filteredPeople.length === 0 && (
                <div className="no-results">
                  {people.length === 0 ? 'You’re the first one here. Invite someone to join!' : 'No people match your search.'}
                </div>
              )}
            </div>
          </section>
        )}

        {activePage === 'settings' && (
          <section className="settings-page">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">MAKE IT YOURS</p>
                <h2>Profile settings</h2>
                <p className="muted">Let people know a little more about you.</p>
              </div>
            </div>
            <form className="settings-form" onSubmit={saveProfile}>
              <div className="profile-preview">
                <Avatar person={user} size="profile" />
                <div>
                  <strong>{user.username}</strong>
                  <span>{user.email}</span>
                </div>
              </div>
              <div className="settings-field">
                <span className="field-label">Profile picture</span>
                <div className="avatar-upload-row">
                  <label className="button button-outline file-select-button">
                    <input
                      type="file"
                      className="file-input-hidden"
                      accept="image/jpeg,image/png,image/gif,image/webp"
                      onChange={uploadAvatar}
                      disabled={avatarBusy}
                    />
                    <span>{avatarBusy ? 'Uploading…' : 'Choose photo'}</span>
                  </label>
                  <span className="selected-file-name">
                    {avatarFileName || 'No new photo selected'}
                  </span>
                </div>
                <small className="field-help">JPG, PNG, GIF, or WebP · up to 5 MB</small>
              </div>
              <label>
                Username
                <input name="username" required minLength={2} maxLength={32} defaultValue={user.username} />
              </label>
              <label>
                About
                <input name="about" maxLength={160} defaultValue={user.about || ''} placeholder="A short line about you" />
                <small>Up to 160 characters.</small>
              </label>
              <label>
                Bio
                <textarea name="bio" maxLength={500} rows={5} defaultValue={user.bio || ''} placeholder="Tell the community a little more about yourself…" />
                <small>Up to 500 characters.</small>
              </label>
              <button className="button button-primary" disabled={busy}>
                {busy ? 'Saving…' : 'Save changes'}
              </button>
              <button className="button button-quiet settings-signout" type="button" onClick={handleLogout}>
                Sign out of Commonroom
              </button>
            </form>
            <section className="blocked-users-section">
              <h3>Blocked users</h3>
              <p className="muted">Blocked people can’t message or call you.</p>
              {blockedUsers.length === 0 ? (
                <p className="shared-empty">You haven’t blocked anyone.</p>
              ) : blockedUsers.map((person) => (
                <div className="blocked-user-row" key={person._id}>
                  <Avatar person={person} size="small" />
                  <strong>{person.username}</strong>
                  <button type="button" className="button button-outline button-small" onClick={() => unblockUser(person)}>
                    Unblock
                  </button>
                </div>
              ))}
            </section>
          </section>
        )}
      </main>
      {callInfo && (
        <div className="call-backdrop">
          <section
            className={`call-dialog ${callInfo.status === 'ringing' ? 'call-incoming' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="call-dialog-title"
          >
            <header className="call-dialog-heading">
              <span>{callInfo.mediaType === 'video' ? 'Video call' : 'Voice call'}</span>
              <button type="button" aria-label="End call" onClick={endCall}>×</button>
            </header>
            {callInfo.status === 'ringing' ? (
              <div className="incoming-call-content">
                <Avatar person={{ username: callInfo.peerName }} size="profile" />
                <h2 id="call-dialog-title">{callInfo.peerName}</h2>
                <p>Incoming {callInfo.mediaType} call…</p>
                <div className="call-controls">
                  <button type="button" className="call-control call-decline" onClick={rejectCall}>
                    Decline
                  </button>
                  <button type="button" className="call-control call-accept" onClick={acceptCall}>
                    Accept
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h2 id="call-dialog-title" className="call-peer-title">{callInfo.peerName}</h2>
                <p className="call-status">
                  {callInfo.status === 'active'
                    ? 'Connected'
                    : callInfo.status === 'connecting' ? 'Connecting…' : 'Calling…'}
                </p>
                <div className={`call-media ${callInfo.mediaType}`}>
                  {callInfo.mediaType === 'audio' && (
                    <audio ref={remoteAudioRef} autoPlay />
                  )}
                  {callInfo.mediaType === 'video' && (
                    <>
                      <video ref={remoteVideoRef} autoPlay playsInline />
                      <video className="call-local-video" ref={localVideoRef} autoPlay muted playsInline />
                    </>
                  )}
                  {(callInfo.mediaType === 'audio' || !remoteStream?.getVideoTracks().length) && (
                    <div className="call-media-placeholder">
                      <Avatar person={{ username: callInfo.peerName }} size="profile" />
                      <span>{callInfo.status === 'active' ? 'Waiting for media…' : 'Waiting for answer'}</span>
                    </div>
                  )}
                </div>
                <div className="call-controls">
                  <button type="button" className={`call-control ${callMuted ? 'selected' : ''}`} disabled={!callMediaReady} onClick={toggleCallMute}>
                    {callMuted ? 'Unmute' : 'Mute'}
                  </button>
                  {callInfo.mediaType === 'video' && (
                    <button type="button" className={`call-control ${cameraDisabled ? 'selected' : ''}`} disabled={!callMediaReady} onClick={toggleCallCamera}>
                      {cameraDisabled ? 'Camera on' : 'Camera off'}
                    </button>
                  )}
                  <button type="button" className="call-control call-decline" onClick={endCall}>
                    End call
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
      {blockTarget && (
        <div className="dialog-backdrop">
          <section className="block-dialog" role="dialog" aria-modal="true" aria-labelledby="block-dialog-title">
            <h2 id="block-dialog-title">Block {blockTarget.username}?</h2>
            <p>
              They won’t be able to message or call you, and this direct chat will be removed.
              You can unblock them later in settings.
            </p>
            <div className="group-dialog-actions">
              <button
                type="button"
                className="button button-quiet"
                disabled={blockBusy}
                onClick={() => setBlockTarget(null)}
              >
                Cancel
              </button>
              <button type="button" className="button button-danger" disabled={blockBusy} onClick={blockUser}>
                {blockBusy ? 'Blocking…' : 'Block user'}
              </button>
            </div>
          </section>
        </div>
      )}
      {deleteTarget && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deleteBusy) setDeleteTarget(null);
          }}
        >
          <section
            className="delete-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
          >
            <div className="delete-dialog-heading">
              <span className="delete-dialog-icon">!</span>
              <button
                type="button"
                className="delete-dialog-close"
                aria-label="Close dialog"
                disabled={deleteBusy}
                onClick={() => setDeleteTarget(null)}
              >
                ×
              </button>
            </div>
            <h2 id="delete-dialog-title">
              Delete {deleteTarget.attachment ? 'file' : 'message'}?
            </h2>
            <p>
              {deleteTarget.attachment
                ? `Choose whether to remove “${deleteTarget.attachment.originalName}” just for you or for everyone.`
                : 'Choose whether to remove this message just for you or for everyone.'}
            </p>
            <div className="delete-dialog-actions">
              <button
                className="button button-outline"
                disabled={deleteBusy}
                onClick={() => confirmDelete('me')}
              >
                {deleteBusy ? 'Deleting…' : 'Delete for me'}
              </button>
              {String(deleteTarget.message.senderUser) === String(user._id) &&
                !deleteTarget.message.deletedForEveryone && (
                  <button
                    className="button button-danger"
                    disabled={deleteBusy}
                    onClick={() => confirmDelete('everyone')}
                  >
                    {deleteBusy ? 'Deleting…' : 'Delete for everyone'}
                  </button>
                )}
              <button
                className="button button-quiet"
                disabled={deleteBusy}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
            </div>
            {String(deleteTarget.message.senderUser) !== String(user._id) && (
              <small>Only your own messages and files can be deleted for everyone.</small>
            )}
          </section>
        </div>
      )}
      {groupDialogOpen && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !creatingGroup) setGroupDialogOpen(false);
          }}
        >
          <form className="group-dialog" onSubmit={createGroup}>
            <div className="group-dialog-heading">
              <div>
                <p className="eyebrow">BRING PEOPLE TOGETHER</p>
                <h2>Create a group</h2>
              </div>
              <button
                type="button"
                className="delete-dialog-close"
                aria-label="Close dialog"
                disabled={creatingGroup}
                onClick={() => setGroupDialogOpen(false)}
              >
                ×
              </button>
            </div>
            <label className="group-name-field">
              Group name
              <input
                autoFocus
                required
                minLength={1}
                maxLength={50}
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                placeholder="Weekend plans"
              />
            </label>
            <div className="group-friend-list">
              <span className="field-label">Add friends ({groupMemberIds.length} selected)</span>
              {friends.length === 0 ? (
                <p className="muted">Connect with a friend before creating a group.</p>
              ) : friends.map((friend) => (
                <label className="group-friend-option" key={friend._id}>
                  <input
                    type="checkbox"
                    checked={groupMemberIds.includes(String(friend._id))}
                    onChange={(event) => {
                      setGroupMemberIds((current) => event.target.checked
                        ? [...current, String(friend._id)]
                        : current.filter((id) => id !== String(friend._id)));
                    }}
                  />
                  <Avatar person={friend} size="small" />
                  <span>{friend.username}</span>
                  <span className={`presence-dot ${isPersonOnline(friend) ? 'online' : 'offline'}`} />
                </label>
              ))}
            </div>
            <div className="group-dialog-actions">
              <button className="button button-quiet" type="button" onClick={() => setGroupDialogOpen(false)} disabled={creatingGroup}>
                Cancel
              </button>
              <button
                className="button button-primary"
                disabled={creatingGroup || !groupName.trim() || groupMemberIds.length === 0}
              >
                {creatingGroup ? 'Creating…' : 'Create group'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
