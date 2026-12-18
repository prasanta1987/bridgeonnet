import React from 'react';

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'v2.1';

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

  return (
    <main id="lobby-view" className="flex-1 min-h-0 flex items-center justify-center p-3 z-30 overflow-y-auto">
      <div className="wood-panel w-full max-w-sm rounded-2xl p-4 text-center">
        <div className="inline-block px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-extrabold uppercase tracking-wider mb-1">
          ♠ ♥ ♦ ♣ Online Card Club
        </div>
        <h2 className="text-2xl font-black text-amber-200 tracking-tight">
          {isHearts ? 'Bray (Hearts)' : 'Grand Slam Bridge'}
        </h2>
        <p className="text-xs text-stone-300 mt-0.5 mb-2.5">
          {isHearts
            ? '4-Player Bray: pass 3 cards, dodge ♥ & Q♠, lowest points wins.'
            : 'Play with 4 friends across any network with live voice.'}
        </p>

        {/* Game Mode Selector */}
        {onSelectGame && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/45 border border-amber-500/30 mb-3">
            <button
              id="btn-select-bridge"
              type="button"
              onClick={() => onSelectGame('BRIDGE')}
              className={`py-1.5 rounded-lg text-xs font-black transition ${
                !isHearts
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
              className={`py-1.5 rounded-lg text-xs font-black transition ${
                isHearts
                  ? 'bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow border border-rose-200/70'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              ♥ Bray (Hearts)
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
          <label className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-300 mb-1">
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
                else onCreateRoom();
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

        <button
          id="btn-create-room"
          onClick={onCreateRoom}
          className="glossy-green-btn w-full py-2.5 rounded-xl font-black text-sm tracking-wide uppercase mt-4"
        >
          Host New Table
        </button>
        <div className="flex items-center gap-2 my-3">
          <div className="flex-1 h-px bg-amber-400/25" />
          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">or practice offline</span>
          <div className="flex-1 h-px bg-amber-400/25" />
        </div>

        <button
          id="btn-play-solo"
          type="button"
          onClick={onPlaySolo}
          className="w-full py-2.5 rounded-xl bg-gradient-to-b from-amber-500 to-amber-700 hover:from-amber-400 hover:to-amber-600 border border-amber-200/80 text-slate-950 font-black text-xs sm:text-sm tracking-wide uppercase shadow transition"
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
