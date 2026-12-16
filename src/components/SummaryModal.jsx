import React from 'react';

export default function SummaryModal({ summary, scores, onSwapSeatsPhase, onNextHand }) {
  return (
    <div id="stage-summary" className="wood-panel w-full max-w-[330px] rounded-2xl p-4 text-center mx-auto">
      <div className="text-[10px] uppercase tracking-widest text-amber-300 font-black">Hand Complete</div>
      <h3 id="summary-headline" className="text-xl font-black text-white mt-0.5">
        {summary?.headline || 'Hand Complete'}
      </h3>
      <p id="summary-details" className="text-xs text-stone-300 mt-1 mb-3">
        {summary?.details || ''}
      </p>

      <div className="grid grid-cols-2 gap-2 bg-black/45 rounded-xl p-2 mb-3 border border-white/10">
        <div>
          <div className="text-[10px] text-emerald-300 font-bold">North – South</div>
          <div id="summary-ns-total" className="text-lg font-black text-white">
            {scores?.NS ?? 0}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-amber-300 font-bold">East – West</div>
          <div id="summary-ew-total" className="text-lg font-black text-white">
            {scores?.EW ?? 0}
          </div>
        </div>
      </div>

      <div className="flex gap-1.5">
        <button
          id="btn-summary-swap"
          onClick={onSwapSeatsPhase}
          className="py-2 px-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-600 text-amber-200 font-extrabold text-xs transition"
        >
          ⇄ Seats
        </button>
        <button
          id="btn-next-hand"
          onClick={onNextHand}
          className="glossy-green-btn flex-1 py-2 rounded-xl font-black text-xs uppercase"
        >
          Deal Next Hand
        </button>
      </div>
    </div>
  );
}
