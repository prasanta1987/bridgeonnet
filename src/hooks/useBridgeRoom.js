import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import {
  endAt,
  get,
  onDisconnect,
  onValue,
  orderByChild,
  query,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update
} from 'firebase/database';
import { auth, db } from '../firebase/client';
import {
  analyzeBidding,
  applyPlayerLeaveToRoom,
  BOT_NAMES,
  calculateBridgeScore,
  chooseBotBid,
  chooseBotCard,
  createSortedHands,
  determineTrickWinner,
  findMySeat,
  generateRoomCode,
  hasHumanPlayers,
  isBidLegal,
  nextSeat,
  normArr,
  normalizeRoomCode,
  partnershipOf,
  SEATS,
  visualToCanonical,
  VULNS
} from '../engine/bridgeEngine';
import {
  calculateCallBreakHandResult,
  CALLBREAK_MAX_CALL,
  CALLBREAK_MIN_CALL,
  chooseCallBreakBid,
  chooseCallBreakCard,
  determineCallBreakTrickWinner,
  isCallBreakCardPlayable
} from '../engine/callBreakEngine';
import {
  calculateHeartsHandResult,
  cardPenaltyPoints,
  chooseHeartsBotCard,
  chooseHeartsPassCards,
  determineHeartsTrickWinner,
  findTwoOfClubsSeat,
  HEARTS_PASS_CYCLE,
  isHeartsCardPlayable,
  resolveHeartsPass
} from '../engine/heartsEngine';
import {
  appendRoomLogs,
  deriveRoomLogEvents,
  loadRoomLogs,
  pruneExpiredRoomLogs,
  removeRoomLogs,
  saveRoomLogs
} from '../utils/localRoomLogs';
import {
  buildRoomViewState,
  computeGameHint,
  ROOM_TTL_MS,
  SOLO_UID,
  STORAGE_NAME_KEY
} from './bridgeRoomViewState';

const CLEANUP_COOLDOWN_MS = 10 * 60 * 1000;
let authInitPromise = null;

function ensureAnonymousSignIn() {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  if (!authInitPromise) {
    authInitPromise = signInAnonymously(auth).catch((err) => {
      authInitPromise = null;
      throw err;
    });
  }
  return authInitPromise;
}

async function purgeRoomFromDbAndStorage(targetRoomId) {
  if (!targetRoomId) return;
  removeRoomLogs(targetRoomId);
  await Promise.all([
    remove(ref(db, `rooms/${targetRoomId}`)).catch(() => {}),
    remove(ref(db, `voiceRooms/${targetRoomId}`)).catch(() => {})
  ]);
}

async function cleanupStaleRooms() {
  try {
    const cutoff = Date.now() - ROOM_TTL_MS;
    const staleQuery = query(ref(db, 'rooms'), orderByChild('createdAt'), endAt(cutoff));
    const snap = await get(staleQuery);
    if (!snap.exists()) return;
    const tasks = [];
    snap.forEach((child) => {
      if (child.key) {
        tasks.push(purgeRoomFromDbAndStorage(child.key));
      } else {
        tasks.push(remove(child.ref).catch(() => {}));
      }
    });
    await Promise.all(tasks);
  } catch {
    // Index on createdAt optional; fallback single-room TTL check also runs in joinRoom/createRoom
  }
}

export function getRoomParam() {
  return new URLSearchParams(window.location.search).get('room');
}

