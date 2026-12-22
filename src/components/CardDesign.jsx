import React from 'react';
import { SUIT_COLORS } from '../engine/bridgeEngine';
import SuitIcon, { getCardAriaLabel } from './SuitIcon';

/**
 * Face-down ornamental playing card back (styled dynamically via data-game="BRIDGE"|"HEARTS").
 */
export function CardBack({ sizeCls, style }) {
  return <div className={`classic-card-back ${sizeCls} flex-shrink-0`} style={style} aria-hidden="true" />;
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
  onClick,
  ariaLabel,
  ariaPressed
}) {
  const colorCls = SUIT_COLORS[card.suit] || 'text-slate-950';
  const isTen = card.rank === '10';
  const isWest = sideFace === 'W';
  const sideDirCls = isWest
    ? 'classic-card-side-left rounded-l-none rounded-r-[4px] border-l-0'
    : 'classic-card-side-right rounded-r-none rounded-l-[4px] border-r-0';
  const rotCls = isWest ? 'rotate-90' : '-rotate-90';

  const stripSuitCls = shrunk
    ? 'text-[10px] sm:text-[12px] lg:text-[13px]'
    : 'text-[12px] sm:text-[14px] lg:text-[15px]';
  const stripRankCls = shrunk
    ? isTen
      ? 'text-[10px] sm:text-[12px] lg:text-[13px] tracking-tighter'
      : 'text-[11px] sm:text-[13px] lg:text-[14px]'
    : isTen
      ? 'text-[12px] sm:text-[14px] lg:text-[15px] tracking-tighter'
      : 'text-[13px] sm:text-[15px] lg:text-[16px]';
  const bigSuitCls = shrunk
    ? 'text-[20px] sm:text-[26px] lg:text-[28px]'
    : 'text-[25px] sm:text-[32px] lg:text-[34px]';

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      aria-label={ariaLabel || getCardAriaLabel(card)}
      aria-pressed={onClick && ariaPressed !== undefined ? ariaPressed : undefined}
      style={style}
      onClick={onClick}
      className={`classic-card-side ${sideDirCls} ${sizeCls} block flex-shrink-0 relative overflow-hidden select-none appearance-none text-left p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${interactiveCls}`}
    >
      {/* Top exposed corner index: pinned at top so button UA alignment can never shift it */}
      <div
        className={`absolute top-0 inset-x-0 z-10 flex items-center justify-end gap-0.5 sm:gap-1 whitespace-nowrap ${
          isWest ? 'flex-row pr-1 sm:pr-1.5 pl-0.5' : 'flex-row-reverse pl-1 sm:pl-1.5 pr-0.5'
        } pt-[2px] h-[20px] sm:h-[22px] leading-none ${colorCls}`}
      >
        <span className={`inline-flex items-center justify-center flex-shrink-0 ${rotCls} ${stripSuitCls} leading-none`}>
          <SuitIcon suit={card.suit} />
        </span>
        <span className={`inline-block flex-shrink-0 ${rotCls} ${stripRankCls} font-black leading-none`}>
          {card.rank}
        </span>
      </div>

      {/* Lower-center suit pip positioned clear of the top strip and hidden behind cards stacked above */}
      <div
        className={`absolute left-1/2 top-[68%] -translate-x-1/2 -translate-y-1/2 flex items-center justify-center ${rotCls} ${bigSuitCls} opacity-90 pointer-events-none leading-none ${colorCls}`}
      >
        <SuitIcon suit={card.suit} />
      </div>
    </Tag>
  );
}

/**
 * Standard upright playing card design (South, North Dummy, and Trick cards).
 * Uses inline SVG suit pips so baseline & proportions match identically across all OS fonts.
 */
