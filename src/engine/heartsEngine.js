import { nextSeat, normArr, partnerOf, rankValue, SEATS, sortHand } from './bridgeEngine.js';

export const HEARTS_PASS_CYCLE = ['LEFT', 'RIGHT', 'ACROSS', 'HOLD'];
export const HEARTS_PASS_LABELS = {
  LEFT: 'Pass 3 Left',
  RIGHT: 'Pass 3 Right',
  ACROSS: 'Pass 3 Across',
  HOLD: 'No Pass (Hold)'
};
export const HEARTS_MATCH_TARGET = 100;

export function prevSeat(seat) {
  return SEATS[(SEATS.indexOf(seat) + 3) % 4];
}

export function cardId(card) {
  return `${card?.suit || ''}:${card?.rank || ''}`;
}

export function isQueenOfSpades(card) {
  return card?.suit === 'S' && card?.rank === 'Q';
}

export function cardPenaltyPoints(card) {
  if (!card) return 0;
  if (card.suit === 'H') return 1;
  if (isQueenOfSpades(card)) return 13;
  return 0;
}

export function findTwoOfClubsSeat(hands) {
  for (const s of SEATS) {
    const cards = normArr(hands?.[s]);
    if (cards.some((c) => c.suit === 'C' && c.rank === '2')) return s;
  }
  return 'N';
}

export function getPassTargetSeat(fromSeat, passDir) {
  if (passDir === 'LEFT') return nextSeat(fromSeat);
  if (passDir === 'RIGHT') return prevSeat(fromSeat);
  if (passDir === 'ACROSS') return partnerOf(fromSeat);
  return fromSeat;
}

export function isHeartsCardPlayable(card, hand, currentTrick = [], tricksPlayed = 0, heartsBroken = false) {
  const cards = normArr(hand);
  const trick = normArr(currentTrick);
  if (!card || !cards.some((c) => c.suit === card.suit && c.rank === card.rank)) return false;

  const isFirstTrick = tricksPlayed === 0;
  if (trick.length === 0) {
    if (isFirstTrick) {
      const hasTwoClubs = cards.some((c) => c.suit === 'C' && c.rank === '2');
      if (hasTwoClubs) return card.suit === 'C' && card.rank === '2';
    }
    if (card.suit === 'H' && !heartsBroken) {
      const hasNonHeart = cards.some((c) => c.suit !== 'H');
      if (hasNonHeart) return false;
    }
    return true;
  }

  const leadSuit = trick[0].card.suit;
  const hasLead = cards.some((c) => c.suit === leadSuit);
  if (hasLead && card.suit !== leadSuit) return false;

  if (isFirstTrick && cardPenaltyPoints(card) > 0) {
    const legalCards = hasLead ? cards.filter((c) => c.suit === leadSuit) : cards;
    const hasSafeCard = legalCards.some((c) => cardPenaltyPoints(c) === 0);
    if (hasSafeCard) return false;
  }

  return true;
}

export function determineHeartsTrickWinner(trick) {
  const arr = normArr(trick);
  if (arr.length === 0) return null;
  const leadSuit = arr[0].card.suit;
  let best = arr[0];
  for (let i = 1; i < arr.length; i++) {
    const cur = arr[i];
    if (cur.card.suit === leadSuit && rankValue(cur.card.rank) > rankValue(best.card.rank)) {
      best = cur;
    }
  }
  return best.seat;
}

export function resolveHeartsPass(hands, passSubmissions, passDir) {
  const nextHands = {};
  const receivedBySeat = { N: [], E: [], S: [], W: [] };

  for (const s of SEATS) {
    const hand = normArr(hands?.[s]);
    const passed = normArr(passSubmissions?.[s]).slice(0, 3);
    const passedSet = new Set(passed.map(cardId));
    nextHands[s] = hand.filter((c) => !passedSet.has(cardId(c)));
    const target = getPassTargetSeat(s, passDir);
    passed.forEach((c) => receivedBySeat[target].push(c));
  }

  for (const s of SEATS) {
    nextHands[s] = sortHand([...nextHands[s], ...receivedBySeat[s]]);
  }
  return nextHands;
}

