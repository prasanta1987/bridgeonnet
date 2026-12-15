import React from 'react';

export default function LobbyView({
  playerName,
  onPlayerNameChange,
  roomCodeInput,
  onRoomCodeChange,
  onCreateRoom,
  onJoinRoom
}) {
  return (
    <main id="lobby-view" className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto p-2 sm:p-4">
      <div className="w-full max-w-lg bg-[#0b261b]/95 border border-amber-500/35 rounded-2xl p-4 sm:p-6 shadow-2xl">
        <div className="text-center mb-4">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-semibold mb-1.5">
            <span>♠ ♥ ♦ ♣</span>
            <span>Live Multiplayer &amp; WebRTC Voice</span>
          </div>
          <h2 className="font-serif-display text-2xl sm:text-3xl font-bold text-white">Enter the Bridge Club</h2>
          <p className="text-xs text-emerald-200/75 mt-1">Create a private table for 4 friends or join with a room code.</p>
        </div>

        <div className="mb-4">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-amber-300/90 mb-1">
            Your Display Name
          </label>
          <input
            id="input-player-name"
            type="text"
            value={playerName}
            onChange={(e) => onPlayerNameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (roomCodeInput.trim()) onJoinRoom();
                else onCreateRoom();
              }
            }}
            placeholder="Enter your name"
            maxLength={18}
            className="w-full px-3 py-2 rounded-xl bg-emerald-950/90 border border-emerald-500/40 text-white focus:outline-none focus:border-amber-400 transition text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="bg-emerald-950/60 border border-amber-500/25 rounded-xl p-3 flex flex-col justify-between">
            <div>
              <h3 className="font-bold text-sm sm:text-base text-amber-200 mb-0.5">Host New Table</h3>
              <p className="text-xs text-emerald-200/70 mb-3">Generate a room code and pick your partnership seat.</p>
            </div>
            <button
              id="btn-create-room"
              onClick={onCreateRoom}
              className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs sm:text-sm shadow transition"
            >
              Create Room
            </button>
          </div>

          <div className="bg-emerald-950/60 border border-emerald-500/25 rounded-xl p-3 flex flex-col justify-between">
            <div>
              <h3 className="font-bold text-sm sm:text-base text-emerald-200 mb-1">Join Table</h3>
              <input
                id="input-room-code"
                type="text"
                value={roomCodeInput}
                onChange={(e) => onRoomCodeChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onJoinRoom();
                }}
                placeholder="BRG-409"
                maxLength={7}
                className="w-full mb-2.5 px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-emerald-500/40 text-amber-300 font-mono uppercase tracking-widest text-center text-xs focus:outline-none focus:border-amber-400"
              />
            </div>
            <button
              id="btn-join-room"
              onClick={() => onJoinRoom()}
              className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm shadow transition"
            >
              Join Room
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
