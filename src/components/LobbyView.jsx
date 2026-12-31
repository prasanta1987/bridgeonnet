import React, { useRef, useState } from 'react';

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'v2.1';

/** Swipe-to-activate track that prevents accidental taps on "Host New Table". */
function SwipeToHostControl({ onActivate }) {
  const trackRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, maxTravel: 0 });
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const THUMB_W = 50;
  const PAD = 4;

  const progress = dragRef.current.maxTravel > 0 ? Math.min(1, dragX / dragRef.current.maxTravel) : 0;
  const isReady = progress >= 0.82;

  const startDrag = (e) => {
    const track = trackRef.current;
    if (!track) return;
    const maxTravel = Math.max(1, track.getBoundingClientRect().width - THUMB_W - PAD * 2);
    dragRef.current = { active: true, startX: e.clientX - dragX, maxTravel };
    setIsDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const moveDrag = (e) => {
    if (!dragRef.current.active) return;
    const next = Math.max(0, Math.min(dragRef.current.maxTravel, e.clientX - dragRef.current.startX));
    setDragX(next);
  };

  const endDrag = (e) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const completed = dragRef.current.maxTravel > 0 && dragX >= dragRef.current.maxTravel * 0.82;
    setIsDragging(false);
    setDragX(0);
    if (completed) {
      onActivate?.();
    }
  };

  return (
    <div
      ref={trackRef}
      id="btn-create-room"
      role="slider"
      tabIndex={0}
      aria-label="Swipe right to host new table"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'End') {
          e.preventDefault();
          onActivate?.();
        }
      }}
      className={`relative w-full h-11 rounded-xl bg-black/55 border ${
        isReady ? 'border-emerald-300 shadow-[0_0_14px_rgba(74,222,128,0.45)]' : 'border-emerald-500/45'
      } flex items-center overflow-hidden select-none focus:outline-none focus:ring-2 focus:ring-emerald-400 transition-colors`}
    >
      {/* Dynamic fill behind thumb */}
      <div
        aria-hidden="true"
        style={{ width: `${PAD + dragX + THUMB_W * 0.65}px` }}
        className={`absolute inset-y-0 left-0 bg-gradient-to-r from-emerald-700/70 to-emerald-500/75 pointer-events-none ${
          isDragging ? '' : 'transition-all duration-200'
        }`}
      />

      {/* Track label */}
      <span
        className={`relative z-10 w-full text-center pl-12 pr-3 font-black text-xs sm:text-sm tracking-wide uppercase pointer-events-none transition-colors ${
          isReady ? 'text-emerald-200' : 'text-emerald-100/85'
        }`}
      >
        {isReady ? 'Release to Host!' : 'Swipe to Host New Table →'}
      </span>

      {/* Draggable glossy green thumb */}
      <div
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{
          width: `${THUMB_W}px`,
          left: `${PAD}px`,
          transform: `translateX(${dragX}px)`
        }}
        className={`glossy-green-btn absolute inset-y-1 z-20 rounded-lg flex items-center justify-center touch-none cursor-grab active:cursor-grabbing ${
          isDragging ? '' : 'transition-transform duration-200'
        }`}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-4 h-4 text-white pointer-events-none"
          aria-hidden="true"
        >
          <polyline points="13 17 18 12 13 7" />
          <polyline points="6 17 11 12 6 7" />
        </svg>
      </div>
    </div>
  );
}

