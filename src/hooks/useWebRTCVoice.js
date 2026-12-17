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
  const [isMuted, setIsMuted] = useState(true);
  const [micPermission, setMicPermission] = useState('idle'); // 'idle' | 'granted' | 'denied'
  const [speakingByUid, setSpeakingByUid] = useState({});
  const [peerStatusByUid, setPeerStatusByUid] = useState({});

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

  const voiceJoinedRef = useRef(false);
  const isMutedRef = useRef(true);
  const voiceStatesRef = useRef(voiceStates);
  voiceStatesRef.current = voiceStates;

  const localStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const localAnalyserRef = useRef(null);
  const speakingTimerRef = useRef(null);
  const vuRafRef = useRef(null);
  const vuBarRef = useRef(null);
  const voiceStatesUnsubRef = useRef(null);
  const signalsUnsubRef = useRef(null);
  const localVoiceDbRef = useRef(null);
  const peerConnectionsRef = useRef({});
  const audioPoolRef = useRef(null);
  const joiningPromiseRef = useRef(null);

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
      const sigRef = push(ref(db, `rooms/${roomId}/webrtcSignals/${toUid}`));
      set(sigRef, { from: myUid, ...payload }).catch(() => {});
    },
    [roomId, myUid]
  );

  const closePeer = useCallback(
    (peerUid, nextStatus = null) => {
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
      setPeerConnStatus(peerUid, nextStatus);
    },
    [setPeerConnStatus, setSpeakingState]
  );

  const createPeerConnection = useCallback(
    (peerUid, isInitiator) => {
      if (peerConnectionsRef.current[peerUid]) return peerConnectionsRef.current[peerUid];

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      const entry = { pc, iceQueue: [], remoteStream: null, audioEl: null, analyser: null };
      peerConnectionsRef.current[peerUid] = entry;
      setPeerConnStatus(peerUid, 'connecting');

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => pc.addTrack(track, localStreamRef.current));
      } else if (isInitiator) {
        // Receive-only fallback when microphone permission is denied/unavailable
        pc.addTransceiver('audio', { direction: 'recvonly' });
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

      const syncConnState = () => {
        const cState = pc.connectionState;
        const iState = pc.iceConnectionState;
        if (cState === 'failed' || iState === 'failed') {
          closePeer(peerUid, 'failed');
          return;
        }
        if (cState === 'closed') {
          closePeer(peerUid, 'closed');
          return;
        }
        if (cState === 'disconnected' || iState === 'disconnected') {
          setPeerConnStatus(peerUid, 'disconnected');
          return;
        }
        if (cState === 'connected' || iState === 'connected' || iState === 'completed') {
          setPeerConnStatus(peerUid, 'connected');
          return;
        }
        setPeerConnStatus(peerUid, 'connecting');
      };

      pc.onconnectionstatechange = syncConnState;
      pc.oniceconnectionstatechange = syncConnState;

      if (isInitiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            sendSignal(peerUid, { type: 'offer', sdp: pc.localDescription.toJSON() });
          })
          .catch(() => {});
      }

      return entry;
    },
    [attachAnalyser, closePeer, sendSignal, setPeerConnStatus]
  );

  const handleIncomingSignal = useCallback(
    async (fromUid, sig) => {
      if (!voiceJoinedRef.current || !fromUid || fromUid === myUid) return;
      try {
        if (sig.type === 'offer') {
          const entry = peerConnectionsRef.current[fromUid] || createPeerConnection(fromUid, false);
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
    },
    [closePeer, createPeerConnection, myUid, sendSignal]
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
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
        // Initialize local track as muted by default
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
            await audioCtxRef.current.resume().catch(() => {});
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
    setVoiceJoined(false);
    setIsMuted(true);

    cancelAnimationFrame(vuRafRef.current);
    vuRafRef.current = null;
    resetVuMeter();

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

    Object.keys(peerConnectionsRef.current).forEach((uid) => closePeer(uid, null));
    peerConnectionsRef.current = {};

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    localAnalyserRef.current = null;
    setSpeakingByUid({});
    setPeerStatusByUid({});

    if (localVoiceDbRef.current) {
      remove(localVoiceDbRef.current).catch(() => {});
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

        voiceJoinedRef.current = true;
        isMutedRef.current = startMuted || !stream;
        setVoiceJoined(true);
        setIsMuted(isMutedRef.current);

        const vRef = ref(db, `rooms/${roomId}/voiceStates/${myUid}`);
        localVoiceDbRef.current = vRef;
        await set(vRef, { connected: true, muted: isMutedRef.current, updatedAt: serverTimestamp() });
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
          const activePeers = Object.keys(states).filter((uid) => uid !== myUid && states[uid]?.connected);

          Object.keys(peerConnectionsRef.current).forEach((uid) => {
            if (!activePeers.includes(uid)) closePeer(uid);
          });

          activePeers.forEach((peerUid) => {
            if (!peerConnectionsRef.current[peerUid] && myUid < peerUid) {
              createPeerConnection(peerUid, true);
            }
          });
        });

        startVuLoop();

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
      setSpeakingState,
      startVuLoop
    ]
  );

  // Auto-connect WebRTC mesh in receive-only mode without prompting for mic until user clicks speak
  useEffect(() => {
    if (!roomId || !myUid) return undefined;
    joinVoice({ requestMic: false, startMuted: true, notifyDenied: false });
    return () => {
      leaveVoice();
    };
  }, [roomId, myUid, joinVoice, leaveVoice]);

  // Single tap-to-toggle mic button (MUTED <-> LIVE); requests mic permission ONLY on click
  const toggleMic = useCallback(async () => {
    if (audioCtxRef.current?.state === 'suspended') {
      await audioCtxRef.current.resume().catch(() => {});
    }

    if (!voiceJoinedRef.current) {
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
      const track = stream.getAudioTracks()[0];
      if (track) {
        for (const [peerUid, entry] of Object.entries(peerConnectionsRef.current)) {
          try {
            const transceivers = entry.pc.getTransceivers();
            const audioTx = transceivers.find(
              (tx) => tx.receiver?.track?.kind === 'audio' || tx.sender?.track?.kind === 'audio'
            );
            if (audioTx) {
              if (audioTx.direction === 'recvonly') audioTx.direction = 'sendrecv';
              else if (audioTx.direction === 'inactive') audioTx.direction = 'sendonly';
              await audioTx.sender.replaceTrack(track);
            } else {
              entry.pc.addTrack(track, stream);
            }
            if (entry.pc.signalingState === 'stable') {
              const offer = await entry.pc.createOffer();
              await entry.pc.setLocalDescription(offer);
              sendSignal(peerUid, { type: 'offer', sdp: entry.pc.localDescription.toJSON() });
            }
          } catch {
            // ignore peer renegotiation failure
          }
        }
      }
      isMutedRef.current = false;
      setIsMuted(false);
      if (localVoiceDbRef.current) {
        update(localVoiceDbRef.current, { muted: false, updatedAt: serverTimestamp() }).catch(() => {});
      }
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
    if (localVoiceDbRef.current) {
      update(localVoiceDbRef.current, { muted: nextMuted, updatedAt: serverTimestamp() }).catch(() => {});
    }
  }, [joinVoice, myUid, onToast, requestLocalMic, resetVuMeter, sendSignal, setSpeakingState]);

  return {
    audioPoolRef,
    vuBarRef,
    voiceJoined,
    isMuted,
    micPermission,
    speakingByUid,
    peerStatusByUid,
    toggleMic,
    leaveVoice
  };
}
