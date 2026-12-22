import React, { useEffect, useMemo, useRef } from 'react';
import { BID_DENOMS, SUIT_COLORS, SUIT_SYMBOLS } from '../engine/bridgeEngine';
import SuitIcon from './SuitIcon';

// Row-major order matching Classic Mobile UI: Clubs, Diamonds, Hearts, Spades, NT
const ROW_DENOMS = ['C', 'D', 'H', 'S', 'NT'];
const AUCTION_COLS = ['W', 'N', 'E', 'S'];
const AUCTION_LABELS = { W: 'West', N: 'North', E: 'East', S: 'South' };
const ROW_CELL_CLASSES = {
  C: 'bid-clubs',
  D: 'bid-diamonds',
  H: 'bid-hearts',
  S: 'bid-spades',
  NT: 'bid-nt'
};

function renderFormattedBid(bidText, isActiveTurn = false) {
  if (!bidText) {
    return isActiveTurn ? <span className="text-amber-300 animate-pulse">?</span> : <span className="text-stone-500">—</span>;
  }
  if (bidText === 'Pass') {
    return <span className="text-emerald-300/90 font-bold">Pass</span>;
  }
  if (bidText === 'X') {
    return <span className="text-rose-400 font-black">X</span>;
  }
  if (bidText === 'XX') {
    return <span className="text-amber-300 font-black">XX</span>;
  }
  if (bidText.endsWith('NT')) {
    return (
      <span>
        {bidText.slice(0, -2)}
        <span className="text-purple-300">NT</span>
      </span>
    );
  }
  if (bidText.includes('♦') || bidText.includes('♥')) {
    const num = bidText.slice(0, -1);
    const sym = bidText.slice(-1);
    return (
      <span>
        {num}
        <span className="text-rose-400 text-[13px] leading-none">{sym}</span>
      </span>
    );
  }
  if (bidText.includes('♠') || bidText.includes('♣')) {
    const num = bidText.slice(0, -1);
    const sym = bidText.slice(-1);
    return (
      <span>
        {num}
        <span className="text-sky-200 text-[13px] leading-none">{sym}</span>
      </span>
    );
  }
  return bidText;
}

