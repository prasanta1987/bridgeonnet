export const SEATS = ['N', 'E', 'S', 'W'];
export const SEAT_NAMES = { N: 'North', E: 'East', S: 'South', W: 'West' };
export const SUITS_SORT = ['S', 'H', 'C', 'D']; // Alternating Black -> Red -> Black -> Red for hand display
const SUITS_RANK_ORDER = ['S', 'H', 'D', 'C'];
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const BID_DENOMS = ['C', 'D', 'H', 'S', 'NT'];
export const SUIT_SYMBOLS = { C: '♣', D: '♦', H: '♥', S: '♠', NT: 'NT' };
export const SUIT_COLORS = {
  C: 'text-slate-950',
  D: 'text-red-600',
  H: 'text-red-600',
  S: 'text-slate-950',
  NT: 'text-purple-700'
};
export const VULNS = ['None', 'NS', 'EW', 'Both'];
export const BOT_NAMES = {
  N: 'Aria (Bot)',
  E: 'Vikram (Bot)',
  S: 'Mira (Bot)',
  W: 'Dev (Bot)'
};

export function normArr(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(v => v !== undefined && v !== null);
  return Object.keys(val)
    .sort((a, b) => Number(a) - Number(b))
    .map(k => val[k])
    .filter(v => v !== undefined && v !== null);
}

export function nextSeat(seat) {
  return SEATS[(SEATS.indexOf(seat) + 1) % 4];
}

export function partnerOf(seat) {
  return SEATS[(SEATS.indexOf(seat) + 2) % 4];
}

export function partnershipOf(seat) {
  return seat === 'N' || seat === 'S' ? 'NS' : 'EW';
}

export function rankValue(rank) {
  return RANKS.indexOf(rank);
}

export function bidIndex(level, denom) {
  return (level - 1) * 5 + BID_DENOMS.indexOf(denom);
}

export function formatBidShort(bid) {
  if (!bid) return '—';
  if (bid.type === 'PASS') return 'Pass';
  if (bid.type === 'DOUBLE') return 'X';
  if (bid.type === 'REDOUBLE') return 'XX';
  return `${bid.level}${SUIT_SYMBOLS[bid.denom]}`;
}

export function formatContractBadge(contract) {
  if (!contract) return 'Bidding...';
  const dbl = contract.redoubled ? 'XX' : contract.doubled ? 'X' : '';
  return `${contract.level}${SUIT_SYMBOLS[contract.denom]}${dbl}`;
}

export function normalizeRoomCode(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 6);
}

export function generateRoomCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function getShift(myCanonicalSeat) {
  if (!myCanonicalSeat || !SEATS.includes(myCanonicalSeat)) return 0;
  return (2 - SEATS.indexOf(myCanonicalSeat) + 4) % 4;
}

export function canonicalToVisual(cSeat, myCanonicalSeat) {
  if (!cSeat || !SEATS.includes(cSeat)) return cSeat;
  return SEATS[(SEATS.indexOf(cSeat) + getShift(myCanonicalSeat)) % 4];
}

export function visualToCanonical(vSeat, myCanonicalSeat) {
  if (!vSeat || !SEATS.includes(vSeat)) return vSeat;
  return SEATS[(SEATS.indexOf(vSeat) - getShift(myCanonicalSeat) + 4) % 4];
}

export function findMySeat(seats, uid) {
  if (!seats || !uid) return null;
  return SEATS.find(s => seats[s]?.uid === uid) || null;
}

export function appendLog(logs, entry) {
  const arr = normArr(logs);
  arr.push(entry);
  return arr.slice(-50);
}

export function sortHand(cards) {
  return normArr(cards)
    .slice()
    .sort((a, b) => {
      const suitDiff = SUITS_SORT.indexOf(a.suit) - SUITS_SORT.indexOf(b.suit);
      if (suitDiff !== 0) return suitDiff;
      return rankValue(b.rank) - rankValue(a.rank);
    });
}

