import React, { useRef, useState } from 'react';
import { SEAT_NAMES } from '../engine/bridgeEngine';

const WAITING_CARDS = [
  { seat: 'N', title: 'NORTH (Partner)', style: 'bg-emerald-950/90 border-emerald-500/45', labelColor: 'text-emerald-400' },
  { seat: 'S', title: 'SOUTH (You)', style: 'bg-emerald-950/90 border-emerald-500/45', labelColor: 'text-emerald-400' },
  { seat: 'E', title: 'EAST (Team 2)', style: 'bg-amber-950/75 border-amber-500/45', labelColor: 'text-amber-400' },
  { seat: 'W', title: 'WEST (Team 2)', style: 'bg-amber-950/75 border-amber-500/45', labelColor: 'text-amber-400' }
];

export default function WaitingSeatsModal({
  seats,
  isHost = true,
  peerStatusByUid = {},
  onSwapSeats,
  onFillBots,
  onVacateSeat,
  onStartGame
}) {
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [dragOverSeat, setDragOverSeat] = useState(null);
  const draggedSeatRef = useRef(null);

  const handleSeatClick = (seat) => {
    if (!selectedSeat) {
      setSelectedSeat(seat);
      return;
    }
    if (selectedSeat === seat) {
      setSelectedSeat(null);
      return;
    }
    const first = selectedSeat;
    setSelectedSeat(null);
    onSwapSeats(first, seat);
  };

  return (
    <div id="stage-waiting" className="wood-panel w-full max-w-[330px] rounded-2xl p-3 text-center mx-auto">
      <div className="flex items-center justify-between mb-1 gap-1.5">
        <h3 className="text-base font-black text-amber-300">Table Seats</h3>
        <span
          id="swap-helper-pill"
          className={
            selectedSeat
              ? 'px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black animate-pulse'
              : 'px-2 py-0.5 rounded bg-emerald-900/90 border border-emerald-400/40 text-emerald-200 text-[9px] font-extrabold'
          }
        >
          {selectedSeat ? `Tap 2nd seat to swap with ${SEAT_NAMES[selectedSeat]}` : 'Tap 2 seats to swap'}
        </span>
      </div>
      <p className="text-[10px] text-stone-300 mb-2 text-left">
        Partners: <span className="text-emerald-300 font-bold">North &amp; South</span> vs{' '}
        <span className="text-amber-300 font-bold">East &amp; West</span>
      </p>

      <div className="grid grid-cols-2 gap-1.5 mb-2.5">
        {WAITING_CARDS.map(({ seat, title, style, labelColor }) => {
          const isSelected = selectedSeat === seat;
          const isDragOver = dragOverSeat === seat;
          return (
            <button
              key={seat}
              data-seat={seat}
              draggable
              onClick={() => handleSeatClick(seat)}
              onDragStart={(e) => {
                draggedSeatRef.current = seat;
                setSelectedSeat(seat);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverSeat(seat);
              }}
              onDragLeave={() => {
                if (dragOverSeat === seat) setDragOverSeat(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverSeat(null);
                const fromSeat = draggedSeatRef.current;
                draggedSeatRef.current = null;
                if (fromSeat && fromSeat !== seat) {
                  setSelectedSeat(null);
                  onSwapSeats(fromSeat, seat);
                }
              }}
              onDragEnd={() => {
                draggedSeatRef.current = null;
                setDragOverSeat(null);
              }}
              className={`btn-take-seat p-2 rounded-xl border text-left transition ${style} ${
                isSelected ? 'ring-2 ring-amber-400 bg-amber-900/80' : isDragOver ? 'ring-2 ring-emerald-400' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-[9px] font-black ${labelColor}`}>{title}</span>
                <div className="flex items-center gap-1">
                  {seats?.[seat]?.uid && !seats?.[seat]?.isBot && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        seats[seat].online === false || peerStatusByUid?.[seats[seat].uid] === 'failed'
                          ? 'bg-rose-500'
                          : peerStatusByUid?.[seats[seat].uid] === 'disconnected' ||
                              peerStatusByUid?.[seats[seat].uid] === 'connecting'
                            ? 'bg-amber-400 animate-pulse'
                            : 'bg-emerald-400'
                      }`}
                    />
                  )}
                  {isSelected && (
                    <span className="seat-swap-tag text-[8px] px-1 rounded bg-amber-400 text-slate-950 font-black">
                      SWAP
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-1">
                <div id={`lobby-seat-${seat}`} className="text-xs font-extrabold text-white truncate">
                  {seats?.[seat]?.name || 'Available'}
                </div>
                {isHost && seats?.[seat]?.uid && !seats?.[seat]?.isBot && seats[seat].online === false && onVacateSeat && (
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onVacateSeat(seat);
                    }}
                    className="text-[8px] px-1 py-0.5 rounded bg-rose-600 text-white font-black flex-shrink-0"
                  >
                    Vacate
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex gap-1.5">
        <button
          id="btn-fill-bots"
          disabled={!isHost}
          onClick={onFillBots}
          className="flex-1 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-45 disabled:cursor-not-allowed border border-stone-600 text-amber-200 text-[11px] font-extrabold transition"
        >
          + Bots
        </button>
        <button
          id="btn-start-game"
          disabled={!isHost}
          onClick={onStartGame}
          className="glossy-green-btn flex-1 py-2 rounded-xl text-xs font-black uppercase"
        >
          Deal Cards
        </button>
      </div>
      {!isHost && (
        <div className="text-[10px] font-bold text-stone-300/90 mt-1.5">
          Only the Host can add bots or deal cards
        </div>
      )}
    </div>
  );
}
