import React, { useRef } from 'react';
import { SUIT_COLORS, SUIT_SYMBOLS } from '../engine/bridgeEngine';

export default function PlayingCard({
  card,
  faceUp = true,
  playable = false,
  isSouth = false,
  small = false,
  sideFace = null, // 'W' | 'E' | null — sideways edge-stacked Dummy card
  selected = false,
  canClick = false,
  onClick,
  style
}) {
  const lastPointerTypeRef = useRef(null);

  const sizeCls = sideFace
    ? 'w-[46px] sm:w-[56px]'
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

  const handlePointerDown = (e) => {
    if (!playable) return;
    lastPointerTypeRef.current = e.pointerType || null;
  };

  const handleClick = (e) => {
    if (!playable || !onClick) return;
    e.stopPropagation();
    const ptr =
      lastPointerTypeRef.current ||
      e.nativeEvent?.pointerType ||
      (window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'mouse');
    lastPointerTypeRef.current = null;
    const isTouch = ptr === 'touch' || ptr === 'pen';
    onClick(card, isTouch);
  };

  if (sideFace) {
    const isWest = sideFace === 'W';
    const sideDirCls = isWest
      ? 'classic-card-side-left rounded-l-none rounded-r-[3px] border-l-0'
      : 'classic-card-side-right rounded-r-none rounded-l-[3px] border-r-0';
    const rotCls = isWest ? 'rotate-90' : '-rotate-90';

    return (
      <div
        style={style}
        onPointerDown={playable ? handlePointerDown : undefined}
        onClick={playable && onClick ? handleClick : undefined}
        className={`classic-card-side ${sideDirCls} ${sizeCls} flex-shrink-0 relative overflow-hidden select-none ${interactiveCls} ${
          selected ? 'selected-lift' : ''
        }`}
      >
        {/* Top visible strip: large balanced Suit + Rank rotated sideways */}
        <div
          className={`flex items-center ${
            isWest ? 'flex-row pl-1 pr-1' : 'flex-row-reverse pr-1 pl-1'
          } justify-between h-[26px] sm:h-[30px] leading-none ${colorCls}`}
        >
          <span className={`inline-block ${rotCls} text-[19px] sm:text-[22px] leading-none`}>
            {SUIT_SYMBOLS[card.suit]}
          </span>
          <span className={`inline-block ${rotCls} text-[17px] sm:text-[19px] font-bold leading-none`}>
            {card.rank}
          </span>
        </div>

        {/* Bottom-card center Suit pip peeking cleanly */}
        <div
          className={`absolute -bottom-1.5 ${
            isWest ? '-left-1' : '-right-1'
          } ${rotCls} text-[28px] sm:text-[34px] opacity-90 pointer-events-none leading-none ${colorCls}`}
        >
          {SUIT_SYMBOLS[card.suit]}
        </div>
      </div>
    );
  }

  return (
    <div
      style={style}
      onPointerDown={playable ? handlePointerDown : undefined}
      onClick={playable && onClick ? handleClick : undefined}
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
