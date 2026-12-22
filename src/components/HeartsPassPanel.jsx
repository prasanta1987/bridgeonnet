import React from 'react';
import { SUIT_COLORS } from '../engine/bridgeEngine';
import { HEARTS_PASS_LABELS, isQueenOfSpades } from '../engine/heartsEngine';
import SuitIcon, { getCardAriaLabel } from './SuitIcon';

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
  onRemoveCard,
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
            : selectedCards.length > 0
              ? `Select 3 cards (${selectedCards.length}/3) — tap a slot to remove`
              : `Select 3 cards from your hand (0/3)`}
      </p>

      {/* 3 Selected Card Preview Slots (tap to unselect before submitting) */}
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
            const canRemove = !hasSubmitted && Boolean(onRemoveCard);
            const isDanger = isQueenOfSpades(c);
            const Tag = canRemove ? 'button' : 'div';
            return (
              <Tag
                key={`${c.suit}-${c.rank}`}
                type={canRemove ? 'button' : undefined}
                aria-label={canRemove ? `Remove ${getCardAriaLabel(c, { isHearts: true })} from pass` : getCardAriaLabel(c, { isHearts: true })}
                onClick={canRemove ? () => onRemoveCard(c) : undefined}
                className={`pass-slot-filled relative w-12 h-14 sm:w-14 sm:h-16 rounded-lg ${
                  isDanger ? 'bg-gradient-to-b from-fuchsia-50 via-[#fcfbf8] to-rose-100' : 'bg-[#fcfbf8]'
                } border-2 ${
                  hasSubmitted ? 'border-emerald-400' : isDanger ? 'border-rose-500' : 'border-amber-400'
                } shadow flex flex-col items-center justify-center leading-none gap-0.5 ${
                  canRemove ? 'cursor-pointer hover:scale-105 active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300' : ''
                }`}
              >
                {canRemove && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-black leading-none flex items-center justify-center shadow"
                  >
                    ×
                  </span>
                )}
                <span className={`text-base sm:text-lg font-black ${colorCls}`}>{c.rank}</span>
                <span className={`text-sm sm:text-base flex items-center justify-center ${colorCls}`}>
                  <SuitIcon suit={c.suit} />
                </span>
              </Tag>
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
