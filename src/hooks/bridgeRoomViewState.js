import {
  analyzeBidding,
  canonicalToVisual,
  chooseBotBid,
  chooseBotCard,
  findMySeat,
  formatBidShort,
  isBidLegal,
  normArr,
  partnershipOf,
  SEATS,
  SUIT_SYMBOLS,
  visualToCanonical
} from '../engine/bridgeEngine';
import { chooseCallBreakBid, chooseCallBreakCard } from '../engine/callBreakEngine';
import { chooseHeartsBotCard, chooseHeartsPassCards } from '../engine/heartsEngine';

export const STORAGE_NAME_KEY = 'bridgeonnet_player_name';
export const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
export const SOLO_UID = 'solo_local_user';

export function buildTurnBannerText({
  gameType,
  phase,
  rotatedTrick,
  rotatedSeats,
  rotatedTurn,
  rotatedContract,
  rawTricks,
  rawTricksTaken,
  isSpectator
}) {
  if (gameType === 'CALLBREAK' && phase === 'PLAYING') {
    if (rotatedTrick.length === 4) {
      return 'Trick complete...';
    }
    const turnName = rotatedSeats[rotatedTurn]?.name || rotatedTurn;
    const leadSuit = rotatedTrick[0]?.card?.suit;
    const prefix = !isSpectator && rotatedTurn === 'S' ? 'Your Turn' : `Turn: ${turnName}`;
    return leadSuit ? `${prefix} — Follow ${SUIT_SYMBOLS[leadSuit]}` : `${prefix} — Lead card`;
  }

  if (gameType === 'HEARTS' && phase === 'PLAYING') {
    if (rotatedTrick.length === 4) {
      return 'Trick complete...';
    }
    const turnName = rotatedSeats[rotatedTurn]?.name || rotatedTurn;
    const leadSuit = rotatedTrick[0]?.card?.suit;
    const totalTricks = SEATS.reduce((sum, s) => sum + (rawTricksTaken[s] || 0), 0);
    const prefix =
      !isSpectator && rotatedTurn === 'S'
        ? totalTricks === 0 && rotatedTrick.length === 0
          ? 'Your Turn — Lead 2♣'
          : 'Your Turn'
        : `Turn: ${turnName}`;
    return leadSuit ? `${prefix} — Follow ${SUIT_SYMBOLS[leadSuit]}` : `${prefix} — Lead card`;
  }

  if (phase === 'PLAYING' || phase === 'DUMMY') {
    if (rotatedTrick.length === 4) {
      return 'Trick complete...';
    }
    const turnName = rotatedSeats[rotatedTurn]?.name || rotatedTurn;
    const leadSuit = rotatedTrick[0]?.card?.suit;
    const isDummyTurn = Boolean(rotatedContract && rotatedTurn === rotatedContract.dummy);
    const isOpeningLead = (rawTricks.NS || 0) + (rawTricks.EW || 0) === 0 && rotatedTrick.length === 0;
    const declarerName = rotatedContract
      ? rotatedSeats[rotatedContract.declarer]?.name || rotatedContract.declarer
      : '';
    const isYouActing =
      !isSpectator &&
      ((rotatedTurn === 'S' && rotatedContract?.dummy !== 'S') ||
        (isDummyTurn && rotatedContract?.declarer === 'S'));

    let prefix;
    if (isDummyTurn && rotatedContract?.declarer === 'S') {
      prefix = `Your Turn (Play Dummy: ${turnName})`;
    } else if (!isSpectator && rotatedTurn === 'S' && rotatedContract?.dummy === 'S') {
      prefix = `Dummy Turn (${declarerName} plays your hand)`;
    } else if (isYouActing) {
      prefix = isOpeningLead ? `Opening Lead (LHO of ${declarerName}): Your Turn` : 'Your Turn';
    } else {
      const actorLabel = isDummyTurn ? `${turnName} (Dummy)` : turnName;
      prefix = isOpeningLead
        ? `Opening Lead (LHO of ${declarerName}): ${actorLabel}`
        : `Turn: ${actorLabel}`;
    }

    return leadSuit ? `${prefix} — Follow ${SUIT_SYMBOLS[leadSuit]}` : `${prefix} — Lead any card`;
  }

  return '';
}

