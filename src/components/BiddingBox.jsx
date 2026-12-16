import React from 'react';
import { BID_DENOMS, SUIT_SYMBOLS } from '../engine/bridgeEngine';

// Row-major order matching Classic Mobile UI: Clubs, Diamonds, Hearts, Spades, NT
const ROW_DENOMS = ['C', 'D', 'H', 'S', 'NT'];
const ROW_CELL_CLASSES = {
  C: 'bid-clubs',
  D: 'bid-diamonds',
  H: 'bid-hearts',
  S: 'bid-spades',
  NT: 'bid-nt'
};

function renderFormattedBid(bidText, highlightTurn = false) {
  if (!bidText || bidText === '—') {
    return <span className={highlightTurn ? 'text-amber-300' : 'text-stone-400'}>{highlightTurn ? '?' : '—'}</span>;
  }
  if (bidText.includes('♦') || bidText.includes('♥')) {
    const num = bidText.slice(0, -1);
    const sym = bidText.slice(-1);
    return (
      <>
        {num}
        <span className="text-rose-400">{sym}</span>
      </>
    );
  }
  return bidText;
}

export default function BiddingBox({
  turn,
  isSpectator,
  lastBidIndex,
  lastBidsBySeat,
  canDouble,
  canRedouble,
  onBid
}) {
  const myTurn = turn === 'S' && !isSpectator;

  const cells = [];
  ROW_DENOMS.forEach((denom) => {
    for (let lvl = 1; lvl <= 7; lvl++) {
      const rankIdx = (lvl - 1) * 5 + BID_DENOMS.indexOf(denom);
      const disabled = !myTurn || rankIdx <= lastBidIndex;
      cells.push(
        <button
          key={`${lvl}-${denom}`}
          disabled={disabled}
          onClick={() => {
            if (!disabled) onBid({ type: 'BID', level: lvl, denom });
          }}
          className={`bid-cell ${ROW_CELL_CLASSES[denom]} flex items-center justify-center gap-0.5`}
        >
          <span>{lvl}</span>
          <span className="text-[10px]">{SUIT_SYMBOLS[denom]}</span>
        </button>
      );
    }
  });

  const renderAuctionCell = (seat, label) => {
    const isSeatTurn = turn === seat;
    const isYou = seat === 'S';
    return (
      <div className="relative">
        {isYou && myTurn && (
          <div
            id="bidding-you-badge"
            className="hidden sm:flex md:hidden lg:flex absolute -top-5 left-1/2 -translate-x-1/2 flex-col items-center leading-none"
          >
            <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black shadow">You</span>
            <span className="text-amber-400 text-[10px] -mt-0.5">▼</span>
          </div>
        )}
        <div className={`text-[10px] font-bold ${isSeatTurn ? 'text-amber-300' : 'text-stone-300'}`}>{label}</div>
        <div id={`last-bid-${seat}`} className={`text-xs font-black mt-0.5 ${isSeatTurn ? 'text-amber-300' : 'text-white'}`}>
          {renderFormattedBid(lastBidsBySeat?.[seat], isSeatTurn)}
        </div>
      </div>
    );
  };

  return (
    <div id="stage-bidding" className="mx-auto flex flex-col">
      {/* Top Auction Bar (West | North | East | South + "You" Gold Arrow) */}
      <div className="wood-panel rounded-xl px-2 py-1 relative">
        <div className="grid grid-cols-4 text-center items-center">
          {renderAuctionCell('W', 'West')}
          {renderAuctionCell('N', 'North')}
          {renderAuctionCell('E', 'East')}
          {renderAuctionCell('S', 'South')}
        </div>
      </div>

      {/* Center 5x7 Color-Coded Bidding Matrix */}
      <div className="wood-panel rounded-xl p-1 sm:p-1.5">
        <div id="bidding-grid" className="grid grid-cols-7 gap-1">
          {cells}
        </div>
      </div>

      {/* Bottom Glossy Green Action Buttons (REDOUBLE | DOUBLE | PASS) */}
      <div className="wood-panel rounded-xl p-1 sm:p-1.5 grid grid-cols-3 gap-1.5">
        <button
          id="btn-bid-redouble"
          disabled={!myTurn || !canRedouble}
          onClick={() => onBid({ type: 'REDOUBLE' })}
          className="glossy-green-btn rounded-lg font-black tracking-tight uppercase"
        >
          REDOUBLE
        </button>
        <button
          id="btn-bid-double"
          disabled={!myTurn || !canDouble}
          onClick={() => onBid({ type: 'DOUBLE' })}
          className="glossy-green-btn rounded-lg font-black tracking-tight uppercase"
        >
          DOUBLE
        </button>
        <button
          id="btn-bid-pass"
          disabled={!myTurn}
          onClick={() => onBid({ type: 'PASS' })}
          className="glossy-green-btn rounded-lg font-black tracking-tight uppercase"
        >
          PASS
        </button>
      </div>
    </div>
  );
}
