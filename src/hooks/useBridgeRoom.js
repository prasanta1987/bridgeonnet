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
  appendLog,
  BOT_NAMES,
  calculateBridgeScore,
  canonicalToVisual,
  chooseBotBid,
  chooseBotCard,
  createSortedHands,
  determineTrickWinner,
  findMySeat,
  formatBidShort,
  generateRoomCode,
  isBidLegal,
  nextSeat,
  normArr,
  normalizeRoomCode,
  partnershipOf,
  SEATS,
  SUIT_SYMBOLS,
  visualToCanonical,
  VULNS
} from '../engine/bridgeEngine';
import {
  calculateHeartsHandResult,
  cardPenaltyPoints,
  chooseHeartsBotCard,
  chooseHeartsPassCards,
  determineHeartsTrickWinner,
  findTwoOfClubsSeat,
  HEARTS_PASS_CYCLE,
  HEARTS_PASS_LABELS,
  isHeartsCardPlayable,
  resolveHeartsPass
} from '../engine/heartsEngine';

const STORAGE_NAME_KEY = 'bridgeonnet_player_name';
const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const SOLO_UID = 'solo_local_user';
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

async function cleanupStaleRooms() {
  try {
    const cutoff = Date.now() - ROOM_TTL_MS;
    const staleQuery = query(ref(db, 'rooms'), orderByChild('createdAt'), endAt(cutoff));
    const snap = await get(staleQuery);
    if (!snap.exists()) return;
    const tasks = [];
    snap.forEach((child) => {
      tasks.push(remove(child.ref).catch(() => {}));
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
  const [view, setView] = useState('LOBBY');
  const [selectedGame, setSelectedGame] = useState('BRIDGE'); // 'BRIDGE' | 'HEARTS'
  const [roomError, setRoomError] = useState('');
  const [playerName, setPlayerName] = useState(() => (localStorage.getItem(STORAGE_NAME_KEY) || '').trim());
  const [roomCodeInput, setRoomCodeInput] = useState(() => {
    const param = getRoomParam();
    return param ? normalizeRoomCode(param) : '';
  });

  const roomDataRef = useRef(null);
  roomDataRef.current = roomData;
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
      room.logs = appendLog(room.logs, `--- Bray Hand #${nextHandNumber} dealt (${HEARTS_PASS_LABELS[passDir]}) ---`);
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
    room.logs = appendLog(
      room.logs,
      `--- Hand #${nextHandNumber} dealt (Dealer: ${room.seats?.[nextDealer]?.name || nextDealer}, Vuln: ${nextVuln}) ---`
    );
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

  const applyBidToRoom = (room, seat, bid) => {
    if (!room || room.phase !== 'BIDDING' || room.turn !== seat) return null;
    const bids = normArr(room.bids);
    const auction = analyzeBidding(bids);
    if (!isBidLegal(bid, seat, auction)) return null;

    const entry = { seat, ...bid };
    bids.push(entry);
    room.bids = bids;
    const pName = room.seats?.[seat]?.name || seat;
    room.logs = appendLog(room.logs, `${pName} bids ${formatBidShort(entry)}.`);

    const updatedAuction = analyzeBidding(bids);
    if (updatedAuction.passedOut) {
      room.turn = null;
      room.logs = appendLog(room.logs, 'All Pass — Hand Passed Out! Redealing...');
    } else if (updatedAuction.auctionClosed && updatedAuction.contract) {
      room.contract = updatedAuction.contract;
      room.phase = 'PLAYING';
      room.dummyRevealed = false;
      room.currentTrick = [];
      room.tricksWon = { NS: 0, EW: 0 };
      room.turn = nextSeat(updatedAuction.contract.declarer);
      const declName = room.seats?.[updatedAuction.contract.declarer]?.name || updatedAuction.contract.declarer;
      const dumName = room.seats?.[updatedAuction.contract.dummy]?.name || updatedAuction.contract.dummy;
      const leadSeat = nextSeat(updatedAuction.contract.declarer);
      const leadName = room.seats?.[leadSeat]?.name || leadSeat;
      const dblTxt = updatedAuction.contract.redoubled ? 'XX' : updatedAuction.contract.doubled ? 'X' : '';
      room.logs = appendLog(
        room.logs,
        `Contract: ${updatedAuction.contract.level}${SUIT_SYMBOLS[updatedAuction.contract.denom]}${dblTxt} by ${declName}. Dummy: ${dumName}. Opening lead: ${leadName}.`
      );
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
        const breakerName = room.seats?.[seat]?.name || seat;
        room.logs = appendLog(room.logs, `♥ ${breakerName} broke Hearts!`);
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
      const openerName = room.seats?.[seat]?.name || seat;
      room.logs = appendLog(room.logs, `${openerName} leads ${card.rank}${SUIT_SYMBOLS[card.suit]}. Dummy revealed.`);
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

      const winName = room.seats?.[winner]?.name || winner;
      room.logs = appendLog(
        room.logs,
        `${winName} wins the trick${trickPts > 0 ? ` (+${trickPts} pts)` : ''}.`
      );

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
        room.logs = appendLog(room.logs, res.headline);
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

    const winName = room.seats?.[winner]?.name || winner;
    room.logs = appendLog(room.logs, `${winName} wins the trick (${room.tricksWon.NS}-${room.tricksWon.EW}).`);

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
      room.logs = appendLog(room.logs, scoreResult.logLine);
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
      const leadName = room.seats?.[room.turn]?.name || room.turn;
      room.logs = appendLog(room.logs, `Cards passed (${room.passDir}). ${leadName} leads 2♣.`);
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
    await runTransaction(ref(db, `rooms/${targetRoomId}`), (room) => {
      if (!room) return null;
      const presence = room.presence || {};
      room.seats = room.seats || {};
      let changed = false;
      for (const s of SEATS) {
        const seatInfo = room.seats[s];
        if (seatInfo && !seatInfo.isBot && seatInfo.uid && expiredSet.has(seatInfo.uid) && !presence[seatInfo.uid]) {
          room.seats[s] = null;
          room.logs = appendLog(room.logs, `${seatInfo.name || s} disconnected — seat ${s} is now open.`);
          changed = true;
        }
      }
      return changed ? room : undefined;
    });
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

    if (room.phase === 'BIDDING') {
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
          room.gameType === 'HEARTS'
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
      room.gameType !== 'HEARTS' &&
      (room.phase === 'PLAYING' || room.phase === 'DUMMY') &&
      room.contract?.dummy === turnSeat &&
      Boolean(room.seats?.[room.contract.declarer]?.isBot);

    if (room.phase === 'BIDDING' && isBotTurn) {
      const bKey = `${room.handNumber}_bid_${normArr(room.bids).length}_${turnSeat}`;
      if (botActionKeyRef.current !== bKey) {
        botActionKeyRef.current = bKey;
        clearTimeout(botTimerRef.current);
        botTimerRef.current = setTimeout(() => {
          botActionKeyRef.current = null;
          const latest = roomDataRef.current;
          if (latest && latest.phase === 'BIDDING' && latest.turn === turnSeat) {
            submitBid(turnSeat, chooseBotBid(latest, turnSeat), targetRoomId);
          }
        }, 550);
      }
    } else if ((room.phase === 'PLAYING' || room.phase === 'DUMMY') && (isBotTurn || isDummyByBotDeclarer)) {
      const humanDeclarerOnBotDummy =
        room.gameType !== 'HEARTS' &&
        room.contract?.dummy === turnSeat &&
        !room.seats?.[room.contract.declarer]?.isBot;
      if (humanDeclarerOnBotDummy) return;

      const trickLen = normArr(room.currentTrick).length;
      const playedCount =
        room.gameType === 'HEARTS'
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
              latest.gameType === 'HEARTS' ? chooseHeartsBotCard(latest, turnSeat) : chooseBotCard(latest, turnSeat);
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
        setRoomError(msg);
        onToast?.(msg);
        setView('LOBBY');
        setRoomData(null);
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
      cleanupStaleRooms();

      let newRoomId = generateRoomCode();
      for (let i = 0; i < 5; i++) {
        const snap = await get(ref(db, `rooms/${newRoomId}`));
        if (!snap.exists()) break;
        const existing = snap.val();
        if (existing?.createdAt && Date.now() - existing.createdAt > ROOM_TTL_MS) {
          await remove(ref(db, `rooms/${newRoomId}`)).catch(() => {});
          break;
        }
        newRoomId = generateRoomCode();
      }

      const isHearts = selectedGame === 'HEARTS';
      const initialRoom = {
        gameType: selectedGame,
        creatorUid: uid,
        hostUid: uid,
        createdAt: serverTimestamp(),
        phase: 'WAITING',
        handNumber: 0,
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
        contract: null,
        dummyRevealed: false,
        currentTrick: [],
        tricksWon: { NS: 0, EW: 0 },
        tricksTaken: { N: 0, E: 0, S: 0, W: 0 },
        handPoints: { N: 0, E: 0, S: 0, W: 0 },
        heartsBroken: false,
        scores: isHearts ? { N: 0, E: 0, S: 0, W: 0 } : { NS: 0, EW: 0 },
        lastHandSummary: null,
        logs: [`${cleanName} created ${isHearts ? 'Bray (Hearts)' : 'Bridge'} table ${newRoomId}.`]
      };

      await set(ref(db, `rooms/${newRoomId}`), initialRoom);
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
        await remove(roomRef).catch(() => {});
        const msg = `Room "${cleanRoom}" has expired (24h limit).`;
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
        room.logs = appendLog(room.logs, `${cleanName} joined seat ${openSeat}.`);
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
          lastHandSummary: null,
          logs: [
            `${cleanName} started Solo Bray (Hearts) vs 3 AI bots.`,
            `--- Bray Hand #1 dealt (Pass 3 Left) ---`
          ]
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
          lastHandSummary: null,
          logs: [
            `${cleanName} started a Solo match vs 3 AI bots.`,
            `--- Hand #1 dealt (Dealer: ${BOT_NAMES.N}, Vuln: None) ---`
          ]
        };

    setIsSolo(true);
    setRoomId('SOLO');
    setRoomData(soloRoom);
    setView('GAME');
    onToast?.(`Solo ${isHearts ? 'Bray (Hearts)' : 'Bridge'} started (offline vs 3 bots)`);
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
          seats,
          logs: appendLog(prev.logs, `Swapped ${seatA} (${a?.name || 'Empty'}) ↔ ${seatB} (${b?.name || 'Empty'}).`)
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
      room.logs = appendLog(room.logs, `Swapped ${seatA} (${a?.name || 'Empty'}) ↔ ${seatB} (${b?.name || 'Empty'}).`);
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
      let added = 0;
      for (const s of SEATS) {
        const seatInfo = room.seats[s];
        const isVacant = !seatInfo || !seatInfo.uid;
        const isOfflineHuman = Boolean(seatInfo && !seatInfo.isBot && seatInfo.uid && !presence[seatInfo.uid]);
        if (isVacant || isOfflineHuman) {
          room.seats[s] = { uid: `bot_${s}`, name: BOT_NAMES[s], isBot: true };
          added++;
        }
      }
      if (added > 0) {
        room.logs = appendLog(room.logs, `Host filled ${added} open seat(s) with AI bots.`);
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
        room.logs = appendLog(room.logs, `${BOT_NAMES[canonicalSeat]} took seat ${canonicalSeat} to continue.`);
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

      await runTransaction(ref(db, `rooms/${roomId}`), (room) => {
        if (!room) return null;
        room.seats = room.seats || {};
        const target = room.seats[canonicalSeat];
        if (!target || !target.uid || target.uid === activeUid) return;
        room.seats[canonicalSeat] = null;
        room.logs = appendLog(room.logs, `Seat ${canonicalSeat} (${target.name}) opened for a new player.`);
        return room;
      });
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
              turn: null,
              logs: appendLog(prev.logs, 'Returned to table seats for partner swap.')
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
      room.logs = appendLog(room.logs, 'Returned to table seats for partner swap.');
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
    setRoomId('');
    setView('LOBBY');
    window.history.replaceState(null, '', window.location.pathname);

    if (!wasSolo && leavingRoomId && leavingUid) {
      await runTransaction(ref(db, `rooms/${leavingRoomId}`), (room) => {
        if (!room) return null;
        room.seats = room.seats || {};
        const seat = findMySeat(room.seats, leavingUid);
        if (seat) {
          const oldName = room.seats[seat]?.name || seat;
          room.seats[seat] = null;
          room.logs = appendLog(room.logs, `${oldName} left seat ${seat}.`);
        }
        if (room.hostUid === leavingUid) {
          const presence = room.presence || {};
          const nextHuman = SEATS
            .map((s) => room.seats[s])
            .find((p) => p && !p.isBot && p.uid && p.uid !== leavingUid && presence[p.uid]);
          const anyHuman =
            nextHuman || SEATS.map((s) => room.seats[s]).find((p) => p && !p.isBot && p.uid && p.uid !== leavingUid);
          if (anyHuman) room.hostUid = anyHuman.uid;
        }
        return room;
      }).catch(() => {});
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
    const room = roomDataRef.current;
    if (!room) return;
    const activeUid = isSoloRef.current ? SOLO_UID : myUid;
    const mySeat = findMySeat(room.seats, activeUid);
    if (!mySeat) {
      onToast?.('Join a seat to receive hints');
      return;
    }

    if (room.gameType === 'HEARTS') {
      if (room.phase === 'PASSING') {
        const picked = chooseHeartsPassCards(room.hands?.[mySeat]);
        onToast?.(`Pass Hint: ${picked.map((c) => `${c.rank}${SUIT_SYMBOLS[c.suit]}`).join(' ')}`);
        return;
      }
      if (room.phase === 'PLAYING') {
        if (room.turn !== mySeat) {
          onToast?.('Wait for your turn to play');
          return;
        }
        const card = chooseHeartsBotCard(room, mySeat);
        if (card) onToast?.(`Suggested Play: ${card.rank}${SUIT_SYMBOLS[card.suit]}`);
        return;
      }
      onToast?.('Deal cards to start playing Bray');
      return;
    }

    if (room.phase === 'BIDDING') {
      if (room.turn !== mySeat) {
        onToast?.('Wait for your turn to bid');
        return;
      }
      const suggestion = chooseBotBid(room, mySeat);
      onToast?.(`Suggested Bid: ${formatBidShort(suggestion)}`);
      return;
    }

    if (room.phase === 'PLAYING' || room.phase === 'DUMMY') {
      const activeSeat = room.turn;
      const canAct =
        (activeSeat === mySeat && room.contract?.dummy !== mySeat) ||
        (activeSeat === room.contract?.dummy && room.contract?.declarer === mySeat);
      if (!canAct) {
        onToast?.('Wait for your turn to play');
        return;
      }
      const card = chooseBotCard(room, activeSeat);
      if (card) {
        const prefix = activeSeat === room.contract?.dummy ? 'Dummy Play' : 'Suggested Play';
        onToast?.(`${prefix}: ${card.rank}${SUIT_SYMBOLS[card.suit]}`);
      }
      return;
    }

    onToast?.('Deal cards to start bidding');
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

  const viewState = useMemo(() => {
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
    SEATS.forEach(vSeat => {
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

    const rotatedTrick = normArr(roomData.currentTrick).map(t => ({
      seat: canonicalToVisual(t.seat, perspectiveSeat),
      card: t.card
    }));

    const rotatedLastTrick = roomData.lastTrick?.cards
      ? {
          winner: canonicalToVisual(roomData.lastTrick.winner, perspectiveSeat),
          cards: normArr(roomData.lastTrick.cards).map(t => ({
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
    SEATS.forEach(vSeat => {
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

    const gameType = roomData.gameType === 'HEARTS' ? 'HEARTS' : 'BRIDGE';
    const rawHandPoints = roomData.handPoints || {};
    const rawTricksTaken = roomData.tricksTaken || {};
    const rawPassSubs = roomData.passSubmissions || {};
    const rotatedHandPoints = {};
    const rotatedTricksTaken = {};
    const rotatedHeartsScores = {};
    const rotatedPassSubmittedSeats = {};

    SEATS.forEach((vSeat) => {
      const cSeat = visualToCanonical(vSeat, perspectiveSeat);
      rotatedHandPoints[vSeat] = rawHandPoints[cSeat] || 0;
      rotatedTricksTaken[vSeat] = rawTricksTaken[cSeat] || 0;
      rotatedHeartsScores[vSeat] = roomData.scores?.[cSeat] || 0;
      rotatedPassSubmittedSeats[vSeat] = normArr(rawPassSubs[cSeat]).length === 3;
    });

    let turnBannerText = '';
    if (gameType === 'HEARTS' && roomData.phase === 'PLAYING') {
      if (rotatedTrick.length === 4) {
        turnBannerText = 'Trick complete...';
      } else {
        const turnName = rotatedSeats[rotatedTurn]?.name || rotatedTurn;
        const leadSuit = rotatedTrick[0]?.card?.suit;
        const totalTricks = SEATS.reduce((sum, s) => sum + (rawTricksTaken[s] || 0), 0);
        const prefix =
          !isSpectator && rotatedTurn === 'S'
            ? totalTricks === 0 && rotatedTrick.length === 0
              ? 'Your Turn — Lead 2♣'
              : 'Your Turn'
            : `Turn: ${turnName}`;
        turnBannerText = leadSuit ? `${prefix} — Follow ${SUIT_SYMBOLS[leadSuit]}` : `${prefix} — Lead card`;
      }
    } else if (roomData.phase === 'PLAYING' || roomData.phase === 'DUMMY') {
      if (rotatedTrick.length === 4) {
        turnBannerText = 'Trick complete...';
      } else {
        const turnName = rotatedSeats[rotatedTurn]?.name || rotatedTurn;
        const leadSuit = rotatedTrick[0]?.card?.suit;
        const isDummyTurn = Boolean(rotatedContract && rotatedTurn === rotatedContract.dummy);
        const isOpeningLead =
          (rawTricks.NS || 0) + (rawTricks.EW || 0) === 0 && rotatedTrick.length === 0;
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

        turnBannerText = leadSuit ? `${prefix} — Follow ${SUIT_SYMBOLS[leadSuit]}` : `${prefix} — Lead any card`;
      }
    }

    let rotatedSummary = roomData.lastHandSummary || null;
    if (gameType === 'HEARTS' && rotatedSummary) {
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
      scores: gameType === 'HEARTS' ? rotatedHeartsScores : rotatedScores,
      lastBidIndex: auction.highestIdx,
      lastBidsBySeat: rotatedLastBids,
      bids: rotatedBids,
      canDouble,
      canRedouble,
      turnBannerText,
      lastHandSummary: rotatedSummary,
      logs: normArr(roomData.logs),
      voiceStates
    };
  }, [isSolo, myUid, roomData, roomId]);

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