export function createSortedHands() {
  const deck = [];
  for (const suit of SUITS_SORT) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const hands = { N: [], E: [], S: [], W: [] };
  for (let i = 0; i < 52; i++) {
    hands[SEATS[i % 4]].push(deck[i]);
  }
  for (const seat of SEATS) {
    hands[seat] = sortHand(hands[seat]);
  }
  return hands;
}

export function analyzeBidding(bids) {
  const arr = normArr(bids);
  let highestBid = null;
  let highestIdx = -1;
  let doubleLevel = 0;
  let consecutivePasses = 0;
  const lastBySeat = { N: '—', E: '—', S: '—', W: '—' };

  for (const b of arr) {
    lastBySeat[b.seat] = formatBidShort(b);
    if (b.type === 'BID') {
      highestBid = b;
      highestIdx = bidIndex(b.level, b.denom);
      doubleLevel = 0;
      consecutivePasses = 0;
    } else if (b.type === 'DOUBLE') {
      doubleLevel = 1;
      consecutivePasses = 0;
    } else if (b.type === 'REDOUBLE') {
      doubleLevel = 2;
      consecutivePasses = 0;
    } else if (b.type === 'PASS') {
      consecutivePasses++;
    }
  }

  const passedOut = arr.length === 4 && !highestBid && consecutivePasses === 4;
  const auctionClosed = Boolean(highestBid && consecutivePasses >= 3);

  let contract = null;
  if (auctionClosed && highestBid) {
    const winSide = partnershipOf(highestBid.seat);
    const firstMatching = arr.find(
      b => b.type === 'BID' && partnershipOf(b.seat) === winSide && b.denom === highestBid.denom
    );
    const declarer = firstMatching ? firstMatching.seat : highestBid.seat;
    contract = {
      level: highestBid.level,
      denom: highestBid.denom,
      declarer,
      dummy: partnerOf(declarer),
      doubled: doubleLevel === 1,
      redoubled: doubleLevel === 2
    };
  }

  return {
    highestBid,
    highestIdx,
    doubleLevel,
    consecutivePasses,
    passedOut,
    auctionClosed,
    contract,
    lastBySeat
  };
}

export function isBidLegal(bid, seat, auctionState) {
  if (!bid || !seat) return false;
  if (bid.type === 'PASS') return true;
  if (bid.type === 'BID') {
    if (!bid.level || bid.level < 1 || bid.level > 7 || !BID_DENOMS.includes(bid.denom)) return false;
    return bidIndex(bid.level, bid.denom) > auctionState.highestIdx;
  }
  if (bid.type === 'DOUBLE') {
    return Boolean(
      auctionState.highestBid &&
      auctionState.doubleLevel === 0 &&
      partnershipOf(auctionState.highestBid.seat) !== partnershipOf(seat)
    );
  }
  if (bid.type === 'REDOUBLE') {
    return Boolean(
      auctionState.highestBid &&
      auctionState.doubleLevel === 1 &&
      partnershipOf(auctionState.highestBid.seat) === partnershipOf(seat)
    );
  }
  return false;
}

export function determineTrickWinner(trick, denom) {
  const trump = denom === 'NT' ? null : denom;
  const leadSuit = trick[0].card.suit;
  let best = trick[0];
  for (let i = 1; i < trick.length; i++) {
    const cur = trick[i];
    const curIsTrump = trump && cur.card.suit === trump;
    const bestIsTrump = trump && best.card.suit === trump;
    if (curIsTrump && !bestIsTrump) {
      best = cur;
    } else if (curIsTrump && bestIsTrump) {
      if (rankValue(cur.card.rank) > rankValue(best.card.rank)) best = cur;
    } else if (!bestIsTrump && cur.card.suit === leadSuit) {
      if (best.card.suit !== leadSuit || rankValue(cur.card.rank) > rankValue(best.card.rank)) {
        best = cur;
      }
    }
  }
  return best.seat;
}

