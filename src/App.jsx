import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GameTable from './components/GameTable';
import LobbyView from './components/LobbyView';
import Sidebar from './components/Sidebar';
import { useBridgeRoom } from './hooks/useBridgeRoom';
import { useWakeLock } from './hooks/useWakeLock';
import { useWebRTCVoice } from './hooks/useWebRTCVoice';
import { registerServiceWorker } from './pwa/registerSW';
import { playRoomJoinSound, playRoomOfflineSound, unlockTurnAudio } from './utils/turnSound';

/** Compact top-bar exit button shown when playing with bots. */
function LeaveMatchButton({ onClick, compactLabel = false }) {
  return (
    <button
      id="btn-leave-match"
      type="button"
      onClick={onClick}
      title="Leave Match & Return to Lobby"
      aria-label="Leave Match"
      className={`${
        compactLabel ? 'h-7 sm:h-8 px-1.5 sm:px-2.5' : 'px-2.5 sm:px-3 py-1'
      } rounded-full bg-gradient-to-b from-rose-600 to-rose-800 hover:from-rose-500 hover:to-rose-700 border border-rose-300/70 text-white font-black text-[10px] sm:text-[11px] tracking-wide flex items-center justify-center gap-1 shadow-md active:scale-95 transition whitespace-nowrap flex-shrink-0`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-3.5 h-3.5 flex-shrink-0"
        aria-hidden="true"
      >
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
      </svg>
      <span className={compactLabel ? 'hidden sm:inline' : undefined}>Leave Match</span>
    </button>
  );
}

export default function App() {
  const [toasts, setToasts] = useState([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState(null);

  const showToast = useCallback((message) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const {
    myUid,
    isSolo,
    roomId,
    view,
    viewState,
    selectedGame,
    setSelectedGame,
    roomError,
    clearRoomError,
    playerName,
    setPlayerName,
    roomCodeInput,
    setRoomCodeInput,
    createRoom,
    joinRoom,
    startSoloGame,
    swapSeats,
    fillWithBots,
    replaceSeatWithBot,
    vacateSeat,
    dealNewHand,
    setPhaseWaiting,
    leaveRoom,
    handleLocalBid,
    handleLocalPlayCard,
    submitHeartsPass,
    getHint
  } = useBridgeRoom(showToast);

  const hasOtherHumans =
    view === 'GAME' &&
    !isSolo &&
    Boolean(
      viewState?.seats &&
        Object.values(viewState.seats).some((s) => Boolean(s?.uid && !s.isBot && s.uid !== myUid))
    );

  const {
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
  } = useWebRTCVoice({
    roomId: view === 'GAME' && !isSolo ? roomId : '',
    myUid,
    hasOtherHumans,
    onToast: showToast
  });

  const effectiveViewState = useMemo(() => {
    if (!viewState) return null;
    if (isSolo || !viewState.seats) return viewState;
    const mergedSeats = {};
    Object.entries(viewState.seats).forEach(([seatKey, seatInfo]) => {
      if (!seatInfo) {
        mergedSeats[seatKey] = null;
        return;
      }
      if (seatInfo.isBot || !seatInfo.uid) {
        mergedSeats[seatKey] = seatInfo;
        return;
      }
      if (seatInfo.uid === myUid) {
        mergedSeats[seatKey] = {
          ...seatInfo,
          voice: voiceJoined ? (isMuted ? 'muted' : 'live') : 'off'
        };
        return;
      }
      const vs = voiceStatesByUid?.[seatInfo.uid];
      mergedSeats[seatKey] = {
        ...seatInfo,
        voice: vs?.connected ? (vs.muted ? 'muted' : 'live') : 'off'
      };
    });
    return {
      ...viewState,
      seats: mergedSeats,
      voiceStates: voiceStatesByUid
    };
  }, [isMuted, isSolo, myUid, viewState, voiceJoined, voiceStatesByUid]);

  useWakeLock(view === 'GAME');

  const isInJoinedRoomRef = useRef(false);
  isInJoinedRoomRef.current = view === 'GAME' && !isSolo && Boolean(roomId);

  useEffect(() => {
    const cleanupSW = registerServiceWorker({
      onUpdating: () => showToast('Updating to new version...')
    });

    const onOnline = () => {
      setIsOnline(true);
      showToast('Back online');
    };
    const onOffline = () => {
      setIsOnline(false);
      showToast('Offline mode — cached shell active');
      if (isInJoinedRoomRef.current) {
        playRoomOfflineSound();
      }
    };
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      showToast('Grand Slam Bridge installed');
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('pointerdown', unlockTurnAudio, { passive: true });
    window.addEventListener('keydown', unlockTurnAudio, { passive: true });

    return () => {
      cleanupSW();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('pointerdown', unlockTurnAudio);
      window.removeEventListener('keydown', unlockTurnAudio);
    };
  }, [showToast]);

  const trackedRoomRef = useRef({ roomId: '', humanOnlineByUid: new Map() });
  useEffect(() => {
    if (view !== 'GAME' || isSolo || !roomId || !viewState?.seats) {
      trackedRoomRef.current = { roomId: '', humanOnlineByUid: new Map() };
      return;
    }

    const currentHumans = new Map();
    Object.values(viewState.seats).forEach((s) => {
      if (s?.uid && !s.isBot && s.uid !== myUid) {
        currentHumans.set(s.uid, s.online !== false);
      }
    });

    if (trackedRoomRef.current.roomId !== roomId) {
      trackedRoomRef.current = { roomId, humanOnlineByUid: currentHumans };
      const hasOnlineOthers = [...currentHumans.values()].some(Boolean);
      if (!viewState.isHost && hasOnlineOthers) {
        playRoomJoinSound();
      }
      return;
    }

    const prevHumans = trackedRoomRef.current.humanOnlineByUid;
    let hasJoinOrReconnect = false;
    let hasOfflineOrLeave = false;

    for (const [uid, onlineNow] of currentHumans.entries()) {
      if (!prevHumans.has(uid)) {
        if (onlineNow) hasJoinOrReconnect = true;
      } else if (prevHumans.get(uid) === false && onlineNow) {
        hasJoinOrReconnect = true;
      } else if (prevHumans.get(uid) === true && !onlineNow) {
        hasOfflineOrLeave = true;
      }
    }

    for (const [uid, wasOnline] of prevHumans.entries()) {
      if (wasOnline && !currentHumans.has(uid)) {
        hasOfflineOrLeave = true;
      }
    }

    trackedRoomRef.current = { roomId, humanOnlineByUid: currentHumans };

    if (hasJoinOrReconnect) {
      playRoomJoinSound();
    } else if (hasOfflineOrLeave) {
      playRoomOfflineSound();
    }
  }, [view, isSolo, roomId, myUid, viewState?.isHost, viewState?.seats]);

  const handleInstallPWA = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    setInstallPrompt(null);
  };

  const handleCopyInvite = async () => {
    const code = viewState?.roomCode || roomId;
    if (!code) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${code}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        throw new Error('Clipboard unavailable');
      }
    } catch {
      const tmp = document.createElement('textarea');
      tmp.value = shareUrl;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand('copy');
      tmp.remove();
    }
    showToast(`Copied invite link: ?room=${code}`);
  };

  const handleWhatsAppShare = () => {
    const code = viewState?.roomCode || roomId || roomCodeInput.trim();
    const shareUrl = window.location.href;
    const text = code
      ? `Join my Grand Slam Bridge table (${code})! ${shareUrl}`
      : `Play Grand Slam Bridge with me! ${shareUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const handleHeaderSeats = () => {
    if (!viewState) return;
    if (viewState.phase === 'WAITING') {
      showToast('Tap any 2 seats to swap partners');
      return;
    }
    if (viewState.phase === 'SUMMARY') {
      setPhaseWaiting();
      return;
    }
    showToast('Finish this hand or use ⇄ Seats after hand summary');
  };

  const drawerOpenRef = useRef(drawerOpen);
  drawerOpenRef.current = drawerOpen;

  // Prevent accidental Back button / tab close while inside an active room
  useWakeLock(view === 'GAME');

  useEffect(() => {
    if (view !== 'GAME') {
      setLeaveConfirmOpen(false);
      return undefined;
    }

    const pushGuardState = () => {
      window.history.pushState({ bridgeGuard: true, roomId }, '', window.location.href);
    };
    pushGuardState();

    const onPopState = () => {
      if (drawerOpenRef.current) {
        setDrawerOpen(false);
        pushGuardState();
        return;
      }
      pushGuardState();
      setLeaveConfirmOpen(true);
    };

    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [view, roomId]);

  const hasBots = Boolean(
    viewState?.seats && Object.values(viewState.seats).some((s) => Boolean(s?.isBot))
  );
  const showLeaveButton =
    view === 'GAME' && (isSolo || hasBots || viewState?.phase === 'WAITING');

  const handleRequestLeave = () => {
    setDrawerOpen(false);
    setLeaveConfirmOpen(true);
  };

  const handleConfirmLeave = async () => {
    setLeaveConfirmOpen(false);
    await leaveVoice();
    await leaveRoom();
    showToast('Left table');
  };

  return (
    <div className="h-[100dvh] flex flex-col justify-between overflow-hidden">
      {/* Non-blocking Toast Banner */}
      <div
        id="toast-container"
        className="fixed top-12 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-1 pointer-events-none w-max max-w-[92vw]"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="px-3 py-1 rounded-full bg-black/85 border border-amber-400/60 text-amber-200 shadow-xl text-[11px] font-bold transition-opacity duration-300"
          >
            {t.message}
          </div>
        ))}
      </div>

      {/* Hidden container for remote WebRTC audio elements */}
      <div ref={audioPoolRef} id="webrtc-audio-pool" className="hidden" aria-hidden="true" />

      {/* Offline Notification Strip */}
      {!isOnline && (
        <div className="w-full bg-black/75 border-b border-amber-500/35 px-3 py-1 flex items-center justify-between text-[11px] z-40 flex-shrink-0">
          <span className="text-rose-300 font-bold">
            Offline — Live RTDB sync will resume when connection returns
          </span>
        </div>
      )}

      {/* TOP ICONIC BAR */}
      <header className="w-full px-1.5 sm:px-2 py-1 flex items-center justify-between gap-1 z-30 flex-shrink-0">
        {/* Left: Room Code Pill + WhatsApp Invite Share (or Solo badge) */}
        <div className="flex items-center gap-1 min-w-0">
          {view === 'GAME' && isSolo ? (
            <div className="flex items-center gap-1.5 bg-amber-100 text-slate-950 border-2 border-amber-600 rounded-lg px-2 py-1 shadow-md whitespace-nowrap flex-shrink-0">
              <span className="text-[10px] sm:text-xs font-black tracking-wide">
                {viewState?.gameType === 'HEARTS'
                  ? 'SOLO ♥ BRAY'
                  : viewState?.gameType === 'CALLBREAK'
                    ? 'SOLO ♠ CALL BREAK'
                    : 'SOLO · VS BOTS'}
              </span>
            </div>
          ) : view === 'GAME' ? (
            <>
              <button
                id="btn-copy-room"
                onClick={handleCopyInvite}
                title="Copy Invite Link"
                className="flex items-center gap-1 bg-amber-100 hover:bg-white text-slate-900 border-2 border-amber-600 rounded-lg px-1.5 sm:px-2 py-1 shadow-md active:scale-95 transition whitespace-nowrap flex-shrink-0"
              >
                <span className="text-[9px] sm:text-[10px] font-black tracking-tight text-amber-800 hidden sm:inline">
                  {viewState?.gameType === 'HEARTS'
                    ? 'BRAY'
                    : viewState?.gameType === 'CALLBREAK'
                      ? 'CALL BREAK'
                      : 'ROOM'}
                </span>
                <span id="header-room-code" className="font-mono text-[11px] sm:text-xs font-black text-slate-950 whitespace-nowrap">
                  {viewState?.roomCode || '------'}
                </span>
              </button>
              <button
                id="btn-whatsapp-share"
                type="button"
                onClick={handleWhatsAppShare}
                title="Invite via WhatsApp"
                aria-label="Invite via WhatsApp"
                className="flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] border border-emerald-200/70 text-slate-950 font-black text-[10px] shadow-md active:scale-95 transition whitespace-nowrap flex-shrink-0"
              >
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current flex-shrink-0" aria-hidden="true">
                  <path d="M12.03 2C6.51 2 2.04 6.47 2.04 12c0 1.76.46 3.48 1.34 5L2 22l5.15-1.35A9.93 9.93 0 0 0 12.03 22c5.52 0 9.99-4.47 9.99-10S17.55 2 12.03 2zm5.82 14.12c-.25.7-1.43 1.34-1.99 1.42-.53.08-1.2.11-1.94-.12-.45-.14-1.03-.33-1.76-.65-3.1-1.34-5.12-4.47-5.27-4.68-.15-.2-1.26-1.68-1.26-3.2 0-1.53.8-2.28 1.08-2.59.28-.31.62-.39.82-.39.21 0 .41 0 .59.01.19.01.44-.07.69.53.25.6.86 2.1.94 2.25.08.15.13.33.03.53-.1.2-.15.33-.31.51-.15.18-.32.4-.46.53-.15.15-.31.32-.13.62.18.3.8 1.32 1.72 2.14 1.18 1.05 2.18 1.38 2.49 1.53.31.15.49.13.67-.08.18-.2.77-.9.98-1.21.2-.3.41-.25.69-.15.28.1 1.78.84 2.09.99.31.15.51.23.59.35.08.13.08.73-.17 1.43z" />
                </svg>
                <span className="hidden md:inline">Invite</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-1.5 px-1.5 py-1">
              <span className="w-6 h-6 rounded-md bg-gradient-to-b from-amber-300 to-amber-600 text-slate-950 font-black text-xs flex items-center justify-center shadow">
                ♠
              </span>
              <span className="text-base sm:text-xl font-black text-amber-200 tracking-tight whitespace-nowrap">Grand Slam Bridge</span>
            </div>
          )}

          {installPrompt && (
            <button
              id="btn-install-pwa"
              onClick={handleInstallPWA}
              className="glossy-green-btn px-1.5 sm:px-2 py-1 rounded-lg text-[9px] sm:text-[10px] font-black uppercase whitespace-nowrap flex-shrink-0"
            >
              Install
            </button>
          )}
        </div>

        {/* Center: Leave Match pill in Solo mode, or Tap-to-Toggle Mic Pill in multiplayer rooms */}
        {view === 'GAME' && isSolo ? (
          <LeaveMatchButton onClick={handleRequestLeave} />
        ) : view === 'GAME' && !isSolo ? (
          <button
            id="btn-toggle-mute"
            type="button"
            onClick={toggleMic}
            title={
              micPermission === 'denied'
                ? 'Mic blocked — tap to retry (listening only)'
                : isMuted
                  ? 'Tap to unmute microphone'
                  : 'Tap to mute microphone'
            }
            className={`relative overflow-hidden flex items-center gap-1.5 rounded-full px-2.5 sm:px-3 py-1 border text-[10px] sm:text-[11px] font-black tracking-wide whitespace-nowrap flex-shrink-0 shadow active:scale-95 transition ${
              isMuted
                ? 'bg-slate-900/90 border-rose-400/50 text-rose-200 hover:bg-slate-800'
                : 'bg-emerald-950/90 border-emerald-400/70 text-emerald-100 hover:bg-emerald-900'
            }`}
          >
            {/* Ref-driven VU meter fill (scaleX via rAF, zero React re-renders) */}
            <span
              ref={vuBarRef}
              aria-hidden="true"
              style={{ transform: 'scaleX(0)' }}
              className="absolute inset-0 origin-left bg-emerald-400/35 pointer-events-none"
            />
            <span
              id="voice-status-dot"
              className={`relative z-10 w-2 h-2 rounded-full flex-shrink-0 ${
                micPermission === 'denied' && isMuted
                  ? 'bg-amber-400'
                  : isMuted
                    ? 'bg-rose-500'
                    : 'bg-emerald-400 animate-pulse'
              }`}
            />
            <span className="relative z-10">{isMuted ? 'MUTED' : 'LIVE'}</span>
          </button>
        ) : null}

        {/* Right: Golden Action Icons (Change Seats, Hint, Score/Log Drawer + Leave Match in Table Seats / Solo / Bot rooms) */}
        {view === 'GAME' && (
          <div className="flex items-center gap-1 sm:gap-1.5 flex-shrink-0">
            {!isSolo && showLeaveButton && (
              <LeaveMatchButton onClick={handleRequestLeave} compactLabel />
            )}
            <button
              id="btn-header-seats"
              onClick={handleHeaderSeats}
              title="Swap Partners / Seats"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-b from-amber-300 to-amber-600 border border-amber-100 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center shadow-md active:scale-95 transition"
            >
              ⇄
            </button>
            <button
              id="btn-header-hint"
              onClick={getHint}
              title="Hint"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-b from-amber-300 to-amber-600 border border-amber-100 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center shadow-md active:scale-95 transition"
            >
              💡
            </button>
            <button
              id="btn-toggle-drawer"
              onClick={() => setDrawerOpen(true)}
              title="Scoreboard & Log"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-b from-amber-300 to-amber-600 border border-amber-100 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center shadow-md active:scale-95 transition"
            >
              ⚙
            </button>
          </div>
        )}
      </header>

      {view === 'LOBBY' || !viewState ? (
        <LobbyView
          playerName={playerName}
          onPlayerNameChange={setPlayerName}
          roomCodeInput={roomCodeInput}
          onRoomCodeChange={setRoomCodeInput}
          selectedGame={selectedGame}
          onSelectGame={setSelectedGame}
          roomError={roomError}
          onDismissError={clearRoomError}
          onCreateRoom={createRoom}
          onJoinRoom={() => joinRoom()}
          onPlaySolo={startSoloGame}
        />
      ) : (
        <>
          <GameTable
            viewState={effectiveViewState}
            speakingByUid={speakingByUid}
            peerStatusByUid={peerStatusByUid}
            peerRouteByUid={peerRouteByUid}
            isMuted={isMuted}
            onSwapSeats={swapSeats}
            onFillBots={fillWithBots}
            onSubBot={replaceSeatWithBot}
            onVacateSeat={vacateSeat}
            onStartGame={() => dealNewHand()}
            onNextHand={() => dealNewHand()}
            onSummarySwap={setPhaseWaiting}
            onBid={handleLocalBid}
            onPlayCard={handleLocalPlayCard}
            onSubmitPass={submitHeartsPass}
          />
          <Sidebar
            visible={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            gameType={effectiveViewState.gameType}
            scores={effectiveViewState.scores}
            seats={effectiveViewState.seats}
            peerRouteByUid={peerRouteByUid}
            logs={viewState.logs}
            onLeaveMatch={showLeaveButton ? handleRequestLeave : null}
          />
        </>
      )}

      {/* Accidental Back-Button Confirmation Modal */}
      {leaveConfirmOpen && (
        <div id="leave-confirm-modal" className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="wood-panel w-full max-w-xs rounded-2xl p-4 text-center">
            <div className="text-xs font-black uppercase tracking-wider text-amber-300 mb-1">Leave Table?</div>
            <p className="text-xs text-stone-200 mb-4">
              {isSolo ? (
                'You are in an active Solo game. Do you want to exit to the lobby?'
              ) : (
                <>
                  You are currently in room <span className="font-mono font-black text-amber-300">{roomId}</span>. Do you want to exit to the lobby?
                </>
              )}
            </p>
            <div className="flex gap-2">
              <button
                id="btn-stay-in-game"
                onClick={() => setLeaveConfirmOpen(false)}
                className="glossy-green-btn flex-1 py-2 rounded-xl text-xs font-black uppercase"
              >
                Stay
              </button>
              <button
                id="btn-confirm-leave"
                onClick={handleConfirmLeave}
                className="flex-1 py-2 rounded-xl bg-gradient-to-b from-rose-600 to-rose-800 hover:from-rose-500 hover:to-rose-700 border border-rose-400/60 text-white text-xs font-black uppercase shadow transition"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
