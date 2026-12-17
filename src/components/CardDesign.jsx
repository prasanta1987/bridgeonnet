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
  shrunk = false,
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

  const stripSuitCls = shrunk ? 'text-[12px] sm:text-[14px]' : 'text-[14px] sm:text-[16px]';
  const stripRankCls = shrunk
    ? isTen
      ? 'text-[11px] sm:text-[13px] tracking-tighter'
      : 'text-[12px] sm:text-[14px]'
    : isTen
      ? 'text-[13px] sm:text-[15px] tracking-tighter'
      : 'text-[14px] sm:text-[16px]';
  const bigSuitCls = shrunk ? 'text-[22px] sm:text-[26px]' : 'text-[26px] sm:text-[32px] lg:text-[34px]';

  return (
    <div
      style={style}
      onClick={onClick}
      className={`classic-card-side ${sideDirCls} ${sizeCls} flex-shrink-0 relative overflow-hidden select-none ${interactiveCls}`}
    >
      {/* Top exposed corner index: suit pip locked tightly right next to rank on any device width */}
      <div
        className={`relative z-10 flex items-center justify-end gap-1 sm:gap-1.5 ${
          isWest ? 'flex-row pr-1.5 sm:pr-2 pl-1' : 'flex-row-reverse pl-1.5 sm:pl-2 pr-1'
        } pt-[2px] h-[20px] sm:h-[22px] leading-none ${colorCls}`}
      >
        <span className={`inline-block ${rotCls} ${stripSuitCls} leading-none`}>
          {SUIT_SYMBOLS[card.suit]}
        </span>
        <span className={`inline-block ${rotCls} ${stripRankCls} font-black leading-none`}>
          {card.rank}
        </span>
      </div>

      {/* Lower-center suit pip positioned clear of the top strip and hidden behind cards stacked above */}
      <div
        className={`absolute left-1/2 top-[68%] -translate-x-1/2 -translate-y-1/2 ${rotCls} ${bigSuitCls} opacity-90 pointer-events-none leading-none ${colorCls}`}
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
  const watermarkPosCls = 'left-1/2 top-[65%] -translate-x-1/2 -translate-y-1/2';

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
        <span className={`card-corner-pip ${pipSizeCls} leading-[0.85] -mt-0.6 md:-mt1 md:-mt-3`}>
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