export function calculateBridgeScore(contract, tricksWon, vulnerability, seats) {
  const declSide = partnershipOf(contract.declarer);
  const defSide = declSide === 'NS' ? 'EW' : 'NS';
  const declIdx = declSide === 'NS' ? 0 : 1;
  const defIdx = defSide === 'NS' ? 0 : 1;
  const isVul = vulnerability === 'Both' || vulnerability === declSide;
  const taken = tricksWon[declSide] || 0;
  const target = 6 + contract.level;
  const diff = taken - target;
  const mult = contract.redoubled ? 4 : contract.doubled ? 2 : 1;
  const contractStr = `${contract.level}${SUIT_SYMBOLS[contract.denom]}${
    contract.redoubled ? 'XX' : contract.doubled ? 'X' : ''
  }`;
  const declarerName = seats?.[contract.declarer]?.name || contract.declarer;
  const vulTag = isVul ? 'Vul' : 'Non-Vul';
  const diffTag = diff === 0 ? 'Made' : diff > 0 ? `+${diff}` : `${diff}`;

  const pair = (sideIdx, val) => (sideIdx === 0 ? [val, 0] : [0, val]);

  if (diff >= 0) {
    let baseTrickPts = 0;
    if (contract.denom === 'C' || contract.denom === 'D') {
      baseTrickPts = contract.level * 20;
    } else if (contract.denom === 'H' || contract.denom === 'S') {
      baseTrickPts = contract.level * 30;
    } else {
      baseTrickPts = 40 + (contract.level - 1) * 30;
    }
    const trickPts = baseTrickPts * mult;
    const gameOrPartBonus = trickPts >= 100 ? (isVul ? 500 : 300) : 50;
    let slamBonus = 0;
    if (contract.level === 6) slamBonus = isVul ? 750 : 500;
    if (contract.level === 7) slamBonus = isVul ? 1500 : 1000;
    const insultBonus = contract.redoubled ? 100 : contract.doubled ? 50 : 0;

    let overtrickPts = 0;
    if (diff > 0) {
      if (contract.redoubled) {
        overtrickPts = diff * (isVul ? 400 : 200);
      } else if (contract.doubled) {
        overtrickPts = diff * (isVul ? 200 : 100);
      } else {
        overtrickPts = diff * (contract.denom === 'C' || contract.denom === 'D' ? 20 : 30);
      }
    }

    const total = trickPts + gameOrPartBonus + slamBonus + insultBonus + overtrickPts;
    const suffix = diff === 0 ? 'Made' : `+${diff}`;
    const teamLabel = declSide === 'NS' ? 'North-South' : 'East-West';
    return {
      awardSide: declSide,
      points: total,
      headline: `${declarerName} Made ${contractStr} ${diff > 0 ? `+${diff}` : ''}!`.trim(),
      details: `${declarerName} took ${taken} tricks (+${total} pts to ${teamLabel}, ${vulTag}).`,
      logLine: `Result: ${contractStr} by ${declarerName} ${suffix} (+${total} to ${declSide}).`,
      breakdown: {
        contractStr,
        declarerSeat: contract.declarer,
        isVul,
        taken,
        diff,
        headerSuffix: `${contractStr} ${contract.declarer} (${vulTag}) — ${taken} Tricks (${diffTag})`,
        trickScore: pair(declIdx, trickPts),
        overtricks: pair(declIdx, overtrickPts),
        gameBonus: pair(declIdx, gameOrPartBonus),
        slamBonus: pair(declIdx, slamBonus),
        doubleBonus: pair(declIdx, insultBonus),
        undertricks: [0, 0],
        boardScore: pair(declIdx, total)
      }
    };
  }

  const under = -diff;
  let penalty = 0;
  if (!contract.doubled && !contract.redoubled) {
    penalty = under * (isVul ? 100 : 50);
  } else {
    if (isVul) {
      penalty = 200 + (under - 1) * 300;
    } else {
      if (under === 1) penalty = 100;
      else if (under === 2) penalty = 300;
      else if (under === 3) penalty = 500;
      else penalty = 500 + (under - 3) * 300;
    }
    if (contract.redoubled) penalty *= 2;
  }
  const teamLabel = defSide === 'NS' ? 'North-South' : 'East-West';
  return {
    awardSide: defSide,
    points: penalty,
    headline: `${contractStr} Down ${under}!`,
    details: `${declarerName} took ${taken}/${target} tricks (+${penalty} pts to ${teamLabel}, ${vulTag}).`,
    logLine: `Result: ${contractStr} by ${declarerName} down ${under} (+${penalty} to ${defSide}).`,
    breakdown: {
      contractStr,
      declarerSeat: contract.declarer,
      isVul,
      taken,
      diff,
      headerSuffix: `${contractStr} ${contract.declarer} (${vulTag}) — ${taken} Tricks (${diffTag})`,
      trickScore: [0, 0],
      overtricks: [0, 0],
      gameBonus: [0, 0],
      slamBonus: [0, 0],
      doubleBonus: [0, 0],
      undertricks: pair(defIdx, penalty),
      boardScore: pair(defIdx, penalty)
    }
  };
}

