import React, { useCallback, useEffect, useState } from 'react';
import GameTable from './components/GameTable';
import LobbyView from './components/LobbyView';
import Sidebar from './components/Sidebar';
import { useBridgeRoom } from './hooks/useBridgeRoom';
import { useWebRTCVoice } from './hooks/useWebRTCVoice';
import { applyServiceWorkerUpdate, registerServiceWorker } from './pwa/registerSW';

export default function App() {
  const [toasts, setToasts] = useState([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [swWaitingReg, setSwWaitingReg] = useState(null);

  const showToast = useCallback((message) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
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
    handleLocalBid,
    handleLocalPlayCard
  } = useBridgeRoom(showToast);

  const {
    audioPoolRef,
    voiceJoined,
    isMuted,
    speakingByUid,
    toggleVoice,
    toggleMute
  } = useWebRTCVoice({
    roomId: view === 'GAME' ? roomId : '',
    myUid,
    voiceStates: viewState?.voiceStates,
    onToast: showToast
  });

  useEffect(() => {
    const cleanupSW = registerServiceWorker({
      onUpdateReady: (reg) => setSwWaitingReg(reg)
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

  return (
    <div className="h-[100dvh] max-h-[100dvh] flex flex-col overflow-hidden">
      {/* Toast Banner */}
      <div id="toast-container" className="fixed top-2 right-2 z-50 flex flex-col gap-1.5 pointer-events-none max-w-xs">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto px-3 py-1.5 rounded-lg bg-slate-900 border border-amber-400/50 text-amber-100 shadow-xl text-[11px] font-medium transition-opacity duration-300"
          >
            {t.message}
          </div>
        ))}
      </div>

      {/* Hidden container for remote WebRTC audio elements */}
      <div ref={audioPoolRef} id="webrtc-audio-pool" className="hidden" aria-hidden="true" />

      {/* PWA Update / Offline Notification Strip */}
      {(swWaitingReg || !isOnline) && (
        <div className="w-full bg-slate-950 border-b border-amber-500/30 px-3 py-1 flex items-center justify-between text-[11px] z-40">
          <span className={!isOnline ? 'text-rose-300 font-semibold' : 'text-amber-200 font-medium'}>
            {!isOnline
              ? 'Offline — Live RTDB sync will resume when connection returns'
              : 'A new version of Grand Slam Bridge is ready.'}
          </span>
          {swWaitingReg && (
            <button
              onClick={() => applyServiceWorkerUpdate(swWaitingReg)}
              className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px] transition"
            >
              Update Now
            </button>
          )}
        </div>
      )}

      {/* Compact Top Navigation Header */}
      <header className="w-full bg-[#05120d]/95 border-b border-amber-500/25 px-2 sm:px-3 py-1.5 flex items-center justify-between gap-1.5 z-30 backdrop-blur-md">
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-gradient-to-br from-amber-400 to-amber-700 flex-shrink-0 flex items-center justify-center text-slate-950 font-extrabold text-sm sm:text-base shadow">
            ♠
          </div>
          <div className="truncate">
            <h1 className="font-serif-display text-sm sm:text-lg font-bold tracking-wide text-amber-300 leading-none truncate">
              Grand Slam Bridge
            </h1>
            <p className="text-[10px] text-emerald-300/75 hidden sm:block mt-0.5">
              4-Player Contract Bridge &amp; WebRTC Voice
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
          {installPrompt && (
            <button
              id="btn-install-pwa"
              onClick={handleInstallPWA}
              className="px-2 py-1 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[10px] sm:text-xs font-semibold transition"
            >
              Install
            </button>
          )}

          {view === 'GAME' && (
            <div id="room-header-controls" className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
              <div className="flex items-center gap-1 bg-emerald-950/90 border border-amber-500/30 rounded-lg px-2 py-1">
                <span id="header-room-code" className="font-mono font-bold text-amber-300 tracking-wider text-xs">
                  {viewState?.roomCode || '------'}
                </span>
                <button
                  id="btn-copy-room"
                  onClick={handleCopyInvite}
                  className="px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 transition text-[10px] font-semibold"
                >
                  Copy
                </button>
              </div>

              <div className="flex items-center gap-1 bg-slate-900/90 border border-emerald-500/30 rounded-lg px-2 py-1">
                <span
                  id="voice-status-dot"
                  className={`w-2 h-2 rounded-full ${
                    !voiceJoined ? 'bg-slate-500' : isMuted ? 'bg-rose-500' : 'bg-emerald-400 animate-pulse'
                  }`}
                />
                <span
                  id="voice-status-text"
                  className={`text-[11px] font-medium hidden md:inline ${
                    !voiceJoined ? 'text-slate-300' : isMuted ? 'text-rose-300' : 'text-emerald-200'
                  }`}
                >
                  {!voiceJoined ? 'Voice Off' : isMuted ? 'Muted' : 'Mic Live'}
                </span>
                <button
                  id="btn-toggle-voice"
                  onClick={toggleVoice}
                  className={`px-2 py-0.5 rounded text-white text-[10px] sm:text-xs font-semibold transition ${
                    voiceJoined ? 'bg-rose-700 hover:bg-rose-600' : 'bg-emerald-700 hover:bg-emerald-600'
                  }`}
                >
                  {voiceJoined ? 'Leave' : 'Voice'}
                </button>
                <button
                  id="btn-toggle-mute"
                  disabled={!voiceJoined}
                  onClick={toggleMute}
                  className="px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-amber-200 text-[10px] sm:text-xs font-semibold transition"
                >
                  {isMuted ? 'Unmute' : 'Mute'}
                </button>
              </div>

              <button
                id="btn-toggle-sidebar"
                onClick={() => setSidebarOpen((v) => !v)}
                className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-[10px] sm:text-xs font-semibold transition"
              >
                Log
              </button>
            </div>
          )}
        </div>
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
        <div id="game-view" className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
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
            visible={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
            scores={viewState.scores}
            seats={viewState.seats}
            logs={viewState.logs}
          />
        </div>
      )}
    </div>
  );
}
