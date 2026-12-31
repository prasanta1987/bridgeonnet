import React, { useEffect, useRef, useState } from 'react';
import { determineTrickWinner, SEATS, SUIT_SYMBOLS } from '../engine/bridgeEngine';
import {
  CALLBREAK_TOTAL_ROUNDS,
  determineCallBreakTrickWinner,
  formatCallBreakScore,
  isCallBreakCardPlayable
} from '../engine/callBreakEngine';
import {
  cardId,
  determineHeartsTrickWinner,
  isHeartsCardPlayable,
  isQueenOfSpades
} from '../engine/heartsEngine';
import { playCardTurnSound } from '../utils/turnSound';
import BiddingBox from './BiddingBox';
import CallBreakBidPanel from './CallBreakBidPanel';
import CallBreakSummaryModal from './CallBreakSummaryModal';
import HeartsPassPanel from './HeartsPassPanel';
import HeartsSummaryModal from './HeartsSummaryModal';
import PlayingCard from './PlayingCard';
import SuitIcon from './SuitIcon';
import DuplicateScorecardModal from './SummaryModal';
import VoiceRouteBadge from './VoiceRouteBadge';
import WaitingSeatsModal from './WaitingSeatsModal';

export default function GameTable({
  viewState,
  speakingByUid,
  peerStatusByUid,
  peerRouteByUid = {},
  isMuted,
  onSwapSeats,
  onFillBots,
  onSubBot,
  onVacateSeat,
  onStartGame,
  onNextHand,
  onSummarySwap,
  onBid,
  onPlayCard,
  onSubmitPass
}) {
  const [viewport, setViewport] = useState(() => ({
    w: window.innerWidth,
    h: window.innerHeight
  }));
  const [passSelection, setPassSelection] = useState([]);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const {
    gameType = 'BRIDGE',
    phase,
    isHost = true,
    isSpectator,
    dealer,
    vulnerability,
    turn,
    dummyRevealed,
    seats,
    contract,
    hands,
    currentTrick,
    lastTrick,
    tricksWon,
    tricksTaken = {},
    handPoints = {},
    heartsBroken = false,
    passDir = 'LEFT',
    passSubmitted = false,
    submittedPassCards = [],
    passSubmittedSeats = {},
    calls = {},
    roundNumber = 1,
    lastBidIndex,
    bids,
    canDouble,
    canRedouble,
    turnBannerText,
    lastHandSummary,
    scores
  } = viewState;

  const isHearts = gameType === 'HEARTS';
  const isCallBreak = gameType === 'CALLBREAK';
  const isBridge = !isHearts && !isCallBreak;

  useEffect(() => {
    if (!isHearts || phase !== 'PASSING') {
      setPassSelection([]);
    }
  }, [isHearts, phase]);

  const activePassCards =
    passSubmitted && submittedPassCards.length === 3 ? submittedPassCards : passSelection;

  const togglePassCard = (card) => {
    const id = cardId(card);
    setPassSelection((prev) => {
      if (prev.some((c) => cardId(c) === id)) {
        return prev.filter((c) => cardId(c) !== id);
      }
      if (prev.length >= 3) return prev;
      return [...prev, card];
    });
  };

  const vw = viewport.w;
  const vh = viewport.h;
  const isMobile = vw < 640;
  const isStretchedSide = phase === 'SUMMARY';
  const baseSideCardH = isStretchedSide ? (vh < 620 ? 52 : 62) : vh < 620 ? 48 : vh < 760 ? 54 : 58;
  const baseDesiredStep = vh < 620 ? 22 : vh < 760 ? 24 : 26;
  // Pre-calculate full 13-card East/West stack height so South's hand sits directly below it and never shifts as cards are played
  const maxMobileMiddleH = Math.max(245, vh - 338);
  const full13SideStackH = 12 * baseDesiredStep + baseSideCardH;
  const mobileMiddleH =
    isMobile && phase !== 'WAITING'
      ? Math.min(maxMobileMiddleH, Math.max(phase === 'BIDDING' ? (vh > 685 ? 336 : 288) : 260, full13SideStackH))
      : null;

  const isPlayPhase = phase === 'PLAYING' || phase === 'DUMMY';
  const trickInProgress = (currentTrick?.length || 0) < 4;
  const leadSuit = currentTrick?.[0]?.card?.suit || null;
  const isLocalDeclarer = !isSpectator && contract?.declarer === 'S';
  const isLocalDummy = !isSpectator && contract?.dummy === 'S';

  // Compute exact leftover center space from device size + left/right/top/bottom card positions
  const baseSideCardW = vw < 640 ? 54 : vw < 1024 ? 68 : 76;
  const expandedSideCardW = vw < 640 ? 60 : vw < 1024 ? 76 : 84;
  const sideBadgeW = vw < 640 ? 30 : 36;
  const sideReservedW = (seat) => {
    const isRevealedSideDummy = isBridge && dummyRevealed && contract?.dummy === seat;
    const cardW = isRevealedSideDummy && isLocalDeclarer && turn === seat ? expandedSideCardW : isRevealedSideDummy ? baseSideCardW + 4 : baseSideCardW;
    return cardW + sideBadgeW;
  };
  const availCenterW = Math.max(140, vw - sideReservedW('W') - sideReservedW('E') - (isMobile ? 12 : 32));
  const estMiddleH = mobileMiddleH || Math.max(240, vh - (vw < 1024 ? 320 : 350));
  const availDiamondH = Math.max(156, estMiddleH - (lastTrick?.cards?.length > 0 ? 84 : 44));
  const trickCardW = vw < 640 ? 48 : 56;
  const trickCardH = vw < 640 ? 69 : 82;
  const trickArenaW = Math.max(trickCardW * 2 + 44, Math.min(availCenterW, vw < 640 ? 270 : vw < 1024 ? 340 : 400));
  const trickArenaH = Math.max(trickCardH * 2 + 24, Math.min(availDiamondH, vw < 640 ? 232 : vw < 1024 ? 268 : 296));

  const isSpeakingSeat = (seat) => {
    const uid = seats?.[seat]?.uid;
    return Boolean(uid && speakingByUid?.[uid]);
  };

  const getSeatConnInfo = (seat, info) => {
    if (!info || !info.uid) return { status: 'empty', dotCls: 'bg-stone-500', label: 'Empty seat' };
    if (info.isBot) return { status: 'bot', dotCls: 'bg-sky-400', label: 'AI Bot' };
    const peerState = peerStatusByUid?.[info.uid];
    if (seat === 'S' && !isSpectator) {
      if (info.online === false) return { status: 'offline', dotCls: 'bg-rose-500', label: 'Offline' };
      return { status: 'online', dotCls: 'bg-emerald-400', label: 'Online' };
    }
    if (info.online === false || peerState === 'failed' || peerState === 'closed') {
      return { status: 'offline', dotCls: 'bg-rose-500', label: 'Disconnected / Left' };
    }
    if (peerState === 'disconnected' || peerState === 'connecting') {
      return { status: 'reconnecting', dotCls: 'bg-amber-400 animate-pulse', label: 'Reconnecting...' };
    }
    return { status: 'online', dotCls: 'bg-emerald-400', label: 'Online (WebRTC)' };
  };

  const isSeatMuted = (seat, info) => {
    if (!info || info.isBot || !info.uid) return false;
    if (seat === 'S' && !isSpectator) return Boolean(isMuted);
    return info.voice === 'muted';
  };

  const getSeatRoute = (seat) => {
    const info = seats?.[seat];
    if (!info || info.isBot || !info.uid) return null;
    if (seat === 'S' && !isSpectator) return null;
    return peerRouteByUid?.[info.uid] || null;
  };

  const recoverySeats =
    isHost && phase !== 'WAITING'
      ? ['N', 'E', 'W'].filter((s) => {
          const info = seats?.[s];
          if (!info || !info.uid) return true;
          return !info.isBot && info.online === false;
        })
      : [];

  const totalHeartsTricks = SEATS.reduce((sum, s) => sum + (tricksTaken?.[s] || 0), 0);
  const totalBridgeTricks = (tricksWon?.NS || 0) + (tricksWon?.EW || 0);
  const totalTricksPlayed = isBridge ? totalBridgeTricks : totalHeartsTricks;
  const isMyCardTurn =
    isPlayPhase &&
    trickInProgress &&
    !isSpectator &&
    Boolean(turn) &&
    (hands?.[turn]?.length || 0) > 0 &&
    (isHearts || isCallBreak
      ? turn === 'S'
      : (turn === 'S' && !isLocalDummy) || (turn === contract?.dummy && isLocalDeclarer));

  const turnSoundKey = isMyCardTurn
    ? `${phase}:${turn}:${totalTricksPlayed}:${currentTrick?.length || 0}`
    : null;
  const prevTurnSoundKeyRef = useRef(null);

  useEffect(() => {
    if (turnSoundKey && turnSoundKey !== prevTurnSoundKeyRef.current) {
      playCardTurnSound();
    }
    prevTurnSoundKeyRef.current = turnSoundKey;
  }, [turnSoundKey]);

  const handleCardPress = (seat, card) => {
    if (isHearts && phase === 'PASSING' && seat === 'S') {
      togglePassCard(card);
      return;
    }
    onPlayCard(seat, card);
  };

  const renderHand = (seat) => {
    if (phase === 'WAITING') return null;
    const cards = hands?.[seat] || [];
    const isSouth = seat === 'S';
    const isSide = seat === 'W' || seat === 'E';
    const isDummySeat = isBridge && Boolean(contract && contract.dummy === seat);
    const faceUp = (isSouth && !isSpectator) || (isDummySeat && dummyRevealed) || phase === 'SUMMARY';
    const isPassingView = isHearts && phase === 'PASSING' && isSouth && !isSpectator;
    const isPassSelecting = isPassingView && !passSubmitted;
    const localControlsSeat =
      isHearts || isCallBreak
        ? !isSpectator && isSouth
        : !isSpectator && ((isSouth && !isLocalDummy) || (isDummySeat && isLocalDeclarer));
    const canPlay = isPassSelecting || (isPlayPhase && trickInProgress && turn === seat && localControlsSeat);
    const hasLead = leadSuit ? cards.some((c) => c.suit === leadSuit) : false;

    const playableFlags = cards.map((c) => {
      if (!canPlay) return false;
      if (isPassSelecting) return activePassCards.some((p) => cardId(p) === cardId(c));
      if (isHearts) {
        return isHeartsCardPlayable(c, cards, currentTrick, totalHeartsTricks, heartsBroken);
      }
      if (isCallBreak) {
        return isCallBreakCardPlayable(c, cards, currentTrick);
      }
      return !leadSuit || !hasLead || c.suit === leadSuit;
    });
    const playableCount = playableFlags.filter(Boolean).length;
    const hasSplit = !isPassSelecting && canPlay && playableCount > 0 && playableCount < cards.length;

    if (isSide) {
      const isStretched = isStretchedSide;
      const maxSideH = mobileMiddleH
        ? Math.max(175, mobileMiddleH - 4)
        : isStretched
          ? Math.max(220, vh - (vh < 620 ? 250 : 300))
          : Math.max(175, vh - (vh < 620 ? 330 : 395));
      const isWest = seat === 'W';
      const edgeRadius = isWest ? 'rounded-l-none rounded-r-[4px] border-l-0' : 'rounded-r-none rounded-l-[4px] border-r-0';
      if (!faceUp) {
        const backH = vh < 680 ? 28 : 34;
        const backOverlap =
          cards.length > 1
            ? Math.min(-12, Math.floor((maxSideH - backH) / (cards.length - 1)) - backH)
            : 0;
        return cards.map((_, idx) => (
          <div
            key={`back-${seat}-${idx}`}
            className={`classic-card-back-side ${edgeRadius} w-[54px] sm:w-[68px] lg:w-[76px] flex-shrink-0`}
            style={{
              height: `${backH}px`,
              marginTop: idx > 0 ? `${backOverlap}px` : undefined,
              zIndex: idx + 1
            }}
          />
        ));
      }

      // Sideways Dummy: top ~24px strip stays unclipped while stacked cards spread smoothly
      const sideCardH = baseSideCardH;
      const playCardH = sideCardH + 8;
      const shrunkCardH = Math.max(40, sideCardH - 12);
      const desiredStep = baseDesiredStep;
      const targetSpan = isStretched
        ? maxSideH
        : Math.min(maxSideH, Math.max(0, cards.length - 1) * desiredStep + sideCardH);
      const defaultOverlap =
        cards.length > 1
          ? Math.min(isStretched ? -10 : -(sideCardH - desiredStep), Math.floor((targetSpan - sideCardH) / (cards.length - 1)) - sideCardH)
          : 0;

      let sidePlayStep = 0;
      let sideUnplayStep = 0;
      if (hasSplit && cards.length > 1) {
        const lastH = playableFlags[cards.length - 1] ? playCardH : shrunkCardH;
        const avail = Math.max(120, maxSideH - lastH);
        const playSteps = playableFlags.slice(0, -1).filter(Boolean).length;
        const unplaySteps = cards.length - 1 - playSteps;
        const minUnplayStep = 17;
        const maxPlayBudget = Math.max(playSteps * 24, avail - unplaySteps * minUnplayStep);
        sidePlayStep = playSteps > 0 ? Math.min(playCardH - 6, Math.floor(maxPlayBudget / playSteps)) : 0;
        sideUnplayStep =
          unplaySteps > 0
            ? Math.min(shrunkCardH - 8, Math.max(minUnplayStep, Math.floor((avail - playSteps * sidePlayStep) / unplaySteps)))
            : 0;
      }

      return cards.map((card, idx) => {
        const ok = playableFlags[idx];
        const key = `${seat}-${card.suit}-${card.rank}`;
        const cardH = hasSplit ? (ok ? playCardH : shrunkCardH) : sideCardH;
        const prevH = idx > 0 ? (hasSplit ? (playableFlags[idx - 1] ? playCardH : shrunkCardH) : sideCardH) : 0;
        const marginTopVal =
          idx === 0
            ? undefined
            : hasSplit
              ? `${(playableFlags[idx - 1] ? sidePlayStep : sideUnplayStep) - prevH}px`
              : `${defaultOverlap}px`;
        return (
          <PlayingCard
            key={key}
            card={card}
            faceUp
            isHearts={isHearts}
            playable={ok}
            expanded={hasSplit && ok}
            shrunk={hasSplit && !ok}
            sideFace={seat}
            canClick={canPlay}
            onClick={canPlay ? (c) => handleCardPress(seat, c) : undefined}
            style={{
              height: `${cardH}px`,
              marginTop: marginTopVal,
              zIndex: idx + 1
            }}
          />
        );
      });
    }

    // Dynamic exact overlap so 13 cards always fit inside viewport width on mobile, tablet, and PC;
    // when some cards are playable and others aren't, widen playable cards and shrink non-playable cards!
    const baseW = isSouth ? (vw < 640 ? 54 : vw < 1024 ? 66 : 74) : vw < 640 ? 48 : 56;
    const playW = isSouth ? (vw < 640 ? 60 : vw < 1024 ? 72 : 80) : vw < 640 ? 54 : 62;
    const shrunkW = isSouth ? (vw < 640 ? 42 : vw < 1024 ? 50 : 56) : vw < 640 ? 36 : 44;
    const maxRowW = isSouth ? Math.min(vw - 14, 780) : Math.min(vw - 14, 580);

    const defaultOverlap =
      cards.length > 1 ? Math.min(-10, Math.floor((maxRowW - baseW) / (cards.length - 1)) - baseW) : 0;

    let horizPlayStep = 0;
    let horizUnplayStep = 0;
    if (hasSplit && cards.length > 1) {
      const lastW = playableFlags[cards.length - 1] ? playW : shrunkW;
      const avail = Math.max(180, maxRowW - lastW);
      const playSteps = playableFlags.slice(0, -1).filter(Boolean).length;
      const unplaySteps = cards.length - 1 - playSteps;
      const minUnplayStep = isSouth ? 16 : 13;
      const maxPlayBudget = Math.max(playSteps * 26, avail - unplaySteps * minUnplayStep);
      horizPlayStep = playSteps > 0 ? Math.min(playW - 2, Math.floor(maxPlayBudget / playSteps)) : 0;
      horizUnplayStep =
        unplaySteps > 0
          ? Math.min(shrunkW - 6, Math.max(minUnplayStep, Math.floor((avail - playSteps * horizPlayStep) / unplaySteps)))
          : 0;
    }

    return cards.map((card, idx) => {
      const ok = playableFlags[idx];
      const selectedForPass =
        isPassingView && activePassCards.some((p) => cardId(p) === cardId(card));
      const key = `${seat}-${card.suit}-${card.rank}`;
      const prevW = idx > 0 ? (hasSplit ? (playableFlags[idx - 1] ? playW : shrunkW) : baseW) : 0;
      const marginLeftVal =
        idx === 0
          ? undefined
          : hasSplit
            ? `${(playableFlags[idx - 1] ? horizPlayStep : horizUnplayStep) - prevW}px`
            : `${defaultOverlap}px`;
      return (
        <PlayingCard
          key={key}
          card={card}
          faceUp={faceUp}
          isHearts={isHearts}
          playable={!isPassSelecting && ok}
          selected={selectedForPass}
          allowSelect={isPassSelecting}
          expanded={hasSplit && ok}
          shrunk={hasSplit && !ok}
          isSouth={isSouth}
          small={!isSouth}
          canClick={canPlay && !isPassSelecting}
          onClick={canPlay ? (c) => handleCardPress(seat, c) : undefined}
          style={{
            marginLeft: marginLeftVal,
            zIndex: idx + 1
          }}
        />
      );
    });
  };

  const trickCardFor = (seat) => (currentTrick || []).find((t) => t.seat === seat)?.card || null;
  const trickComplete = (currentTrick?.length || 0) === 4;
  const winningTrickSeat =
    currentTrick?.length > 0
      ? isHearts
        ? determineHeartsTrickWinner(currentTrick)
        : isCallBreak
          ? determineCallBreakTrickWinner(currentTrick)
          : contract?.denom
            ? determineTrickWinner(currentTrick, contract.denom)
            : null
      : null;
  const southHasQueenSpades = isHearts && !isSpectator && (hands?.S || []).some(isQueenOfSpades);
  const activeTurn = (s) => turn === s && phase !== 'WAITING' && phase !== 'SUMMARY';

  // Calculate exact Bridge trick targets for Us (NS) and Them (EW)
  const nsWon = tricksWon?.NS ?? 0;
  const ewWon = tricksWon?.EW ?? 0;
  const nsIsDeclaring = contract ? contract.declarer === 'N' || contract.declarer === 'S' : null;
  const nsTarget = contract ? (nsIsDeclaring ? 6 + contract.level : 8 - contract.level) : null;
  const ewTarget = contract ? (nsIsDeclaring ? 8 - contract.level : 6 + contract.level) : null;

  const contractSuitColor =
    contract?.denom === 'H' || contract?.denom === 'D'
      ? 'text-rose-400'
      : contract?.denom === 'NT'
        ? 'text-purple-300'
        : 'text-sky-200';

  const renderContractPill = (extraCls = '') => {
    if (!contract) return null;
    const isSideSeat = contract.declarer === 'W' || contract.declarer === 'E';
    const isNT = contract.denom === 'NT';
    return (
      <div
        id="hud-contract"
        className={`${extraCls} ${
          isSideSeat ? 'px-1 py-2' : 'px-2.5 py-0.5'
        } rounded-full bg-black/55 border border-amber-400/35 text-[10px] sm:text-[11px] font-black text-white shadow flex items-center gap-1 whitespace-nowrap flex-shrink-0`}
      >
        <span className="text-stone-300 font-bold">Contract:</span>
        <span className="inline-flex items-center gap-0.5 leading-none">
          <span>{contract.level}</span>
          <span className={`${contractSuitColor} ${isNT ? 'text-[10px] sm:text-[11px] font-black' : 'text-[12px] sm:text-[13px] inline-flex items-center leading-none'}`}>
            {isNT ? SUIT_SYMBOLS[contract.denom] : <SuitIcon suit={contract.denom} />}
          </span>
        </span>
        {(contract.redoubled || contract.doubled) && (
          <span className="text-amber-300">{contract.redoubled ? 'XX' : 'X'}</span>
        )}
        <span className="text-amber-300">{contract.declarer}</span>
      </div>
    );
  };

  return (
    <main
      id="game-view"
      data-phase={phase}
      data-game={gameType}
      className={`flex-1 flex flex-col ${
        phase === 'WAITING' ? 'justify-between' : 'justify-center sm:justify-between'
      } relative overflow-hidden px-0 pb-1 min-h-0 max-w-6xl w-full mx-auto`}
    >
      {/* NORTH SEAT BADGE (+ CONTRACT) ABOVE TOP CARD STACK */}
      <div className="flex flex-col items-center z-20 pt-1.5 sm:pt-2 flex-shrink-0 px-1 w-full">
        <div className="mb-1 flex items-center justify-center flex-wrap gap-1.5">
          <div
            id="seat-badge-N"
            className={`flex items-center gap-1.5 bg-black/55 border rounded-full px-2.5 py-0.5 shadow transition ${
              activeTurn('N') ? 'border-amber-400 gold-glow' : 'border-white/20'
            } ${isSpeakingSeat('N') ? 'speaking-ring' : ''}`}
          >
            <span
              id="voice-ind-N"
              title={getSeatConnInfo('N', seats?.N).label}
              className={`w-2 h-2 rounded-full flex-shrink-0 ${getSeatConnInfo('N', seats?.N).dotCls}`}
            />
            <span className="text-[10px] font-black text-amber-300">N</span>
            <span id="seat-name-N" className="text-[11px] font-bold text-white truncate max-w-[84px] sm:max-w-[120px]">
              {seats?.N?.name || 'Empty'}
            </span>
            {isSeatMuted('N', seats?.N) && (
              <span title="Mic muted" className="text-[9px] leading-none text-rose-300 flex-shrink-0">
                🔇
              </span>
            )}
            <VoiceRouteBadge route={getSeatRoute('N')} />
            {isBridge && contract?.declarer === 'N' && (
              <span id="seat-role-N" className="text-[9px] px-1 rounded bg-amber-400 text-slate-950 font-black">
                DECL
              </span>
            )}
            {isBridge && contract?.dummy === 'N' && (
              <span id="seat-role-N" className="text-[9px] px-1 rounded bg-emerald-600 text-white font-extrabold">
                DUMMY
              </span>
            )}
            {isHearts && phase !== 'WAITING' && (
              <span className="text-[9px] px-1 rounded bg-rose-950/90 border border-rose-400/50 text-rose-200 font-black">
                {handPoints?.N || 0}p
              </span>
            )}
            {isCallBreak && phase !== 'WAITING' && (
              <span className="text-[9px] px-1 rounded bg-sky-950/90 border border-sky-400/50 text-sky-200 font-black">
                {tricksTaken?.N || 0}/{calls?.N ?? '-'}
              </span>
            )}
          </div>

          {isBridge && phase === 'BIDDING' && !contract && (
            <div
              id="hud-contract"
              className="px-2.5 py-0.5 rounded-full bg-black/45 border border-white/15 text-[10px] sm:text-[11px] font-black text-white shadow flex items-center gap-1 whitespace-nowrap"
            >
              <span className="text-stone-300 font-bold">Contract:</span>
              <span className="text-amber-300">Bidding</span>
            </div>
          )}
          {isBridge && phase !== 'WAITING' && contract?.declarer === 'N' && renderContractPill()}
        </div>

        {phase !== 'WAITING' && (
          <div
            id="hand-container-N"
            className="flex justify-center items-start h-[76px] sm:h-[90px] lg:h-[94px] pt-0.5 pb-1.5 w-full overflow-visible"
          >
            {renderHand('N')}
          </div>
        )}
      </div>

      {/* MIDDLE ARENA: WEST EDGE STACK + CENTER STAGE + EAST EDGE STACK */}
      <div
        style={mobileMiddleH ? { height: `${mobileMiddleH}px`, flex: '0 0 auto' } : undefined}
        className={`flex-1 sm:flex-1 ${
          isPlayPhase || phase === 'SUMMARY' ? 'flex justify-between' : 'grid grid-cols-12'
        } items-center relative my-0.5 min-h-0`}
      >
        {/* Subtle Center Table Watermark (distinct per game mode) */}
        {isPlayPhase && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none opacity-[0.12] z-0">
            <div className="flex flex-col items-center">
              <div
                className={`text-3xl sm:text-5xl font-black tracking-widest flex items-center gap-3 ${
                  isHearts ? 'text-rose-100' : isCallBreak ? 'text-sky-100' : 'text-teal-100'
                }`}
              >
                {isCallBreak ? (
                  <SuitIcon suit="S" />
                ) : (
                  <>
                    <SuitIcon suit={isHearts ? 'H' : 'S'} />
                    <SuitIcon suit={isHearts ? 'S' : 'H'} />
                  </>
                )}
              </div>
              <div
                className={`text-lg sm:text-2xl font-black tracking-[0.28em] mt-1 ${
                  isHearts ? 'text-rose-100' : isCallBreak ? 'text-sky-100' : 'text-teal-100'
                }`}
              >
                {isHearts ? 'BRAY' : isCallBreak ? 'CALL BREAK' : 'BRIDGE'}
              </div>
            </div>
          </div>
        )}

        {/* WEST VERTICAL STACK (Flush Left Edge; tucked behind wide Bidding/Passing box) */}
        <div
          className={`${
            phase === 'BIDDING' || phase === 'PASSING'
              ? 'absolute left-0 top-1/2 -translate-y-1/2 flex-row items-center gap-0.5 opacity-85 pointer-events-none'
              : isPlayPhase || phase === 'SUMMARY'
                ? 'flex-shrink-0 flex-row items-center gap-1'
                : 'col-span-2 flex-col items-start'
          } flex justify-start z-10 min-h-0 pl-0`}
        >
          {phase !== 'WAITING' && (
            <div id="hand-container-W" className="flex flex-col items-start justify-center flex-shrink-0">
              {renderHand('W')}
            </div>
          )}
          <div className="flex flex-col items-center justify-center gap-1.5 flex-shrink-0">
            <div
              id="seat-badge-W"
              className={`${
                phase !== 'WAITING'
                  ? 'vertical-seat-west flex-row gap-1.5 px-1 py-2.5 rounded-full'
                  : 'ml-1 mb-1 flex-row gap-1 px-1.5 sm:px-2 py-0.5 rounded-full order-first'
              } flex items-center bg-black/60 border shadow transition flex-shrink-0 ${
                activeTurn('W') ? 'border-amber-400 gold-glow' : 'border-white/20'
              } ${isSpeakingSeat('W') ? 'speaking-ring' : ''}`}
            >
              <span
                id="voice-ind-W"
                title={getSeatConnInfo('W', seats?.W).label}
                className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${getSeatConnInfo('W', seats?.W).dotCls}`}
              />
              <span className="text-[9px] sm:text-[10px] font-black text-amber-300">W</span>
              <span
                id="seat-name-W"
                className={`text-[10px] sm:text-xs font-bold text-white truncate ${
                  phase !== 'WAITING' ? 'max-h-[88px] sm:max-h-[115px]' : 'max-w-[46px] sm:max-w-[78px]'
                }`}
              >
                {seats?.W?.name || 'Empty'}
              </span>
              {isSeatMuted('W', seats?.W) && (
                <span title="Mic muted" className="text-[9px] leading-none text-rose-300 flex-shrink-0">
                  🔇
                </span>
              )}
              <VoiceRouteBadge route={getSeatRoute('W')} />
              {isBridge && contract?.declarer === 'W' && (
                <span className="text-[8px] px-0.5 py-1 rounded bg-amber-400 text-slate-950 font-black leading-none">
                  DECL
                </span>
              )}
              {isBridge && contract?.dummy === 'W' && (
                <span className="text-[8px] px-0.5 py-1 rounded bg-emerald-600 text-white font-extrabold leading-none">
                  DUM
                </span>
              )}
              {isHearts && phase !== 'WAITING' && (
                <span className="text-[8px] px-0.5 py-1 rounded bg-rose-950/90 border border-rose-400/50 text-rose-200 font-black leading-none">
                  {handPoints?.W || 0}p
                </span>
              )}
              {isCallBreak && phase !== 'WAITING' && (
                <span className="text-[8px] px-0.5 py-1 rounded bg-sky-950/90 border border-sky-400/50 text-sky-200 font-black leading-none">
                  {tricksTaken?.W || 0}/{calls?.W ?? '-'}
                </span>
              )}
            </div>
            {isBridge && phase !== 'WAITING' && contract?.declarer === 'W' && renderContractPill('vertical-seat-west')}
          </div>
        </div>

        {/* CENTER STAGE (Expands into all leftover horizontal space between side seats) */}
        <div
          className={`${
            phase === 'BIDDING' || phase === 'PASSING'
              ? 'col-span-12 px-1.5 sm:px-4'
              : isPlayPhase || phase === 'SUMMARY'
                ? 'flex-1 min-w-0 px-1 sm:px-3'
                : 'col-span-8'
          } flex flex-col items-center justify-center z-30 relative min-h-0 max-h-full`}
        >
          {recoverySeats.length > 0 && (
            <div className="mb-1.5 flex flex-wrap items-center justify-center gap-1 max-w-full px-1">
              {recoverySeats.map((s) => {
                const info = seats?.[s];
                const isOffline = Boolean(info?.uid);
                return (
                  <div
                    key={s}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/80 border border-rose-400/55 text-[10px] font-bold text-rose-100 shadow-lg"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 flex-shrink-0" />
                    <span className="truncate max-w-[90px]">
                      {isOffline ? `${info.name} offline` : `Seat ${s} open`}
                    </span>
                    {onSubBot && (
                      <button
                        type="button"
                        onClick={() => onSubBot(s)}
                        className="px-1.5 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[9px]"
                      >
                        + Bot
                      </button>
                    )}
                    {isOffline && onVacateSeat && (
                      <button
                        type="button"
                        onClick={() => onVacateSeat(s)}
                        className="px-1.5 py-0.5 rounded bg-stone-700 hover:bg-stone-600 text-stone-100 font-bold text-[9px]"
                      >
                        Vacate
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {phase === 'WAITING' && (
            <WaitingSeatsModal
              seats={seats}
              gameType={gameType}
              isHost={isHost}
              peerStatusByUid={peerStatusByUid}
              onSwapSeats={onSwapSeats}
              onFillBots={onFillBots}
              onVacateSeat={onVacateSeat}
              onStartGame={onStartGame}
            />
          )}

          {isHearts && phase === 'PASSING' && (
            <HeartsPassPanel
              passDir={passDir}
              selectedCards={activePassCards}
              hasSubmitted={passSubmitted}
              submittedSeats={passSubmittedSeats}
              seats={seats}
              isSpectator={isSpectator}
              onRemoveCard={togglePassCard}
              onSubmitPass={() => onSubmitPass?.(passSelection)}
            />
          )}

          {isCallBreak && phase === 'BIDDING' && (
            <CallBreakBidPanel
              roundNumber={roundNumber}
              turn={turn}
              seats={seats}
              calls={calls}
              isSpectator={isSpectator}
              onCall={onBid}
            />
          )}

          {isBridge && phase === 'BIDDING' && (
            <BiddingBox
              turn={turn}
              dealer={dealer}
              seats={seats}
              bids={bids}
              isSpectator={isSpectator}
              lastBidIndex={lastBidIndex}
              canDouble={canDouble}
              canRedouble={canRedouble}
              onBid={onBid}
            />
          )}

          {isPlayPhase && (
            <div id="stage-playing" className="w-full flex flex-col items-center justify-center">
              <div
                id="turn-banner"
                className="mb-2 px-3 py-0.5 rounded-full bg-black/65 border border-amber-400/50 text-[11px] font-extrabold text-amber-200 shadow text-center"
              >
                {turnBannerText || 'Waiting...'}
              </div>

              <div
                style={{ width: `${trickArenaW}px`, height: `${trickArenaH}px` }}
                className="relative max-w-full flex items-center justify-center"
              >
                {[
                  { seat: 'N', posCls: 'top-0 left-1/2 -translate-x-1/2' },
                  { seat: 'S', posCls: 'bottom-0 left-1/2 -translate-x-1/2' },
                  { seat: 'W', posCls: 'left-0 top-1/2 -translate-y-1/2' },
                  { seat: 'E', posCls: 'right-0 top-1/2 -translate-y-1/2' }
                ].map(({ seat: slotSeat, posCls }) => {
                  const tc = trickCardFor(slotSeat);
                  const isWin = Boolean(tc && winningTrickSeat === slotSeat);
                  return (
                    <div
                      key={slotSeat}
                      id={`trick-slot-${slotSeat}`}
                      className={`absolute ${posCls} w-12 h-[4.3rem] sm:w-14 sm:h-[5.1rem] rounded-lg border border-dashed ${
                        isWin ? 'border-amber-300/80' : 'border-white/25'
                      } flex items-center justify-center`}
                    >
                      {tc ? (
                        <div
                          key={`${slotSeat}-${tc.suit}-${tc.rank}`}
                          className={`trick-in-${slotSeat} ${
                            isWin ? (trickComplete ? 'trick-winner-pulse' : 'trick-winner-card') : ''
                          }`}
                        >
                          <PlayingCard card={tc} isHearts={isHearts} small />
                        </div>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="text-[11px] font-black tracking-wider text-white/20 select-none"
                        >
                          {slotSeat}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {lastTrick?.cards?.length > 0 && (
                <div
                  id="last-trick-bar"
                  className="mt-1.5 px-2.5 py-1 rounded-xl bg-black/55 border border-white/15 shadow flex items-center gap-2 max-w-full"
                >
                  <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-stone-400 flex-shrink-0">
                    Last
                  </span>
                  <div className="grid grid-cols-2 gap-x-2.5 gap-y-0.5 text-[10px] sm:text-[11px] font-bold leading-tight min-w-0">
                    {lastTrick.cards.map((t, idx) => {
                      const isRed = t.card?.suit === 'H' || t.card?.suit === 'D';
                      const isWinner = lastTrick.winner === t.seat;
                      const rawName = seats?.[t.seat]?.name || t.seat;
                      const displayName = seats?.[t.seat]?.isBot
                        ? rawName.replace(/\s*\(Bot\)$/i, '')
                        : rawName;
                      return (
                        <div
                          key={`${t.seat}-${idx}`}
                          className={`flex items-center gap-1 min-w-0 whitespace-nowrap ${
                            isWinner ? 'text-amber-300 font-black' : 'text-stone-200'
                          }`}
                        >
                          <span
                            className={`truncate max-w-[54px] sm:max-w-[82px] ${
                              isWinner ? 'underline decoration-amber-400/80 underline-offset-2' : 'text-stone-300'
                            }`}
                          >
                            {displayName}
                          </span>
                          <span className={`flex-shrink-0 ${isRed ? 'text-rose-400' : 'text-sky-200'}`}>
                            {t.card?.rank}
                            {SUIT_SYMBOLS[t.card?.suit]}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {phase === 'SUMMARY' && isCallBreak && (
            <CallBreakSummaryModal
              isOpen
              seats={seats}
              summary={lastHandSummary}
              onSwapSeatsPhase={onSummarySwap}
              onContinue={onNextHand}
            />
          )}

          {phase === 'SUMMARY' && isHearts && (
            <HeartsSummaryModal
              isOpen
              seats={seats}
              summary={lastHandSummary}
              onSwapSeatsPhase={onSummarySwap}
              onContinue={onNextHand}
            />
          )}

          {phase === 'SUMMARY' && isBridge && (
            <DuplicateScorecardModal
              isOpen
              seats={seats}
              headerText={
                lastHandSummary?.breakdown?.headerText ||
                lastHandSummary?.headline ||
                'Hand Complete'
              }
              score={
                lastHandSummary?.breakdown
                  ? {
                      trickScore: lastHandSummary.breakdown.trickScore,
                      overtricks: lastHandSummary.breakdown.overtricks,
                      gameBonus: lastHandSummary.breakdown.gameBonus,
                      slamBonus: lastHandSummary.breakdown.slamBonus,
                      doubleBonus: lastHandSummary.breakdown.doubleBonus,
                      undertricks: lastHandSummary.breakdown.undertricks,
                      boardScore: lastHandSummary.breakdown.boardScore,
                      cumulativeScore: lastHandSummary.breakdown.cumulativeScore
                    }
                  : {
                      trickScore: [0, 0],
                      overtricks: [0, 0],
                      gameBonus: [0, 0],
                      slamBonus: [0, 0],
                      doubleBonus: [0, 0],
                      undertricks: [0, 0],
                      boardScore: [0, 0],
                      cumulativeScore: [scores?.NS ?? 0, scores?.EW ?? 0]
                    }
              }
              onSwapSeatsPhase={onSummarySwap}
              onContinue={onNextHand}
            />
          )}
        </div>

        {/* EAST VERTICAL STACK (Flush Right Edge; tucked behind wide Bidding/Passing box) */}
        <div
          className={`${
            phase === 'BIDDING' || phase === 'PASSING'
              ? 'absolute right-0 top-1/2 -translate-y-1/2 flex-row-reverse items-center gap-0.5 opacity-85 pointer-events-none'
              : isPlayPhase || phase === 'SUMMARY'
                ? 'flex-shrink-0 flex-row-reverse items-center gap-1'
                : 'col-span-2 flex-col items-end'
          } flex justify-start z-10 min-h-0 pr-0`}
        >
          {phase !== 'WAITING' && (
            <div id="hand-container-E" className="flex flex-col items-end justify-center flex-shrink-0">
              {renderHand('E')}
            </div>
          )}
          <div className="flex flex-col items-center justify-center gap-1.5 flex-shrink-0">
            <div
              id="seat-badge-E"
              className={`${
                phase !== 'WAITING'
                  ? 'vertical-seat-east flex-row gap-1.5 px-1 py-2.5 rounded-full'
                  : 'mr-1 mb-1 flex-row gap-1 px-1.5 sm:px-2 py-0.5 rounded-full order-first'
              } flex items-center bg-black/60 border shadow transition flex-shrink-0 ${
                activeTurn('E') ? 'border-amber-400 gold-glow' : 'border-white/20'
              } ${isSpeakingSeat('E') ? 'speaking-ring' : ''}`}
            >
              <span
                id="voice-ind-E"
                title={getSeatConnInfo('E', seats?.E).label}
                className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${getSeatConnInfo('E', seats?.E).dotCls}`}
              />
              <span className="text-[9px] sm:text-[10px] font-black text-amber-300">E</span>
              <span
                id="seat-name-E"
                className={`text-[10px] sm:text-xs font-bold text-white truncate ${
                  phase !== 'WAITING' ? 'max-h-[88px] sm:max-h-[115px]' : 'max-w-[46px] sm:max-w-[78px]'
                }`}
              >
                {seats?.E?.name || 'Empty'}
              </span>
              {isSeatMuted('E', seats?.E) && (
                <span title="Mic muted" className="text-[9px] leading-none text-rose-300 flex-shrink-0">
                  🔇
                </span>
              )}
              <VoiceRouteBadge route={getSeatRoute('E')} />
              {isBridge && contract?.declarer === 'E' && (
                <span className="text-[8px] px-0.5 py-1 rounded bg-amber-400 text-slate-950 font-black leading-none">
                  DECL
                </span>
              )}
              {isBridge && contract?.dummy === 'E' && (
                <span className="text-[8px] px-0.5 py-1 rounded bg-emerald-600 text-white font-extrabold leading-none">
                  DUM
                </span>
              )}
              {isHearts && phase !== 'WAITING' && (
                <span className="text-[8px] px-0.5 py-1 rounded bg-rose-950/90 border border-rose-400/50 text-rose-200 font-black leading-none">
                  {handPoints?.E || 0}p
                </span>
              )}
              {isCallBreak && phase !== 'WAITING' && (
                <span className="text-[8px] px-0.5 py-1 rounded bg-sky-950/90 border border-sky-400/50 text-sky-200 font-black leading-none">
                  {tricksTaken?.E || 0}/{calls?.E ?? '-'}
                </span>
              )}
            </div>
            {isBridge && phase !== 'WAITING' && contract?.declarer === 'E' && renderContractPill('vertical-seat-east')}
          </div>
        </div>
      </div>

      {/* SOUTH HAND + TRICKS COUNTER (Bottom; stats above card stack with top clearance under side stacks) */}
      <div className="flex flex-col items-center z-20 w-full flex-shrink-0 pt-0.5 px-1">
        <div className="w-full grid grid-cols-3 items-end px-1 sm:px-3 mt-2.5 sm:mt-0.5 mb-1">
          {/* Left: Tricks (Bridge) or My Points (Bray/Hearts & Call Break) */}
          <div className="justify-self-start">
            {phase !== 'WAITING' && isCallBreak ? (
              <div className="flex flex-col items-center w-[94px] sm:w-[116px]">
                <span className="text-[10px] sm:text-xs font-extrabold text-white drop-shadow mb-0.5">Call</span>
                <div className="w-full rounded-full bg-gradient-to-b from-sky-500 to-blue-700 border border-sky-300/70 px-2 py-0.5 flex items-center justify-between text-[10px] sm:text-[11px] font-black text-white shadow">
                  <span>Won</span>
                  <span>
                    {tricksTaken?.S || 0}/{calls?.S ?? '-'}
                  </span>
                </div>
                <div className="w-full mt-0.5 rounded-full bg-gradient-to-b from-amber-400 to-orange-600 border border-amber-200/80 px-2 py-0.5 flex items-center justify-between text-[10px] sm:text-[11px] font-black text-white shadow">
                  <span>Total</span>
                  <span>{formatCallBreakScore(scores?.S ?? 0)}</span>
                </div>
              </div>
            ) : phase !== 'WAITING' && isHearts ? (
              <div className="flex flex-col items-center w-[94px] sm:w-[116px]">
                <span className="text-[10px] sm:text-xs font-extrabold text-white drop-shadow mb-0.5">Score</span>
                <div className="w-full rounded-full bg-gradient-to-b from-rose-500 to-rose-700 border border-rose-300/70 px-2 py-0.5 flex items-center justify-between text-[10px] sm:text-[11px] font-black text-white shadow">
                  <span>Hand</span>
                  <span>+{handPoints?.S || 0}</span>
                </div>
                <div className="w-full mt-0.5 rounded-full bg-gradient-to-b from-amber-400 to-orange-600 border border-amber-200/80 px-2 py-0.5 flex items-center justify-between text-[10px] sm:text-[11px] font-black text-white shadow">
                  <span>Total</span>
                  <span>{scores?.S ?? 0}</span>
                </div>
              </div>
            ) : phase !== 'WAITING' ? (
              <div className="flex flex-col items-center w-[92px] sm:w-[116px]">
                <span className="text-[10px] sm:text-xs font-extrabold text-white drop-shadow mb-0.5">Tricks</span>
                <div className="w-full rounded-full bg-gradient-to-b from-blue-500 to-blue-700 border border-blue-300/70 px-2 py-0.5 flex items-center justify-between text-[10px] sm:text-[11px] font-black text-white shadow">
                  <span>Them</span>
                  <span id="hud-ew-tricks">{ewTarget !== null ? `${ewWon}/${ewTarget}` : ewWon}</span>
                </div>
                <div className="w-full mt-0.5 rounded-full bg-gradient-to-b from-amber-400 to-orange-600 border border-amber-200/80 px-2 py-0.5 flex items-center justify-between text-[10px] sm:text-[11px] font-black text-white shadow">
                  <span>Us</span>
                  <span id="hud-ns-tricks">{nsTarget !== null ? `${nsWon}/${nsTarget}` : nsWon}</span>
                </div>
              </div>
            ) : null}
          </div>

          {/* Center: Contract (if S is declarer) + South Seat Badge */}
          <div className="justify-self-center flex flex-col items-center gap-1">
            {isBridge && phase !== 'WAITING' && contract?.declarer === 'S' && renderContractPill()}
            <div
              id="seat-badge-S"
              className={`flex items-center gap-1.5 bg-black/75 border rounded-full px-3 py-0.5 shadow transition ${
                activeTurn('S') ? 'border-amber-400 gold-glow' : 'border-amber-400/50'
              } ${isSpeakingSeat('S') ? 'speaking-ring' : ''}`}
            >
              <span
                id="voice-ind-S"
                title={getSeatConnInfo('S', seats?.S).label}
                className={`w-2 h-2 rounded-full flex-shrink-0 ${getSeatConnInfo('S', seats?.S).dotCls}`}
              />
              <span className="text-[10px] font-black text-amber-300">S</span>
              <span id="seat-name-S" className="text-[11px] font-bold text-white truncate max-w-[70px] sm:max-w-[110px]">
                {seats?.S?.name || 'Empty'}
              </span>
              {isSeatMuted('S', seats?.S) && (
                <span title="Mic muted" className="text-[9px] leading-none text-rose-300 flex-shrink-0">
                  🔇
                </span>
              )}
              {isBridge && contract?.declarer === 'S' && (
                <span id="seat-role-S" className="text-[9px] px-1 rounded bg-amber-400 text-slate-950 font-black">
                  DECL
                </span>
              )}
              {isBridge && contract?.dummy === 'S' && (
                <span id="seat-role-S" className="text-[9px] px-1 rounded bg-emerald-600 text-white font-extrabold">
                  DUMMY
                </span>
              )}
            </div>
          </div>

          {/* Right: Vulnerability & Dealer (Bridge), Hearts Broken & Trick (Bray), or Round & Trump (Call Break) */}
          <div className="justify-self-end">
            {phase !== 'WAITING' && isCallBreak ? (
              <div className="flex flex-col items-end gap-0.5">
                <div className="bg-black/45 border border-white/15 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-stone-300 shadow whitespace-nowrap inline-flex items-center gap-0.5">
                  <span>Trump:</span>
                  <SuitIcon suit="S" className="text-sky-300" />
                </div>
                <div className="bg-black/45 border border-white/15 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-stone-300 shadow whitespace-nowrap">
                  Round:{' '}
                  <strong className="text-amber-300">
                    {roundNumber}/{CALLBREAK_TOTAL_ROUNDS}
                  </strong>
                </div>
              </div>
            ) : phase !== 'WAITING' && isHearts ? (
              <div className="flex flex-col items-end gap-0.5">
                {southHasQueenSpades && (
                  <div
                    title="You hold the Queen of Spades (13 penalty points)"
                    className="bg-rose-950/90 border border-rose-400/75 rounded-full px-2 py-0.5 text-[9px] font-black text-rose-200 shadow whitespace-nowrap inline-flex items-center gap-0.5"
                  >
                    <span>Q</span>
                    <SuitIcon suit="S" />
                    <span className="text-rose-300">·13p</span>
                  </div>
                )}
                <div className="bg-black/45 border border-white/15 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-stone-300 shadow whitespace-nowrap inline-flex items-center gap-0.5">
                  <SuitIcon suit="H" className="text-rose-400" />
                  <span>:</span>
                  <strong className={heartsBroken ? 'text-rose-400' : 'text-emerald-300'}>
                    {heartsBroken ? 'Broken' : 'Safe'}
                  </strong>
                </div>
                <div className="bg-black/45 border border-white/15 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-stone-300 shadow whitespace-nowrap">
                  Trick: <strong className="text-amber-300">{Math.min(13, totalHeartsTricks + 1)}/13</strong>
                </div>
              </div>
            ) : phase !== 'WAITING' ? (
              <div className="flex flex-col items-end gap-0.5">
                <div className="bg-black/45 border border-white/15 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-stone-300 shadow whitespace-nowrap">
                  Vuln: <strong id="hud-vuln" className="text-rose-300">{vulnerability || 'None'}</strong>
                </div>
                <div className="bg-black/45 border border-white/15 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-stone-300 shadow whitespace-nowrap">
                  Dealer: <strong id="hud-dealer" className="text-amber-300">{dealer || 'N'}</strong>
                </div>
              </div>
            ) : null}
          </div>
        </div>
        {phase !== 'WAITING' && (
          <div id="hand-container-S" className="flex justify-center items-end h-[100px] sm:h-[118px] lg:h-[128px] pt-2.5 sm:pt-2.5 w-full">
            {renderHand('S')}
          </div>
        )}
      </div>
    </main>
  );
}
