import React from 'react';
import { CardBack, SideCardDesign, StandardCardDesign } from './CardDesign';
import { getCardAriaLabel } from './SuitIcon';

export default function PlayingCard({
  card,
  faceUp = true,
  playable = false,
  expanded = false,
  shrunk = false,
  isSouth = false,
  isHearts = false,
  small = false,
  sideFace = null, // 'W' | 'E' | null — sideways edge-stacked Dummy card
  canClick = false,
  allowSelect = false,
  selected = false,
  onClick,
  style
}) {
  const sizeCls = sideFace
    ? expanded
      ? 'w-[60px] sm:w-[76px] lg:w-[84px]'
      : shrunk
        ? 'w-[48px] sm:w-[60px] lg:w-[68px]'
        : 'w-[54px] sm:w-[68px] lg:w-[76px]'
    : small
      ? shrunk
        ? 'w-9 h-[3.5rem] sm:w-11 sm:h-[4.2rem]'
        : expanded
          ? 'w-[54px] h-[4.6rem] sm:w-[62px] sm:h-[5.4rem]'
          : 'w-12 h-[4.3rem] sm:w-14 sm:h-[5.1rem]'
      : isSouth
        ? expanded
          ? 'w-[60px] h-[94px] sm:w-[72px] sm:h-[112px] lg:w-[80px] lg:h-[122px]'
          : shrunk
            ? 'w-[42px] h-[76px] sm:w-[50px] sm:h-[92px] lg:w-[56px] lg:h-[100px]'
            : 'w-[54px] h-[88px] sm:w-[66px] sm:h-[106px] lg:w-[74px] lg:h-[116px]'
        : 'w-11 h-[4.1rem] sm:w-14 sm:h-[5rem]';

  if (!faceUp) {
    return <CardBack sizeCls={sizeCls} style={style} />;
  }

  const isInteractive = playable || allowSelect;
  const interactiveCls = playable
    ? 'playable'
    : selected
      ? allowSelect
        ? 'pass-selected cursor-pointer'
        : 'pass-selected'
      : allowSelect
        ? 'cursor-pointer'
        : canClick
          ? 'unplayable'
          : '';

  const handleClick = (e) => {
    if (!isInteractive || !onClick) return;
    e.stopPropagation();
    onClick(card);
  };

  const ariaLabel = getCardAriaLabel(card, {
    isHearts,
    playable: !allowSelect && playable,
    selected,
    allowSelect
  });

  if (sideFace) {
    return (
      <SideCardDesign
        card={card}
        sideFace={sideFace}
        shrunk={shrunk}
        sizeCls={sizeCls}
        interactiveCls={interactiveCls}
        style={style}
        ariaLabel={ariaLabel}
        ariaPressed={allowSelect ? selected : undefined}
        onClick={isInteractive && onClick ? handleClick : undefined}
      />
    );
  }

  return (
    <StandardCardDesign
      card={card}
      isSouth={isSouth}
      isHearts={isHearts}
      shrunk={shrunk}
      expanded={expanded}
      sizeCls={sizeCls}
      interactiveCls={interactiveCls}
      style={style}
      ariaLabel={ariaLabel}
      ariaPressed={allowSelect ? selected : undefined}
      onClick={isInteractive && onClick ? handleClick : undefined}
    />
  );
}
