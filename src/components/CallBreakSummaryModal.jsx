import React from 'react';
import { SEATS } from '../engine/bridgeEngine';
import { CALLBREAK_TOTAL_ROUNDS, formatCallBreakScore } from '../engine/callBreakEngine';

export default function CallBreakSummaryModal({
  isOpen = true,
  seats = {},
  summary = null,
  onSwapSeatsPhase,
  onContinue
}) {
  if (!isOpen) return null;

  const callsBySeat = summary?.callsBySeat || {};
  const tricksBySeat = summary?.tricksTakenBySeat || {};
  const deltaBySeat = summary?.deltaBySeat || {};
  const cumulativeBySeat = summary?.cumulativeBySeat || {};
  const matchFinished = Boolean(summary?.matchFinished);
  const roundNumber = summary?.roundNumber || 1;
  const headline = summary?.headline || `Round ${roundNumber} Complete`;

  const rows = SEATS.map((s) => {
    const info = seats?.[s];
    const rawName = info?.name || s;
    const name = info?.isBot ? rawName.replace(/\s*\(Bot\)$/i, '') : rawName;
    return {
      seat: s,
      name,
      isSelf: s === 'S',
      call: Number(callsBySeat[s]) || 0,
      won: Number(tricksBySeat[s]) || 0,
      roundPts: Number(deltaBySeat[s]) || 0,
      totalPts: Number(cumulativeBySeat[s]) || 0
    };
  }).sort((a, b) => b.totalPts - a.totalPts);

  const bestTotal = rows[0]?.totalPts ?? 0;

  return (
    <div id="stage-summary" className="fixed inset-0 z-30 bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center p-3">
      <div className="w-full max-w-sm rounded-2xl border-2 border-amber-500/80 bg-gradient-to-b from-[#3b2618] to-[#24160d] p-4 text-slate-100 shadow-2xl">
        <div id="summary-headline" className="text-center font-extrabold text-sm sm:text-base mb-1 tracking-wide">
          {headline}
        </div>
        <div className="text-center text-[10px] font-bold text-amber-200/80 mb-3">
          {matchFinished
            ? `All ${CALLBREAK_TOTAL_ROUNDS} rounds complete — Highest score wins!`
            : `Round ${roundNumber} of ${CALLBREAK_TOTAL_ROUNDS} · +0.1 per extra trick`}
        </div>

        <div className="grid grid-cols-[1fr_52px_56px_62px] gap-x-2 gap-y-1.5 text-xs items-center tabular-nums">
          <div className="text-amber-200 font-extrabold border-b border-white/15 pb-1">Player</div>
          <div className="text-center text-amber-200 font-extrabold border-b border-white/15 pb-1">Tricks</div>
          <div className="text-center text-amber-200 font-extrabold border-b border-white/15 pb-1">Round</div>
          <div className="text-center text-amber-200 font-extrabold border-b border-white/15 pb-1">Total</div>

          {rows.map((r, idx) => {
            const isLeader = r.totalPts === bestTotal;
            const madeCall = r.roundPts >= 0;
            return (
              <React.Fragment key={r.seat}>
                <div className={`flex items-center gap-1.5 truncate font-bold ${r.isSelf ? 'text-amber-300' : 'text-white'}`}>
                  {idx === 0 && <span className="text-[10px]">👑</span>}
                  <span className="truncate">{r.name}</span>
                </div>
                <div className={`text-center font-bold ${madeCall ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {r.won}/{r.call}
                </div>
                <div className={`text-center font-bold ${madeCall ? 'text-emerald-300' : 'text-rose-400'}`}>
                  {r.roundPts >= 0 ? `+${formatCallBreakScore(r.roundPts)}` : formatCallBreakScore(r.roundPts)}
                </div>
                <div className={`text-center font-black ${isLeader ? 'text-amber-300' : 'text-stone-100'}`}>
                  {formatCallBreakScore(r.totalPts)}
                </div>
              </React.Fragment>
            );
          })}
        </div>

        <div className={`grid ${onSwapSeatsPhase ? 'grid-cols-2' : 'grid-cols-1'} gap-2.5 mt-4`}>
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
            {matchFinished ? 'NEW MATCH' : 'CONTINUE'}
          </button>
        </div>
      </div>
    </div>
  );
}
