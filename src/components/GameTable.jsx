import React, { useEffect, useState } from 'react';
import { formatContractBadge, SEAT_NAMES } from '../engine/bridgeEngine';
import BiddingBox from './BiddingBox';
import PlayingCard from './PlayingCard';
import SummaryModal from './SummaryModal';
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

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const {
    phase,
    isSpectator,
    vulnerability,
    turn,
    dummyRevealed,
    seats,
    contract,
    hands,
    currentTrick,
    tricksWon,
    lastBidIndex,
    lastBidsBySeat,
    canDouble,
    canRedouble,
    turnBannerText,
    lastHandSummary,
    scores
  } = viewState;

  useEffect(() => {
    setSelectedCardKey(null);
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

  const handleCardPress = (seat, card) => {
    const key = `${seat}-${card.suit}-${card.rank}`;
    if (vw < 640 && selectedCardKey !== key) {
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
      const maxSideH = Math.max(190, vh - (vh < 620 ? 275 : 325));
      if (!faceUp) {
        const backH = vh < 680 ? 24 : 28;
        const backOverlap =
          cards.length > 1
            ? Math.min(-14, Math.floor((maxSideH - backH) / (cards.length - 1)) - backH)
            : 0;
        return cards.map((_, idx) => (
          <div
            key={`back-${seat}-${idx}`}
            className="classic-card-back-side w-14 sm:w-20 flex-shrink-0"
            style={{
              height: `${backH}px`,
              marginTop: idx > 0 ? `${backOverlap}px` : undefined,
              zIndex: idx + 1
            }}
          />
        ));
      }

      // Revealed side Dummy (matches reference: single vertical stack of horizontal cards flush to left/right edge)
      const sideCardH = vh < 620 ? 34 : vh < 760 ? 38 : 44;
      const sideOverlap =
        cards.length > 1
          ? Math.min(-12, Math.floor((maxSideH - sideCardH) / (cards.length - 1)) - sideCardH)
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
            onClick={canPlay ? (c) => handleCardPress(seat, c) : undefined}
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
          onClick={canPlay ? (c) => handleCardPress(seat, c) : undefined}
          style={{ marginLeft: idx > 0 ? `${overlap}px` : undefined, zIndex: idx + 1 }}
        />
      );
    });
  };

  const trickCardFor = (seat) => (currentTrick || []).find((t) => t.seat === seat)?.card || null;
  const activeTurn = (s) => turn === s && phase !== 'WAITING' && phase !== 'SUMMARY';

  return (
    <main
      id="game-view"
      data-phase={phase}
      className="flex-1 flex flex-col justify-between relative overflow-hidden px-0 sm:px-2 pb-1 min-h-0 max-w-6xl w-full mx-auto"
    >
      {/* NORTH HAND & SEAT BADGE (Top) */}
      <div className="flex flex-col items-center z-20 pt-0.5 flex-shrink-0 px-1">
        {phase !== 'WAITING' && (
          <div id="hand-container-N" className="flex justify-center items-center h-[58px] sm:h-[72px] lg:h-[80px] w-full">
            {renderHand('N')}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 mt-0.5">
          <div
            id="seat-badge-N"
            className={`flex items-center gap-1.5 bg-black/55 border rounded-full px-2.5 py-0.5 shadow transition ${
              activeTurn('N') ? 'border-amber-400 gold-glow' : 'border-white/20'
            } ${isSpeakingSeat('N') ? 'speaking-ring' : ''}`}
          >
            <span id="voice-ind-N" className={`w-2 h-2 rounded-full ${voiceDotColor(seats?.N)}`} />
            <span className="text-[10px] font-black text-amber-300">N</span>
            <span id="seat-name-N" className="text-[11px] font-bold text-white">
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

          {/* Compact Contract, Vuln & Tricks Pill right beside North */}
          <div className="flex items-center gap-1.5 sm:gap-2 bg-black/45 border border-amber-400/30 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold">
            <span className="text-stone-300">
              Contract:{' '}
              <strong id="hud-contract" className="text-amber-300">
                {contract ? `${formatContractBadge(contract)} (${SEAT_NAMES[contract.declarer]})` : phase === 'WAITING' ? 'Seats' : 'Bidding'}
              </strong>
            </span>
            <span className="text-stone-500">|</span>
            <span className="text-rose-300">
              Vuln: <strong id="hud-vuln">{vulnerability || 'None'}</strong>
            </span>
            <span className="text-stone-500">|</span>
            <span className="text-emerald-300">
              NS: <strong id="hud-ns-tricks" className="text-white">{tricksWon?.NS ?? 0}</strong>
            </span>
            <span className="text-amber-300">
              EW: <strong id="hud-ew-tricks" className="text-white">{tricksWon?.EW ?? 0}</strong>
            </span>
          </div>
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

        {/* WEST VERTICAL STACK (Flush Left Edge) */}
        <div className="col-span-2 flex flex-col items-start justify-center z-10 min-h-0 pl-0.5 sm:pl-1">
          <div
            id="seat-badge-W"
            className={`mb-1 flex items-center gap-1 bg-black/60 border rounded-full px-1.5 sm:px-2 py-0.5 shadow transition ${
              activeTurn('W') ? 'border-amber-400 gold-glow' : 'border-white/20'
            } ${isSpeakingSeat('W') ? 'speaking-ring' : ''}`}
          >
            <span id="voice-ind-W" className={`w-1.5 h-1.5 rounded-full ${voiceDotColor(seats?.W)}`} />
            <span className="text-[9px] sm:text-[10px] font-black text-amber-300">W</span>
            <span id="seat-name-W" className="text-[10px] sm:text-xs font-bold text-white truncate max-w-[42px] sm:max-w-[82px]">
              {seats?.W?.name || 'Empty'}
            </span>
            {contract?.dummy === 'W' && (
              <span className="text-[8px] px-1 rounded bg-emerald-600 text-white font-extrabold">DUM</span>
            )}
          </div>
          {phase !== 'WAITING' && (
            <div id="hand-container-W" className="flex flex-col items-start justify-center">
              {renderHand('W')}
            </div>
          )}
        </div>

        {/* CENTER STAGE (8 columns wide) */}
        <div className="col-span-8 flex flex-col items-center justify-center z-30 relative min-h-0 max-h-full">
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
              isSpectator={isSpectator}
              lastBidIndex={lastBidIndex}
              lastBidsBySeat={lastBidsBySeat}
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

              <div className="relative w-44 h-44 sm:w-56 sm:h-56 flex items-center justify-center">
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
            <SummaryModal
              summary={lastHandSummary}
              scores={scores}
              onSwapSeatsPhase={onSummarySwap}
              onNextHand={onNextHand}
            />
          )}
        </div>

        {/* EAST VERTICAL STACK (Flush Right Edge) */}
        <div className="col-span-2 flex flex-col items-end justify-center z-10 min-h-0 pr-0.5 sm:pr-1">
          <div
            id="seat-badge-E"
            className={`mb-1 flex items-center gap-1 bg-black/60 border rounded-full px-1.5 sm:px-2 py-0.5 shadow transition ${
              activeTurn('E') ? 'border-amber-400 gold-glow' : 'border-white/20'
            } ${isSpeakingSeat('E') ? 'speaking-ring' : ''}`}
          >
            <span id="voice-ind-E" className={`w-1.5 h-1.5 rounded-full ${voiceDotColor(seats?.E)}`} />
            <span className="text-[9px] sm:text-[10px] font-black text-amber-300">E</span>
            <span id="seat-name-E" className="text-[10px] sm:text-xs font-bold text-white truncate max-w-[42px] sm:max-w-[82px]">
              {seats?.E?.name || 'Empty'}
            </span>
            {contract?.dummy === 'E' && (
              <span className="text-[8px] px-1 rounded bg-emerald-600 text-white font-extrabold">DUM</span>
            )}
          </div>
          {phase !== 'WAITING' && (
            <div id="hand-container-E" className="flex flex-col items-end justify-center">
              {renderHand('E')}
            </div>
          )}
        </div>
      </div>

      {/* SOUTH HAND (Bottom Full-Width Fan with Large Stacked Top-Left Rank & Suit) */}
      <div className="flex flex-col items-center z-20 w-full flex-shrink-0 pt-0.5 px-1">
        <div className="flex items-center gap-1.5 mb-1">
          <div
            id="seat-badge-S"
            className={`flex items-center gap-1.5 bg-black/75 border rounded-full px-3 py-0.5 shadow transition ${
              activeTurn('S') ? 'border-amber-400 gold-glow' : 'border-amber-400/50'
            } ${isSpeakingSeat('S') ? 'speaking-ring' : ''}`}
          >
            <span id="voice-ind-S" className={`w-2 h-2 rounded-full ${voiceDotColor(seats?.S)}`} />
            <span className="text-[10px] font-black text-amber-300">S</span>
            <span id="seat-name-S" className="text-[11px] font-bold text-white">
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
        {phase !== 'WAITING' && (
          <div id="hand-container-S" className="flex justify-center items-end h-[88px] sm:h-[108px] lg:h-[118px] w-full">
            {renderHand('S')}
          </div>
        )}
      </div>
    </main>
  );
}
