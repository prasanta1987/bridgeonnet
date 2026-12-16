import React, { useEffect, useState } from 'react';
import { formatContractBadge, SEAT_NAMES } from '../engine/bridgeEngine';
import BiddingBox from './BiddingBox';
import PlayingCard from './PlayingCard';
import SummaryModal from './SummaryModal';
import WaitingSeatsModal from './WaitingSeatsModal';

function SeatBadge({ seat, info, contract, isTurn, isSpeaking, compact = false }) {
  const voiceColor =
    info?.voice === 'live' ? 'bg-emerald-400' : info?.voice === 'muted' ? 'bg-rose-500' : 'bg-slate-600';
  const roleLabel = contract?.declarer === seat ? 'DECL' : contract?.dummy === seat ? 'DUMMY' : null;

  if (compact) {
    return (
      <div
        id={`seat-badge-${seat}`}
        className={`seat-badge flex flex-col sm:flex-row items-center gap-0.5 sm:gap-1 bg-slate-950/90 border rounded-xl sm:rounded-full px-1.5 sm:px-2 py-0.5 sm:py-1 shadow text-center transition ${
          isTurn ? 'turn-active border-amber-400 gold-glow' : 'border-slate-700'
        } ${isSpeaking ? 'speaking-ring' : ''}`}
      >
        <div className="flex items-center gap-1">
          <span className={`w-2 h-2 rounded-full ${voiceColor}`} id={`voice-ind-${seat}`} />
          <span className="text-[10px] sm:text-[11px] font-bold text-amber-300">{seat}</span>
        </div>
        <span
          id={`seat-name-${seat}`}
          className="text-[10px] sm:text-xs font-semibold text-white truncate max-w-[54px] sm:max-w-[90px]"
        >
          {info ? info.name : 'Empty'}
        </span>
        {roleLabel && (
          <span id={`seat-role-${seat}`} className="text-[8px] sm:text-[9px] px-1 rounded bg-emerald-900/80 text-emerald-300">
            {roleLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      id={`seat-badge-${seat}`}
      className={`seat-badge flex items-center gap-1.5 bg-slate-950/95 border rounded-full px-2.5 sm:px-3 py-0.5 sm:py-1 shadow transition ${
        isTurn ? 'turn-active border-amber-400 gold-glow' : 'border-slate-700'
      } ${isSpeaking ? 'speaking-ring' : ''}`}
    >
      <span className={`w-2 h-2 rounded-full ${voiceColor}`} id={`voice-ind-${seat}`} />
      <span className="text-[11px] font-bold text-amber-300">{seat}</span>
      <span id={`seat-name-${seat}`} className="text-xs font-semibold text-white">
        {info ? info.name : 'Empty'}
      </span>
      {roleLabel && (
        <span id={`seat-role-${seat}`} className="text-[9px] px-1 py-0.2 rounded bg-emerald-900/90 text-emerald-300">
          {roleLabel}
        </span>
      )}
    </div>
  );
}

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

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isMobile = viewport.w < 640;
  const isCompactH = viewport.h < 720;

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
    lastBidsBySeat,
    canDouble,
    canRedouble,
    turnBannerText,
    lastHandSummary,
    scores
  } = viewState;

  const isPlayPhase = phase === 'PLAYING' || phase === 'DUMMY';
  const isCenterModalPhase = phase === 'WAITING' || phase === 'BIDDING' || phase === 'SUMMARY';
  const trickInProgress = (currentTrick?.length || 0) < 4;
  const leadSuit = currentTrick?.[0]?.card?.suit || null;
  const isLocalDeclarer = !isSpectator && contract?.declarer === 'S';
  const isLocalDummy = !isSpectator && contract?.dummy === 'S';

  const isSpeakingSeat = (seat) => {
    const uid = seats?.[seat]?.uid;
    return Boolean(uid && speakingByUid?.[uid]);
  };

  const renderHand = (seat) => {
    if (phase === 'WAITING') return null;
    const cards = hands?.[seat] || [];
    const isSouth = seat === 'S';
    const isDummySeat = Boolean(contract && contract.dummy === seat);
    const faceUp = (isSouth && !isSpectator) || (isDummySeat && dummyRevealed) || phase === 'SUMMARY';
    const localControlsSeat = !isSpectator && ((isSouth && !isLocalDummy) || (isDummySeat && isLocalDeclarer));
    const canPlay = isPlayPhase && trickInProgress && turn === seat && localControlsSeat;
    const hasLead = leadSuit ? cards.some((c) => c.suit === leadSuit) : false;
    const isSideSeat = seat === 'E' || seat === 'W';

    // Adaptive horizontal overlap so up to 13 cards stay centered on screen without clipping
    const southOverlap =
      cards.length > 10 ? (isMobile ? '-27px' : '-20px') : cards.length > 7 ? (isMobile ? '-22px' : '-16px') : '-12px';
    const northOverlap =
      cards.length > 10 ? (isMobile ? '-22px' : '-24px') : isMobile ? '-18px' : '-20px';
    const horizOverlap = isSouth ? southOverlap : northOverlap;

    return (
      <>
        {cards.map((card, idx) => {
          const ok = canPlay && (!leadSuit || !hasLead || card.suit === leadSuit);
          const marginStyle =
            seat === 'N' || seat === 'S'
              ? idx > 0
                ? { marginLeft: horizOverlap, zIndex: idx + 1 }
                : { zIndex: idx + 1 }
              : idx > 0
                ? {
                    marginTop: faceUp
                      ? isMobile || isCompactH
                        ? '-34px'
                        : '-30px'
                      : isMobile || isCompactH
                        ? '-22px'
                        : '-25px',
                    zIndex: idx + 1
                  }
                : { zIndex: idx + 1 };

          return (
            <PlayingCard
              key={`${card.suit}-${card.rank}-${idx}`}
              card={card}
              faceUp={faceUp}
              playable={ok}
              small={!isSouth && !isSideSeat}
              sideStack={isSideSeat}
              canClick={canPlay}
              onClick={canPlay ? (c) => onPlayCard(seat, c) : undefined}
              style={marginStyle}
            />
          );
        })}
        {isSideSeat && cards.length > 0 && (
          <span className="mt-1 px-1.5 py-0.2 rounded-full bg-slate-950/90 border border-amber-500/35 text-[9px] font-bold text-amber-200 shadow">
            {cards.length}
          </span>
        )}
      </>
    );
  };

  const trickCardFor = (seat) => (currentTrick || []).find((t) => t.seat === seat)?.card || null;
  const activeTurn = (s) => turn === s && phase !== 'WAITING' && phase !== 'SUMMARY';

  return (
    <main className="flex-1 min-h-0 flex flex-col items-center justify-center p-1 sm:p-2 lg:p-3 overflow-hidden">
      <div className="w-full max-w-6xl h-full min-h-0 flex flex-col justify-between gap-1 sm:gap-1.5">
        {/* Compact Top HUD Strip */}
        <div className="w-full grid grid-cols-3 gap-1 sm:gap-2.5 flex-shrink-0 z-20">
          <div className="bg-slate-950/85 border border-amber-500/30 rounded-xl px-2 py-1 flex items-center justify-between">
            <div>
              <div className="text-[9px] uppercase tracking-wider text-slate-400 leading-none">Contract</div>
              <div id="hud-contract" className="text-xs sm:text-sm font-bold text-amber-300 mt-0.5">
                {formatContractBadge(contract)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[9px] uppercase tracking-wider text-slate-400 leading-none">Declarer</div>
              <div id="hud-declarer" className="text-[11px] sm:text-xs font-semibold text-emerald-200 mt-0.5">
                {contract ? seats?.[contract.declarer]?.name || SEAT_NAMES[contract.declarer] : '—'}
              </div>
            </div>
          </div>

          <div className="bg-slate-950/85 border border-amber-500/30 rounded-xl px-2 py-1 flex items-center justify-between">
            <div>
              <div className="text-[9px] uppercase tracking-wider text-slate-400 leading-none">Dealer</div>
              <div id="hud-dealer" className="text-[11px] sm:text-xs font-bold text-white mt-0.5">
                {SEAT_NAMES[dealer] || 'North'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[9px] uppercase tracking-wider text-slate-400 leading-none">Vuln</div>
              <div id="hud-vuln" className="text-[11px] sm:text-xs font-bold text-rose-400 mt-0.5">
                {vulnerability || 'None'}
              </div>
            </div>
          </div>

          <div className="bg-slate-950/85 border border-amber-500/30 rounded-xl px-2 py-1 flex items-center justify-around">
            <div className="text-center">
              <div className="text-[9px] uppercase tracking-wider text-emerald-400 leading-none">NS Tricks</div>
              <div id="hud-ns-tricks" className="text-sm sm:text-base font-extrabold text-white mt-0.5">
                {tricksWon?.NS ?? 0}
              </div>
            </div>
            <div className="h-5 w-px bg-slate-700" />
            <div className="text-center">
              <div className="text-[9px] uppercase tracking-wider text-amber-400 leading-none">EW Tricks</div>
              <div id="hud-ew-tricks" className="text-sm sm:text-base font-extrabold text-white mt-0.5">
                {tricksWon?.EW ?? 0}
              </div>
            </div>
          </div>
        </div>

        {/* Felt Arena — Always centered and fills remaining viewport height */}
        <div className="felt-table w-full flex-1 min-h-0 rounded-2xl sm:rounded-[2rem] relative flex flex-col justify-between p-1.5 sm:p-2.5 lg:p-3 overflow-hidden">
          {/* NORTH SEAT */}
          <div className="flex flex-col items-center flex-shrink-0 z-20">
            <SeatBadge
              seat="N"
              info={seats?.N}
              contract={contract}
              isTurn={activeTurn('N')}
              isSpeaking={isSpeakingSeat('N')}
            />
            {phase !== 'WAITING' && (
              <div
                id="hand-container-N"
                className="mt-1 flex justify-center items-center max-w-full overflow-x-auto px-1"
              >
                {renderHand('N')}
              </div>
            )}
          </div>

          {/* MIDDLE ROW: WEST + CENTER + EAST */}
          <div className="flex-1 min-h-0 grid grid-cols-12 items-center gap-0.5 sm:gap-2 relative my-0.5">
            {/* WEST SEAT */}
            <div className="col-span-2 sm:col-span-2 flex flex-col items-center justify-center z-20 min-h-0">
              <SeatBadge
                seat="W"
                info={seats?.W}
                contract={contract}
                isTurn={activeTurn('W')}
                isSpeaking={isSpeakingSeat('W')}
                compact
              />
              {phase !== 'WAITING' && (
                <div
                  id="hand-container-W"
                  className="mt-1 flex flex-col items-center justify-center overflow-visible"
                >
                  {renderHand('W')}
                </div>
              )}
            </div>

            {/* CENTER ARENA (Trick slots during play) */}
            <div className="col-span-8 sm:col-span-8 h-full min-h-0 flex flex-col items-center justify-center relative">
              {isPlayPhase && (
                <div id="stage-playing" className="w-full h-full flex flex-col items-center justify-center relative">
                  <div
                    id="turn-banner"
                    className="mb-1.5 sm:mb-2 px-2.5 py-0.5 rounded-full bg-slate-950/85 border border-amber-400/40 text-[10px] sm:text-xs font-semibold text-amber-200 shadow text-center"
                  >
                    {turnBannerText || 'Waiting...'}
                  </div>

                  <div className="relative w-36 h-36 sm:w-48 sm:h-48 lg:w-52 lg:h-52 flex items-center justify-center">
                    <div
                      id="trick-slot-N"
                      className="absolute top-0 left-1/2 -translate-x-1/2 w-11 h-16 sm:w-14 sm:h-20 lg:w-16 lg:h-24 rounded-lg border border-dashed border-emerald-400/30 flex items-center justify-center"
                    >
                      {trickCardFor('N') && <PlayingCard card={trickCardFor('N')} small />}
                    </div>
                    <div
                      id="trick-slot-S"
                      className="absolute bottom-0 left-1/2 -translate-x-1/2 w-11 h-16 sm:w-14 sm:h-20 lg:w-16 lg:h-24 rounded-lg border border-dashed border-emerald-400/30 flex items-center justify-center"
                    >
                      {trickCardFor('S') && <PlayingCard card={trickCardFor('S')} small />}
                    </div>
                    <div
                      id="trick-slot-W"
                      className="absolute left-0 top-1/2 -translate-y-1/2 w-11 h-16 sm:w-14 sm:h-20 lg:w-16 lg:h-24 rounded-lg border border-dashed border-emerald-400/30 flex items-center justify-center"
                    >
                      {trickCardFor('W') && <PlayingCard card={trickCardFor('W')} small />}
                    </div>
                    <div
                      id="trick-slot-E"
                      className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-16 sm:w-14 sm:h-20 lg:w-16 lg:h-24 rounded-lg border border-dashed border-emerald-400/30 flex items-center justify-center"
                    >
                      {trickCardFor('E') && <PlayingCard card={trickCardFor('E')} small />}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* EAST SEAT */}
            <div className="col-span-2 sm:col-span-2 flex flex-col items-center justify-center z-20 min-h-0">
              <SeatBadge
                seat="E"
                info={seats?.E}
                contract={contract}
                isTurn={activeTurn('E')}
                isSpeaking={isSpeakingSeat('E')}
                compact
              />
              {phase !== 'WAITING' && (
                <div
                  id="hand-container-E"
                  className="mt-1 flex flex-col items-center justify-center overflow-visible"
                >
                  {renderHand('E')}
                </div>
              )}
            </div>

            {/* CENTER MODALS (Seats / Bidding / Summary) — Bounded strictly inside middle row so N & S hands remain 100% visible */}
            {isCenterModalPhase && (
              <div className="absolute inset-0 z-30 flex items-center justify-center px-1 sm:px-2 pointer-events-none">
                <div className="w-full max-w-[330px] sm:max-w-md max-h-full overflow-y-auto pointer-events-auto">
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
                      seats={seats}
                      isSpectator={isSpectator}
                      lastBidIndex={lastBidIndex}
                      lastBidsBySeat={lastBidsBySeat}
                      canDouble={canDouble}
                      canRedouble={canRedouble}
                      onBid={onBid}
                    />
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
              </div>
            )}
          </div>

          {/* SOUTH SEAT */}
          <div className="flex flex-col items-center flex-shrink-0 z-20 w-full">
            {phase !== 'WAITING' && (
              <div
                id="hand-container-S"
                className="mb-1 flex justify-center items-end w-full overflow-x-auto px-1 pt-2.5 sm:pt-3"
              >
                {renderHand('S')}
              </div>
            )}
            <SeatBadge
              seat="S"
              info={seats?.S}
              contract={contract}
              isTurn={activeTurn('S')}
              isSpeaking={isSpeakingSeat('S')}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