export default function LobbyView({
  playerName,
  onPlayerNameChange,
  roomCodeInput,
  onRoomCodeChange,
  selectedGame = 'BRIDGE',
  onSelectGame,
  roomError,
  onDismissError,
  onCreateRoom,
  onJoinRoom,
  onPlaySolo
}) {
  const isHearts = selectedGame === 'HEARTS';
  const isCallBreak = selectedGame === 'CALLBREAK';

  return (
    <main id="lobby-view" className="flex-1 min-h-0 flex items-center justify-center p-3 z-30 overflow-y-auto">
      <div className="wood-panel w-full max-w-sm rounded-2xl p-4 text-center">
        <div className="inline-block px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-extrabold uppercase tracking-wider mb-1">
          ♠ ♥ ♦ ♣ Online Card Club
        </div>
        <h2 className="text-2xl font-black text-amber-200 tracking-tight">
          {isHearts ? 'Bray (Hearts)' : isCallBreak ? 'Call Break' : 'Grand Slam Bridge'}
        </h2>
        <p className="text-xs text-stone-300 mt-0.5 mb-2.5">
          {isHearts
            ? 'Pass 3 cards, dodge ♥ & Q♠, lowest points wins.'
            : isCallBreak
              ? 'Bid 1–8 tricks, ♠ is always trump'
              : 'Play with 4 friends across any network with live voice.'}
        </p>

        {/* Game Mode Selector */}
        {onSelectGame && (
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/45 border border-amber-500/30 mb-3">
            <button
              id="btn-select-bridge"
              type="button"
              onClick={() => onSelectGame('BRIDGE')}
              className={`py-1.5 px-1 rounded-lg text-[13px] sm:text-base leading-tight flex items-center justify-center font-black transition whitespace-nowrap ${
                !isHearts && !isCallBreak
                  ? 'bg-gradient-to-b from-emerald-500 to-emerald-700 text-white shadow border border-emerald-200/70'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              ♠ Bridge
            </button>
            <button
              id="btn-select-hearts"
              type="button"
              onClick={() => onSelectGame('HEARTS')}
              className={`py-1.5 px-1 rounded-lg text-[13px] sm:text-base leading-tight flex items-center justify-center font-black transition whitespace-nowrap ${
                isHearts
                  ? 'bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow border border-rose-200/70'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              ♥ Bray
            </button>
            <button
              id="btn-select-callbreak"
              type="button"
              onClick={() => onSelectGame('CALLBREAK')}
              className={`py-1.5 px-1 rounded-lg text-[13px] sm:text-base leading-tight flex items-center justify-center font-black transition whitespace-nowrap ${
                isCallBreak
                  ? 'bg-gradient-to-b from-sky-500 to-blue-700 text-white shadow border border-sky-200/70'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              ♠ Call Break
            </button>
          </div>
        )}

        {roomError && (
          <div
            id="lobby-room-error"
            role="alert"
            className="mb-3 flex items-start justify-between gap-2 rounded-xl bg-rose-950/90 border border-rose-400/70 px-3 py-2 text-left text-xs font-bold text-rose-100 shadow-lg"
          >
            <div className="flex items-start gap-1.5">
              <span className="text-rose-300 font-black leading-none mt-0.5">⚠</span>
              <span>{roomError}</span>
            </div>
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss notification"
                className="text-rose-200 hover:text-white font-black text-xs leading-none px-1"
              >
                ✕
              </button>
            )}
          </div>
        )}

        <div className="text-left mb-3">
          <label className="block text-[14px] font-extrabold uppercase tracking-wider text-amber-300 mb-1">
            Your Name
          </label>
          <input
            id="input-player-name"
            type="text"
            value={playerName}
            onChange={(e) => {
              if (roomError && onDismissError) onDismissError();
              onPlayerNameChange(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (roomCodeInput.trim()) onJoinRoom();
                else e.currentTarget.blur();
              }
            }}
            placeholder="Enter your name"
            maxLength={16}
            className="w-full px-3 py-2 rounded-xl bg-black/50 border border-amber-500/40 text-white font-semibold text-sm focus:outline-none focus:border-amber-300"
          />
        </div>



        <div className="flex gap-1.5">
          <input
            id="input-room-code"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={roomCodeInput}
            onChange={(e) => {
              if (roomError && onDismissError) onDismissError();
              onRoomCodeChange(e.target.value.replace(/\D/g, '').slice(0, 6));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onJoinRoom();
            }}
            placeholder="123456"
            maxLength={6}
            className="w-28 px-2 py-2 rounded-xl bg-black/50 border border-amber-500/40 text-amber-300 font-mono font-black tracking-widest text-center text-sm focus:outline-none"
          />
          
          <button
            id="btn-join-room"
            onClick={() => onJoinRoom()}
            className="flex-1 py-2 rounded-xl bg-gradient-to-b from-sky-500 to-sky-700 hover:from-sky-400 hover:to-sky-600 border border-sky-300 text-white font-black text-sm uppercase shadow"
          >
            Join Room
          </button>
        </div>

        <div className="flex items-center gap-2 my-3">
          <div className="flex-1 h-px bg-emerald-400/25" />
          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">or create new room</span>
          <div className="flex-1 h-px bg-emerald-400/25" />
        </div>

        <SwipeToHostControl onActivate={onCreateRoom} />

        <div className="flex items-center gap-2 my-3">
          <div className="flex-1 h-px bg-amber-400/25" />
          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">or practice offline</span>
          <div className="flex-1 h-px bg-amber-400/25" />
        </div>

        <button
          id="btn-play-solo"
          type="button"
          onClick={onPlaySolo}
          className="w-full py-2.5 rounded-xl bg-gradient-to-b from-amber-500 to-amber-700 hover:from-amber-400 hover:to-amber-600 border border-amber-200/80 text-slate-950 font-black text-sm tracking-wide uppercase shadow transition"
        >
          Play Solo (vs 3 Bots)
        </button>

        <div className="mt-3 pt-2 border-t border-white/10 flex justify-center">
          <span
            id="app-version-badge"
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/45 border border-amber-400/30 text-[10px] font-mono font-bold text-amber-200/90 tracking-wide"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>App {APP_VERSION}</span>
          </span>
        </div>
      </div>
    </main>
  );
}
