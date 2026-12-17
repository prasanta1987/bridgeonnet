import React, { useEffect, useState } from 'react';
import { SUIT_SYMBOLS } from '../engine/bridgeEngine';
import BiddingBox from './BiddingBox';
import PlayingCard from './PlayingCard';
import DuplicateScorecardModal from './SummaryModal';
import WaitingSeatsModal from './WaitingSeatsModal';

export default function GameTable({
  viewState,
  speakingByUid,
  onSwapSeats,
  onFillBots,
  onStartGame,
  onNextHand,
  onSummarySwap,
  onBid,
  onPlayCard
}) {
  const [viewport, setViewport] = useState(() => ({
    w: window.innerWidth,
    h: window.innerHeight
  }));
  const [selectedCardKey, setSelectedCardKey] = useState(null);
  const [reviewMode, setReviewMode] = useState(false);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const {
    phase,
    isSpectator,
    dealer,
    vulnerability,
    turn,
    dummyRevealed,
    seats,
    contract,
    hands,
    currentTrick,
    tricksWon,
    lastBidIndex,
    bids,
    canDouble,
    canRedouble,
    turnBannerText,
    lastHandSummary,
    scores
  } = viewState;

  useEffect(() => {
    setSelectedCardKey(null);
    if (phase !== 'SUMMARY') setReviewMode(false);
  }, [turn, phase, currentTrick?.length]);

  const vw = viewport.w;
  const vh = viewport.h;
  const isPlayPhase = phase === 'PLAYING' || phase === 'DUMMY';
  const trickInProgress = (currentTrick?.length || 0) < 4;
  const leadSuit = currentTrick?.[0]?.card?.suit || null;
  const isLocalDeclarer = !isSpectator && contract?.declarer === 'S';
  const isLocalDummy = !isSpectator && contract?.dummy === 'S';

  const isSpeakingSeat = (seat) => {
    const uid = seats?.[seat]?.uid;
    return Boolean(uid && speakingByUid?.[uid]);
  };

  const voiceDotColor = (info) =>
    info?.voice === 'live' ? 'bg-emerald-400' : info?.voice === 'muted' ? 'bg-rose-500' : 'bg-stone-500';

  const handleCardPress = (seat, card, isTouch = false) => {
    const key = `${seat}-${card.suit}-${card.rank}`;
    if (isTouch && selectedCardKey !== key) {
      setSelectedCardKey(key);
      return;
    }
    setSelectedCardKey(null);
    onPlayCard(seat, card);
  };

  const renderHand = (seat) => {
    if (phase === 'WAITING') return null;
    const cards = hands?.[seat] || [];
    const isSouth = seat === 'S';
    const isSide = seat === 'W' || seat === 'E';
    const isDummySeat = Boolean(contract && contract.dummy === seat);
    const faceUp = (isSouth && !isSpectator) || (isDummySeat && dummyRevealed) || phase === 'SUMMARY';
    const localControlsSeat = !isSpectator && ((isSouth && !isLocalDummy) || (isDummySeat && isLocalDeclarer));
    const canPlay = isPlayPhase && trickInProgress && turn === seat && localControlsSeat;
    const hasLead = leadSuit ? cards.some((c) => c.suit === leadSuit) : false;

    if (isSide) {
      const isGameComplete = phase === 'SUMMARY';
      const isStretched = isGameComplete || reviewMode;
      const maxSideH = isStretched
        ? Math.max(220, vh - (vh < 620 ? 235 : 275))
        : Math.max(175, vh - (vh < 620 ? 305 : 355));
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
            className={`classic-card-back-side ${edgeRadius} w-[48px] sm:w-[58px] flex-shrink-0`}
            style={{
              height: `${backH}px`,
              marginTop: idx > 0 ? `${backOverlap}px` : undefined,
              zIndex: idx + 1
            }}
          />
        ));
      }

      // Sideways Dummy: tightly stacked during active play; stretches smoothly on Summary / Play Review
      const sideCardH = isStretched ? (vh < 620 ? 48 : 56) : vh < 620 ? 44 : vh < 760 ? 50 : 56;
      const targetSpan = isStretched ? maxSideH : Math.min(maxSideH, cards.length * 22 + 24);
      const sideOverlap =
        cards.length > 1
          ? Math.min(isStretched ? -8 : -22, Math.floor((targetSpan - sideCardH) / (cards.length - 1)) - sideCardH)
          : 0;

      return cards.map((card, idx) => {
        const ok = canPlay && (!leadSuit || !hasLead || card.suit === leadSuit);
        const key = `${seat}-${card.suit}-${card.rank}`;
        return (
          <PlayingCard
            key={key}
            card={card}
            faceUp
            playable={ok}
            sideFace={seat}
            selected={selectedCardKey === key}
            canClick={canPlay}
            onClick={canPlay ? (c, isTouch) => handleCardPress(seat, c, isTouch) : undefined}
            style={{
              height: `${sideCardH}px`,
              marginTop: idx > 0 ? `${sideOverlap}px` : undefined,
              zIndex: idx + 1
            }}
          />
        );
      });
    }

    // Dynamic exact overlap so 13 cards always fit inside viewport width on mobile, tablet, and PC
    const cardW = isSouth ? (vw < 640 ? 54 : vw < 1024 ? 66 : 74) : vw < 640 ? 48 : 56;
    const maxRowW = isSouth ? Math.min(vw - 16, 760) : Math.min(vw - 16, 560);
    const overlap =
      cards.length > 1 ? Math.min(-10, Math.floor((maxRowW - cardW) / (cards.length - 1)) - cardW) : 0;

    return cards.map((card, idx) => {
      const ok = canPlay && (!leadSuit || !hasLead || card.suit === leadSuit);
      const key = `${seat}-${card.suit}-${card.rank}`;
      return (
        <PlayingCard
          key={key}
          card={card}
          faceUp={faceUp}
          playable={ok}
          isSouth={isSouth}
          small={!isSouth}
          selected={selectedCardKey === key}
          canClick={canPlay}
          onClick={canPlay ? (c, isTouch) => handleCardPress(seat, c, isTouch) : undefined}
          style={{ marginLeft: idx > 0 ? `${overlap}px` : undefined, zIndex: idx + 1 }}
        />
      );
    });
  };

  const trickCardFor = (seat) => (currentTrick || []).find((t) => t.seat === seat)?.card || null;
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

  return (
    <main
      id="game-view"
      data-phase={phase}
      onClick={() => {
        if (selectedCardKey) setSelectedCardKey(null);
      }}
      className="flex-1 flex flex-col justify-between relative overflow-hidden px-0 pb-1 min-h-0 max-w-6xl w-full mx-auto"
    >
      {/* NORTH HAND & SEAT BADGE + CENTERED CONTRACT PILL (Top) */}
      <div className="flex flex-col items-center z-20 pt-0.5 flex-shrink-0 px-1 w-full">
        {phase !== 'WAITING' && (
          <div id="hand-container-N" className="flex justify-center items-center h-[58px] sm:h-[72px] lg:h-[80px] w-full">
            {renderHand('N')}
          </div>
        )}
        <div className="mt-1.5 sm:mt-2 flex flex-col items-center gap-1">
          <div
            id="seat-badge-N"
            className={`flex items-center gap-1.5 bg-black/55 border rounded-full px-2.5 py-0.5 shadow transition ${
              activeTurn('N') ? 'border-amber-400 gold-glow' : 'border-white/20'
            } ${isSpeakingSeat('N') ? 'speaking-ring' : ''}`}
          >
            <span id="voice-ind-N" className={`w-2 h-2 rounded-full ${voiceDotColor(seats?.N)}`} />
            <span className="text-[10px] font-black text-amber-300">N</span>
            <span id="seat-name-N" className="text-[11px] font-bold text-white truncate max-w-[84px] sm:max-w-[120px]">
              {seats?.N?.name || 'Empty'}
            </span>
            {contract?.declarer === 'N' && (
              <span id="seat-role-N" className="text-[9px] px-1 rounded bg-amber-400 text-slate-950 font-black">
                DECL
              </span>
            )}
            {contract?.dummy === 'N' && (
              <span id="seat-role-N" className="text-[9px] px-1 rounded bg-emerald-600 text-white font-extrabold">
                DUMMY
              </span>
            )}
          </div>

          {phase !== 'WAITING' && (
            <div
              id="hud-contract"
              className="px-2.5 py-0.5 rounded-full bg-black/45 border border-white/15 text-[10px] sm:text-[11px] font-black text-white shadow flex items-center gap-1 whitespace-nowrap"
            >
              <span className="text-stone-300 font-bold">Contract:</span>
              {contract ? (
                <>
                  <span>{contract.level}</span>
                  <span className={`${contractSuitColor} text-[16px]`} >{SUIT_SYMBOLS[contract.denom]}</span>
                  {(contract.redoubled || contract.doubled) && (
                    <span className="text-amber-300">{contract.redoubled ? 'XX' : 'X'}</span>
                  )}
                  <span className="text-amber-300">{contract.declarer}</span>
                </>
              ) : (
                <span className="text-amber-300">Bidding</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* MIDDLE ARENA: WEST EDGE STACK + CENTER STAGE + EAST EDGE STACK */}
      <div className="flex-1 grid grid-cols-12 items-center relative my-0.5 min-h-0">
        {/* Subtle Center Table Watermark (matches reference) */}
        {isPlayPhase && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none opacity-[0.11] z-0">
            <div className="flex flex-col items-center">
              <div className="text-3xl sm:text-5xl font-black tracking-widest text-teal-100">♠ ♥</div>
              <div className="text-lg sm:text-2xl font-black tracking-[0.28em] text-teal-100 mt-0.5">BRIDGE</div>
            </div>
          </div>
        )}

        {/* WEST VERTICAL STACK (Flush Left Edge; 90-deg vertical badge in all dealt phases) */}
        <div
          className={`${
            phase === 'BIDDING'
              ? 'col-span-2 flex-row items-center gap-0.5'
              : isPlayPhase || phase === 'SUMMARY'
                ? 'col-span-3 sm:col-span-2 flex-row items-center gap-1'
                : 'col-span-2 flex-col items-start'
          } flex justify-start z-10 min-h-0 pl-0`}
        >
          {phase !== 'WAITING' && (
            <div id="hand-container-W" className="flex flex-col items-start justify-center flex-shrink-0">
              {renderHand('W')}
            </div>
          )}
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
            <span id="voice-ind-W" className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${voiceDotColor(seats?.W)}`} />
            <span className="text-[9px] sm:text-[10px] font-black text-amber-300">W</span>
            <span
              id="seat-name-W"
              className={`text-[10px] sm:text-xs font-bold text-white truncate ${
                phase !== 'WAITING' ? 'max-h-[88px] sm:max-h-[115px]' : 'max-w-[46px] sm:max-w-[78px]'
              }`}
            >
              {seats?.W?.name || 'Empty'}
            </span>
            {contract?.dummy === 'W' && (
              <span className="text-[8px] px-0.5 py-1 rounded bg-emerald-600 text-white font-extrabold leading-none">
                DUM
              </span>
            )}
          </div>
        </div>

        {/* CENTER STAGE */}
        <div
          className={`${
            isPlayPhase || phase === 'SUMMARY' ? 'col-span-6 sm:col-span-8' : 'col-span-8'
          } flex flex-col items-center justify-center z-30 relative min-h-0 max-h-full`}
        >
          {phase === 'WAITING' && (
            <WaitingSeatsModal
              seats={seats}
              onSwapSeats={onSwapSeats}
              onFillBots={onFillBots}
              onStartGame={onStartGame}
            />
          )}

          {phase === 'BIDDING' && (
            <BiddingBox
              turn={turn}
              dealer={dealer}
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

              <div className="relative w-40 h-44 sm:w-56 sm:h-56 flex items-center justify-center">
                <div
                  id="trick-slot-N"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-12 h-[4.3rem] sm:w-14 sm:h-[5.1rem] rounded-lg border border-dashed border-white/25 flex items-center justify-center"
                >
                  {trickCardFor('N') && <PlayingCard card={trickCardFor('N')} small />}
                </div>
                <div
                  id="trick-slot-S"
                  className="absolute bottom-0 left-1/2 -translate-x-1/2 w-12 h-[4.3rem] sm:w-14 sm:h-[5.1rem] rounded-lg border border-dashed border-white/25 flex items-center justify-center"
                >
                  {trickCardFor('S') && <PlayingCard card={trickCardFor('S')} small />}
                </div>
                <div
                  id="trick-slot-W"
                  className="absolute left-0 top-1/2 -translate-y-1/2 w-12 h-[4.3rem] sm:w-14 sm:h-[5.1rem] rounded-lg border border-dashed border-white/25 flex items-center justify-center"
                >
                  {trickCardFor('W') && <PlayingCard card={trickCardFor('W')} small />}
                </div>
                <div
                  id="trick-slot-E"
                  className="absolute right-0 top-1/2 -translate-y-1/2 w-12 h-[4.3rem] sm:w-14 sm:h-[5.1rem] rounded-lg border border-dashed border-white/25 flex items-center justify-center"
                >
                  {trickCardFor('E') && <PlayingCard card={trickCardFor('E')} small />}
                </div>
              </div>
            </div>
          )}

          {phase === 'SUMMARY' && (
            <DuplicateScorecardModal
              isOpen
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
              onReviewModeChange={setReviewMode}
              onSwapSeatsPhase={onSummarySwap}
              onContinue={onNextHand}
            />
          )}
        </div>

        {/* EAST VERTICAL STACK (Flush Right Edge; 90-deg vertical badge in all dealt phases) */}
        <div
          className={`${
            phase === 'BIDDING'
              ? 'col-span-2 flex-row-reverse items-center gap-0.5'
              : isPlayPhase || phase === 'SUMMARY'
                ? 'col-span-3 sm:col-span-2 flex-row-reverse items-center gap-1'
                : 'col-span-2 flex-col items-end'
          } flex justify-start z-10 min-h-0 pr-0`}
        >
          {phase !== 'WAITING' && (
            <div id="hand-container-E" className="flex flex-col items-end justify-center flex-shrink-0">
              {renderHand('E')}
            </div>
          )}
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
            <span id="voice-ind-E" className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${voiceDotColor(seats?.E)}`} />
            <span className="text-[9px] sm:text-[10px] font-black text-amber-300">E</span>
            <span
              id="seat-name-E"
              className={`text-[10px] sm:text-xs font-bold text-white truncate ${
                phase !== 'WAITING' ? 'max-h-[88px] sm:max-h-[115px]' : 'max-w-[46px] sm:max-w-[78px]'
              }`}
            >
              {seats?.E?.name || 'Empty'}
            </span>
            {contract?.dummy === 'E' && (
              <span className="text-[8px] px-0.5 py-1 rounded bg-emerald-600 text-white font-extrabold leading-none">
                DUM
              </span>
            )}
          </div>
        </div>
      </div>

      {/* SOUTH HAND + TRICKS COUNTER (Bottom) */}
      <div className="flex flex-col items-center z-20 w-full flex-shrink-0 pt-0.5 px-1">
        <div className="w-full grid grid-cols-3 items-end px-1 sm:px-3 mb-1">
          {/* Left: Tricks Them / Us with exact Bridge win targets (matches reference image) */}
          <div className="justify-self-start">
            {phase !== 'WAITING' && (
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
            )}
          </div>

          {/* Center: South Seat Badge */}
          <div className="justify-self-center">
            <div
              id="seat-badge-S"
              className={`flex items-center gap-1.5 bg-black/75 border rounded-full px-3 py-0.5 shadow transition ${
                activeTurn('S') ? 'border-amber-400 gold-glow' : 'border-amber-400/50'
              } ${isSpeakingSeat('S') ? 'speaking-ring' : ''}`}
            >
              <span id="voice-ind-S" className={`w-2 h-2 rounded-full ${voiceDotColor(seats?.S)}`} />
              <span className="text-[10px] font-black text-amber-300">S</span>
              <span id="seat-name-S" className="text-[11px] font-bold text-white truncate max-w-[70px] sm:max-w-[110px]">
                {seats?.S?.name || 'Empty'}
              </span>
              {contract?.declarer === 'S' && (
                <span id="seat-role-S" className="text-[9px] px-1 rounded bg-amber-400 text-slate-950 font-black">
                  DECL
                </span>
              )}
              {contract?.dummy === 'S' && (
                <span id="seat-role-S" className="text-[9px] px-1 rounded bg-emerald-600 text-white font-extrabold">
                  DUMMY
                </span>
              )}
            </div>
          </div>

          {/* Right: Vulnerability & Dealer stacked cleanly in free bottom-right space */}
          <div className="justify-self-end">
            {phase !== 'WAITING' && (
              <div className="flex flex-col items-end gap-0.5">
                <div className="bg-black/45 border border-white/15 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-stone-300 shadow whitespace-nowrap">
                  Vuln: <strong id="hud-vuln" className="text-rose-300">{vulnerability || 'None'}</strong>
                </div>
                <div className="bg-black/45 border border-white/15 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-stone-300 shadow whitespace-nowrap">
                  Dealer: <strong id="hud-dealer" className="text-amber-300">{dealer || 'N'}</strong>
                </div>
              </div>
            )}
          </div>
        </div>
        {phase !== 'WAITING' && (
          <div id="hand-container-S" className="flex justify-center items-end h-[88px] sm:h-[108px] lg:h-[118px] w-full">
            {renderHand('S')}
          </div>
        )}
      </div>
    </main>
  );
}