export function buildRoomViewState({ roomData, roomId, isSolo, myUid, localLogs = [] }) {
  if (!roomData) return null;
  const activeUid = isSolo ? SOLO_UID : myUid;
  const seats = roomData.seats || {};
  const mySeat = findMySeat(seats, activeUid);
  const perspectiveSeat = mySeat || 'S';
  const isSpectator = !mySeat;
  const voiceStates = roomData.voiceStates || {};
  const presence = roomData.presence || {};

  const rotatedSeats = {};
  const rotatedHands = {};
  SEATS.forEach((vSeat) => {
    const cSeat = visualToCanonical(vSeat, perspectiveSeat);
    const sInfo = seats[cSeat] || null;
    if (sInfo) {
      const vs = sInfo.uid ? voiceStates[sInfo.uid] : null;
      const voiceStatus = sInfo.isBot ? 'off' : vs?.connected ? (vs.muted ? 'muted' : 'live') : 'off';
      const isUserOnline = isSolo || sInfo.isBot ? true : Boolean(presence[sInfo.uid]);
      rotatedSeats[vSeat] = { ...sInfo, voice: voiceStatus, online: isUserOnline };
    } else {
      rotatedSeats[vSeat] = null;
    }
    rotatedHands[vSeat] = normArr(roomData.hands?.[cSeat]);
  });

  const rawContract = roomData.contract || null;
  const rotatedContract = rawContract
    ? {
        ...rawContract,
        declarer: canonicalToVisual(rawContract.declarer, perspectiveSeat),
        dummy: canonicalToVisual(rawContract.dummy, perspectiveSeat)
      }
    : null;

  const rotatedTrick = normArr(roomData.currentTrick).map((t) => ({
    seat: canonicalToVisual(t.seat, perspectiveSeat),
    card: t.card
  }));

  const rotatedLastTrick = roomData.lastTrick?.cards
    ? {
        winner: canonicalToVisual(roomData.lastTrick.winner, perspectiveSeat),
        cards: normArr(roomData.lastTrick.cards).map((t) => ({
          seat: canonicalToVisual(t.seat, perspectiveSeat),
          card: t.card
        }))
      }
    : null;

  const flipTeams = partnershipOf(perspectiveSeat) === 'EW';
  const rawTricks = roomData.tricksWon || { NS: 0, EW: 0 };
  const rotatedTricks = flipTeams
    ? { NS: rawTricks.EW || 0, EW: rawTricks.NS || 0 }
    : { NS: rawTricks.NS || 0, EW: rawTricks.EW || 0 };

  const rawScores = roomData.scores || { NS: 0, EW: 0 };
  const rotatedScores = flipTeams
    ? { NS: rawScores.EW || 0, EW: rawScores.NS || 0 }
    : { NS: rawScores.NS || 0, EW: rawScores.EW || 0 };

  let rotatedVuln = roomData.vulnerability || 'None';
  if (flipTeams) {
    if (rotatedVuln === 'NS') rotatedVuln = 'EW';
    else if (rotatedVuln === 'EW') rotatedVuln = 'NS';
  }

  const auction = analyzeBidding(roomData.bids);
  const rotatedLastBids = {};
  SEATS.forEach((vSeat) => {
    const cSeat = visualToCanonical(vSeat, perspectiveSeat);
    rotatedLastBids[vSeat] = auction.lastBySeat[cSeat] || '—';
  });

  const rotatedTurn = canonicalToVisual(roomData.turn, perspectiveSeat);
  const canDouble =
    !isSpectator &&
    roomData.phase === 'BIDDING' &&
    roomData.turn === mySeat &&
    isBidLegal({ type: 'DOUBLE' }, mySeat, auction);
  const canRedouble =
    !isSpectator &&
    roomData.phase === 'BIDDING' &&
    roomData.turn === mySeat &&
    isBidLegal({ type: 'REDOUBLE' }, mySeat, auction);

  const gameType =
    roomData.gameType === 'HEARTS'
      ? 'HEARTS'
      : roomData.gameType === 'CALLBREAK'
        ? 'CALLBREAK'
        : 'BRIDGE';
  const rawHandPoints = roomData.handPoints || {};
  const rawTricksTaken = roomData.tricksTaken || {};
  const rawPassSubs = roomData.passSubmissions || {};
  const rawCalls = roomData.calls || {};
  const rotatedHandPoints = {};
  const rotatedTricksTaken = {};
  const rotatedSeatScores = {};
  const rotatedPassSubmittedSeats = {};
  const rotatedCalls = {};

  SEATS.forEach((vSeat) => {
    const cSeat = visualToCanonical(vSeat, perspectiveSeat);
    rotatedHandPoints[vSeat] = rawHandPoints[cSeat] || 0;
    rotatedTricksTaken[vSeat] = rawTricksTaken[cSeat] || 0;
    rotatedSeatScores[vSeat] = roomData.scores?.[cSeat] || 0;
    rotatedPassSubmittedSeats[vSeat] = normArr(rawPassSubs[cSeat]).length === 3;
    rotatedCalls[vSeat] = rawCalls[cSeat] ?? null;
  });

  const turnBannerText = buildTurnBannerText({
    gameType,
    phase: roomData.phase,
    rotatedTrick,
    rotatedSeats,
    rotatedTurn,
    rotatedContract,
    rawTricks,
    rawTricksTaken,
    isSpectator
  });

  let rotatedSummary = roomData.lastHandSummary || null;
  if (gameType === 'CALLBREAK' && rotatedSummary) {
    const rotatedCallSummary = {};
    const rotatedTrickSummary = {};
    const rotatedDelta = {};
    const rotatedCumul = {};
    SEATS.forEach((vSeat) => {
      const cSeat = visualToCanonical(vSeat, perspectiveSeat);
      rotatedCallSummary[vSeat] = rotatedSummary.callsBySeat?.[cSeat] ?? 0;
      rotatedTrickSummary[vSeat] = rotatedSummary.tricksTakenBySeat?.[cSeat] ?? 0;
      rotatedDelta[vSeat] = rotatedSummary.deltaBySeat?.[cSeat] ?? 0;
      rotatedCumul[vSeat] = rotatedSummary.cumulativeBySeat?.[cSeat] ?? 0;
    });
    rotatedSummary = {
      ...rotatedSummary,
      winnerSeat: rotatedSummary.winnerSeat ? canonicalToVisual(rotatedSummary.winnerSeat, perspectiveSeat) : null,
      callsBySeat: rotatedCallSummary,
      tricksTakenBySeat: rotatedTrickSummary,
      deltaBySeat: rotatedDelta,
      cumulativeBySeat: rotatedCumul
    };
  } else if (gameType === 'HEARTS' && rotatedSummary) {
    const rotatedDelta = {};
    const rotatedCumul = {};
    SEATS.forEach((vSeat) => {
      const cSeat = visualToCanonical(vSeat, perspectiveSeat);
      rotatedDelta[vSeat] = rotatedSummary.deltaBySeat?.[cSeat] ?? 0;
      rotatedCumul[vSeat] = rotatedSummary.cumulativeBySeat?.[cSeat] ?? 0;
    });
    rotatedSummary = {
      ...rotatedSummary,
      shotMoonBy: rotatedSummary.shotMoonBy ? canonicalToVisual(rotatedSummary.shotMoonBy, perspectiveSeat) : null,
      winnerSeat: rotatedSummary.winnerSeat ? canonicalToVisual(rotatedSummary.winnerSeat, perspectiveSeat) : null,
      deltaBySeat: rotatedDelta,
      cumulativeBySeat: rotatedCumul
    };
  } else if (rotatedSummary?.breakdown) {
    const bd = rotatedSummary.breakdown;
    const flipPair = (arr) => (flipTeams ? [arr?.[1] || 0, arr?.[0] || 0] : [arr?.[0] || 0, arr?.[1] || 0]);
    const visDecl = canonicalToVisual(bd.declarerSeat, perspectiveSeat);
    const vulTag = bd.isVul ? 'Vul' : 'Non-Vul';
    const diffTag = bd.diff === 0 ? 'Made' : bd.diff > 0 ? `+${bd.diff}` : `${bd.diff}`;
    rotatedSummary = {
      ...rotatedSummary,
      breakdown: {
        ...bd,
        declarerSeat: visDecl,
        headerText: `Contract: ${bd.contractStr} ${visDecl} (${vulTag}) — ${bd.taken} Tricks (${diffTag})`,
        trickScore: flipPair(bd.trickScore),
        overtricks: flipPair(bd.overtricks),
        gameBonus: flipPair(bd.gameBonus),
        slamBonus: flipPair(bd.slamBonus),
        doubleBonus: flipPair(bd.doubleBonus),
        undertricks: flipPair(bd.undertricks),
        boardScore: flipPair(bd.boardScore),
        cumulativeScore: [rotatedScores.NS, rotatedScores.EW]
      }
    };
  }

  const rotatedBids = normArr(roomData.bids).map((b) => ({
    ...b,
    seat: canonicalToVisual(b.seat, perspectiveSeat),
    label: formatBidShort(b)
  }));

  return {
    roomCode: roomId,
    gameType,
    isHost: isSolo || roomData.hostUid === activeUid,
    phase: roomData.phase || 'WAITING',
    isSpectator,
    dealer: canonicalToVisual(roomData.dealer || 'N', perspectiveSeat),
    vulnerability: rotatedVuln,
    turn: rotatedTurn,
    dummyRevealed: Boolean(roomData.dummyRevealed),
    seats: rotatedSeats,
    contract: rotatedContract,
    hands: rotatedHands,
    currentTrick: rotatedTrick,
    lastTrick: rotatedLastTrick,
    tricksWon: rotatedTricks,
    tricksTaken: rotatedTricksTaken,
    handPoints: rotatedHandPoints,
    heartsBroken: Boolean(roomData.heartsBroken),
    passDir: roomData.passDir || 'LEFT',
    passSubmitted: Boolean(!isSpectator && normArr(rawPassSubs[mySeat]).length === 3),
    submittedPassCards: !isSpectator ? normArr(rawPassSubs[mySeat]) : [],
    passSubmittedSeats: rotatedPassSubmittedSeats,
    calls: rotatedCalls,
    roundNumber: roomData.roundNumber || Math.max(1, roomData.handNumber || 1),
    scores: gameType === 'HEARTS' || gameType === 'CALLBREAK' ? rotatedSeatScores : rotatedScores,
    lastBidIndex: auction.highestIdx,
    lastBidsBySeat: rotatedLastBids,
    bids: rotatedBids,
    canDouble,
    canRedouble,
    turnBannerText,
    lastHandSummary: rotatedSummary,
    logs: normArr(localLogs),
    voiceStates
  };
}

