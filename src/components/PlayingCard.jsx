import React from 'react';
import { SUIT_COLORS, SUIT_SYMBOLS } from '../engine/bridgeEngine';

export default function PlayingCard({
  card,
  faceUp = true,
  playable = false,
  small = false,
  sideStack = false,
  canClick = false,
  onClick,
  style
}) {
  const sizeCls = sideStack
    ? faceUp
      ? 'w-10 h-11 sm:w-14 sm:h-14 text-[10px] rounded-md'
      : 'w-10 h-6 sm:w-14 sm:h-9 rounded-md'
    : small
      ? 'w-9 h-[3.25rem] sm:w-12 sm:h-16 text-[11px] rounded-md'
      : 'w-12 h-[4.4rem] sm:w-16 sm:h-24 text-xs sm:text-base rounded-lg sm:rounded-xl';

  if (!faceUp) {
    return <div className={`card-back ${sizeCls} flex-shrink-0`} style={style} />;
  }

  const colorCls = SUIT_COLORS[card.suit];
  const interactiveCls = playable
    ? 'playable ring-1 sm:ring-2 ring-amber-400/75'
    : canClick
      ? 'unplayable'
      : '';

  return (
    <div
      style={style}
      onClick={playable && onClick ? () => onClick(card) : undefined}
      className={`playing-card ${sizeCls} flex-shrink-0 flex flex-col justify-between p-1 sm:p-1.5 ${interactiveCls}`}
    >
      {sideStack ? (
        <>
          <div className={`font-extrabold leading-none ${colorCls}`}>
            {card.rank}
            <span className="text-[10px] ml-0.5">{SUIT_SYMBOLS[card.suit]}</span>
          </div>
          <div className={`text-center text-xs leading-none ${colorCls}`}>
            {SUIT_SYMBOLS[card.suit]}
          </div>
        </>
      ) : (
        <>
          <div className={`font-extrabold leading-none ${colorCls}`}>
            {card.rank}
            <span className="text-[10px] sm:text-[11px] ml-0.5">{SUIT_SYMBOLS[card.suit]}</span>
          </div>
          <div className={`text-center text-sm sm:text-xl leading-none ${colorCls}`}>
            {SUIT_SYMBOLS[card.suit]}
          </div>
          <div className={`font-extrabold leading-none self-end rotate-180 ${colorCls}`}>
            {card.rank}
          </div>
        </>
      )}
    </div>
  );
}
