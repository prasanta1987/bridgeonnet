import React from 'react';

export default function SummaryModal({ summary, scores, onSwapSeatsPhase, onNextHand }) {
  return (
    <div
      id="stage-summary"
      className="w-full max-w-md bg-slate-950/95 border-2 border-amber-400/60 rounded-2xl p-4 text-center shadow-2xl z-30"
    >
      <div className="text-[10px] uppercase tracking-widest text-amber-400 font-bold mb-0.5">Hand Complete</div>
      <h3 id="summary-headline" className="font-serif-display text-xl sm:text-2xl font-bold text-white mb-1">
        {summary?.headline || 'Hand Complete'}
      </h3>
      <p id="summary-details" className="text-xs sm:text-sm text-slate-300 mb-3">
        {summary?.details || ''}
      </p>

      <div className="grid grid-cols-2 gap-2 bg-slate-900 rounded-xl p-2.5 mb-3.5 border border-slate-800">
        <div>
          <div className="text-[11px] text-emerald-400 font-semibold">North - South</div>
          <div id="summary-ns-total" className="text-lg font-extrabold text-white">
            {scores?.NS ?? 0}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-amber-400 font-semibold">East - West</div>
          <div id="summary-ew-total" className="text-lg font-extrabold text-white">
            {scores?.EW ?? 0}
          </div>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          id="btn-summary-swap"
          onClick={onSwapSeatsPhase}
          className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-emerald-200 font-bold text-xs transition"
        >
          ⇄ Change Seats
        </button>
        <button
          id="btn-next-hand"
          onClick={onNextHand}
          className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs sm:text-sm shadow transition"
        >
          Deal Next Hand
        </button>
      </div>
    </div>
  );
}