export default function BiddingBox({
  turn,
  dealer = 'N',
  seats = {},
  bids = [],
  isSpectator,
  lastBidIndex,
  canDouble,
  canRedouble,
  onBid
}) {
  const myTurn = turn === 'S' && !isSpectator;
  const roundsScrollRef = useRef(null);

  // Build chronological rounds across [West, North, East, South] starting from Dealer
  const auctionRows = useMemo(() => {
    const startCol = Math.max(0, AUCTION_COLS.indexOf(dealer));
    const totalSlots = startCol + bids.length + 1; // +1 for current '?' turn marker
    const rowCount = Math.max(1, Math.ceil(totalSlots / 4));
    const rows = Array.from({ length: rowCount }, () => [null, null, null, null]);

    bids.forEach((b, idx) => {
      const slot = startCol + idx;
      const r = Math.floor(slot / 4);
      const c = slot % 4;
      rows[r][c] = b.label;
    });

    const activeSlot = startCol + bids.length;
    const activeRow = Math.floor(activeSlot / 4);
    const activeCol = activeSlot % 4;

    return { rows, startCol, activeRow, activeCol };
  }, [bids, dealer]);

  useEffect(() => {
    if (roundsScrollRef.current) {
      roundsScrollRef.current.scrollTop = roundsScrollRef.current.scrollHeight;
    }
  }, [bids.length]);

  const cells = [];
  ROW_DENOMS.forEach((denom) => {
    for (let lvl = 1; lvl <= 7; lvl++) {
      const rankIdx = (lvl - 1) * 5 + BID_DENOMS.indexOf(denom);
      const disabled = !myTurn || rankIdx <= lastBidIndex;
      const isNT = denom === 'NT';
      cells.push(
        <button
          key={`${lvl}-${denom}`}
          type="button"
          disabled={disabled}
          aria-label={`${lvl} ${isNT ? 'No Trump' : denom}`}
          onClick={() => {
            if (!disabled) onBid({ type: 'BID', level: lvl, denom });
          }}
          className={`bid-cell ${ROW_CELL_CLASSES[denom]} ${isNT ? 'bid-cell-nt' : ''} flex items-center justify-center leading-none px-0.5`}
        >
          <span className="bid-cell-content">
            <span className="bid-cell-level font-black text-slate-900">{lvl}</span>
            {isNT ? (
              <span className={`bid-cell-nt-label font-black ${SUIT_COLORS[denom]}`}>
                {SUIT_SYMBOLS[denom]}
              </span>
            ) : (
              <span className={`bid-cell-suit ${SUIT_COLORS[denom]}`}>
                <SuitIcon suit={denom} />
              </span>
            )}
          </span>
        </button>
      );
    }
  });

  return (
    <div id="stage-bidding" className="mx-auto flex flex-col">
      {/* Top Multi-Round Auction History (anchored at bottom so extra rounds grow UPWARDS without pushing grid down) */}
      <div className="relative h-[52px] sm:h-[56px] flex-shrink-0">
        <div className="wood-panel rounded-xl px-2 py-1 absolute bottom-0 inset-x-0 z-30 shadow-xl">
          {myTurn && (
            <div
              id="bidding-you-badge"
              className="hidden sm:flex absolute -top-5 right-[8%] flex-col items-center leading-none"
            >
              <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black shadow">You</span>
              <span className="text-amber-400 text-[10px] -mt-0.5">▼</span>
            </div>
          )}

          {/* Column Headers: Seat Direction + Player Name */}
          <div className="grid grid-cols-4 text-center items-center border-b border-white/25 pb-0.5 gap-0.5">
            {AUCTION_COLS.map((seat) => {
              const playerName = seats?.[seat]?.name || 'Empty';
              const isTurn = turn === seat;
              return (
                <div
                  key={seat}
                  className={`min-w-0 flex flex-col items-center leading-[1.1] ${
                    isTurn ? 'text-amber-300' : 'text-stone-300'
                  }`}
                >
                  <span className="text-[9px] font-bold uppercase tracking-wide opacity-80">
                    {AUCTION_LABELS[seat]}
                  </span>
                  <span
                    className={`w-full truncate px-0.5 text-[10px] font-extrabold ${
                      isTurn ? 'text-amber-200' : 'text-white/95'
                    }`}
                    title={playerName}
                  >
                    {playerName}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Scrollable Bid Rounds (grows upward cleanly up to 4-5 rounds before scrolling) */}
          <div
            ref={roundsScrollRef}
            id="bidding-history-rows"
            className="max-h-[80px] sm:max-h-[96px] overflow-y-auto pt-0.5"
          >
            {auctionRows.rows.map((row, rIdx) => (
              <React.Fragment key={rIdx}>
                {rIdx > 0 && <div className="w-[82%] mx-auto h-px bg-white/10" />}
                <div className="grid grid-cols-4 text-center items-center text-[11px] sm:text-xs font-black py-0.5">
                  {row.map((val, cIdx) => {
                    const isBeforeDealer = rIdx === 0 && cIdx < auctionRows.startCol;
                    const isActiveCell = rIdx === auctionRows.activeRow && cIdx === auctionRows.activeCol;
                    return (
                      <div key={cIdx} className="leading-tight py-0.5">
                        {isBeforeDealer ? (
                          <span className="text-stone-600">·</span>
                        ) : (
                          renderFormattedBid(val, isActiveCell)
                        )}
                      </div>
                    );
                  })}
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

      {/* Center 5x7 Color-Coded Bidding Matrix */}
      <div className="wood-panel rounded-xl p-1.5 sm:p-2">
        <div id="bidding-grid" className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {cells}
        </div>
      </div>

      {/* Bottom Glossy Green Action Buttons (REDOUBLE | DOUBLE | PASS) */}
      <div className="wood-panel rounded-xl p-1 sm:p-1.5 grid grid-cols-3 gap-1.5">
        <button
          id="btn-bid-redouble"
          type="button"
          disabled={!myTurn || !canRedouble}
          onClick={() => onBid({ type: 'REDOUBLE' })}
          className="glossy-green-btn rounded-lg font-black tracking-tight uppercase px-1"
        >
          <span className="bid-action-label">REDOUBLE</span>
        </button>
        <button
          id="btn-bid-double"
          type="button"
          disabled={!myTurn || !canDouble}
          onClick={() => onBid({ type: 'DOUBLE' })}
          className="glossy-green-btn rounded-lg font-black tracking-tight uppercase px-1"
        >
          <span className="bid-action-label">DOUBLE</span>
        </button>
        <button
          id="btn-bid-pass"
          type="button"
          disabled={!myTurn}
          onClick={() => onBid({ type: 'PASS' })}
          className="glossy-green-btn rounded-lg font-black tracking-tight uppercase px-1"
        >
          <span className="bid-action-label">PASS</span>
        </button>
      </div>
    </div>
  );
}