export function computeHCP(hand) {
  const pts = { A: 4, K: 3, Q: 2, J: 1 };
  return hand.reduce((sum, c) => sum + (pts[c.rank] || 0), 0);
}

export function suitCounts(hand) {
  const counts = { S: 0, H: 0, D: 0, C: 0 };
  hand.forEach(c => {
    counts[c.suit]++;
  });
  return counts;
}

export function chooseBotBid(room, seat) {
  const hand = normArr(room.hands?.[seat]);
  const bids = normArr(room.bids);
  const auction = analyzeBidding(bids);
  const hcp = computeHCP(hand);
  const counts = suitCounts(hand);
  const isBalanced =
    Object.values(counts).every(n => n >= 2 && n <= 5) &&
    Object.values(counts).filter(n => n === 2).length <= 1;

  const tryBid = (level, denom) => {
    const b = { type: 'BID', level, denom };
    return isBidLegal(b, seat, auction) ? b : null;
  };

  const partner = partnerOf(seat);
  const partnerBids = bids.filter(b => b.seat === partner && b.type === 'BID');
  const myBids = bids.filter(b => b.seat === seat && b.type === 'BID');
  const partnerLastSuit = partnerBids.length ? partnerBids[partnerBids.length - 1].denom : null;

  if (!auction.highestBid) {
    if (hcp >= 20 && hcp <= 21 && isBalanced) return tryBid(2, 'NT') || { type: 'PASS' };
    if (hcp >= 15 && hcp <= 17 && isBalanced) return tryBid(1, 'NT') || { type: 'PASS' };
    if (hcp >= 12) {
      if (counts.S >= 5 && counts.S >= counts.H) return tryBid(1, 'S');
      if (counts.H >= 5) return tryBid(1, 'H');
      if (counts.D > counts.C || (counts.D === 4 && counts.C === 4)) return tryBid(1, 'D');
      return tryBid(1, 'C');
    }
    return { type: 'PASS' };
  }

  if (partnerLastSuit && partnerLastSuit !== 'NT' && counts[partnerLastSuit] >= 3 && myBids.length === 0) {
    if (hcp >= 13) {
      const gameLvl = partnerLastSuit === 'H' || partnerLastSuit === 'S' ? 4 : 5;
      const b = tryBid(gameLvl, partnerLastSuit) || tryBid(3, 'NT');
      if (b) return b;
    }
    if (hcp >= 10) {
      const b = tryBid(3, partnerLastSuit) || tryBid(2, partnerLastSuit);
      if (b) return b;
    }
    if (hcp >= 6) {
      const b = tryBid(2, partnerLastSuit);
      if (b) return b;
    }
  }

  const longestSuit = SUITS_RANK_ORDER.slice().sort((a, b) => counts[b] - counts[a])[0];
  if (hcp >= 13 && isBalanced && auction.highestIdx < bidIndex(3, 'NT')) {
    const b = tryBid(3, 'NT');
    if (b && partnerBids.length > 0) return b;
  }
  if (hcp >= 11 && counts[longestSuit] >= 5) {
    for (let lvl = 1; lvl <= 3; lvl++) {
      const b = tryBid(lvl, longestSuit);
      if (b) return b;
    }
  }
  if (hcp >= 6 && hcp <= 10 && myBids.length === 0 && partnerBids.length > 0) {
    const b = tryBid(1, 'NT');
    if (b) return b;
  }

  return { type: 'PASS' };
}