export function StandardCardDesign({
  card,
  isSouth = false,
  isHearts = false,
  shrunk = false,
  expanded = false,
  sizeCls,
  interactiveCls,
  style,
  onClick,
  ariaLabel,
  ariaPressed
}) {
  const colorCls = SUIT_COLORS[card.suit] || 'text-slate-950';
  const isTen = card.rank === '10';
  const isDangerQueen = isHearts && card.suit === 'S' && card.rank === 'Q';
  const indexPosCls = shrunk
    ? 'top-[2px] left-[2px] sm:top-1 sm:left-1'
    : 'top-[3px] left-[3px] sm:top-1 sm:left-1.5';

  const indexWidthCls = isSouth
    ? shrunk
      ? 'w-4 sm:w-5 lg:w-[22px]'
      : expanded
        ? 'w-5 sm:w-6 lg:w-7'
        : 'w-[18px] sm:w-[22px] lg:w-6'
    : shrunk
      ? 'w-3.5 sm:w-4'
      : 'w-4 sm:w-5';
  const rankSizeCls = isSouth
    ? shrunk
      ? 'text-[14px] sm:text-[18px] lg:text-[20px]'
      : expanded
        ? 'text-[19px] sm:text-[23px] lg:text-[26px]'
        : 'text-[18px] sm:text-[21px] lg:text-[24px]'
    : shrunk
      ? 'text-[11px] sm:text-[13px]'
      : expanded
        ? 'text-[15px] sm:text-[17px]'
        : 'text-sm sm:text-base';
  const pipSizeCls = isSouth
    ? shrunk
      ? 'text-[11px] sm:text-[14px] lg:text-[16px]'
      : expanded
        ? 'text-[14px] sm:text-[17px] lg:text-[19px]'
        : 'text-[13px] sm:text-[16px] lg:text-[17px]'
    : shrunk
      ? 'text-[9px] sm:text-[11px]'
      : expanded
        ? 'text-[12px] sm:text-[14px]'
        : 'text-[11px] sm:text-[13px]';

  const watermarkSizeCls = isSouth
    ? shrunk
      ? 'text-[30px] sm:text-[38px] lg:text-[44px]'
      : expanded
        ? 'text-[46px] sm:text-[54px] lg:text-[60px]'
        : 'text-[42px] sm:text-[50px] lg:text-[56px]'
    : shrunk
      ? 'text-[22px] sm:text-[28px]'
      : expanded
        ? 'text-[34px] sm:text-[42px]'
        : 'text-[30px] sm:text-[36px]';
  const watermarkPosCls = 'left-1/2 top-[64%] -translate-x-1/2 -translate-y-1/2';

  const dangerCls = isDangerQueen ? 'classic-card-danger-queen' : '';
  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      aria-label={ariaLabel || getCardAriaLabel(card, { isHearts })}
      aria-pressed={onClick && ariaPressed !== undefined ? ariaPressed : undefined}
      style={style}
      onClick={onClick}
      className={`classic-card ${dangerCls} ${sizeCls} block flex-shrink-0 relative overflow-hidden p-0 select-none appearance-none text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${interactiveCls}`}
    >
      {/* Top-left rank & SVG suit index pinned absolutely so button UA styles never center it */}
      <div className={`card-corner-index absolute ${indexPosCls} z-10 flex flex-col items-center ${indexWidthCls} leading-none ${colorCls}`}>
        <span
          className={`card-corner-rank ${rankSizeCls} font-black leading-[0.95] whitespace-nowrap ${
            isTen ? 'scale-x-[0.8] tracking-tighter origin-center' : 'tracking-tighter'
          }`}
        >
          {card.rank}
        </span>
        <span className={`card-corner-pip ${pipSizeCls} flex items-center justify-center leading-none mt-[1px]`}>
          <SuitIcon suit={card.suit} />
        </span>
      </div>

      {/* Large centered SVG suit pip clipped cleanly inside rounded card corners */}
      <div
        className={`card-center-pip absolute ${watermarkPosCls} ${watermarkSizeCls} flex items-center justify-center leading-none opacity-90 pointer-events-none ${colorCls}`}
      >
        <SuitIcon suit={card.suit} />
      </div>

      {/* Subtle penalty cue on Queen of Spades in Hearts/Bray mode */}
      {isDangerQueen && (
        <span
          aria-hidden="true"
          className="absolute bottom-[2px] right-[2px] px-1 rounded bg-rose-700/90 text-white text-[8px] font-black leading-[1.2] shadow pointer-events-none"
        >
          13
        </span>
      )}
    </Tag>
  );
}
