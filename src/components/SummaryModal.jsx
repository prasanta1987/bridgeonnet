import React, { useState } from 'react';

export default function DuplicateScorecardModal({
  isOpen = true,
  headerText = 'Hand Complete',
  score = {
    trickScore: [0, 0],
    overtricks: [0, 0],
    gameBonus: [0, 0],
    slamBonus: [0, 0],
    doubleBonus: [0, 0],
    undertricks: [0, 0],
    boardScore: [0, 0],
    cumulativeScore: [0, 0]
  },
  onReviewModeChange,
  onSwapSeatsPhase,
  onContinue
}) {
  const [reviewHidden, setReviewHidden] = useState(false);

  if (!isOpen) return null;

  const setReview = (hidden) => {
    setReviewHidden(hidden);
    if (onReviewModeChange) onReviewModeChange(hidden);
  };

  if (reviewHidden) {
    return (
      <button
        type="button"
        id="btn-show-scorecard"
        onClick={() => setReview(false)}
        className="fixed bottom-28 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs border border-amber-200 shadow-lg cursor-pointer transition"
      >
        Show Scorecard
      </button>
    );
  }

  const rows = [
    ['Trick Score', score.trickScore],
    ['Overtrick Bonus', score.overtricks],
    ['Game / Partscore', score.gameBonus],
    ['Slam Bonus', score.slamBonus],
    ['Double Bonus', score.doubleBonus],
    ['Undertrick Penalty', score.undertricks]
  ];

  return (
    <div id="stage-summary" className="fixed inset-0 z-30 bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center p-3">
      <div className="w-full max-w-sm rounded-2xl border-2 border-amber-500/80 bg-gradient-to-b from-[#3b2618] to-[#24160d] p-4 text-slate-100 shadow-2xl">
        <div id="summary-headline" className="text-center font-extrabold text-sm sm:text-base mb-2.5 tracking-wide">
          {headerText}
        </div>

        <div className="grid grid-cols-[1fr_64px_64px] gap-x-2 gap-y-1 text-xs items-center tabular-nums">
          <div />
          <div className="text-center font-extrabold text-amber-200 border-b border-white/15 pb-1">NS</div>
          <div className="text-center font-extrabold text-amber-200 border-b border-white/15 pb-1">EW</div>

          {rows.map(([label, [nsVal, ewVal]]) => (
            <React.Fragment key={label}>
              <div className="text-amber-50/90 font-semibold">{label}</div>
              <div className="text-center font-bold text-white">{nsVal}</div>
              <div className="text-center font-bold text-white">{ewVal}</div>
            </React.Fragment>
          ))}

          <div className="col-span-3 h-px bg-amber-300/30 my-1" />

          <div className="text-amber-100 font-bold">Board Score</div>
          <div className="text-center font-extrabold text-amber-200">{score.boardScore[0]}</div>
          <div className="text-center font-extrabold text-amber-200">{score.boardScore[1]}</div>

          <div className="col-span-3 h-px bg-amber-300/30 my-1" />

          <div className="text-sm font-black text-amber-300 pt-0.5">Total Score</div>
          <div id="summary-ns-total" className="text-center text-sm font-black text-amber-300 pt-0.5">
            {score.cumulativeScore[0]}
          </div>
          <div id="summary-ew-total" className="text-center text-sm font-black text-amber-300 pt-0.5">
            {score.cumulativeScore[1]}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 mt-3.5">
          <button
            type="button"
            id="btn-play-review"
            onClick={() => setReview(true)}
            className="py-2.5 rounded-lg bg-gradient-to-b from-amber-500 to-amber-700 hover:from-amber-400 hover:to-amber-600 border border-amber-200 text-white font-black text-xs tracking-wide cursor-pointer transition"
          >
            PLAY REVIEW
          </button>
          <button
            type="button"
            id="btn-next-hand"
            onClick={() => {
              setReviewHidden(false);
              if (onReviewModeChange) onReviewModeChange(false);
              if (onContinue) onContinue();
            }}
            className="py-2.5 rounded-lg bg-gradient-to-b from-emerald-500 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 border border-emerald-200 text-white font-black text-xs tracking-wide cursor-pointer transition"
          >
            CONTINUE
          </button>
        </div>

        {onSwapSeatsPhase && (
          <button
            type="button"
            id="btn-summary-swap"
            onClick={() => {
              setReviewHidden(false);
              if (onReviewModeChange) onReviewModeChange(false);
              onSwapSeatsPhase();
            }}
            className="w-full mt-2 py-1.5 rounded-lg bg-black/35 hover:bg-black/50 border border-amber-300/25 text-amber-200 font-bold text-[11px] transition"
          >
            ⇄ Change Seats
          </button>
        )}
      </div>
    </div>
  );
}
