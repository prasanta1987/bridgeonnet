import React from 'react';
import { BID_DENOMS, SEAT_NAMES, SEATS, SUIT_SYMBOLS } from '../engine/bridgeEngine';

export default function BiddingBox({
  turn,
  seats,
  isSpectator,
  lastBidIndex,
  lastBidsBySeat,
  canDouble,
  canRedouble,
  onBid
}) {
  const myTurn = turn === 'S' && !isSpectator;
  const turnOwnerName = seats?.[turn]?.name || SEAT_NAMES[turn] || '—';

  const buttons = [];
  for (let lvl = 1; lvl <= 7; lvl++) {
    for (const denom of BID_DENOMS) {
      const idx = (lvl - 1) * 5 + BID_DENOMS.indexOf(denom);
      const disabled = !myTurn || idx <= lastBidIndex;
      const pipColor = denom === 'H' || denom === 'D' ? 'text-rose-400' : 'text-amber-300';
      buttons.push(
        <button
          key={`${lvl}-${denom}`}
          disabled={disabled}
          onClick={() => {
            if (!disabled) onBid({ type: 'BID', level: lvl, denom });
          }}
          className={`py-0.5 sm:py-1 rounded-md text-[10px] sm:text-xs font-extrabold transition ${
            disabled
              ? 'bg-slate-900/50 text-slate-600 cursor-not-allowed'
              : 'bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-white border border-slate-700'
          }`}
        >
          {lvl}
          <span className={disabled ? '' : pipColor}>{SUIT_SYMBOLS[denom]}</span>
        </button>
      );
    }
  }

  return (
    <div
      id="stage-bidding"
      className="w-full max-w-md bg-slate-950/95 border border-amber-500/40 rounded-2xl p-1.5 sm:p-2.5 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-amber-300">Bidding Box</span>
        <span id="bidding-turn-label" className="text-[10px] sm:text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-900 text-emerald-200">
          {myTurn ? 'Your Turn to Bid' : `Turn: ${turnOwnerName}`}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1 bg-slate-900/90 rounded-lg p-1 mb-1.5 text-center text-[10px] sm:text-[11px] border border-slate-800">
        {SEATS.map((s) => (
          <div key={s}>
            <span className="text-slate-400 mr-1">{s}:</span>
            <span id={`last-bid-${s}`} className="font-bold text-white">
              {lastBidsBySeat?.[s] || '—'}
            </span>
          </div>
        ))}
      </div>

      <div id="bidding-grid" className="grid grid-cols-5 gap-0.5 sm:gap-1 mb-1.5">
        {buttons}
      </div>

      <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
        <button
          id="btn-bid-pass"
          disabled={!myTurn}
          onClick={() => onBid({ type: 'PASS' })}
          className="py-1 sm:py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-35 text-white font-bold text-[11px] sm:text-xs transition"
        >
          PASS
        </button>
        <button
          id="btn-bid-double"
          disabled={!myTurn || !canDouble}
          onClick={() => onBid({ type: 'DOUBLE' })}
          className="py-1 sm:py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 disabled:opacity-35 text-white font-bold text-[11px] sm:text-xs transition"
        >
          DOUBLE (X)
        </button>
        <button
          id="btn-bid-redouble"
          disabled={!myTurn || !canRedouble}
          onClick={() => onBid({ type: 'REDOUBLE' })}
          className="py-1 sm:py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 disabled:opacity-35 text-white font-bold text-[11px] sm:text-xs transition"
        >
          REDBL (XX)
        </button>
      </div>
    </div>
  );
}
