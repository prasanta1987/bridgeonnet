import React from 'react';
import { CALLBREAK_MAX_CALL, CALLBREAK_MIN_CALL, CALLBREAK_TOTAL_ROUNDS } from '../engine/callBreakEngine';
import SuitIcon from './SuitIcon';

export default function CallBreakBidPanel({
  roundNumber = 1,
  turn,
  seats = {},
  calls = {},
  isSpectator = false,
  onCall
}) {
  const myTurn = turn === 'S' && !isSpectator;
  const turnRaw = seats?.[turn]?.name || turn;
  const turnName = seats?.[turn]?.isBot ? turnRaw.replace(/\s*\(Bot\)$/i, '') : turnRaw;
  const callValues = [];
  for (let n = CALLBREAK_MIN_CALL; n <= CALLBREAK_MAX_CALL; n++) {
    callValues.push(n);
  }

  return (
    <div
      id="stage-callbreak-bid"
      className="wood-panel w-full max-w-[min(96vw,480px)] sm:max-w-[540px] lg:max-w-[600px] rounded-2xl p-3 sm:p-4 text-center mx-auto"
    >
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-950/85 border border-sky-400/55 text-sky-200 text-[10px] font-black uppercase tracking-wider mb-1">
        <span>Round {roundNumber} / {CALLBREAK_TOTAL_ROUNDS}</span>
        <span>·</span>
        <span className="inline-flex items-center gap-0.5">
          <SuitIcon suit="S" className="text-sky-300" /> Trump
        </span>
      </div>

      <p className="text-[11px] sm:text-xs font-semibold text-stone-200 mb-2.5">
        {isSpectator
          ? `Waiting for ${turnName} to place a call...`
          : myTurn
            ? 'Your turn — Call how many tricks you will win (1–8)'
            : `Waiting for ${turnName} to call...`}
      </p>

      {/* Seat calls strip */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2 mb-3">
        {['W', 'N', 'E', 'S'].map((s) => {
          const val = calls?.[s];
          const hasCalled = Number.isFinite(Number(val)) && Number(val) >= 1;
          const isCur = turn === s;
          const rawName = seats?.[s]?.name || s;
          const shortName = seats?.[s]?.isBot ? rawName.replace(/\s*\(Bot\)$/i, '') : rawName;
          return (
            <div
              key={s}
              className={`px-1.5 py-1 rounded-lg border text-center transition ${
                isCur
                  ? 'bg-amber-950/80 border-amber-400 text-amber-200 gold-glow'
                  : hasCalled
                    ? 'bg-sky-950/75 border-sky-400/50 text-sky-100'
                    : 'bg-black/40 border-white/10 text-stone-400'
              }`}
            >
              <div className="text-[9px] sm:text-[10px] font-bold truncate">{shortName}</div>
              <div className="text-xs sm:text-sm font-black">
                {hasCalled ? val : isCur ? '...' : '—'}
              </div>
            </div>
          );
        })}
      </div>

      {/* 1..8 Bid Grid */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
        {callValues.map((num) => (
          <button
            key={num}
            id={`btn-call-${num}`}
            type="button"
            disabled={!myTurn}
            onClick={() => {
              if (myTurn) onCall?.(num);
            }}
            className="h-10 sm:h-12 rounded-xl bg-gradient-to-b from-sky-500 to-sky-700 hover:from-sky-400 hover:to-sky-600 disabled:from-stone-700 disabled:to-stone-800 disabled:opacity-45 disabled:cursor-not-allowed border border-sky-200/75 disabled:border-stone-600 text-white font-black text-base sm:text-lg shadow active:scale-95 transition"
          >
            {num}
          </button>
        ))}
      </div>
    </div>
  );
}
