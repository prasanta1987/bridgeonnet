import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onChildAdded,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
  update
} from 'firebase/database';
import { db } from '../firebase/client';

// Add TURN credentials here for strict symmetric mobile carrier NATs
export const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

export function useWebRTCVoice({ roomId, myUid, voiceStates, onToast }) {
  const [voiceJoined, setVoiceJoined] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [speakingByUid, setSpeakingByUid] = useState({});

  const voiceJoinedRef = useRef(false);
  const isMutedRef = useRef(false);
  const voiceStatesRef = useRef(voiceStates);
  voiceStatesRef.current = voiceStates;

  const localStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const localAnalyserRef = useRef(null);
  const speakingTimerRef = useRef(null);
  const voiceStatesUnsubRef = useRef(null);
  const signalsUnsubRef = useRef(null);
  const localVoiceDbRef = useRef(null);
  const peerConnectionsRef = useRef({});
  const audioPoolRef = useRef(null);

  const setSpeakingState = useCallback((uid, speaking) => {
    setSpeakingByUid(prev => {
      if (Boolean(prev[uid]) === Boolean(speaking)) return prev;
      return { ...prev, [uid]: Boolean(speaking) };
    });
  }, []);

  const attachAnalyser = useCallback((stream) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return null;
    try {
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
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

  const sendSignal = useCallback((toUid, payload) => {
    if (!roomId || !myUid) return;
    const sigRef = push(ref(db, `rooms/${roomId}/webrtcSignals/${toUid}`));
    set(sigRef, { from: myUid, ...payload }).catch(() => {});
  }, [roomId, myUid]);

  const closePeer = useCallback((peerUid) => {
    const entry = peerConnectionsRef.current[peerUid];
    if (!entry) return;
    try {
      entry.pc.close();
    } catch {
      // ignore close errors
    }
    if (entry.audioEl) entry.audioEl.remove();
    delete peerConnectionsRef.current[peerUid];
    setSpeakingState(peerUid, false);
  }, [setSpeakingState]);

  const createPeerConnection = useCallback((peerUid, isInitiator) => {
    if (peerConnectionsRef.current[peerUid]) return peerConnectionsRef.current[peerUid];

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const entry = { pc, iceQueue: [], remoteStream: null, audioEl: null, analyser: null };
    peerConnectionsRef.current[peerUid] = entry;

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => pc.addTrack(track, localStreamRef.current));
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal(peerUid, { type: 'candidate', candidate: event.candidate.toJSON() });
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
        audioEl.play().catch(() => {});
        entry.audioEl = audioEl;
      } else {
        entry.audioEl.srcObject = stream;
      }
      entry.analyser = attachAnalyser(stream);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        closePeer(peerUid);
      }
    };

    if (isInitiator) {
      pc.createOffer()
        .then(offer => pc.setLocalDescription(offer))
        .then(() => {
          sendSignal(peerUid, { type: 'offer', sdp: pc.localDescription.toJSON() });
        })
        .catch(() => {});
    }

    return entry;
  }, [attachAnalyser, closePeer, sendSignal]);

  const handleIncomingSignal = useCallback(async (fromUid, sig) => {
    if (!voiceJoinedRef.current || !fromUid || fromUid === myUid) return;
    try {
      if (sig.type === 'offer') {
        if (peerConnectionsRef.current[fromUid]) closePeer(fromUid);
        const entry = createPeerConnection(fromUid, false);
        await entry.pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
        for (const cand of entry.iceQueue) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
        }
        entry.iceQueue = [];
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        sendSignal(fromUid, { type: 'answer', sdp: entry.pc.localDescription.toJSON() });
      } else if (sig.type === 'answer') {
        const entry = peerConnectionsRef.current[fromUid];
        if (!entry) return;
        if (entry.pc.signalingState === 'have-local-offer') {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          for (const cand of entry.iceQueue) {
            await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
          }
          entry.iceQueue = [];
        }
      } else if (sig.type === 'candidate' && sig.candidate) {
        const entry = peerConnectionsRef.current[fromUid];
        if (!entry) return;
        if (entry.pc.remoteDescription) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(sig.candidate));
        } else {
          entry.iceQueue.push(sig.candidate);
        }
      }
    } catch (err) {
      console.warn('WebRTC signal error:', err);
    }
  }, [closePeer, createPeerConnection, myUid, sendSignal]);

  const leaveVoice = useCallback(async () => {
    voiceJoinedRef.current = false;
    isMutedRef.current = false;
    setVoiceJoined(false);
    setIsMuted(false);

    clearInterval(speakingTimerRef.current);
    speakingTimerRef.current = null;

    if (signalsUnsubRef.current) {
      signalsUnsubRef.current();
      signalsUnsubRef.current = null;
    }
    if (voiceStatesUnsubRef.current) {
      voiceStatesUnsubRef.current();
      voiceStatesUnsubRef.current = null;
    }

    Object.keys(peerConnectionsRef.current).forEach(closePeer);

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(t => t.stop());
      localStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    localAnalyserRef.current = null;
    setSpeakingByUid({});

    if (localVoiceDbRef.current) {
      remove(localVoiceDbRef.current).catch(() => {});
      localVoiceDbRef.current = null;
    }
  }, [closePeer]);

  const joinVoice = useCallback(async () => {
    if (!roomId || !myUid) return;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
    } catch {
      onToast?.('Microphone permission denied or unavailable');
      return;
    }

    localStreamRef.current = stream;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      audioCtxRef.current = new AudioCtx();
      if (audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }
      localAnalyserRef.current = attachAnalyser(stream);
    }

    voiceJoinedRef.current = true;
    isMutedRef.current = false;
    setVoiceJoined(true);
    setIsMuted(false);

    const vRef = ref(db, `rooms/${roomId}/voiceStates/${myUid}`);
    localVoiceDbRef.current = vRef;
    await set(vRef, { connected: true, muted: false, updatedAt: serverTimestamp() });
    onDisconnect(vRef).remove();

    const mySignalsRef = ref(db, `rooms/${roomId}/webrtcSignals/${myUid}`);
    onDisconnect(mySignalsRef).remove();

    signalsUnsubRef.current = onChildAdded(mySignalsRef, (snap) => {
      const sig = snap.val();
      remove(snap.ref).catch(() => {});
      if (sig) handleIncomingSignal(sig.from, sig);
    });

    const statesRef = ref(db, `rooms/${roomId}/voiceStates`);
    voiceStatesUnsubRef.current = onValue(statesRef, (snap) => {
      if (!voiceJoinedRef.current) return;
      const states = snap.val() || {};
      const activePeers = Object.keys(states).filter(uid => uid !== myUid && states[uid]?.connected);

      Object.keys(peerConnectionsRef.current).forEach(uid => {
        if (!activePeers.includes(uid)) closePeer(uid);
      });

      activePeers.forEach(peerUid => {
        if (!peerConnectionsRef.current[peerUid] && myUid < peerUid) {
          createPeerConnection(peerUid, true);
        }
      });
    });

    speakingTimerRef.current = setInterval(() => {
      if (!voiceJoinedRef.current) return;
      const localVol = isMutedRef.current ? 0 : readVolume(localAnalyserRef.current);
      setSpeakingState(myUid, localVol > 14);

      Object.entries(peerConnectionsRef.current).forEach(([peerUid, entry]) => {
        const peerMuted = Boolean(voiceStatesRef.current?.[peerUid]?.muted);
        const vol = peerMuted ? 0 : readVolume(entry.analyser);
        setSpeakingState(peerUid, vol > 14);
      });
    }, 140);

    onToast?.('Voice channel connected');
  }, [attachAnalyser, closePeer, createPeerConnection, handleIncomingSignal, myUid, onToast, roomId, setSpeakingState]);

  const toggleVoice = useCallback(() => {
    if (voiceJoinedRef.current) {
      leaveVoice();
    } else {
      joinVoice();
    }
  }, [joinVoice, leaveVoice]);

  const toggleMute = useCallback(() => {
    if (!voiceJoinedRef.current || !localStreamRef.current) {
      onToast?.('Click Voice first to join the channel');
      return;
    }
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    localStreamRef.current.getAudioTracks().forEach(t => {
      t.enabled = !nextMuted;
    });
    if (localVoiceDbRef.current) {
      update(localVoiceDbRef.current, { muted: nextMuted, updatedAt: serverTimestamp() }).catch(() => {});
    }
    if (nextMuted && myUid) {
      setSpeakingState(myUid, false);
    }
  }, [myUid, onToast, setSpeakingState]);

  useEffect(() => {
    return () => {
      leaveVoice();
    };
  }, [roomId, leaveVoice]);

  return {
    audioPoolRef,
    voiceJoined,
    isMuted,
    speakingByUid,
    toggleVoice,
    toggleMute,
    leaveVoice
  };
}