export function computeGameHint(room, activeUid) {
  if (!room) return null;
  const mySeat = findMySeat(room.seats, activeUid);
  if (!mySeat) return 'Join a seat to receive hints';

  if (room.gameType === 'CALLBREAK') {
    if (room.phase === 'BIDDING') {
      if (room.turn !== mySeat) return 'Wait for your turn to place a call';
      const suggestedCall = chooseCallBreakBid(room.hands?.[mySeat]);
      return `Suggested Call: ${suggestedCall}`;
    }
    if (room.phase === 'PLAYING') {
      if (room.turn !== mySeat) return 'Wait for your turn to play';
      const card = chooseCallBreakCard(room, mySeat);
      return card ? `Suggested Play: ${card.rank}${SUIT_SYMBOLS[card.suit]}` : null;
    }
    return 'Deal cards to start Call Break';
  }

  if (room.gameType === 'HEARTS') {
    if (room.phase === 'PASSING') {
      const picked = chooseHeartsPassCards(room.hands?.[mySeat]);
      return `Pass Hint: ${picked.map((c) => `${c.rank}${SUIT_SYMBOLS[c.suit]}`).join(' ')}`;
    }
    if (room.phase === 'PLAYING') {
      if (room.turn !== mySeat) return 'Wait for your turn to play';
      const card = chooseHeartsBotCard(room, mySeat);
      return card ? `Suggested Play: ${card.rank}${SUIT_SYMBOLS[card.suit]}` : null;
    }
    return 'Deal cards to start playing Bray';
  }

  if (room.phase === 'BIDDING') {
    if (room.turn !== mySeat) return 'Wait for your turn to bid';
    const suggestion = chooseBotBid(room, mySeat);
    return `Suggested Bid: ${formatBidShort(suggestion)}`;
  }

  if (room.phase === 'PLAYING' || room.phase === 'DUMMY') {
    const activeSeat = room.turn;
    const canAct =
      (activeSeat === mySeat && room.contract?.dummy !== mySeat) ||
      (activeSeat === room.contract?.dummy && room.contract?.declarer === mySeat);
    if (!canAct) return 'Wait for your turn to play';
    const card = chooseBotCard(room, activeSeat);
    if (!card) return null;
    const prefix = activeSeat === room.contract?.dummy ? 'Dummy Play' : 'Suggested Play';
    return `${prefix}: ${card.rank}${SUIT_SYMBOLS[card.suit]}`;
  }

  return 'Deal cards to start bidding';
}
