import React, { useCallback, useEffect, useRef, useState } from 'react';
import GameTable from './components/GameTable';
import LobbyView from './components/LobbyView';
import Sidebar from './components/Sidebar';
import { useBridgeRoom } from './hooks/useBridgeRoom';
import { useWebRTCVoice } from './hooks/useWebRTCVoice';
import { registerServiceWorker } from './pwa/registerSW';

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
    }, 2200);
  }, []);

  const {
    myUid,
    roomId,
    view,
    viewState,
    playerName,
    setPlayerName,
    roomCodeInput,
    setRoomCodeInput,
    createRoom,
    joinRoom,
    swapSeats,
    fillWithBots,
    dealNewHand,
    setPhaseWaiting,
    leaveRoom,
    handleLocalBid,
    handleLocalPlayCard,
    getHint
  } = useBridgeRoom(showToast);

  const {
    audioPoolRef,
    voiceJoined,
    isMuted,
    speakingByUid,
    toggleVoice,
    toggleMute,
    leaveVoice
  } = useWebRTCVoice({
    roomId: view === 'GAME' ? roomId : '',
    myUid,
    voiceStates: viewState?.voiceStates,
    onToast: showToast
  });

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

    return () => {
      cleanupSW();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [showToast]);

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

  const handleConfirmLeave = async () => {
    setLeaveConfirmOpen(false);
    await leaveVoice();
    leaveRoom();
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
        {/* Left: Room Code Pill or Brand Badge */}
        <div className="flex items-center gap-1 min-w-0">
          {view === 'GAME' ? (
            <button
              id="btn-copy-room"
              onClick={handleCopyInvite}
              title="Copy Invite Link"
              className="flex items-center gap-1 bg-amber-100 hover:bg-white text-slate-900 border-2 border-amber-600 rounded-lg px-1.5 sm:px-2 py-1 shadow-md active:scale-95 transition whitespace-nowrap flex-shrink-0"
            >
              <span className="text-[9px] sm:text-[10px] font-black tracking-tight text-amber-800 hidden xs:inline">ROOM</span>
              <span id="header-room-code" className="font-mono text-[11px] sm:text-xs font-black text-slate-950 whitespace-nowrap">
                {viewState?.roomCode || '------'}
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 px-2 py-1">
              <span className="w-6 h-6 rounded-md bg-gradient-to-b from-amber-300 to-amber-600 text-slate-950 font-black text-xs flex items-center justify-center shadow">
                ♠
              </span>
              <span className="text-xs sm:text-sm font-black text-amber-200 tracking-tight whitespace-nowrap">Grand Slam Bridge</span>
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

        {/* Center: WebRTC Voice Pill (only in active room) */}
        {view === 'GAME' && (
          <div className="flex items-center gap-1 bg-black/45 border border-white/15 rounded-full px-1.5 sm:px-2 py-0.5 backdrop-blur-sm flex-shrink-0">
            <span
              id="voice-status-dot"
              className={`w-2 h-2 rounded-full flex-shrink-0 ${
                !voiceJoined ? 'bg-stone-500' : isMuted ? 'bg-rose-500' : 'bg-emerald-400 animate-pulse'
              }`}
            />
            <button
              id="btn-toggle-voice"
              onClick={toggleVoice}
              className={`px-1.5 sm:px-2 py-0.5 rounded-full text-white text-[9px] sm:text-[10px] font-extrabold tracking-wide whitespace-nowrap transition ${
                voiceJoined ? 'bg-rose-700 hover:bg-rose-600' : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {voiceJoined ? 'VOICE ON' : 'VOICE'}
            </button>
            <button
              id="btn-toggle-mute"
              disabled={!voiceJoined}
              onClick={toggleMute}
              className="px-1.5 sm:px-2 py-0.5 rounded-full bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-amber-200 text-[9px] sm:text-[10px] font-extrabold whitespace-nowrap transition"
            >
              {isMuted ? 'UNMUTE' : 'MUTE'}
            </button>
          </div>
        )}

        {/* Right: Golden Action Icons (Change Seats, Hint, Score/Log Drawer) */}
        {view === 'GAME' && (
          <div className="flex items-center gap-1 sm:gap-1.5 flex-shrink-0">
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
          onCreateRoom={createRoom}
          onJoinRoom={() => joinRoom()}
        />
      ) : (
        <>
          <GameTable
            viewState={viewState}
            speakingByUid={speakingByUid}
            onSwapSeats={swapSeats}
            onFillBots={fillWithBots}
            onStartGame={() => dealNewHand()}
            onNextHand={() => dealNewHand()}
            onSummarySwap={setPhaseWaiting}
            onBid={handleLocalBid}
            onPlayCard={handleLocalPlayCard}
          />
          <Sidebar
            visible={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            scores={viewState.scores}
            seats={viewState.seats}
            logs={viewState.logs}
          />
        </>
      )}

      {/* Accidental Back-Button Confirmation Modal */}
      {leaveConfirmOpen && (
        <div id="leave-confirm-modal" className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="wood-panel w-full max-w-xs rounded-2xl p-4 text-center">
            <div className="text-xs font-black uppercase tracking-wider text-amber-300 mb-1">Leave Table?</div>
            <p className="text-xs text-stone-200 mb-4">
              You are currently in room <span className="font-mono font-black text-amber-300">{roomId}</span>. Do you want to exit to the lobby?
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
