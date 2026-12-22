import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onChildAdded,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  set,
  update
} from 'firebase/database';
import { db } from '../firebase/client';

const DEFAULT_STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

const DEFAULT_TURN_SERVER = {
  urls: [
    'turn:free.expressturn.com:3478',
    'turn:free.expressturn.com:3478?transport=tcp'
  ],
  username: '000000002112984901',
  credential: 'PKrO83MhHAbyfZXGuqzqE5eRgok='
};

/**
 * Builds WebRTC ICE servers from STUN + TURN defaults, overridable via Vite env variables
 * (VITE_ICE_SERVERS_JSON or VITE_TURN_URLS / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL).
 */
export function buildIceServers() {
  const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
  const servers = [...DEFAULT_STUN_SERVERS];

  if (env.VITE_ICE_SERVERS_JSON) {
    try {
      const parsed = JSON.parse(env.VITE_ICE_SERVERS_JSON);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Fall back to default STUN + TURN config
    }
  }

  if (env.VITE_TURN_URLS) {
    const urls = String(env.VITE_TURN_URLS)
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      const turnEntry = { urls };
      if (env.VITE_TURN_USERNAME) turnEntry.username = env.VITE_TURN_USERNAME;
      if (env.VITE_TURN_CREDENTIAL) turnEntry.credential = env.VITE_TURN_CREDENTIAL;
      servers.push(turnEntry);
      return servers;
    }
  }

  servers.push(DEFAULT_TURN_SERVER);
  return servers;
}

export const ICE_SERVERS = buildIceServers();

async function detectPeerRouteType(pc) {
  if (!pc || typeof pc.getStats !== 'function') return null;
  try {
    const stats = await pc.getStats();
    let selectedPair = null;

    stats.forEach((report) => {
      if (report.type === 'transport' && report.selectedCandidatePairId) {
        selectedPair = stats.get(report.selectedCandidatePairId) || null;
      }
    });

    if (!selectedPair) {
      stats.forEach((report) => {
        if (
          report.type === 'candidate-pair' &&
          (report.nominated || report.selected) &&
          report.state === 'succeeded'
        ) {
          selectedPair = report;
        }
      });
    }

    if (!selectedPair) return null;
    const localCand = stats.get(selectedPair.localCandidateId);
    const remoteCand = stats.get(selectedPair.remoteCandidateId);
    const types = [localCand?.candidateType, remoteCand?.candidateType].filter(Boolean);

    if (types.includes('relay')) return 'TURN';
    if (types.includes('srflx') || types.includes('prflx')) return 'STUN';
    if (types.includes('host')) return 'LAN';
    return null;
  } catch {
    return null;
  }
}