export function useBridgeRoom(onToast) {
  const [myUid, setMyUid] = useState(null);
  const [isSolo, setIsSolo] = useState(false);
  const [roomId, setRoomId] = useState(() => {
    const param = getRoomParam();
    return param ? normalizeRoomCode(param) : '';
  });
  const [roomData, setRoomData] = useState(null);
  const [localLogs, setLocalLogs] = useState([]);
  const [view, setView] = useState('LOBBY');
  const [selectedGame, setSelectedGame] = useState('BRIDGE'); // 'BRIDGE' | 'HEARTS' | 'CALLBREAK'
  const [roomError, setRoomError] = useState('');
  const [playerName, setPlayerName] = useState(() => (localStorage.getItem(STORAGE_NAME_KEY) || '').trim());
  const [roomCodeInput, setRoomCodeInput] = useState(() => {
    const param = getRoomParam();
    return param ? normalizeRoomCode(param) : '';
  });

  const roomDataRef = useRef(null);
  roomDataRef.current = roomData;
  const localLogsRef = useRef([]);
  localLogsRef.current = localLogs;
  const prevLogStateRef = useRef(null);
  const lastRemoteCleanupAtRef = useRef(0);
  const isSoloRef = useRef(false);
  isSoloRef.current = isSolo;
  const roomUnsubRef = useRef(null);
  const infoConnectedUnsubRef = useRef(null);
  const presenceDbRef = useRef(null);
  const botTimerRef = useRef(null);
  const botActionKeyRef = useRef(null);
  const trickTimerRef = useRef(null);
  const trickKeyRef = useRef(null);
  const passOutTimerRef = useRef(null);
  const passOutKeyRef = useRef(null);
  const offlineSinceRef = useRef({});
  const graceTimerRef = useRef(null);
  const wasSeatedRef = useRef(false);
  const autoJoinAttemptedRef = useRef(false);

  const OFFLINE_GRACE_MS = 15000;

  const cleanupRoomListeners = useCallback(() => {
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }
    if (infoConnectedUnsubRef.current) {
      infoConnectedUnsubRef.current();
      infoConnectedUnsubRef.current = null;
    }
    if (presenceDbRef.current) {
      remove(presenceDbRef.current).catch(() => {});
      presenceDbRef.current = null;
    }
    clearTimeout(botTimerRef.current);
    clearTimeout(trickTimerRef.current);
    clearTimeout(passOutTimerRef.current);
    clearTimeout(graceTimerRef.current);
    offlineSinceRef.current = {};
    wasSeatedRef.current = false;
  }, []);

  const applyDealToRoom = (room, hands) => {
    const nextHandNumber = (room.handNumber || 0) + 1;
    if (room.gameType === 'HEARTS') {
      const passDir = HEARTS_PASS_CYCLE[(nextHandNumber - 1) % HEARTS_PASS_CYCLE.length];
      if (room.lastHandSummary?.matchFinished) {
        room.scores = { N: 0, E: 0, S: 0, W: 0 };
      } else {
        room.scores = room.scores || { N: 0, E: 0, S: 0, W: 0 };
      }
      room.handNumber = nextHandNumber;
      room.dealer = nextSeat(room.dealer || 'W');
      room.hands = hands;
      room.passDir = passDir;
      room.passSubmissions = {};
      room.heartsBroken = false;
      room.handPoints = { N: 0, E: 0, S: 0, W: 0 };
      room.tricksTaken = { N: 0, E: 0, S: 0, W: 0 };
      room.currentTrick = [];
      room.lastTrick = null;
      room.lastHandSummary = null;
      if (passDir === 'HOLD') {
        room.phase = 'PLAYING';
        room.turn = findTwoOfClubsSeat(hands);
      } else {
        room.phase = 'PASSING';
        room.turn = null;
      }
      return room;
    }

    if (room.gameType === 'CALLBREAK') {
      const roundReset = Boolean(room.lastHandSummary?.matchFinished);
      room.scores = roundReset ? { N: 0, E: 0, S: 0, W: 0 } : room.scores || { N: 0, E: 0, S: 0, W: 0 };
      const nextRound = roundReset ? 1 : (room.roundNumber || 0) + 1;
      const nextDealer = nextHandNumber === 1 ? 'N' : nextSeat(room.dealer || 'N');
      room.handNumber = nextHandNumber;
      room.roundNumber = nextRound;
      room.dealer = nextDealer;
      room.phase = 'BIDDING';
      room.turn = nextSeat(nextDealer);
      room.hands = hands;
      room.calls = {};
      room.tricksTaken = { N: 0, E: 0, S: 0, W: 0 };
      room.currentTrick = [];
      room.lastTrick = null;
      room.lastHandSummary = null;
      return room;
    }

    const nextDealer = nextHandNumber === 1 ? 'N' : nextSeat(room.dealer || 'N');
    const nextVuln = VULNS[(nextHandNumber - 1) % 4];
    room.phase = 'BIDDING';
    room.handNumber = nextHandNumber;
    room.dealer = nextDealer;
    room.vulnerability = nextVuln;
    room.turn = nextDealer;
    room.hands = hands;
    room.bids = [];
    room.contract = null;
    room.dummyRevealed = false;
    room.currentTrick = [];
    room.lastTrick = null;
    room.tricksWon = { NS: 0, EW: 0 };
    room.lastHandSummary = null;
    return room;
  };

  const dealNewHand = useCallback(async (targetRoomId = roomId) => {
    const activeRoom = roomDataRef.current;
    if (!activeRoom) return;
    if (!isSoloRef.current && activeRoom.phase === 'WAITING' && activeRoom.hostUid !== myUid) {
      onToast?.('Only the table host can deal the opening hand');
      return;
    }
    const seats = activeRoom.seats || {};
    if (!SEATS.every(s => seats[s]?.uid)) {
      onToast?.('4 players needed (or click Fill with Bots)');
      return;
    }

    const hands = createSortedHands();
    if (isSoloRef.current) {
      setRoomData((prev) => (prev ? applyDealToRoom({ ...prev }, hands) : prev));
      return;
    }

    if (!targetRoomId) return;
    await runTransaction(ref(db, `rooms/${targetRoomId}`), (room) => {
      if (!room) return null;
      return applyDealToRoom(room, hands);
    });
  }, [onToast, roomId]);

  const applyCallBreakBidToRoom = (room, seat, callVal) => {
    if (!room || room.gameType !== 'CALLBREAK' || room.phase !== 'BIDDING' || room.turn !== seat) return null;
    const num = Math.round(Number(callVal));
    if (!Number.isFinite(num) || num < CALLBREAK_MIN_CALL || num > CALLBREAK_MAX_CALL) return null;

    const calls = { ...(room.calls || {}), [seat]: num };
    room.calls = calls;

    const allCalled = SEATS.every((s) => Number.isFinite(Number(calls[s])) && Number(calls[s]) >= CALLBREAK_MIN_CALL);
    if (allCalled) {
      room.phase = 'PLAYING';
      room.turn = nextSeat(room.dealer || 'N');
    } else {
      room.turn = nextSeat(seat);
    }
    return room;
  };

  const applyBidToRoom = (room, seat, bid) => {
    if (room?.gameType === 'CALLBREAK') {
      return applyCallBreakBidToRoom(room, seat, bid);
    }
    if (!room || room.phase !== 'BIDDING' || room.turn !== seat) return null;
    const bids = normArr(room.bids);
    const auction = analyzeBidding(bids);
    if (!isBidLegal(bid, seat, auction)) return null;

    const entry = { seat, ...bid };
    bids.push(entry);
    room.bids = bids;

    const updatedAuction = analyzeBidding(bids);
    if (updatedAuction.passedOut) {
      room.turn = null;
    } else if (updatedAuction.auctionClosed && updatedAuction.contract) {
      room.contract = updatedAuction.contract;
      room.phase = 'PLAYING';
      room.dummyRevealed = false;
      room.currentTrick = [];
      room.tricksWon = { NS: 0, EW: 0 };
      room.turn = nextSeat(updatedAuction.contract.declarer);
    } else {
      room.turn = nextSeat(seat);
    }
    return room;
  };

  const submitBid = useCallback(async (seat, bid, targetRoomId = roomId) => {
    if (isSoloRef.current) {
      setRoomData((prev) => {
        if (!prev) return prev;
        const updated = applyBidToRoom({ ...prev }, seat, bid);
        return updated || prev;
      });
      return;
    }

    if (!targetRoomId) return;
    await runTransaction(ref(db, `rooms/${targetRoomId}`), (room) => {
      if (!room) return null;
      const updated = applyBidToRoom(room, seat, bid);
      return updated || undefined;
    });
  }, [roomId]);

  const applyPlayCardToRoom = (room, seat, card) => {
    if (!room || (room.phase !== 'PLAYING' && room.phase !== 'DUMMY')) return null;
    if (room.turn !== seat) return null;
    const trick = normArr(room.currentTrick);
    if (trick.length >= 4) return null;

    const hand = normArr(room.hands?.[seat]);
    const cardIdx = hand.findIndex(c => c.suit === card.suit && c.rank === card.rank);
    if (cardIdx === -1) return null;

    if (room.gameType === 'CALLBREAK') {
      if (!isCallBreakCardPlayable(card, hand, trick)) return null;

      const nextHand = hand.slice();
      nextHand.splice(cardIdx, 1);
      room.hands = { ...(room.hands || {}), [seat]: nextHand };
      trick.push({ seat, card });
      room.currentTrick = trick;
      room.turn = trick.length < 4 ? nextSeat(seat) : null;
      return room;
    }

    if (room.gameType === 'HEARTS') {
      const tricksPlayed = SEATS.reduce((sum, s) => sum + (room.tricksTaken?.[s] || 0), 0);
      if (!isHeartsCardPlayable(card, hand, trick, tricksPlayed, Boolean(room.heartsBroken))) return null;

      const nextHand = hand.slice();
      nextHand.splice(cardIdx, 1);
      room.hands = { ...(room.hands || {}), [seat]: nextHand };
      trick.push({ seat, card });
      room.currentTrick = trick;

      if (card.suit === 'H' && !room.heartsBroken) {
        room.heartsBroken = true;
      }
      room.turn = trick.length < 4 ? nextSeat(seat) : null;
      return room;
    }

    if (trick.length > 0) {
      const leadSuit = trick[0].card.suit;
      const hasLead = hand.some(c => c.suit === leadSuit);
      if (hasLead && card.suit !== leadSuit) return null;
    }

    const nextHand = hand.slice();
    nextHand.splice(cardIdx, 1);
    room.hands = { ...(room.hands || {}), [seat]: nextHand };
    trick.push({ seat, card });
    room.currentTrick = trick;

    const totalTricksPlayed = (room.tricksWon?.NS || 0) + (room.tricksWon?.EW || 0);
    if (totalTricksPlayed === 0 && trick.length === 1) {
      room.dummyRevealed = true;
    }

    room.turn = trick.length < 4 ? nextSeat(seat) : null;
    return room;
  };

  const submitPlayCard = useCallback(async (seat, card, targetRoomId = roomId) => {
    if (isSoloRef.current) {
      setRoomData((prev) => {
        if (!prev) return prev;
        const updated = applyPlayCardToRoom({ ...prev }, seat, card);
        return updated || prev;
      });
      return;
    }

    if (!targetRoomId) return;
    await runTransaction(ref(db, `rooms/${targetRoomId}`), (room) => {
      if (!room) return null;
      const updated = applyPlayCardToRoom(room, seat, card);
      return updated || undefined;
    });
  }, [roomId]);

  const applyTrickResolutionToRoom = (room, expectedKey) => {
    if (!room || (room.phase !== 'PLAYING' && room.phase !== 'DUMMY')) return null;
    const trick = normArr(room.currentTrick);
    if (trick.length !== 4) return null;

    if (room.gameType === 'CALLBREAK') {
      const playedCount = SEATS.reduce((sum, s) => sum + (room.tricksTaken?.[s] || 0), 0);
      const key = `${room.handNumber}_${playedCount}_${trick.map(t => t.seat + t.card.suit + t.card.rank).join(',')}`;
      if (key !== expectedKey) return null;

      const winner = determineCallBreakTrickWinner(trick);
      room.tricksTaken = { ...(room.tricksTaken || { N: 0, E: 0, S: 0, W: 0 }) };
      room.tricksTaken[winner] = (room.tricksTaken[winner] || 0) + 1;
      room.lastTrick = { winner, cards: trick.map((t) => ({ seat: t.seat, card: t.card })) };
      room.currentTrick = [];

      if (playedCount + 1 >= 13) {
        const res = calculateCallBreakHandResult(
          room.calls,
          room.tricksTaken,
          room.scores,
          room.roundNumber || 1,
          room.seats
        );
        room.scores = res.cumulativeBySeat;
        room.lastHandSummary = res;
        room.phase = 'SUMMARY';
        room.turn = null;
      } else {
        room.turn = winner;
      }
      return room;
    }

    if (room.gameType === 'HEARTS') {
      const playedCount = SEATS.reduce((sum, s) => sum + (room.tricksTaken?.[s] || 0), 0);
      const key = `${room.handNumber}_${playedCount}_${trick.map(t => t.seat + t.card.suit + t.card.rank).join(',')}`;
      if (key !== expectedKey) return null;

      const winner = determineHeartsTrickWinner(trick);
      const trickPts = trick.reduce((s, t) => s + cardPenaltyPoints(t.card), 0);
      room.tricksTaken = { ...(room.tricksTaken || { N: 0, E: 0, S: 0, W: 0 }) };
      room.tricksTaken[winner] = (room.tricksTaken[winner] || 0) + 1;
      room.handPoints = { ...(room.handPoints || { N: 0, E: 0, S: 0, W: 0 }) };
      room.handPoints[winner] = (room.handPoints[winner] || 0) + trickPts;
      room.lastTrick = { winner, cards: trick.map((t) => ({ seat: t.seat, card: t.card })) };
      room.currentTrick = [];

      if (playedCount + 1 >= 13) {
        const res = calculateHeartsHandResult(room.handPoints, room.scores, room.seats);
        room.scores = res.cumulativeBySeat;
        room.lastHandSummary = {
          headline: res.headline,
          shotMoonBy: res.shotMoonBy,
          matchFinished: res.matchFinished,
          winnerSeat: res.winnerSeat,
          deltaBySeat: res.deltaBySeat,
          cumulativeBySeat: res.cumulativeBySeat
        };
        room.phase = 'SUMMARY';
        room.turn = null;
      } else {
        room.turn = winner;
      }
      return room;
    }

    const key = `${room.handNumber}_${(room.tricksWon?.NS || 0) + (room.tricksWon?.EW || 0)}_${trick
      .map(t => t.seat + t.card.suit + t.card.rank)
      .join(',')}`;
    if (key !== expectedKey) return null;

    const winner = determineTrickWinner(trick, room.contract?.denom || 'NT');
    const winSide = partnershipOf(winner);
    room.tricksWon = { ...(room.tricksWon || { NS: 0, EW: 0 }) };
    room.tricksWon[winSide] = (room.tricksWon[winSide] || 0) + 1;
    room.lastTrick = {
      winner,
      cards: trick.map((t) => ({ seat: t.seat, card: t.card }))
    };
    room.currentTrick = [];

    if ((room.tricksWon.NS || 0) + (room.tricksWon.EW || 0) >= 13) {
      const scoreResult = calculateBridgeScore(room.contract, room.tricksWon, room.vulnerability, room.seats);
      room.scores = { ...(room.scores || { NS: 0, EW: 0 }) };
      room.scores[scoreResult.awardSide] = (room.scores[scoreResult.awardSide] || 0) + scoreResult.points;
      room.lastHandSummary = {
        headline: scoreResult.headline,
        details: scoreResult.details,
        breakdown: scoreResult.breakdown
      };
      room.phase = 'SUMMARY';
      room.turn = null;
    } else {
      room.turn = winner;
    }
    return room;
  };

  const applyHeartsPassToRoom = (room, seat, cards) => {
    if (!room || room.gameType !== 'HEARTS' || room.phase !== 'PASSING') return null;
    const cleanCards = normArr(cards).slice(0, 3);
    if (cleanCards.length !== 3) return null;

    room.passSubmissions = { ...(room.passSubmissions || {}), [seat]: cleanCards };

    if (SEATS.every((s) => normArr(room.passSubmissions[s]).length === 3)) {
      room.hands = resolveHeartsPass(room.hands, room.passSubmissions, room.passDir || 'LEFT');
      room.passSubmissions = {};
      room.phase = 'PLAYING';
      room.turn = findTwoOfClubsSeat(room.hands);
    }
    return room;
  };

  const submitHeartsPass = useCallback(async (cards, targetRoomId = roomId) => {
    const activeUid = isSoloRef.current ? SOLO_UID : myUid;
    const mySeat = findMySeat(roomDataRef.current?.seats, activeUid);
    if (!mySeat) return;

    if (isSoloRef.current) {
      setRoomData((prev) => {
        if (!prev) return prev;
        const updated = applyHeartsPassToRoom({ ...prev }, mySeat, cards);
        return updated || prev;
      });
      return;
    }

    if (!targetRoomId) return;
    await runTransaction(ref(db, `rooms/${targetRoomId}`), (room) => {
      if (!room) return null;
      const updated = applyHeartsPassToRoom(room, mySeat, cards);
      return updated || undefined;
    });
  }, [myUid, roomId]);

  const autoSubmitHeartsBotPasses = useCallback(async (targetRoomId) => {
    if (isSoloRef.current) {
      setRoomData((prev) => {
        if (!prev || prev.gameType !== 'HEARTS' || prev.phase !== 'PASSING') return prev;
        let next = { ...prev, passSubmissions: { ...(prev.passSubmissions || {}) } };
        let changed = false;
        for (const s of SEATS) {
          if (next.seats?.[s]?.isBot && normArr(next.passSubmissions[s]).length !== 3) {
            const picked = chooseHeartsPassCards(next.hands?.[s]);
            const updated = applyHeartsPassToRoom(next, s, picked);
            if (updated) {
              next = updated;
              changed = true;
            }
          }
        }
        return changed ? next : prev;
      });
      return;
    }

    if (!targetRoomId) return;
    await runTransaction(ref(db, `rooms/${targetRoomId}`), (room) => {
      if (!room || room.gameType !== 'HEARTS' || room.phase !== 'PASSING') return;
      let changed = false;
      for (const s of SEATS) {
        if (room.seats?.[s]?.isBot && normArr(room.passSubmissions?.[s]).length !== 3) {
          const picked = chooseHeartsPassCards(room.hands?.[s]);
          if (applyHeartsPassToRoom(room, s, picked)) changed = true;
        }
      }
      return changed ? room : undefined;
    });
  }, []);

  const resolveCompletedTrick = useCallback(async (targetRoomId, expectedKey) => {
    if (isSoloRef.current) {
      setRoomData((prev) => {
        if (!prev) return prev;
        const updated = applyTrickResolutionToRoom({ ...prev }, expectedKey);
        return updated || prev;
      });
      return;
    }

    await runTransaction(ref(db, `rooms/${targetRoomId}`), (room) => {
      if (!room) return null;
      const updated = applyTrickResolutionToRoom(room, expectedKey);
      return updated || undefined;
    });
  }, []);

  const vacateExpiredOfflineSeats = useCallback(async (targetRoomId, targetUids) => {
    if (!targetRoomId || !targetUids?.length) return;
    const expiredSet = new Set(targetUids);
    const txResult = await runTransaction(ref(db, `rooms/${targetRoomId}`), (room) => {
      if (!room) return null;
      const presence = room.presence || {};
      room.seats = room.seats || {};
      let changed = false;
      for (const s of SEATS) {
        const seatInfo = room.seats[s];
        if (seatInfo && !seatInfo.isBot && seatInfo.uid && expiredSet.has(seatInfo.uid) && !presence[seatInfo.uid]) {
          room.seats[s] = null;
          changed = true;
        }
      }
      if (!changed) return undefined;
      return hasHumanPlayers(room.seats) ? room : null;
    });
    if (txResult.committed && !txResult.snapshot.exists()) {
      await purgeRoomFromDbAndStorage(targetRoomId);
    }
  }, []);

  const handleHostAutomation = useCallback((targetRoomId, room, uid) => {
    if (!uid || !room) return;
    if (!isSoloRef.current) {
      const presence = room.presence || {};
      const now = Date.now();
      const seatedHumans = SEATS.map((s) => room.seats?.[s]).filter((p) => p && !p.isBot && p.uid);

      // Track offline timestamps for every seated human so grace period survives transient app switches
      for (const p of seatedHumans) {
        if (presence[p.uid] || p.uid === uid) {
          delete offlineSinceRef.current[p.uid];
        } else if (!offlineSinceRef.current[p.uid]) {
          offlineSinceRef.current[p.uid] = now;
        }
      }

      const creatorSeated = room.creatorUid ? Boolean(findMySeat(room.seats, room.creatorUid)) : false;
      // Restore original room creator as host whenever seated and online
      if (room.creatorUid === uid && creatorSeated && room.hostUid !== uid) {
        update(ref(db, `rooms/${targetRoomId}`), { hostUid: uid }).catch(() => {});
        return;
      }

      const hostOnline = room.hostUid && Boolean(presence[room.hostUid]);
      const hostOfflineAt = room.hostUid ? offlineSinceRef.current[room.hostUid] : null;
      const hostGraceExpired = Boolean(hostOfflineAt && now - hostOfflineAt >= OFFLINE_GRACE_MS);
      const hostSeated = room.hostUid ? Boolean(findMySeat(room.seats, room.hostUid)) : false;
      const onlineSeated = seatedHumans.filter((p) => Boolean(presence[p.uid]));

      // Transfer hostUid if host left their seat, or crashed mid-game past the 15s grace period
      if (!hostOnline && (!hostSeated || (room.phase !== 'WAITING' && hostGraceExpired))) {
        if (onlineSeated.length > 0 && onlineSeated[0].uid === uid) {
          update(ref(db, `rooms/${targetRoomId}`), { hostUid: uid }).catch(() => {});
          return;
        }
      }

      if (!hostOnline && hostSeated && room.phase !== 'WAITING' && !hostGraceExpired && onlineSeated[0]?.uid === uid) {
        clearTimeout(graceTimerRef.current);
        const waitMs = Math.max(250, OFFLINE_GRACE_MS - (now - (hostOfflineAt || now)));
        graceTimerRef.current = setTimeout(() => {
          const latest = roomDataRef.current;
          if (latest) handleHostAutomation(targetRoomId, latest, uid);
        }, waitMs);
      }

      // Host vacates any seated human who stays offline longer than the 15s grace period
      if (room.hostUid === uid) {
        const offlinePeers = seatedHumans.filter((p) => !presence[p.uid] && p.uid !== uid);
        const expiredUids = offlinePeers
          .filter((p) => offlineSinceRef.current[p.uid] && now - offlineSinceRef.current[p.uid] >= OFFLINE_GRACE_MS)
          .map((p) => p.uid);

        if (expiredUids.length > 0) {
          expiredUids.forEach((u) => delete offlineSinceRef.current[u]);
          vacateExpiredOfflineSeats(targetRoomId, expiredUids);
          return;
        }

        clearTimeout(graceTimerRef.current);
        if (offlinePeers.length > 0) {
          const nextDueMs = Math.min(
            ...offlinePeers.map((p) => Math.max(250, OFFLINE_GRACE_MS - (now - (offlineSinceRef.current[p.uid] || now))))
          );
          graceTimerRef.current = setTimeout(() => {
            const latest = roomDataRef.current;
            if (latest) handleHostAutomation(targetRoomId, latest, uid);
          }, nextDueMs);
        }
      }
    }

    if (room.hostUid !== uid) return;

    if (room.phase === 'BIDDING' && room.gameType !== 'CALLBREAK') {
      const bids = normArr(room.bids);
      const auction = analyzeBidding(bids);
      if (auction.passedOut) {
        const pKey = `${room.handNumber}_passed_out`;
        if (passOutKeyRef.current !== pKey) {
          passOutKeyRef.current = pKey;
          clearTimeout(passOutTimerRef.current);
          passOutTimerRef.current = setTimeout(() => {
            passOutKeyRef.current = null;
            dealNewHand(targetRoomId);
          }, 1400);
        }
        return;
      }
    }

    if (room.gameType === 'HEARTS' && room.phase === 'PASSING') {
      const missingBotPass = SEATS.some(
        (s) => room.seats?.[s]?.isBot && normArr(room.passSubmissions?.[s]).length !== 3
      );
      if (missingBotPass) {
        const pKey = `${room.handNumber}_hearts_bot_pass`;
        if (botActionKeyRef.current !== pKey) {
          botActionKeyRef.current = pKey;
          clearTimeout(botTimerRef.current);
          botTimerRef.current = setTimeout(() => {
            botActionKeyRef.current = null;
            autoSubmitHeartsBotPasses(targetRoomId);
          }, 450);
        }
      }
      return;
    }

    if (room.phase === 'PLAYING' || room.phase === 'DUMMY') {
      const trick = normArr(room.currentTrick);
      if (trick.length === 4) {
        const playedSoFar =
          room.gameType === 'HEARTS' || room.gameType === 'CALLBREAK'
            ? SEATS.reduce((sum, s) => sum + (room.tricksTaken?.[s] || 0), 0)
            : (room.tricksWon?.NS || 0) + (room.tricksWon?.EW || 0);
        const tKey = `${room.handNumber}_${playedSoFar}_${trick
          .map(t => t.seat + t.card.suit + t.card.rank)
          .join(',')}`;
        if (trickKeyRef.current !== tKey) {
          trickKeyRef.current = tKey;
          clearTimeout(trickTimerRef.current);
          trickTimerRef.current = setTimeout(() => {
            trickKeyRef.current = null;
            resolveCompletedTrick(targetRoomId, tKey);
          }, 1300);
        }
        return;
      }
    }

    if (!room.turn) return;
    const turnSeat = room.turn;
    const seatInfo = room.seats?.[turnSeat];
    const isBotTurn = Boolean(seatInfo?.isBot);
    const isDummyByBotDeclarer =
      room.gameType === 'BRIDGE' &&
      (room.phase === 'PLAYING' || room.phase === 'DUMMY') &&
      room.contract?.dummy === turnSeat &&
      Boolean(room.seats?.[room.contract.declarer]?.isBot);

    if (room.phase === 'BIDDING' && isBotTurn) {
      const bidCount =
        room.gameType === 'CALLBREAK'
          ? Object.keys(room.calls || {}).length
          : normArr(room.bids).length;
      const bKey = `${room.handNumber}_bid_${bidCount}_${turnSeat}`;
      if (botActionKeyRef.current !== bKey) {
        botActionKeyRef.current = bKey;
        clearTimeout(botTimerRef.current);
        botTimerRef.current = setTimeout(() => {
          botActionKeyRef.current = null;
          const latest = roomDataRef.current;
          if (latest && latest.phase === 'BIDDING' && latest.turn === turnSeat) {
            const bidChoice =
              latest.gameType === 'CALLBREAK'
                ? chooseCallBreakBid(latest.hands?.[turnSeat])
                : chooseBotBid(latest, turnSeat);
            submitBid(turnSeat, bidChoice, targetRoomId);
          }
        }, 550);
      }
    } else if ((room.phase === 'PLAYING' || room.phase === 'DUMMY') && (isBotTurn || isDummyByBotDeclarer)) {
      const humanDeclarerOnBotDummy =
        room.gameType === 'BRIDGE' &&
        room.contract?.dummy === turnSeat &&
        !room.seats?.[room.contract.declarer]?.isBot;
      if (humanDeclarerOnBotDummy) return;

      const trickLen = normArr(room.currentTrick).length;
      const playedCount =
        room.gameType === 'HEARTS' || room.gameType === 'CALLBREAK'
          ? SEATS.reduce((sum, s) => sum + (room.tricksTaken?.[s] || 0), 0)
          : (room.tricksWon?.NS || 0) + (room.tricksWon?.EW || 0);
      const cKey = `${room.handNumber}_play_${playedCount}_${trickLen}_${turnSeat}`;
      if (botActionKeyRef.current !== cKey) {
        botActionKeyRef.current = cKey;
        clearTimeout(botTimerRef.current);
        botTimerRef.current = setTimeout(() => {
          botActionKeyRef.current = null;
          const latest = roomDataRef.current;
          if (latest && (latest.phase === 'PLAYING' || latest.phase === 'DUMMY') && latest.turn === turnSeat) {
            const card =
              latest.gameType === 'HEARTS'
                ? chooseHeartsBotCard(latest, turnSeat)
                : latest.gameType === 'CALLBREAK'
                  ? chooseCallBreakCard(latest, turnSeat)
                  : chooseBotCard(latest, turnSeat);
            if (card) submitPlayCard(turnSeat, card, targetRoomId);
          }
        }, 650);
      }
    }
  }, [autoSubmitHeartsBotPasses, dealNewHand, resolveCompletedTrick, submitBid, submitPlayCard]);

  const subscribeToRoom = useCallback((targetRoomId, uid) => {
    cleanupRoomListeners();
    setIsSolo(false);
    setRoomId(targetRoomId);
    setView('GAME');
    setLocalLogs(loadRoomLogs(targetRoomId));

    const pRef = ref(db, `rooms/${targetRoomId}/presence/${uid}`);
    presenceDbRef.current = pRef;
    onDisconnect(pRef).remove();
    set(pRef, { online: true, updatedAt: serverTimestamp() });

    infoConnectedUnsubRef.current = onValue(ref(db, '.info/connected'), (connSnap) => {
      if (connSnap.val() === true) {
        onDisconnect(pRef).remove();
        set(pRef, { online: true, updatedAt: serverTimestamp() });
      }
    });

    roomUnsubRef.current = onValue(ref(db, `rooms/${targetRoomId}`), (snapshot) => {
      if (!snapshot.exists()) {
        const msg = `Room "${targetRoomId}" is no longer available.`;
        removeRoomLogs(targetRoomId);
        remove(ref(db, `voiceRooms/${targetRoomId}`)).catch(() => {});
        setRoomError(msg);
        onToast?.(msg);
        setView('LOBBY');
        setRoomData(null);
        setLocalLogs([]);
        return;
      }
      setRoomError('');
      const val = snapshot.val();
      const mySeatNow = findMySeat(val.seats, uid);
      if (mySeatNow) {
        wasSeatedRef.current = true;
      } else if (wasSeatedRef.current && val.hostUid !== uid) {
        // Player was removed by host or disconnected past grace period — free connection and return to lobby
        cleanupRoomListeners();
        setIsSolo(false);
        setRoomData(null);
        setLocalLogs([]);
        setRoomId('');
        setView('LOBBY');
        window.history.replaceState(null, '', window.location.pathname);
        const msg = 'You were removed from the table so another player can join.';
        setRoomError(msg);
        onToast?.(msg);
        return;
      }
      setRoomData(val);
      handleHostAutomation(targetRoomId, val, uid);
    });
  }, [cleanupRoomListeners, handleHostAutomation, onToast]);

  const createRoom = useCallback(async () => {
    setRoomError('');
    let uid = myUid;
    if (!uid) {
      try {
        const cred = await ensureAnonymousSignIn();
        uid = cred?.uid || auth.currentUser?.uid || null;
        if (uid) setMyUid(uid);
      } catch {
        const msg = 'Connecting to server failed — please retry in a moment.';
        setRoomError(msg);
        onToast?.(msg);
        return;
      }
    }
    if (!uid) {
      const msg = 'Connecting to server... please try again.';
      setRoomError(msg);
      onToast?.(msg);
      return;
    }

    const cleanName = playerName.trim() || 'Host';
    setPlayerName(cleanName);
    localStorage.setItem(STORAGE_NAME_KEY, cleanName);

    try {
      let newRoomId = generateRoomCode();
      for (let i = 0; i < 5; i++) {
        const snap = await get(ref(db, `rooms/${newRoomId}`));
        if (!snap.exists()) break;
        const existing = snap.val();
        if (existing?.createdAt && Date.now() - existing.createdAt > ROOM_TTL_MS) {
          await purgeRoomFromDbAndStorage(newRoomId);
          break;
        }
        newRoomId = generateRoomCode();
      }

      const isHearts = selectedGame === 'HEARTS';
      const isCallBreak = selectedGame === 'CALLBREAK';
      const initialRoom = {
        gameType: selectedGame,
        creatorUid: uid,
        hostUid: uid,
        createdAt: serverTimestamp(),
        phase: 'WAITING',
        handNumber: 0,
        roundNumber: 0,
        dealer: 'W',
        vulnerability: 'None',
        turn: 'N',
        seats: {
          N: { uid, name: cleanName, isBot: false },
          E: null,
          S: null,
          W: null
        },
        hands: { N: [], E: [], S: [], W: [] },
        bids: [],
        calls: {},
        contract: null,
        dummyRevealed: false,
        currentTrick: [],
        tricksWon: { NS: 0, EW: 0 },
        tricksTaken: { N: 0, E: 0, S: 0, W: 0 },
        handPoints: { N: 0, E: 0, S: 0, W: 0 },
        heartsBroken: false,
        scores: isHearts || isCallBreak ? { N: 0, E: 0, S: 0, W: 0 } : { NS: 0, EW: 0 },
        lastHandSummary: null
      };

      await set(ref(db, `rooms/${newRoomId}`), initialRoom);
      const createdLabel = isHearts ? 'Bray (Hearts)' : isCallBreak ? 'Call Break' : 'Bridge';
      saveRoomLogs(newRoomId, [`${cleanName} created ${createdLabel} table ${newRoomId}.`]);
      window.history.replaceState(null, '', `?room=${newRoomId}`);
      setRoomCodeInput(newRoomId);
      subscribeToRoom(newRoomId, uid);
      onToast?.(`Room ${newRoomId} created!`);
    } catch (err) {
      console.error('Create room failed:', err);
      const msg = `Failed to create room (${err?.code || 'network error'}).`;
      setRoomError(msg);
      onToast?.(msg);
    }
  }, [myUid, onToast, playerName, selectedGame, subscribeToRoom]);

  const joinRoom = useCallback(async (overrideCode, uidOverride, nameOverride) => {
    setRoomError('');
    let uid = uidOverride || myUid;
    if (!uid) {
      try {
        const cred = await ensureAnonymousSignIn();
        uid = cred?.uid || auth.currentUser?.uid || null;
        if (uid) setMyUid(uid);
      } catch {
        const msg = 'Connecting to server failed — please retry in a moment.';
        setRoomError(msg);
        onToast?.(msg);
        return;
      }
    }
    if (!uid) {
      const msg = 'Connecting to server... please try again.';
      setRoomError(msg);
      onToast?.(msg);
      return;
    }

    const cleanRoom = normalizeRoomCode(overrideCode ?? roomCodeInput);
    if (!cleanRoom) {
      const msg = 'Enter a valid 6-digit room code (e.g. 482910).';
      setRoomError(msg);
      onToast?.(msg);
      return;
    }
    const cleanName = (nameOverride ?? playerName).trim();
    if (!cleanName) {
      const msg = 'Please enter your display name first.';
      setRoomError(msg);
      onToast?.(msg);
      return;
    }
    localStorage.setItem(STORAGE_NAME_KEY, cleanName);

    try {
      const roomRef = ref(db, `rooms/${cleanRoom}`);
      const snap = await get(roomRef);
      if (!snap.exists()) {
        const msg = `Room "${cleanRoom}" is not available or does not exist.`;
        setRoomError(msg);
        onToast?.(msg);
        return;
      }
      const snapVal = snap.val();
      if (snapVal?.createdAt && Date.now() - snapVal.createdAt > ROOM_TTL_MS) {
        await purgeRoomFromDbAndStorage(cleanRoom);
        const msg = `Room "${cleanRoom}" has expired (24h limit).`;
        setRoomError(msg);
        onToast?.(msg);
        return;
      }
      if (!hasHumanPlayers(snapVal?.seats)) {
        await purgeRoomFromDbAndStorage(cleanRoom);
        const msg = `Room "${cleanRoom}" is no longer available.`;
        setRoomError(msg);
        onToast?.(msg);
        return;
      }

      let joinError = null;
      let assignedSeat = null;

      const txResult = await runTransaction(roomRef, (room) => {
        if (!room) {
          // RTDB invokes updateFn(null) on initial uncached pass; return null so it fetches server state
          return null;
        }
        joinError = null;
        assignedSeat = null;
        room.seats = room.seats || {};

        const existingSeat = findMySeat(room.seats, uid);
        if (existingSeat) {
          room.seats[existingSeat].name = cleanName;
          assignedSeat = existingSeat;
          return room;
        }

        let openSeat = SEATS.find(s => !room.seats[s] || !room.seats[s].uid);
        if (!openSeat) {
          openSeat = SEATS.find(s => room.seats[s]?.isBot);
        }

        if (!openSeat) {
          joinError = `Room "${cleanRoom}" is full (4/4 players already seated).`;
          return;
        }

        room.seats[openSeat] = { uid, name: cleanName, isBot: false };
        assignedSeat = openSeat;
        return room;
      });

      if (!txResult.snapshot.exists()) {
        const msg = `Room "${cleanRoom}" is not available or does not exist.`;
        setRoomError(msg);
        onToast?.(msg);
        return;
      }

      if (joinError || !txResult.committed || !assignedSeat) {
        const msg = joinError || `Could not join room "${cleanRoom}". Please try again.`;
        setRoomError(msg);
        onToast?.(msg);
        return;
      }

      setRoomError('');
      const joinedSnap = txResult.snapshot.val();
      const gameLabel =
        joinedSnap?.gameType === 'HEARTS'
          ? 'Bray (Hearts)'
          : joinedSnap?.gameType === 'CALLBREAK'
            ? 'Call Break'
            : 'Bridge';
      const joinLines = [`${cleanName} joined ${gameLabel} table ${cleanRoom} at seat ${assignedSeat}.`];
      if ((joinedSnap?.handNumber || 0) > 0) {
        joinLines.push(`Active hand #${joinedSnap.handNumber} (${joinedSnap.phase || 'PLAYING'}).`);
      }
      appendRoomLogs(cleanRoom, loadRoomLogs(cleanRoom), joinLines);
      window.history.replaceState(null, '', `?room=${cleanRoom}`);
      setRoomCodeInput(cleanRoom);
      subscribeToRoom(cleanRoom, uid);
      onToast?.(`Joined ${cleanRoom} at seat ${assignedSeat}`);
    } catch (err) {
      console.error('Join room failed:', err);
      const msg = `Unable to join room "${cleanRoom}" (${err?.code || 'network error'}).`;
      setRoomError(msg);
      onToast?.(msg);
    }
  }, [myUid, onToast, playerName, roomCodeInput, subscribeToRoom]);

  // Drive local bot turns, trick-win pauses, and 4-pass redeals in Solo mode (zero RTDB calls)
  useEffect(() => {
    if (isSolo && roomData) {
      handleHostAutomation('SOLO', roomData, SOLO_UID);
    }
  }, [isSolo, roomData, handleHostAutomation]);

  const startSoloGame = useCallback(() => {
    cleanupRoomListeners();
    setRoomError('');
    const cleanName = playerName.trim() || 'You';
    if (playerName.trim()) {
      localStorage.setItem(STORAGE_NAME_KEY, cleanName);
    }

    const hands = createSortedHands();
    const isHearts = selectedGame === 'HEARTS';
    const isCallBreak = selectedGame === 'CALLBREAK';
    const soloRoom = isHearts
      ? {
          gameType: 'HEARTS',
          hostUid: SOLO_UID,
          phase: 'PASSING',
          handNumber: 1,
          dealer: 'N',
          passDir: 'LEFT',
          passSubmissions: {},
          heartsBroken: false,
          turn: null,
          seats: {
            N: { uid: 'bot_N', name: BOT_NAMES.N, isBot: true },
            E: { uid: 'bot_E', name: BOT_NAMES.E, isBot: true },
            S: { uid: SOLO_UID, name: cleanName, isBot: false },
            W: { uid: 'bot_W', name: BOT_NAMES.W, isBot: true }
          },
          hands,
          currentTrick: [],
          lastTrick: null,
          tricksTaken: { N: 0, E: 0, S: 0, W: 0 },
          handPoints: { N: 0, E: 0, S: 0, W: 0 },
          scores: { N: 0, E: 0, S: 0, W: 0 },
          lastHandSummary: null
        }
      : isCallBreak
        ? {
            gameType: 'CALLBREAK',
            hostUid: SOLO_UID,
            phase: 'BIDDING',
            handNumber: 1,
            roundNumber: 1,
            dealer: 'N',
            turn: 'E',
            seats: {
              N: { uid: 'bot_N', name: BOT_NAMES.N, isBot: true },
              E: { uid: 'bot_E', name: BOT_NAMES.E, isBot: true },
              S: { uid: SOLO_UID, name: cleanName, isBot: false },
              W: { uid: 'bot_W', name: BOT_NAMES.W, isBot: true }
            },
            hands,
            calls: {},
            currentTrick: [],
            lastTrick: null,
            tricksTaken: { N: 0, E: 0, S: 0, W: 0 },
            scores: { N: 0, E: 0, S: 0, W: 0 },
            lastHandSummary: null
          }
        : {
          gameType: 'BRIDGE',
          hostUid: SOLO_UID,
          phase: 'BIDDING',
          handNumber: 1,
          dealer: 'N',
          vulnerability: 'None',
          turn: 'N',
          seats: {
            N: { uid: 'bot_N', name: BOT_NAMES.N, isBot: true },
            E: { uid: 'bot_E', name: BOT_NAMES.E, isBot: true },
            S: { uid: SOLO_UID, name: cleanName, isBot: false },
            W: { uid: 'bot_W', name: BOT_NAMES.W, isBot: true }
          },
          hands,
          bids: [],
          contract: null,
          dummyRevealed: false,
          currentTrick: [],
          tricksWon: { NS: 0, EW: 0 },
          scores: { NS: 0, EW: 0 },
          lastHandSummary: null
        };

    const initialSoloLogs = isHearts
      ? [`${cleanName} started Solo Bray (Hearts) vs 3 AI bots.`, '--- Bray Hand #1 dealt (Pass 3 Left) ---']
      : isCallBreak
        ? [
            `${cleanName} started Solo Call Break vs 3 AI bots.`,
            `--- Call Break Round #1 dealt (Dealer: ${BOT_NAMES.N}, ♠ Trump) ---`
          ]
        : [`${cleanName} started a Solo match vs 3 AI bots.`, `--- Hand #1 dealt (Dealer: ${BOT_NAMES.N}, Vuln: None) ---`];

    setLocalLogs(saveRoomLogs('SOLO', initialSoloLogs));
    setIsSolo(true);
    setRoomId('SOLO');
    setRoomData(soloRoom);
    setView('GAME');
    const modeLabel = isHearts ? 'Bray (Hearts)' : isCallBreak ? 'Call Break' : 'Bridge';
    onToast?.(`Solo ${modeLabel} started (offline vs 3 bots)`);
  }, [cleanupRoomListeners, onToast, playerName, selectedGame]);

  const swapSeats = useCallback(async (visualSeatA, visualSeatB) => {
    const activeRoom = roomDataRef.current;
    const activeUid = isSoloRef.current ? SOLO_UID : myUid;
    if (!activeRoom || activeRoom.phase !== 'WAITING') return;
    const mySeat = findMySeat(activeRoom.seats, activeUid) || 'S';
    const seatA = visualToCanonical(visualSeatA, mySeat);
    const seatB = visualToCanonical(visualSeatB, mySeat);
    if (!seatA || !seatB || seatA === seatB) return;

    if (isSoloRef.current) {
      setRoomData((prev) => {
        if (!prev || prev.phase !== 'WAITING') return prev;
        const seats = { ...(prev.seats || {}) };
        const a = seats[seatA] || null;
        const b = seats[seatB] || null;
        seats[seatA] = b;
        seats[seatB] = a;
        return {
          ...prev,
          seats
        };
      });
      return;
    }

    if (!roomId) return;
    await runTransaction(ref(db, `rooms/${roomId}`), (room) => {
      if (!room) return null;
      if (room.phase !== 'WAITING') return;
      room.seats = room.seats || {};
      const a = room.seats[seatA] || null;
      const b = room.seats[seatB] || null;
      room.seats[seatA] = b;
      room.seats[seatB] = a;
      return room;
    });
  }, [myUid, roomId]);

  const fillWithBots = useCallback(async () => {
    const activeRoom = roomDataRef.current;
    const activeUid = isSoloRef.current ? SOLO_UID : myUid;
    if (!activeRoom) return;
    if (activeRoom.hostUid !== activeUid) {
      onToast?.('Only the table host can add bots');
      return;
    }
    if (isSoloRef.current || !roomId) return;

    await runTransaction(ref(db, `rooms/${roomId}`), (room) => {
      if (!room) return null;
      const presence = room.presence || {};
      room.seats = room.seats || {};
      for (const s of SEATS) {
        const seatInfo = room.seats[s];
        const isVacant = !seatInfo || !seatInfo.uid;
        const isOfflineHuman = Boolean(seatInfo && !seatInfo.isBot && seatInfo.uid && !presence[seatInfo.uid]);
        if (isVacant || isOfflineHuman) {
          room.seats[s] = { uid: `bot_${s}`, name: BOT_NAMES[s], isBot: true };
        }
      }
      return room;
    });
  }, [myUid, onToast, roomId]);

  const replaceSeatWithBot = useCallback(
    async (visualSeat) => {
      const activeRoom = roomDataRef.current;
      const activeUid = isSoloRef.current ? SOLO_UID : myUid;
      if (!activeRoom || isSoloRef.current || !roomId) return;
      if (activeRoom.hostUid !== activeUid) {
        onToast?.('Only the table host can add bots');
        return;
      }
      const mySeat = findMySeat(activeRoom.seats, activeUid) || 'S';
      const canonicalSeat = visualToCanonical(visualSeat, mySeat);

      await runTransaction(ref(db, `rooms/${roomId}`), (room) => {
        if (!room) return null;
        const presence = room.presence || {};
        room.seats = room.seats || {};
        const target = room.seats[canonicalSeat];
        const canReplace = !target || !target.uid || (!target.isBot && !presence[target.uid]);
        if (!canReplace) return;
        room.seats[canonicalSeat] = { uid: `bot_${canonicalSeat}`, name: BOT_NAMES[canonicalSeat], isBot: true };
        return room;
      });
    },
    [myUid, onToast, roomId]
  );

  const vacateSeat = useCallback(
    async (visualSeat) => {
      const activeRoom = roomDataRef.current;
      const activeUid = isSoloRef.current ? SOLO_UID : myUid;
      if (!activeRoom || isSoloRef.current || !roomId) return;
      if (activeRoom.hostUid !== activeUid) {
        onToast?.('Only the table host can open seats');
        return;
      }
      const mySeat = findMySeat(activeRoom.seats, activeUid) || 'S';
      const canonicalSeat = visualToCanonical(visualSeat, mySeat);

      const txResult = await runTransaction(ref(db, `rooms/${roomId}`), (room) => {
        if (!room) return null;
        room.seats = room.seats || {};
        const target = room.seats[canonicalSeat];
        if (!target || !target.uid || target.uid === activeUid) return;
        room.seats[canonicalSeat] = null;
        return hasHumanPlayers(room.seats) ? room : null;
      });
      if (txResult.committed && !txResult.snapshot.exists()) {
        await purgeRoomFromDbAndStorage(roomId);
      }
    },
    [myUid, onToast, roomId]
  );

  const setPhaseWaiting = useCallback(async () => {
    if (isSoloRef.current) {
      setRoomData((prev) =>
        prev
          ? {
              ...prev,
              phase: 'WAITING',
              contract: null,
              dummyRevealed: false,
              currentTrick: [],
              lastTrick: null,
              turn: null
            }
          : prev
      );
      return;
    }

    if (!roomId) return;
    await runTransaction(ref(db, `rooms/${roomId}`), (room) => {
      if (!room) return null;
      room.phase = 'WAITING';
      room.contract = null;
      room.dummyRevealed = false;
      room.currentTrick = [];
      room.lastTrick = null;
      room.turn = null;
      return room;
    });
  }, [roomId]);

  const leaveRoom = useCallback(async () => {
    const leavingRoomId = roomId;
    const leavingUid = myUid;
    const wasSolo = isSoloRef.current;

    cleanupRoomListeners();
    setIsSolo(false);
    setRoomData(null);
    setLocalLogs([]);
    setRoomId('');
    setView('LOBBY');
    window.history.replaceState(null, '', window.location.pathname);

    if (wasSolo) {
      removeRoomLogs('SOLO');
      return;
    }

    if (leavingRoomId && leavingUid) {
      const txResult = await runTransaction(ref(db, `rooms/${leavingRoomId}`), (room) =>
        applyPlayerLeaveToRoom(room, leavingUid)
      ).catch(() => null);
      if (txResult?.committed && !txResult.snapshot.exists()) {
        await purgeRoomFromDbAndStorage(leavingRoomId);
      }
    }
  }, [cleanupRoomListeners, myUid, roomId]);

  const handleLocalBid = useCallback((bid) => {
    const activeUid = isSoloRef.current ? SOLO_UID : myUid;
    const mySeat = findMySeat(roomDataRef.current?.seats, activeUid);
    if (!mySeat) return;
    submitBid(mySeat, bid);
  }, [myUid, submitBid]);

  const handleLocalPlayCard = useCallback((visualSeat, card) => {
    const activeUid = isSoloRef.current ? SOLO_UID : myUid;
    const mySeat = findMySeat(roomDataRef.current?.seats, activeUid);
    if (!mySeat) return;
    const canonicalSeat = visualToCanonical(visualSeat, mySeat);
    submitPlayCard(canonicalSeat, card);
  }, [myUid, submitPlayCard]);

  const getHint = useCallback(() => {
    const activeUid = isSoloRef.current ? SOLO_UID : myUid;
    const message = computeGameHint(roomDataRef.current, activeUid);
    if (message) onToast?.(message);
  }, [myUid, onToast]);

  const joinRoomRef = useRef(joinRoom);
  joinRoomRef.current = joinRoom;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        ensureAnonymousSignIn().catch((err) => {
          console.error('Anonymous sign-in failed:', err);
          if (err?.code === 'auth/configuration-not-found' || err?.code === 'auth/operation-not-allowed') {
            onToastRef.current?.('Enable Authentication → Anonymous sign-in in Firebase Console');
          } else {
            onToastRef.current?.(`Firebase Auth failed (${err?.code || 'unknown'})`);
          }
        });
        return;
      }

      setMyUid(user.uid);

      const savedName = (localStorage.getItem(STORAGE_NAME_KEY) || '').trim();
      const incoming = getRoomParam();
      if (incoming && !autoJoinAttemptedRef.current) {
        autoJoinAttemptedRef.current = true;
        const normalized = normalizeRoomCode(incoming);
        setRoomCodeInput(normalized);
        if (savedName) {
          await joinRoomRef.current(normalized, user.uid, savedName);
        }
      }
    });

    return () => {
      unsub();
      cleanupRoomListeners();
    };
  }, [cleanupRoomListeners]);

  // Run all 24h TTL cleanup on landing / Lobby instead of waiting for room creation
  useEffect(() => {
    if (view !== 'LOBBY') return;
    pruneExpiredRoomLogs(ROOM_TTL_MS);
    if (!myUid) return;
    const now = Date.now();
    if (now - lastRemoteCleanupAtRef.current < CLEANUP_COOLDOWN_MS) return;
    lastRemoteCleanupAtRef.current = now;
    cleanupStaleRooms();
  }, [myUid, view]);

  // Derive and persist game logs locally from room state transitions (0 Firebase DB bytes)
  useEffect(() => {
    if (view !== 'GAME' || !roomData || !roomId) {
      prevLogStateRef.current = null;
      return;
    }
    const prevState = prevLogStateRef.current;
    if (!prevState || prevState.roomId !== roomId) {
      prevLogStateRef.current = { roomId, room: roomData };
      return;
    }
    const prevRoom = prevState.room;
    prevLogStateRef.current = { roomId, room: roomData };
    if (!prevRoom || prevRoom === roomData) return;

    const events = deriveRoomLogEvents(prevRoom, roomData);
    if (events.length === 0) return;
    const nextLogs = appendRoomLogs(roomId, localLogsRef.current, events);
    localLogsRef.current = nextLogs;
    setLocalLogs(nextLogs);
  }, [roomData, roomId, view]);

  const viewState = useMemo(
    () => buildRoomViewState({ roomData, roomId, isSolo, myUid, localLogs }),
    [isSolo, localLogs, myUid, roomData, roomId]
  );

  return {
    myUid,
    isSolo,
    roomId,
    view,
    viewState,
    selectedGame,
    setSelectedGame,
    roomError,
    clearRoomError: () => setRoomError(''),
    playerName,
    setPlayerName,
    roomCodeInput,
    setRoomCodeInput,
    createRoom,
    joinRoom,
    startSoloGame,
    swapSeats,
    fillWithBots,
    replaceSeatWithBot,
    vacateSeat,
    dealNewHand,
    setPhaseWaiting,
    leaveRoom,
    handleLocalBid,
    handleLocalPlayCard,
    submitHeartsPass,
    getHint
  };
}
