import React from 'react';
import { formatPairNames } from '../engine/bridgeEngine';

export default function DuplicateScorecardModal({
  isOpen = true,
  seats = {},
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
  onSwapSeatsPhase,
  onContinue
}) {
  if (!isOpen) return null;

  const nsNames = formatPairNames(seats?.N, seats?.S);
  const ewNames = formatPairNames(seats?.E, seats?.W);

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

        <div className="grid grid-cols-[1fr_82px_82px] sm:grid-cols-[1fr_92px_92px] gap-x-2 gap-y-1 text-xs items-center tabular-nums">
          <div />
          <div className="text-center border-b border-white/15 pb-1 min-w-0">
            <div className="font-extrabold text-amber-200 leading-tight">NS</div>
            <div className="text-[9.5px] font-semibold text-amber-100/80 truncate" title={nsNames}>
              {nsNames}
            </div>
          </div>
          <div className="text-center border-b border-white/15 pb-1 min-w-0">
            <div className="font-extrabold text-amber-200 leading-tight">EW</div>
            <div className="text-[9.5px] font-semibold text-amber-100/80 truncate" title={ewNames}>
              {ewNames}
            </div>
          </div>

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

        <div className={`grid ${onSwapSeatsPhase ? 'grid-cols-2' : 'grid-cols-1'} gap-2.5 mt-3.5`}>
          {onSwapSeatsPhase && (
            <button
              type="button"
              id="btn-summary-swap"
              onClick={onSwapSeatsPhase}
              className="py-2.5 rounded-lg bg-gradient-to-b from-amber-500 to-amber-700 hover:from-amber-400 hover:to-amber-600 border border-amber-200 text-white font-black text-xs tracking-wide cursor-pointer transition"
            >
              ⇄ CHANGE SEATS
            </button>
          )}
          <button
            type="button"
            id="btn-next-hand"
            onClick={onContinue}
            className="py-2.5 rounded-lg bg-gradient-to-b from-emerald-500 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 border border-emerald-200 text-white font-black text-xs tracking-wide cursor-pointer transition"
          >
            CONTINUE
          </button>
        </div>
      </div>
    </div>
  );
}
