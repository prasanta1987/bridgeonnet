import React from 'react';
import { SUIT_COLORS, SUIT_SYMBOLS } from '../engine/bridgeEngine';
import { HEARTS_PASS_LABELS } from '../engine/heartsEngine';

const PASS_ARROW = {
  LEFT: '←',
  RIGHT: '→',
  ACROSS: '↑'
};

export default function HeartsPassPanel({
  passDir = 'LEFT',
  selectedCards = [],
  hasSubmitted = false,
  submittedSeats = {},
  seats = {},
  isSpectator = false,
  onSubmitPass
}) {
  const label = HEARTS_PASS_LABELS[passDir] || 'Pass 3 Cards';
  const arrow = PASS_ARROW[passDir] || '→';

  return (
    <div
      id="stage-hearts-pass"
      className="wood-panel w-full max-w-[min(96vw,480px)] sm:max-w-[540px] lg:max-w-[600px] rounded-2xl p-3 sm:p-4 text-center mx-auto"
    >
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-950/80 border border-rose-400/50 text-rose-200 text-[10px] font-black uppercase tracking-wider mb-1">
        <span>{arrow}</span>
        <span>{label}</span>
      </div>

      <p className="text-[11px] sm:text-xs text-stone-200 font-semibold mb-2">
        {isSpectator
          ? 'Players are selecting 3 cards to pass...'
          : hasSubmitted
            ? 'Cards locked! Waiting for other players...'
            : `Select 3 cards from your hand (${selectedCards.length}/3)`}
      </p>

      {/* 3 Selected Card Preview Slots */}
      {!isSpectator && (
        <div className="flex items-center justify-center gap-2.5 sm:gap-3.5 mb-2.5">
          {[0, 1, 2].map((idx) => {
            const c = selectedCards[idx];
            if (!c) {
              return (
                <div
                  key={idx}
                  className="w-12 h-14 sm:w-14 sm:h-16 rounded-lg border border-dashed border-amber-300/35 bg-black/35 flex items-center justify-center text-xs font-bold text-stone-400"
                >
                  ?
                </div>
              );
            }
            const colorCls = SUIT_COLORS[c.suit] || 'text-slate-950';
            return (
              <div
                key={`${c.suit}-${c.rank}`}
                className={`w-12 h-14 sm:w-14 sm:h-16 rounded-lg bg-[#fcfbf8] border-2 ${
                  hasSubmitted ? 'border-emerald-400' : 'border-amber-400'
                } shadow flex flex-col items-center justify-center leading-none`}
              >
                <span className={`text-base sm:text-lg font-black ${colorCls}`}>{c.rank}</span>
                <span className={`text-base sm:text-lg ${colorCls}`}>{SUIT_SYMBOLS[c.suit]}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Ready status per seat */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2 mb-2.5">
        {['W', 'N', 'E', 'S'].map((s) => {
          const ready = Boolean(submittedSeats?.[s]);
          const rawName = seats?.[s]?.name || s;
          const shortName = seats?.[s]?.isBot ? rawName.replace(/\s*\(Bot\)$/i, '') : rawName;
          return (
            <div
              key={s}
              className={`px-1 py-1 rounded-lg border text-center ${
                ready
                  ? 'bg-emerald-950/75 border-emerald-400/50 text-emerald-200'
                  : 'bg-black/40 border-white/10 text-stone-300'
              }`}
            >
              <div className="text-[9px] font-bold truncate">{shortName}</div>
              <div className="text-[9px] font-black">{ready ? 'Ready ✓' : '...'}</div>
            </div>
          );
        })}
      </div>

      {!isSpectator && (
        <button
          id="btn-submit-pass"
          type="button"
          disabled={hasSubmitted || selectedCards.length !== 3}
          onClick={onSubmitPass}
          className="glossy-green-btn w-full py-2 rounded-xl text-xs font-black uppercase tracking-wide"
        >
          {hasSubmitted ? 'Submitted ✓' : `Pass 3 Cards ${arrow}`}
        </button>
      )}
    </div>
  );
}