export function chooseBotCard(room, seat) {
  const hand = normArr(room.hands?.[seat]);
  const trick = normArr(room.currentTrick);
  const trump = room.contract?.denom === 'NT' ? null : room.contract?.denom;

  if (hand.length === 0) return null;

  if (trick.length === 0) {
    const ace = hand.find(c => c.rank === 'A' && c.suit !== trump);
    if (ace) return ace;
    const counts = suitCounts(hand);
    const preferred = hand.slice().sort((a, b) => {
      if (counts[b.suit] !== counts[a.suit]) return counts[b.suit] - counts[a.suit];
      return rankValue(b.rank) - rankValue(a.rank);
    });
    return preferred[0];
  }

  const leadSuit = trick[0].card.suit;
  const inLeadSuit = hand.filter(c => c.suit === leadSuit);
  const currentWinner = determineTrickWinner(trick, room.contract?.denom || 'NT');
  const partnerWinning = partnershipOf(currentWinner) === partnershipOf(seat);
  const winningCard = trick.find(t => t.seat === currentWinner).card;

  if (inLeadSuit.length > 0) {
    if (partnerWinning && trick.length === 3) {
      return inLeadSuit[inLeadSuit.length - 1];
    }
    const canBeat =
      !trump || winningCard.suit === leadSuit
        ? inLeadSuit.filter(c => rankValue(c.rank) > rankValue(winningCard.rank))
        : [];
    if (canBeat.length > 0 && !partnerWinning) {
      return canBeat[canBeat.length - 1];
    }
    return inLeadSuit[inLeadSuit.length - 1];
  }

  if (!partnerWinning && trump) {
    const trumps = hand.filter(c => c.suit === trump);
    if (trumps.length > 0) {
      const beatingTrumps =
        winningCard.suit === trump
          ? trumps.filter(c => rankValue(c.rank) > rankValue(winningCard.rank))
          : trumps;
      if (beatingTrumps.length > 0) {
        return beatingTrumps[beatingTrumps.length - 1];
      }
    }
  }

  const nonTrumps = hand.filter(c => c.suit !== trump);
  const pool = nonTrumps.length > 0 ? nonTrumps : hand;
  return pool.slice().sort((a, b) => rankValue(a.rank) - rankValue(b.rank))[0];
}

/**
 * Formats two partner seat objects into a compact display label (e.g. "Aria & UBUNTU").
 */
export function formatPairNames(seatA, seatB) {
  const clean = (info) => {
    if (!info?.name) return '—';
    return info.isBot ? info.name.replace(/\s*\(Bot\)$/i, '') : info.name;
  };
  return `${clean(seatA)} & ${clean(seatB)}`;
}

/**
 * Returns true when at least one non-bot human player is seated.
 */
export function hasHumanPlayers(seats) {
  if (!seats) return false;
  return SEATS.some((s) => Boolean(seats[s] && !seats[s].isBot && seats[s].uid));
}

/**
 * Removes a leaving player's seat from room state; returns null if no humans remain
 * so callers / RTDB transactions delete empty or bot-only rooms.
 */
export function applyPlayerLeaveToRoom(room, leavingUid) {
  if (!room) return null;
  room.seats = room.seats || {};
  const seat = findMySeat(room.seats, leavingUid);
  if (seat) {
    room.seats[seat] = null;
  }
  if (!hasHumanPlayers(room.seats)) {
    return null;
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
}