export function useWebRTCVoice({ roomId, myUid, hasOtherHumans = true, onToast }) {
  const [voiceJoined, setVoiceJoined] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [micPermission, setMicPermission] = useState('idle'); // 'idle' | 'granted' | 'denied'
  const [manualVoiceActive, setManualVoiceActive] = useState(false);
  const [speakingByUid, setSpeakingByUid] = useState({});
  const [peerStatusByUid, setPeerStatusByUid] = useState({});
  const [peerRouteByUid, setPeerRouteByUid] = useState({});
  const [voiceStatesByUid, setVoiceStatesByUid] = useState({});

  const voiceJoinedRef = useRef(false);
  const isMutedRef = useRef(true);
  const localSessionIdRef = useRef('');
  const voiceStatesRef = useRef({});
  const dcMutedRef = useRef({}); // { [uid]: { muted: boolean, sessionId: string } }

  const localStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const localAnalyserRef = useRef(null);
  const speakingTimerRef = useRef(null);
  const vuRafRef = useRef(null);
  const vuBarRef = useRef(null);
  const voiceStatesUnsubRef = useRef(null);
  const signalsUnsubRef = useRef(null);
  const infoConnectedUnsubRef = useRef(null);
  const localVoiceDbRef = useRef(null);
  const peerConnectionsRef = useRef({});
  const retryTimersRef = useRef({});
  const retryCountsRef = useRef({});
  const audioPoolRef = useRef(null);
  const joiningPromiseRef = useRef(null);

  const setPeerConnStatus = useCallback((uid, status) => {
    if (!uid) return;
    setPeerStatusByUid((prev) => {
      if (status == null) {
        if (!(uid in prev)) return prev;
        const next = { ...prev };
        delete next[uid];
        return next;
      }
      if (prev[uid] === status) return prev;
      return { ...prev, [uid]: status };
    });
  }, []);

  const setPeerRoute = useCallback((uid, routeType) => {
    if (!uid) return;
    setPeerRouteByUid((prev) => {
      if (routeType == null) {
        if (!(uid in prev)) return prev;
        const next = { ...prev };
        delete next[uid];
        return next;
      }
      if (prev[uid] === routeType) return prev;
      return { ...prev, [uid]: routeType };
    });
  }, []);

  const setSpeakingState = useCallback((uid, speaking) => {
    setSpeakingByUid((prev) => {
      if (Boolean(prev[uid]) === Boolean(speaking)) return prev;
      return { ...prev, [uid]: Boolean(speaking) };
    });
  }, []);

  const attachAnalyser = useCallback((stream) => {
    const ctx = audioCtxRef.current;
    if (!ctx || !stream) return null;
    try {
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      src.connect(analyser);
      return analyser;
    } catch {
      return null;
    }
  }, []);

  const readVolume = (analyser) => {
    if (!analyser) return 0;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i];
    return sum / data.length;
  };

  const resetVuMeter = useCallback(() => {
    if (vuBarRef.current) {
      vuBarRef.current.style.transform = 'scaleX(0)';
    }
  }, []);

  const startVuLoop = useCallback(() => {
    cancelAnimationFrame(vuRafRef.current);
    const tick = () => {
      if (!voiceJoinedRef.current) {
        resetVuMeter();
        return;
      }
      if (vuBarRef.current) {
        if (isMutedRef.current || !localAnalyserRef.current) {
          vuBarRef.current.style.transform = 'scaleX(0)';
        } else {
          const avg = readVolume(localAnalyserRef.current);
          const level = Math.min(1, Math.max(0, avg / 55));
          vuBarRef.current.style.transform = `scaleX(${level.toFixed(3)})`;
        }
      }
      vuRafRef.current = requestAnimationFrame(tick);
    };
    vuRafRef.current = requestAnimationFrame(tick);
  }, [resetVuMeter]);

  const sendSignal = useCallback(
    (toUid, payload) => {
      if (!roomId || !myUid) return;
      const sigRef = push(ref(db, `voiceRooms/${roomId}/signals/${toUid}`));
      set(sigRef, {
        from: myUid,
        sessionId: localSessionIdRef.current,
        ...payload
      }).catch(() => {});
    },
    [roomId, myUid]
  );

  const flushCandidateBatch = useCallback(
    (peerUid, entry) => {
      if (!entry) return;
      clearTimeout(entry.candidateFlushTimer);
      entry.candidateFlushTimer = null;
      if (!entry.candidateBatch?.length) return;
      const batch = entry.candidateBatch.splice(0, entry.candidateBatch.length);
      if (batch.length === 1) {
        sendSignal(peerUid, { type: 'candidate', candidate: batch[0] });
      } else {
        sendSignal(peerUid, { type: 'candidates', candidates: batch });
      }
    },
    [sendSignal]
  );

  const attachControlChannel = useCallback((peerUid, entry, dc) => {
    if (!dc) return;
    entry.ctrlChannel = dc;
    dc.onopen = () => {
      try {
        dc.send(JSON.stringify({ type: 'mute', muted: isMutedRef.current }));
      } catch {
        // ignore transient send error
      }
    };
    dc.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg?.type === 'mute' && typeof msg.muted === 'boolean') {
          const sessionId = entry.sessionId || voiceStatesRef.current?.[peerUid]?.sessionId || '';
          dcMutedRef.current[peerUid] = { muted: msg.muted, sessionId };
          setVoiceStatesByUid((prev) => {
            const cur = prev[peerUid];
            const nextEntry = { ...(cur || { connected: true, sessionId }), muted: msg.muted };
            voiceStatesRef.current = { ...voiceStatesRef.current, [peerUid]: nextEntry };
            return { ...prev, [peerUid]: nextEntry };
          });
        }
      } catch {
        // ignore malformed control message
      }
    };
  }, []);

  const unlockRemoteAudio = useCallback(() => {
    if (audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => { });
    }
    Object.values(peerConnectionsRef.current).forEach((entry) => {
      if (entry.audioEl && entry.audioEl.paused) {
        entry.audioEl.play().catch(() => { });
      }
    });
  }, []);

  const closePeer = useCallback(
    (peerUid, nextStatus = null) => {
      if (retryTimersRef.current[peerUid]) {
        clearTimeout(retryTimersRef.current[peerUid]);
        delete retryTimersRef.current[peerUid];
      }
      const entry = peerConnectionsRef.current[peerUid];
      if (!entry) {
        if (nextStatus === null) {
          setPeerConnStatus(peerUid, null);
          setPeerRoute(peerUid, null);
        }
        return;
      }
      clearTimeout(entry.iceRestartTimer);
      clearTimeout(entry.candidateFlushTimer);
      entry.candidateFlushTimer = null;
      entry.candidateBatch = [];
      try {
        if (entry.ctrlChannel) {
          entry.ctrlChannel.onopen = null;
          entry.ctrlChannel.onmessage = null;
          entry.ctrlChannel.close();
        }
        entry.pc.ondatachannel = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.oniceconnectionstatechange = null;
        entry.pc.onicecandidate = null;
        entry.pc.ontrack = null;
        entry.pc.close();
      } catch {
        // ignore close errors
      }
      if (entry.audioEl) entry.audioEl.remove();
      delete peerConnectionsRef.current[peerUid];
      delete dcMutedRef.current[peerUid];
      setSpeakingState(peerUid, false);
      setPeerConnStatus(peerUid, nextStatus);
      setPeerRoute(peerUid, null);
    },
    [setPeerConnStatus, setPeerRoute, setSpeakingState]
  );

  const syncLocalTrackOnPeer = useCallback(async (entry) => {
    const stream = localStreamRef.current;
    const track = stream?.getAudioTracks()?.[0];
    if (!track || !entry?.pc) return;
    const transceivers = entry.pc.getTransceivers();
    const audioTx = transceivers.find(
      (tx) => tx.receiver?.track?.kind === 'audio' || tx.sender?.track?.kind === 'audio'
    );
    if (audioTx) {
      audioTx.direction = 'sendrecv';
      await audioTx.sender.replaceTrack(track);
    } else {
      entry.pc.addTrack(track, stream);
    }
  }, []);

  const sendOfferToPeer = useCallback(
    async (peerUid, entry, { iceRestart = false } = {}) => {
      if (!entry?.pc || entry.pc.signalingState !== 'stable' || entry.makingOffer) return;
      try {
        entry.makingOffer = true;
        const offer = await entry.pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
        if (entry.pc.signalingState !== 'stable') return;
        await entry.pc.setLocalDescription(offer);
        sendSignal(peerUid, { type: 'offer', sdp: entry.pc.localDescription.toJSON() });
      } catch {
        // ignore transient offer error
      } finally {
        entry.makingOffer = false;
      }
    },
    [sendSignal]
  );

  const createPeerConnectionRef = useRef(null);

  const schedulePeerRetry = useCallback(
    (peerUid) => {
      if (!voiceJoinedRef.current || retryTimersRef.current[peerUid]) return;
      const attempt = retryCountsRef.current[peerUid] || 0;
      if (attempt >= 3) return;
      const delays = [2000, 5000, 10000];
      const delayMs = delays[attempt] || 10000;
      retryCountsRef.current[peerUid] = attempt + 1;

      retryTimersRef.current[peerUid] = setTimeout(() => {
        delete retryTimersRef.current[peerUid];
        if (!voiceJoinedRef.current) return;
        const peerStillOnline = Boolean(voiceStatesRef.current?.[peerUid]?.connected);
        if (!peerStillOnline) return;
        if (myUid < peerUid) {
          createPeerConnectionRef.current?.(peerUid, true);
        } else {
          sendSignal(peerUid, { type: 'renegotiate' });
        }
      }, delayMs);
    },
    [myUid, sendSignal]
  );

  const createPeerConnection = useCallback(
    (peerUid, isInitiator, remoteSessionId = '') => {
      const existing = peerConnectionsRef.current[peerUid];
      if (existing) return existing;

      const pc = new RTCPeerConnection({
        iceServers: ICE_SERVERS,
        iceCandidatePoolSize: 4
      });
      const entry = {
        pc,
        sessionId: remoteSessionId,
        iceQueue: [],
        candidateBatch: [],
        candidateFlushTimer: null,
        ctrlChannel: null,
        remoteStream: null,
        audioEl: null,
        analyser: null,
        makingOffer: false,
        ignoreOffer: false,
        isSettingRemoteAnswerPending: false,
        iceRestartTimer: null,
        signalQueue: Promise.resolve()
      };
      peerConnectionsRef.current[peerUid] = entry;
      setPeerConnStatus(peerUid, 'connecting');

      if (isInitiator) {
        try {
          attachControlChannel(peerUid, entry, pc.createDataChannel('voice-ctrl', { ordered: true }));
        } catch {
          // DataChannel optional
        }
      } else {
        pc.ondatachannel = (event) => {
          if (event.channel?.label === 'voice-ctrl') {
            attachControlChannel(peerUid, entry, event.channel);
          }
        };
      }

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => pc.addTrack(track, localStreamRef.current));
      } else if (isInitiator) {
        // Pre-open bidirectional-capable audio m-line in recvonly mode until local mic is requested
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

      // Batch ICE candidates into short bursts to minimize Firebase RTDB writes & deletes
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          entry.candidateBatch.push(event.candidate.toJSON());
          if (!entry.candidateFlushTimer) {
            entry.candidateFlushTimer = setTimeout(() => flushCandidateBatch(peerUid, entry), 180);
          }
        } else {
          flushCandidateBatch(peerUid, entry);
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams?.[0] || new MediaStream([event.track]);
        entry.remoteStream = stream;
        if (!entry.audioEl) {
          const audioEl = document.createElement('audio');
          audioEl.autoplay = true;
          audioEl.playsInline = true;
          audioEl.srcObject = stream;
          if (audioPoolRef.current) {
            audioPoolRef.current.appendChild(audioEl);
          } else {
            document.body.appendChild(audioEl);
          }
          audioEl.play().catch(() => { });
          entry.audioEl = audioEl;
        } else {
          entry.audioEl.srcObject = stream;
          if (entry.audioEl.paused) entry.audioEl.play().catch(() => { });
        }
        entry.analyser = attachAnalyser(stream);
      };

      const syncConnState = () => {
        const cState = pc.connectionState;
        const iState = pc.iceConnectionState;

        if (cState === 'connected' || iState === 'connected' || iState === 'completed') {
          clearTimeout(entry.iceRestartTimer);
          entry.iceRestartTimer = null;
          retryCountsRef.current[peerUid] = 0;
          setPeerConnStatus(peerUid, 'connected');
          detectPeerRouteType(pc).then((routeType) => {
            if (peerConnectionsRef.current[peerUid] === entry && routeType) {
              setPeerRoute(peerUid, routeType);
            }
          });
          return;
        }

        if (cState === 'failed' || iState === 'failed') {
          closePeer(peerUid, 'failed');
          schedulePeerRetry(peerUid);
          return;
        }

        if (cState === 'closed') {
          closePeer(peerUid, 'closed');
          return;
        }

        if (cState === 'disconnected' || iState === 'disconnected') {
          setPeerConnStatus(peerUid, 'disconnected');
          if (!entry.iceRestartTimer && myUid < peerUid) {
            entry.iceRestartTimer = setTimeout(() => {
              entry.iceRestartTimer = null;
              if (peerConnectionsRef.current[peerUid] === entry && pc.connectionState !== 'connected') {
                if (typeof pc.restartIce === 'function') pc.restartIce();
                sendOfferToPeer(peerUid, entry, { iceRestart: true });
              }
            }, 3500);
          }
          return;
        }

        setPeerConnStatus(peerUid, 'connecting');
      };

      pc.onconnectionstatechange = syncConnState;
      pc.oniceconnectionstatechange = syncConnState;

      if (isInitiator) {
        sendOfferToPeer(peerUid, entry);
      }

      return entry;
    },
    [
      attachAnalyser,
      attachControlChannel,
      closePeer,
      flushCandidateBatch,
      myUid,
      schedulePeerRetry,
      sendOfferToPeer,
      sendSignal,
      setPeerConnStatus,
      setPeerRoute
    ]
  );

  createPeerConnectionRef.current = createPeerConnection;

  const handleIncomingSignal = useCallback(
    (fromUid, sig) => {
      if (!voiceJoinedRef.current || !fromUid || fromUid === myUid) return;

      const remoteSessionId = sig.sessionId || voiceStatesRef.current?.[fromUid]?.sessionId || '';
      let entry = peerConnectionsRef.current[fromUid];

      // If peer reloaded with a brand new sessionId, reset stale RTCPeerConnection cleanly
      if (entry && remoteSessionId && entry.sessionId && entry.sessionId !== remoteSessionId) {
        closePeer(fromUid, 'connecting');
        entry = null;
      }

      if (!entry) {
        if (sig.type === 'answer') return;
        entry = createPeerConnection(fromUid, sig.type === 'renegotiate' && myUid < fromUid, remoteSessionId);
      } else if (remoteSessionId && !entry.sessionId) {
        entry.sessionId = remoteSessionId;
      }

      const activeEntry = entry;
      const polite = myUid > fromUid;

      // Serialize all SDP / ICE operations per peer so signalingState & iceQueue never race
      activeEntry.signalQueue = activeEntry.signalQueue
        .then(async () => {
          if (!voiceJoinedRef.current || peerConnectionsRef.current[fromUid] !== activeEntry) return;
          const pc = activeEntry.pc;

          if (sig.type === 'renegotiate') {
            if (myUid < fromUid) {
              closePeer(fromUid, 'connecting');
              createPeerConnection(fromUid, true, remoteSessionId);
            }
            return;
          }

          if (sig.type === 'offer') {
            const readyForOffer =
              !activeEntry.makingOffer &&
              (pc.signalingState === 'stable' || activeEntry.isSettingRemoteAnswerPending);
            const offerCollision = !readyForOffer;
            activeEntry.ignoreOffer = !polite && offerCollision;
            if (activeEntry.ignoreOffer) return;

            if (offerCollision && pc.signalingState !== 'stable') {
              await pc.setLocalDescription({ type: 'rollback' });
            }

            await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
            for (const cand of activeEntry.iceQueue) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => { });
            }
            activeEntry.iceQueue = [];

            if (localStreamRef.current) {
              await syncLocalTrackOnPeer(activeEntry);
            }

            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal(fromUid, { type: 'answer', sdp: pc.localDescription.toJSON() });
          } else if (sig.type === 'answer') {
            if (pc.signalingState !== 'have-local-offer') return;
            activeEntry.isSettingRemoteAnswerPending = true;
            try {
              await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
              for (const cand of activeEntry.iceQueue) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => { });
              }
              activeEntry.iceQueue = [];
            } finally {
              activeEntry.isSettingRemoteAnswerPending = false;
            }
          } else if (sig.type === 'candidates' && Array.isArray(sig.candidates)) {
            if (activeEntry.ignoreOffer) return;
            for (const cand of sig.candidates) {
              if (!cand) continue;
              if (pc.remoteDescription && pc.remoteDescription.type) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              } else {
                activeEntry.iceQueue.push(cand);
              }
            }
          } else if (sig.type === 'candidate' && sig.candidate) {
            if (activeEntry.ignoreOffer) return;
            if (pc.remoteDescription && pc.remoteDescription.type) {
              await pc.addIceCandidate(new RTCIceCandidate(sig.candidate)).catch(() => { });
            } else {
              activeEntry.iceQueue.push(sig.candidate);
            }
          }
        })
        .catch((err) => {
          console.warn('WebRTC signal error:', err);
        });
    },
    [closePeer, createPeerConnection, myUid, sendSignal, syncLocalTrackOnPeer]
  );

  const requestLocalMic = useCallback(
    async ({ muted = true } = {}) => {
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = !muted;
        });
        return localStreamRef.current;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicPermission('denied');
        return null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: false
          }
        });
        stream.getAudioTracks().forEach((t) => {
          t.enabled = !muted;
        });
        localStreamRef.current = stream;
        setMicPermission('granted');

        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx && !audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current) {
          if (audioCtxRef.current.state === 'suspended') {
            await audioCtxRef.current.resume().catch(() => { });
          }
          localAnalyserRef.current = attachAnalyser(stream);
        }
        return stream;
      } catch {
        setMicPermission('denied');
        return null;
      }
    },
    [attachAnalyser]
  );

  const leaveVoice = useCallback(async () => {
    voiceJoinedRef.current = false;
    isMutedRef.current = true;
    localSessionIdRef.current = '';
    setVoiceJoined(false);
    setIsMuted(true);

    cancelAnimationFrame(vuRafRef.current);
    vuRafRef.current = null;
    resetVuMeter();

    clearInterval(speakingTimerRef.current);
    speakingTimerRef.current = null;

    if (infoConnectedUnsubRef.current) {
      infoConnectedUnsubRef.current();
      infoConnectedUnsubRef.current = null;
    }
    if (signalsUnsubRef.current) {
      signalsUnsubRef.current();
      signalsUnsubRef.current = null;
    }
    if (voiceStatesUnsubRef.current) {
      voiceStatesUnsubRef.current();
      voiceStatesUnsubRef.current = null;
    }

    Object.keys(retryTimersRef.current).forEach((uid) => {
      clearTimeout(retryTimersRef.current[uid]);
      delete retryTimersRef.current[uid];
    });
    retryCountsRef.current = {};

    Object.keys(peerConnectionsRef.current).forEach((uid) => closePeer(uid, null));
    peerConnectionsRef.current = {};

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => { });
      audioCtxRef.current = null;
    }
    localAnalyserRef.current = null;
    dcMutedRef.current = {};
    voiceStatesRef.current = {};
    setVoiceStatesByUid({});
    setSpeakingByUid({});
    setPeerStatusByUid({});
    setPeerRouteByUid({});

    if (localVoiceDbRef.current) {
      remove(localVoiceDbRef.current).catch(() => { });
      localVoiceDbRef.current = null;
    }
  }, [closePeer, resetVuMeter]);

  const joinVoice = useCallback(
    async ({ requestMic = false, startMuted = true, notifyDenied = false } = {}) => {
      if (!roomId || !myUid) return;
      if (voiceJoinedRef.current) return;
      if (joiningPromiseRef.current) return joiningPromiseRef.current;

      const run = async () => {
        let stream = null;
        if (requestMic) {
          stream = await requestLocalMic({ muted: startMuted });
          if (!stream && notifyDenied) {
            onToast?.('Mic blocked — listening only');
          }
        }

        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx && !audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }

        const sessionId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        localSessionIdRef.current = sessionId;
        voiceJoinedRef.current = true;
        isMutedRef.current = startMuted || !stream;
        setVoiceJoined(true);
        setIsMuted(isMutedRef.current);

        const vRef = ref(db, `voiceRooms/${roomId}/states/${myUid}`);
        const mySignalsRef = ref(db, `voiceRooms/${roomId}/signals/${myUid}`);
        localVoiceDbRef.current = vRef;

        // Clear leftover signals from any prior crashed session before subscribing
        await remove(mySignalsRef).catch(() => {});

        // Wait for .info/connected === true so initial voice presence writes only once (and refreshes on reconnect)
        infoConnectedUnsubRef.current = onValue(ref(db, '.info/connected'), (connSnap) => {
          if (connSnap.val() === true && voiceJoinedRef.current) {
            onDisconnect(vRef).remove();
            onDisconnect(mySignalsRef).remove();
            set(vRef, {
              connected: true,
              muted: isMutedRef.current,
              sessionId: localSessionIdRef.current
            }).catch(() => {});
          }
        });

        signalsUnsubRef.current = onChildAdded(mySignalsRef, (snap) => {
          const sig = snap.val();
          remove(snap.ref).catch(() => {});
          if (sig) handleIncomingSignal(sig.from, sig);
        });

        const statesRef = ref(db, `voiceRooms/${roomId}/states`);
        voiceStatesUnsubRef.current = onValue(statesRef, (snap) => {
          if (!voiceJoinedRef.current) return;
          const rawStates = snap.val() || {};
          const mergedStates = {};
          Object.entries(rawStates).forEach(([uid, st]) => {
            if (!st) return;
            const dcOverride = dcMutedRef.current[uid];
            if (dcOverride && dcOverride.sessionId === (st.sessionId || '')) {
              mergedStates[uid] = { ...st, muted: dcOverride.muted };
            } else {
              mergedStates[uid] = st;
            }
          });
          voiceStatesRef.current = mergedStates;
          setVoiceStatesByUid(mergedStates);

          const activePeers = Object.keys(mergedStates).filter((uid) => uid !== myUid && mergedStates[uid]?.connected);

          Object.keys(peerConnectionsRef.current).forEach((uid) => {
            if (!activePeers.includes(uid)) {
              closePeer(uid, null);
              return;
            }
            const remoteSessionId = mergedStates[uid]?.sessionId || '';
            const existing = peerConnectionsRef.current[uid];
            if (remoteSessionId && existing.sessionId && existing.sessionId !== remoteSessionId) {
              closePeer(uid, 'connecting');
            }
          });

          activePeers.forEach((peerUid) => {
            if (!peerConnectionsRef.current[peerUid] && myUid < peerUid) {
              createPeerConnection(peerUid, true, mergedStates[peerUid]?.sessionId || '');
            }
          });
        });

        startVuLoop();

        let statsTick = 0;
        speakingTimerRef.current = setInterval(() => {
          if (!voiceJoinedRef.current) return;
          const localVol = isMutedRef.current ? 0 : readVolume(localAnalyserRef.current);
          setSpeakingState(myUid, localVol > 14);

          statsTick = (statsTick + 1) % 15;
          Object.entries(peerConnectionsRef.current).forEach(([peerUid, entry]) => {
            const peerMuted = Boolean(voiceStatesRef.current?.[peerUid]?.muted);
            const vol = peerMuted ? 0 : readVolume(entry.analyser);
            setSpeakingState(peerUid, vol > 14);

            if (statsTick === 0 && (entry.pc.connectionState === 'connected' || entry.pc.iceConnectionState === 'connected' || entry.pc.iceConnectionState === 'completed')) {
              detectPeerRouteType(entry.pc).then((routeType) => {
                if (peerConnectionsRef.current[peerUid] === entry && routeType) {
                  setPeerRoute(peerUid, routeType);
                }
              });
            }
          });
        }, 140);
      };

      joiningPromiseRef.current = run().finally(() => {
        joiningPromiseRef.current = null;
      });
      return joiningPromiseRef.current;
    },
    [
      closePeer,
      createPeerConnection,
      handleIncomingSignal,
      myUid,
      onToast,
      requestLocalMic,
      roomId,
      setPeerRoute,
      setSpeakingState,
      startVuLoop
    ]
  );

  useEffect(() => {
    if (!roomId) {
      setManualVoiceActive(false);
    }
  }, [roomId]);

  const shouldConnectVoice = Boolean(roomId && myUid && (hasOtherHumans || manualVoiceActive));

  // Auto-connect WebRTC mesh in receive-only mode only when another human is seated (or user taps mic)
  useEffect(() => {
    if (!shouldConnectVoice) return undefined;
    joinVoice({ requestMic: false, startMuted: true, notifyDenied: false });

    const onUserGesture = () => {
      unlockRemoteAudio();
    };
    window.addEventListener('pointerdown', onUserGesture, { passive: true });
    window.addEventListener('keydown', onUserGesture, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', onUserGesture);
      window.removeEventListener('keydown', onUserGesture);
      leaveVoice();
    };
  }, [shouldConnectVoice, joinVoice, leaveVoice, unlockRemoteAudio]);

  const syncMuteAcrossPeers = useCallback(
    (nextMuted) => {
      const msg = JSON.stringify({ type: 'mute', muted: nextMuted });
      let dcDeliveredCount = 0;

      Object.values(peerConnectionsRef.current).forEach((entry) => {
        if (entry?.ctrlChannel?.readyState === 'open') {
          try {
            entry.ctrlChannel.send(msg);
            dcDeliveredCount += 1;
          } catch {
            // fall back to RTDB write below
          }
        }
      });

      if (myUid) {
        setVoiceStatesByUid((prev) => {
          const cur = prev[myUid] || { connected: true, sessionId: localSessionIdRef.current };
          const nextEntry = { ...cur, muted: nextMuted };
          voiceStatesRef.current = { ...voiceStatesRef.current, [myUid]: nextEntry };
          return { ...prev, [myUid]: nextEntry };
        });
      }

      const activeRemoteUids = Object.keys(voiceStatesRef.current || {}).filter(
        (uid) => uid !== myUid && voiceStatesRef.current[uid]?.connected
      );
      const allSyncedViaDc = activeRemoteUids.length > 0 && dcDeliveredCount >= activeRemoteUids.length;

      // Only write mute update to RTDB if any connected peer doesn't have an open DataChannel yet
      if (!allSyncedViaDc && localVoiceDbRef.current) {
        update(localVoiceDbRef.current, { muted: nextMuted }).catch(() => {});
      }
    },
    [myUid]
  );

  // Single tap-to-toggle mic button (MUTED <-> LIVE); requests mic permission ONLY on click
  const toggleMic = useCallback(async () => {
    unlockRemoteAudio();

    if (!voiceJoinedRef.current) {
      setManualVoiceActive(true);
      await joinVoice({ requestMic: true, startMuted: false, notifyDenied: true });
      return;
    }

    // Request mic permission only when the user clicks to speak
    if (!localStreamRef.current) {
      const stream = await requestLocalMic({ muted: false });
      if (!stream) {
        onToast?.('Microphone permission denied — listening only');
        return;
      }
      for (const [peerUid, entry] of Object.entries(peerConnectionsRef.current)) {
        try {
          await syncLocalTrackOnPeer(entry);
          await sendOfferToPeer(peerUid, entry);
        } catch {
          // ignore peer renegotiation failure
        }
      }
      isMutedRef.current = false;
      setIsMuted(false);
      syncMuteAcrossPeers(false);
      return;
    }

    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    if (nextMuted) {
      resetVuMeter();
      if (myUid) setSpeakingState(myUid, false);
    }
    syncMuteAcrossPeers(nextMuted);
  }, [
    joinVoice,
    myUid,
    onToast,
    requestLocalMic,
    resetVuMeter,
    sendOfferToPeer,
    setSpeakingState,
    syncLocalTrackOnPeer,
    syncMuteAcrossPeers,
    unlockRemoteAudio
  ]);

  return {
    audioPoolRef,
    vuBarRef,
    voiceJoined,
    isMuted,
    micPermission,
    speakingByUid,
    peerStatusByUid,
    peerRouteByUid,
    voiceStatesByUid,
    toggleMic,
    leaveVoice
  };
}
