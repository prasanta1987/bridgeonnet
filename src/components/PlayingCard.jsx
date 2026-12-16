import React from 'react';
import { SUIT_COLORS, SUIT_SYMBOLS } from '../engine/bridgeEngine';

export default function PlayingCard({
  card,
  faceUp = true,
  playable = false,
  isSouth = false,
  small = false,
  sideFace = null, // 'W' | 'E' | null — horizontal edge-stacked Dummy card
  selected = false,
  canClick = false,
  onClick,
  style
}) {
  const sizeCls = sideFace
    ? 'w-14 sm:w-20 rounded-md'
    : small
      ? 'w-12 h-[4.3rem] sm:w-14 sm:h-[5.1rem]'
      : isSouth
        ? 'w-[54px] h-[88px] sm:w-[66px] sm:h-[106px] lg:w-[74px] lg:h-[116px]'
        : 'w-11 h-[4.1rem] sm:w-13 sm:h-[5rem]';

  if (!faceUp) {
    return <div className={`classic-card-back ${sizeCls} flex-shrink-0`} style={style} />;
  }

  const colorCls = SUIT_COLORS[card.suit] || 'text-slate-950';
  const interactiveCls = playable ? 'playable' : canClick ? 'unplayable' : '';

  if (sideFace) {
    const sideDirCls = sideFace === 'W' ? 'classic-card-side-left' : 'classic-card-side-right';
    return (
      <div
        style={style}
        onClick={playable && onClick ? () => onClick(card) : undefined}
        className={`classic-card ${sideDirCls} ${sizeCls} flex-shrink-0 flex items-start justify-between px-1.5 sm:px-2 pt-0.5 sm:pt-1 select-none ${interactiveCls} ${
          selected ? 'selected-lift' : ''
        }`}
      >
        <span className={`text-[14px] sm:text-base font-black tracking-tighter leading-none ${colorCls}`}>
          {card.rank}
        </span>
        <span className={`text-[14px] sm:text-base leading-none ${colorCls}`}>{SUIT_SYMBOLS[card.suit]}</span>
      </div>
    );
  }

  return (
    <div
      style={style}
      onClick={playable && onClick ? () => onClick(card) : undefined}
      className={`classic-card ${sizeCls} flex-shrink-0 relative p-1 sm:p-1.5 select-none ${interactiveCls} ${
        selected ? 'selected-lift' : ''
      }`}
    >
      <div className={`flex flex-col items-center w-5 sm:w-6 leading-none ${colorCls}`}>
        <span className={`${isSouth ? 'text-lg sm:text-2xl' : 'text-sm sm:text-base'} font-black tracking-tighter`}>
          {card.rank}
        </span>
        <span className={`${isSouth ? 'text-base sm:text-xl' : 'text-sm sm:text-base'} mt-0.5`}>
          {SUIT_SYMBOLS[card.suit]}
        </span>
      </div>
      <div
        className={`absolute bottom-1 right-1 ${isSouth ? 'text-xl sm:text-3xl' : 'text-lg sm:text-2xl'} opacity-90 pointer-events-none ${colorCls}`}
      >
        {SUIT_SYMBOLS[card.suit]}
      </div>
    </div>
  );
}
