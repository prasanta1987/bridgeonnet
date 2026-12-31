import { determineTrickWinner, normArr, rankValue, SEATS } from './bridgeEngine.js';

export const CALLBREAK_TOTAL_ROUNDS = 5;
export const CALLBREAK_MIN_CALL = 1;
export const CALLBREAK_MAX_CALL = 8;

export function roundCallBreakScore(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export function formatCallBreakScore(val) {
  const num = roundCallBreakScore(val);
  return Number.isInteger(num) ? `${num}` : num.toFixed(1);
}

/**
 * Returns the currently winning card on the table for Call Break (Spades are always trump).
 */
export function currentCallBreakWinningCard(trick = []) {
  const arr = normArr(trick);
  if (arr.length === 0) return null;
  const leadSuit = arr[0].card.suit;
  let best = arr[0].card;

  for (let i = 1; i < arr.length; i++) {
    const cur = arr[i].card;
    if (cur.suit === 'S') {
      if (best.suit !== 'S' || rankValue(cur.rank) > rankValue(best.rank)) {
        best = cur;
      }
    } else if (best.suit !== 'S' && cur.suit === leadSuit && rankValue(cur.rank) > rankValue(best.rank)) {
      best = cur;
    }
  }
  return best;
}

/**
 * Standard Call Break play legality:
 * - Lead any card when starting a trick.
 * - Must follow lead suit; if lead suit is currently winning and you can beat it, must play higher.
 * - If void in lead suit, must play a Spade higher than the winning Spade (or any Spade if none played yet);
 *   only free to play another suit when unable to beat the winning Spade.
 */
export function isCallBreakCardPlayable(card, hand, currentTrick = []) {
  const cards = normArr(hand);
  const trick = normArr(currentTrick);
  if (!card || !cards.some((c) => c.suit === card.suit && c.rank === card.rank)) return false;

  if (trick.length === 0) return true;

  const leadSuit = trick[0].card.suit;
  const winCard = currentCallBreakWinningCard(trick);
  const inLead = cards.filter((c) => c.suit === leadSuit);

  if (inLead.length > 0) {
    if (card.suit !== leadSuit) return false;
    if (winCard && winCard.suit === leadSuit) {
      const canBeatInLead = inLead.some((c) => rankValue(c.rank) > rankValue(winCard.rank));
      if (canBeatInLead) {
        return rankValue(card.rank) > rankValue(winCard.rank);
      }
    }
    return true;
  }

  // Void in lead suit
  const spades = cards.filter((c) => c.suit === 'S');
  if (spades.length > 0 && winCard) {
    if (winCard.suit !== 'S') {
      return card.suit === 'S';
    }
    const higherSpades = spades.filter((c) => rankValue(c.rank) > rankValue(winCard.rank));
    if (higherSpades.length > 0) {
      return card.suit === 'S' && rankValue(card.rank) > rankValue(winCard.rank);
    }
  }

  return true;
}

export function determineCallBreakTrickWinner(trick) {
  return determineTrickWinner(trick, 'S');
}

export function calculateCallBreakHandResult(
  callsBySeat = {},
  tricksTakenBySeat = {},
  totalScoresBefore = {},
  roundNumber = 1,
  seats = {}
) {
  const deltaBySeat = {};
  const cumulativeBySeat = {};

  for (const s of SEATS) {
    const bid = Number(callsBySeat?.[s]) || 1;
    const won = Number(tricksTakenBySeat?.[s]) || 0;
    const delta = won < bid ? -bid : roundCallBreakScore(bid + (won - bid) * 0.1);
    deltaBySeat[s] = delta;
    cumulativeBySeat[s] = roundCallBreakScore((Number(totalScoresBefore?.[s]) || 0) + delta);
  }

  const matchFinished = roundNumber >= CALLBREAK_TOTAL_ROUNDS;
  const ranked = SEATS.slice().sort((a, b) => cumulativeBySeat[b] - cumulativeBySeat[a]);
  const winnerSeat = ranked[0];
  const winnerName = seats?.[winnerSeat]?.name || winnerSeat;

  const headline = matchFinished
    ? `🏆 ${winnerName} Wins Call Break!`
    : `Round ${roundNumber} / ${CALLBREAK_TOTAL_ROUNDS} Complete`;

  return {
    roundNumber,
    callsBySeat: { ...callsBySeat },
    tricksTakenBySeat: { ...tricksTakenBySeat },
    deltaBySeat,
    cumulativeBySeat,
    matchFinished,
    winnerSeat,
    headline
  };
}

export function chooseCallBreakBid(hand) {
  const cards = normArr(hand);
  const bySuit = { S: [], H: [], D: [], C: [] };
  cards.forEach((c) => bySuit[c.suit]?.push(c));

  let est = 0;

  // Spades (permanent trump)
  const spades = bySuit.S.slice().sort((a, b) => rankValue(b.rank) - rankValue(a.rank));
  const hasAceS = spades.some((c) => c.rank === 'A');
  const hasKingS = spades.some((c) => c.rank === 'K');
  const hasQueenS = spades.some((c) => c.rank === 'Q');
  if (hasAceS) est += 1.0;
  if (hasKingS && spades.length >= 2) est += 0.9;
  if (hasQueenS && spades.length >= 3) est += 0.7;
  if (spades.length >= 4) est += (spades.length - 3) * 0.65;

  // Side suits (Aces, guarded Kings, void/singleton ruffing potential when holding >=2 Spades)
  for (const suit of ['H', 'D', 'C']) {
    const sc = bySuit[suit];
    if (sc.some((c) => c.rank === 'A')) est += 0.95;
    if (sc.some((c) => c.rank === 'K') && sc.length >= 2 && sc.length <= 5) est += 0.6;
    if (sc.some((c) => c.rank === 'Q') && sc.length >= 3 && sc.length <= 4) est += 0.25;
    if (sc.length === 0 && spades.length >= 2) est += 0.55;
    else if (sc.length === 1 && spades.length >= 3) est += 0.3;
  }

  return Math.max(CALLBREAK_MIN_CALL, Math.min(CALLBREAK_MAX_CALL, Math.round(est)));
}

export function chooseCallBreakCard(room, seat) {
  const hand = normArr(room?.hands?.[seat]);
  const trick = normArr(room?.currentTrick);
  const legal = hand.filter((c) => isCallBreakCardPlayable(c, hand, trick));
  if (legal.length === 0) return hand[0] || null;
  if (legal.length === 1) return legal[0];

  const myCall = Number(room?.calls?.[seat]) || 1;
  const myWon = Number(room?.tricksTaken?.[seat]) || 0;
  const needsTricks = myWon < myCall;

  if (trick.length === 0) {
    const nonSpades = legal.filter((c) => c.suit !== 'S');
    const pool = nonSpades.length > 0 ? nonSpades : legal;
    if (needsTricks) {
      const aces = pool.filter((c) => c.rank === 'A');
      if (aces.length > 0) return aces[0];
      return pool.slice().sort((a, b) => rankValue(b.rank) - rankValue(a.rank))[0];
    }
    return pool.slice().sort((a, b) => rankValue(a.rank) - rankValue(b.rank))[0];
  }

  const winCard = currentCallBreakWinningCard(trick);
  const leadSuit = trick[0].card.suit;

  const canBeat = (c) => {
    if (!winCard) return true;
    if (c.suit === 'S') {
      return winCard.suit !== 'S' || rankValue(c.rank) > rankValue(winCard.rank);
    }
    return winCard.suit !== 'S' && c.suit === leadSuit && rankValue(c.rank) > rankValue(winCard.rank);
  };

  const winningLegal = legal.filter(canBeat);
  if (winningLegal.length > 0) {
    // Win as cheaply as possible (prefer non-spades over spades, and lowest rank)
    return winningLegal.slice().sort((a, b) => {
      if (a.suit === 'S' && b.suit !== 'S') return 1;
      if (b.suit === 'S' && a.suit !== 'S') return -1;
      return rankValue(a.rank) - rankValue(b.rank);
    })[0];
  }

  // Cannot win: shed lowest non-Spade card
  const nonSpades = legal.filter((c) => c.suit !== 'S');
  const dumpPool = nonSpades.length > 0 ? nonSpades : legal;
  return dumpPool.slice().sort((a, b) => rankValue(a.rank) - rankValue(b.rank))[0];
}
