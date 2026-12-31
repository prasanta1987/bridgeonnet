import {
  analyzeBidding,
  appendLog,
  formatBidShort,
  normArr,
  SEATS,
  SUIT_SYMBOLS
} from '../engine/bridgeEngine.js';
import { HEARTS_PASS_LABELS } from '../engine/heartsEngine.js';

export const LOG_KEY_PREFIX = 'bridgeonnet_logs_';
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

function getStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function logKey(roomId) {
  return `${LOG_KEY_PREFIX}${roomId}`;
}

export function loadRoomLogs(roomId, ttlMs = DEFAULT_TTL_MS) {
  if (!roomId) return [];
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(logKey(roomId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const updatedAt = Number(parsed?.updatedAt);
    if (!Number.isFinite(updatedAt) || Date.now() - updatedAt > ttlMs) {
      storage.removeItem(logKey(roomId));
      return [];
    }
    return normArr(parsed?.lines).slice(-50);
  } catch {
    try {
      storage.removeItem(logKey(roomId));
    } catch {
      // ignore storage errors
    }
    return [];
  }
}

export function saveRoomLogs(roomId, lines) {
  const clean = normArr(lines).slice(-50);
  if (!roomId) return clean;
  const storage = getStorage();
  if (!storage) return clean;
  try {
    storage.setItem(
      logKey(roomId),
      JSON.stringify({
        updatedAt: Date.now(),
        lines: clean
      })
    );
  } catch {
    // ignore quota / private mode errors
  }
  return clean;
}

export function appendRoomLogs(roomId, existingLines, newLines) {
  const additions = normArr(newLines).filter(Boolean);
  if (additions.length === 0) return normArr(existingLines).slice(-50);
  let next = normArr(existingLines);
  for (const line of additions) {
    next = appendLog(next, line);
  }
  return saveRoomLogs(roomId, next);
}

export function removeRoomLogs(roomId) {
  if (!roomId) return;
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(logKey(roomId));
  } catch {
    // ignore storage errors
  }
}

export function pruneExpiredRoomLogs(ttlMs = DEFAULT_TTL_MS) {
  const storage = getStorage();
  if (!storage) return 0;
  let removed = 0;
  try {
    const now = Date.now();
    const toDelete = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || !key.startsWith(LOG_KEY_PREFIX)) continue;
      try {
        const parsed = JSON.parse(storage.getItem(key) || '');
        const updatedAt = Number(parsed?.updatedAt);
        if (!Number.isFinite(updatedAt) || now - updatedAt > ttlMs) {
          toDelete.push(key);
        }
      } catch {
        toDelete.push(key);
      }
    }
    for (const key of toDelete) {
      storage.removeItem(key);
      removed++;
    }
  } catch {
    // ignore storage errors
  }
  return removed;
}

function lastTrickSignature(lastTrick) {
  if (!lastTrick?.winner) return '';
  const cards = normArr(lastTrick.cards)
    .map((t) => `${t?.seat || ''}${t?.card?.suit || ''}${t?.card?.rank || ''}`)
    .join(',');
  return `${lastTrick.winner}:${cards}`;
}

/**
 * Pure transition differ: derives human-readable Table Log lines locally from room state updates,
 * so game logs never need to be stored or broadcast in Firebase RTDB.
 */
