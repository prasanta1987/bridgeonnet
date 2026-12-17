import React from 'react';
import { SUIT_COLORS, SUIT_SYMBOLS } from '../engine/bridgeEngine';

/**
 * Face-down ornamental playing card back.
 */
export function CardBack({ sizeCls, style }) {
  return <div className={`classic-card-back ${sizeCls} flex-shrink-0`} style={style} />;
}

/**
 * Sideways edge-stacked revealed Dummy card design (West / East).
 */
export function SideCardDesign({
  card,
  sideFace,
  sizeCls,
  interactiveCls,
  style,
  onClick
}) {
  const colorCls = SUIT_COLORS[card.suit] || 'text-slate-950';
  const isTen = card.rank === '10';
  const isWest = sideFace === 'W';
  const sideDirCls = isWest
    ? 'classic-card-side-left rounded-l-none rounded-r-[4px] border-l-0'
    : 'classic-card-side-right rounded-r-none rounded-l-[4px] border-r-0';
  const rotCls = isWest ? 'rotate-90' : '-rotate-90';

  return (
    <div
      style={style}
      onClick={onClick}
      className={`classic-card-side ${sideDirCls} ${sizeCls} flex-shrink-0 relative overflow-hidden select-none ${interactiveCls}`}
    >
      {/* Exposed horizontal strip with clear inner padding from card borders */}
      <div
        className={`flex items-center ${
          isWest ? 'flex-row px-1.5' : 'flex-row-reverse px-1.5'
        } justify-between pt-1 h-[28px] sm:h-[32px] leading-none ${colorCls}`}
      >
        <span className={`inline-block ${rotCls} text-[18px] sm:text-[21px] leading-none`}>
          {SUIT_SYMBOLS[card.suit]}
        </span>
        <span
          className={`inline-block ${rotCls} text-[16px] sm:text-[18px] font-bold leading-none ${
            isTen ? 'scale-x-[0.82] tracking-tighter' : ''
          }`}
        >
          {card.rank}
        </span>
      </div>

      {/* Enlarged centered suit watermark clipped cleanly by overflow-hidden */}
      <div
        className={`absolute -bottom-1 left-1/2 -translate-x-1/2 ${rotCls} text-[34px] sm:text-[42px] opacity-90 pointer-events-none leading-none ${colorCls}`}
      >
        {SUIT_SYMBOLS[card.suit]}
      </div>
    </div>
  );
}

/**
 * Standard upright playing card design (South, North Dummy, and Trick cards).
 * Top-left corner places the suit pip tightly directly underneath the rank;
 * lower-right watermark suit pip is enlarged and clipped cleanly via overflow-hidden.
 */
export function StandardCardDesign({
  card,
  isSouth = false,
  shrunk = false,
  sizeCls,
  interactiveCls,
  style,
  onClick
}) {
  const colorCls = SUIT_COLORS[card.suit] || 'text-slate-950';
  const isTen = card.rank === '10';
  const cardPadCls = isSouth ? 'p-1 sm:p-1.5' : 'p-1 sm:p-1.5';

  const indexWidthCls = isSouth ? 'w-5 sm:w-6' : 'w-4 sm:w-5';
  const rankSizeCls = isSouth
    ? shrunk
      ? 'text-[16px] sm:text-xl'
      : 'text-[19px] sm:text-2xl'
    : 'text-sm sm:text-base';
  const pipSizeCls = isSouth
    ? shrunk
      ? 'text-[14px] sm:text-lg'
      : 'text-[16px] sm:text-xl'
    : 'text-[13px] sm:text-base';

  const watermarkSizeCls = isSouth
    ? shrunk
      ? 'text-[42px] sm:text-[48px] lg:text-[52px]'
      : 'text-[56px] sm:text-[62px] lg:text-[68px]'
    : 'text-[36px] sm:text-[42px]';
  const watermarkPosCls = 'left-1/2 top-[64%] -translate-x-1/2 -translate-y-1/2';

  return (
    <div
      style={style}
      onClick={onClick}
      className={`classic-card ${sizeCls} flex-shrink-0 relative overflow-hidden ${cardPadCls} select-none ${interactiveCls}`}
    >
      {/* Top-left rank & suit index stacked tightly together */}
      <div className={`card-corner-index relative z-10 flex flex-col items-center ${indexWidthCls} leading-none ${colorCls}`}>
        <span
          className={`card-corner-rank ${rankSizeCls} font-black leading-[0.88] ${
            isTen ? 'scale-x-[0.82] tracking-tighter' : 'tracking-tighter'
          }`}
        >
          {card.rank}
        </span>
        <span className={`card-corner-pip ${pipSizeCls} leading-[0.85] -mt-0.5`}>
          {SUIT_SYMBOLS[card.suit]}
        </span>
      </div>

      {/* Large centered suit icon clipped cleanly inside rounded card corners */}
      <div
        className={`card-center-pip absolute ${watermarkPosCls} ${watermarkSizeCls} leading-none opacity-90 pointer-events-none ${colorCls}`}
      >
        {SUIT_SYMBOLS[card.suit]}
      </div>
    </div>
  );
}
