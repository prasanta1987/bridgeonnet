import React, { useRef, useState } from 'react';
import { SEAT_NAMES } from '../engine/bridgeEngine';

const WAITING_CARDS = [
  { seat: 'N', title: 'NORTH (Partner)', style: 'bg-emerald-950/90 hover:bg-emerald-900 border-emerald-500/40', labelColor: 'text-emerald-400' },
  { seat: 'S', title: 'SOUTH (You)', style: 'bg-emerald-950/90 hover:bg-emerald-900 border-emerald-500/40', labelColor: 'text-emerald-400' },
  { seat: 'E', title: 'EAST (Team 2)', style: 'bg-amber-950/60 hover:bg-amber-900/70 border-amber-500/40', labelColor: 'text-amber-400' },
  { seat: 'W', title: 'WEST (Team 2)', style: 'bg-amber-950/60 hover:bg-amber-900/70 border-amber-500/40', labelColor: 'text-amber-400' }
];

export default function WaitingSeatsModal({ seats, onSwapSeats, onFillBots, onStartGame }) {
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
    <div
      id="stage-waiting"
      className="w-full max-w-md bg-slate-950/92 border border-amber-500/40 rounded-2xl p-3 sm:p-4 text-center shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <h3 className="font-serif-display text-lg sm:text-xl font-bold text-amber-300">Table Seats</h3>
        <span
          id="swap-helper-pill"
          className={
            selectedSeat
              ? 'px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-extrabold animate-pulse'
              : 'px-2 py-0.5 rounded-md bg-emerald-950/90 border border-emerald-500/35 text-emerald-300 text-[10px] font-semibold'
          }
        >
          {selectedSeat ? `Now tap seat to swap with ${SEAT_NAMES[selectedSeat]}` : 'Tap or drag 2 seats to swap'}
        </span>
      </div>
      <p className="text-[11px] text-slate-300 mb-2.5 text-left">
        Partnerships: <span className="text-emerald-300 font-semibold">N &amp; S</span> vs{' '}
        <span className="text-amber-300 font-semibold">E &amp; W</span>
      </p>

      <div className="grid grid-cols-2 gap-1.5 mb-3">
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
              className={`btn-take-seat p-2 rounded-xl border text-left transition relative ${style} ${
                isSelected ? 'ring-2 ring-amber-400 scale-[1.02]' : isDragOver ? 'ring-2 ring-emerald-400' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-bold ${labelColor}`}>{title}</span>
                {isSelected && (
                  <span className="seat-swap-tag text-[9px] px-1 rounded bg-amber-400 text-slate-950 font-extrabold">
                    SWAP
                  </span>
                )}
              </div>
              <div id={`lobby-seat-${seat}`} className="text-xs sm:text-sm font-semibold text-white truncate">
                {seats?.[seat]?.name || 'Available'}
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row gap-1.5">
        <button
          id="btn-fill-bots"
          onClick={onFillBots}
          className="flex-1 py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-amber-200 transition"
        >
          Fill with Bots
        </button>
        <button
          id="btn-start-game"
          onClick={onStartGame}
          className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs sm:text-sm shadow transition"
        >
          Deal Cards
        </button>
      </div>
    </div>
  );
}