export function deriveRoomLogEvents(prevRoom, nextRoom) {
  if (!prevRoom || !nextRoom) return [];
  const events = [];
  const isHearts = nextRoom.gameType === 'HEARTS';
  const isCallBreak = nextRoom.gameType === 'CALLBREAK';
  const prevSeats = prevRoom.seats || {};
  const nextSeats = nextRoom.seats || {};

  // Seat changes (detect swap cleanly vs join/leave/bot fill)
  const changedSeats = SEATS.filter((s) => {
    const p = prevSeats[s];
    const n = nextSeats[s];
    return (p?.uid || '') !== (n?.uid || '');
  });

  if (
    changedSeats.length === 2 &&
    (prevSeats[changedSeats[0]]?.uid || '') === (nextSeats[changedSeats[1]]?.uid || '') &&
    (prevSeats[changedSeats[1]]?.uid || '') === (nextSeats[changedSeats[0]]?.uid || '')
  ) {
    const [a, b] = changedSeats;
    events.push(`Swapped ${a} (${prevSeats[a]?.name || 'Empty'}) ↔ ${b} (${prevSeats[b]?.name || 'Empty'}).`);
  } else if (changedSeats.length > 0) {
    const botFilled = changedSeats.filter((s) => nextSeats[s]?.isBot && !prevSeats[s]?.isBot);
    if (changedSeats.length > 1 && botFilled.length === changedSeats.length) {
      events.push(`Host filled ${botFilled.length} open seat(s) with AI bots.`);
    } else {
      for (const s of changedSeats) {
        const p = prevSeats[s];
        const n = nextSeats[s];
        if (!p?.uid && n?.uid) {
          events.push(n.isBot ? `${n.name} took seat ${s}.` : `${n.name || s} joined seat ${s}.`);
        } else if (p?.uid && !n?.uid) {
          events.push(`${p.name || s} left seat ${s}.`);
        } else if (n?.isBot) {
          events.push(`${n.name} took seat ${s} to continue.`);
        } else if (n?.uid) {
          events.push(`${n.name || s} joined seat ${s}.`);
        }
      }
    }
  }

  // Returned to waiting lobby
  if (prevRoom.phase !== 'WAITING' && nextRoom.phase === 'WAITING') {
    events.push('Returned to table seats for partner swap.');
    return events;
  }

  // New hand dealt
  const prevHandNum = prevRoom.handNumber || 0;
  const nextHandNum = nextRoom.handNumber || 0;
  const handChanged = nextHandNum > prevHandNum;
  if (handChanged) {
    if (isHearts) {
      const dirLabel = HEARTS_PASS_LABELS[nextRoom.passDir] || nextRoom.passDir || '';
      events.push(`--- Bray Hand #${nextHandNum} dealt (${dirLabel}) ---`);
    } else if (isCallBreak) {
      const dealerName = nextSeats[nextRoom.dealer]?.name || nextRoom.dealer || 'N';
      events.push(`--- Call Break Round #${nextRoom.roundNumber || nextHandNum} dealt (Dealer: ${dealerName}, ♠ Trump) ---`);
    } else {
      const dealerName = nextSeats[nextRoom.dealer]?.name || nextRoom.dealer || 'N';
      events.push(`--- Hand #${nextHandNum} dealt (Dealer: ${dealerName}, Vuln: ${nextRoom.vulnerability || 'None'}) ---`);
    }
    return events;
  }

  // Call Break calls & transition to play
  if (isCallBreak) {
    const prevCalls = prevRoom.calls || {};
    const nextCalls = nextRoom.calls || {};
    for (const s of SEATS) {
      if (prevCalls[s] == null && nextCalls[s] != null) {
        const pName = nextSeats[s]?.name || s;
        events.push(`${pName} calls ${nextCalls[s]}.`);
      }
    }
    if (prevRoom.phase === 'BIDDING' && nextRoom.phase === 'PLAYING') {
      const leadName = nextSeats[nextRoom.turn]?.name || nextRoom.turn || 'N';
      events.push(`All calls locked. ${leadName} leads.`);
    }
  }

  // Hearts pass completed
  if (isHearts && prevRoom.phase === 'PASSING' && nextRoom.phase === 'PLAYING') {
    const leadName = nextSeats[nextRoom.turn]?.name || nextRoom.turn || 'N';
    events.push(`Cards passed (${nextRoom.passDir || 'LEFT'}). ${leadName} leads 2♣.`);
  }

  // Bridge bids appended
  if (!isHearts && !isCallBreak) {
    const prevBids = normArr(prevRoom.bids);
    const nextBids = normArr(nextRoom.bids);
    if (nextBids.length > prevBids.length) {
      for (let i = prevBids.length; i < nextBids.length; i++) {
        const b = nextBids[i];
        const pName = nextSeats[b.seat]?.name || b.seat;
        events.push(`${pName} bids ${formatBidShort(b)}.`);
      }
      const prevAuction = analyzeBidding(prevBids);
      const nextAuction = analyzeBidding(nextBids);
      if (!prevAuction.passedOut && nextAuction.passedOut) {
        events.push('All Pass — Hand Passed Out! Redealing...');
      }
    }

    // Contract finalized
    if (!prevRoom.contract && nextRoom.contract) {
      const c = nextRoom.contract;
      const declName = nextSeats[c.declarer]?.name || c.declarer;
      const dumName = nextSeats[c.dummy]?.name || c.dummy;
      const leadSeat = nextRoom.turn;
      const leadName = nextSeats[leadSeat]?.name || leadSeat;
      const dblTxt = c.redoubled ? 'XX' : c.doubled ? 'X' : '';
      events.push(
        `Contract: ${c.level}${SUIT_SYMBOLS[c.denom]}${dblTxt} by ${declName}. Dummy: ${dumName}. Opening lead: ${leadName}.`
      );
    }

    // Opening lead & dummy revealed
    if (!prevRoom.dummyRevealed && nextRoom.dummyRevealed) {
      const leadPlay = normArr(nextRoom.currentTrick)[0];
      if (leadPlay?.card) {
        const openerName = nextSeats[leadPlay.seat]?.name || leadPlay.seat;
        events.push(`${openerName} leads ${leadPlay.card.rank}${SUIT_SYMBOLS[leadPlay.card.suit]}. Dummy revealed.`);
      } else {
        events.push('Dummy revealed.');
      }
    }
  }

  // Hearts broken
  if (isHearts && !prevRoom.heartsBroken && nextRoom.heartsBroken) {
    const latestPlay = normArr(nextRoom.currentTrick).slice(-1)[0];
    const breakerName = latestPlay?.seat ? nextSeats[latestPlay.seat]?.name || latestPlay.seat : 'A player';
    events.push(`♥ ${breakerName} broke Hearts!`);
  }

  // Trick completed
  const prevTrickSig = lastTrickSignature(prevRoom.lastTrick);
  const nextTrickSig = lastTrickSignature(nextRoom.lastTrick);
  if (nextTrickSig && nextTrickSig !== prevTrickSig) {
    const winner = nextRoom.lastTrick.winner;
    const winName = nextSeats[winner]?.name || winner;
    if (isHearts) {
      const deltaPts = (nextRoom.handPoints?.[winner] || 0) - (prevRoom.handPoints?.[winner] || 0);
      events.push(`${winName} wins the trick${deltaPts > 0 ? ` (+${deltaPts} pts)` : ''}.`);
    } else if (isCallBreak) {
      const won = nextRoom.tricksTaken?.[winner] || 0;
      const call = nextRoom.calls?.[winner] || '-';
      events.push(`${winName} wins the trick (${won}/${call}).`);
    } else {
      events.push(`${winName} wins the trick (${nextRoom.tricksWon?.NS || 0}-${nextRoom.tricksWon?.EW || 0}).`);
    }
  }

  // Hand completed / scored
  if (!prevRoom.lastHandSummary && nextRoom.lastHandSummary) {
    const summary = nextRoom.lastHandSummary;
    if (summary.headline) {
      events.push(summary.details ? `${summary.headline} — ${summary.details}` : summary.headline);
    }
  }

  return events;
}