export function calculateHeartsHandResult(handPointsBySeat = {}, totalScoresBefore = {}, seats = {}) {
  let shotMoonBy = null;
  for (const s of SEATS) {
    if ((handPointsBySeat[s] || 0) === 26) {
      shotMoonBy = s;
      break;
    }
  }

  const deltaBySeat = {};
  const cumulativeBySeat = {};
  for (const s of SEATS) {
    const delta = shotMoonBy ? (s === shotMoonBy ? 0 : 26) : handPointsBySeat[s] || 0;
    deltaBySeat[s] = delta;
    cumulativeBySeat[s] = (totalScoresBefore[s] || 0) + delta;
  }

  const maxTotal = Math.max(...SEATS.map((s) => cumulativeBySeat[s]));
  const matchFinished = maxTotal >= HEARTS_MATCH_TARGET;

  const ranked = SEATS.slice().sort((a, b) => cumulativeBySeat[a] - cumulativeBySeat[b]);
  const winnerSeat = ranked[0];
  const winnerName = seats?.[winnerSeat]?.name || winnerSeat;

  let headline = 'Hand Complete';
  if (shotMoonBy) {
    const moonName = seats?.[shotMoonBy]?.name || shotMoonBy;
    headline = `🌙 ${moonName} Shot the Moon!`;
  } else if (matchFinished) {
    headline = `🏆 ${winnerName} Wins the Match!`;
  }

  return {
    shotMoonBy,
    deltaBySeat,
    cumulativeBySeat,
    matchFinished,
    winnerSeat,
    headline
  };
}

export function chooseHeartsPassCards(hand) {
  const cards = normArr(hand);
  const dangerScore = (c) => {
    if (isQueenOfSpades(c)) return 100;
    if (c.suit === 'S' && (c.rank === 'A' || c.rank === 'K')) return 85 + rankValue(c.rank);
    if (c.suit === 'H') return 55 + rankValue(c.rank);
    return 15 + rankValue(c.rank);
  };
  return cards
    .slice()
    .sort((a, b) => dangerScore(b) - dangerScore(a))
    .slice(0, 3);
}

export function chooseHeartsBotCard(room, seat) {
  const hand = normArr(room?.hands?.[seat]);
  const trick = normArr(room?.currentTrick);
  const tricksPlayed = SEATS.reduce((sum, s) => sum + (room?.tricksTaken?.[s] || 0), 0);
  const heartsBroken = Boolean(room?.heartsBroken);

  const legal = hand.filter((c) => isHeartsCardPlayable(c, hand, trick, tricksPlayed, heartsBroken));
  if (legal.length === 0) return hand[0] || null;
  if (legal.length === 1) return legal[0];

  if (trick.length === 0) {
    // Lead lowest safe non-heart card (or lowest card if forced)
    const nonHearts = legal.filter((c) => c.suit !== 'H' && !isQueenOfSpades(c));
    const pool = nonHearts.length > 0 ? nonHearts : legal;
    return pool.slice().sort((a, b) => rankValue(a.rank) - rankValue(b.rank))[0];
  }

  const leadSuit = trick[0].card.suit;
  const following = legal.filter((c) => c.suit === leadSuit);
  if (following.length > 0) {
    let highestInSuit = trick[0].card;
    for (let i = 1; i < trick.length; i++) {
      if (trick[i].card.suit === leadSuit && rankValue(trick[i].card.rank) > rankValue(highestInSuit.rank)) {
        highestInSuit = trick[i].card;
      }
    }
    const under = following.filter((c) => rankValue(c.rank) < rankValue(highestInSuit.rank));
    if (under.length > 0) {
      return under.slice().sort((a, b) => rankValue(b.rank) - rankValue(a.rank))[0];
    }
    // Last player in trick with no penalty cards on table can safely win with highest to dump high cards
    const tablePenalty = trick.reduce((s, t) => s + cardPenaltyPoints(t.card), 0);
    if (trick.length === 3 && tablePenalty === 0) {
      const safeHigh = following.filter((c) => !isQueenOfSpades(c));
      if (safeHigh.length > 0) {
        return safeHigh.slice().sort((a, b) => rankValue(b.rank) - rankValue(a.rank))[0];
      }
    }
    return following.slice().sort((a, b) => rankValue(a.rank) - rankValue(b.rank))[0];
  }

  // Void in lead suit: dump Q♠ immediately, else highest Heart, else highest rank card
  const qSpades = legal.find(isQueenOfSpades);
  if (qSpades) return qSpades;
  const hearts = legal.filter((c) => c.suit === 'H');
  if (hearts.length > 0) {
    return hearts.slice().sort((a, b) => rankValue(b.rank) - rankValue(a.rank))[0];
  }
  return legal.slice().sort((a, b) => rankValue(b.rank) - rankValue(a.rank))[0];
}
