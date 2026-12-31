import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  analyzeBidding,
  applyPlayerLeaveToRoom,
  calculateBridgeScore,
  canonicalToVisual,
  createSortedHands,
  determineTrickWinner,
  generateRoomCode,
  hasHumanPlayers,
  isBidLegal,
  normalizeRoomCode,
  partnerOf,
  rankValue,
  SEATS,
  SUITS_SORT,
  visualToCanonical
} from '../src/engine/bridgeEngine.js';
import {
  calculateHeartsHandResult,
  cardPenaltyPoints,
  determineHeartsTrickWinner,
  isHeartsCardPlayable,
  resolveHeartsPass
} from '../src/engine/heartsEngine.js';
import {
  calculateCallBreakHandResult,
  CALLBREAK_TOTAL_ROUNDS,
  chooseCallBreakBid,
  chooseCallBreakCard,
  determineCallBreakTrickWinner,
  isCallBreakCardPlayable
} from '../src/engine/callBreakEngine.js';
import {
  deriveRoomLogEvents,
  loadRoomLogs,
  LOG_KEY_PREFIX,
  pruneExpiredRoomLogs,
  removeRoomLogs,
  saveRoomLogs
} from '../src/utils/localRoomLogs.js';

assert.equal(normalizeRoomCode('482910'), '482910');
assert.equal(normalizeRoomCode('482-910'), '482910');
assert.equal(normalizeRoomCode(' 482 910 '), '482910');
assert.match(generateRoomCode(), /^\d{6}$/);

// 1. Perspective rotation bijectivity & partnership preservation
for (const mySeat of SEATS) {
  assert.equal(canonicalToVisual(mySeat, mySeat), 'S');
  assert.equal(canonicalToVisual(partnerOf(mySeat), mySeat), 'N');
  for (const s of SEATS) {
    assert.equal(visualToCanonical(canonicalToVisual(s, mySeat), mySeat), s);
  }
}

// 2. Deck deal & alternating Black->Red sort (S, H, C, D)
assert.deepEqual(SUITS_SORT, ['S', 'H', 'C', 'D']);
const hands = createSortedHands();
const allCards = new Set();
for (const s of SEATS) {
  assert.equal(hands[s].length, 13);
  for (let i = 0; i < hands[s].length; i++) {
    allCards.add(`${hands[s][i].suit}${hands[s][i].rank}`);
    if (i > 0) {
      const prev = hands[s][i - 1];
      const curr = hands[s][i];
      const prevIdx = SUITS_SORT.indexOf(prev.suit);
      const currIdx = SUITS_SORT.indexOf(curr.suit);
      assert.ok(currIdx >= prevIdx);
      if (currIdx === prevIdx) {
        assert.ok(rankValue(prev.rank) > rankValue(curr.rank));
      }
    }
  }
}
assert.equal(allCards.size, 52);

// 3. Bidding legality (X, XX, declarer resolution, 4-pass)
const bids = [
  { seat: 'N', type: 'BID', level: 1, denom: 'H' },
  { seat: 'E', type: 'PASS' },
  { seat: 'S', type: 'BID', level: 2, denom: 'H' },
  { seat: 'W', type: 'DOUBLE' },
  { seat: 'N', type: 'REDOUBLE' },
  { seat: 'E', type: 'PASS' },
  { seat: 'S', type: 'PASS' },
  { seat: 'W', type: 'PASS' }
];
const auc = analyzeBidding(bids);
assert.equal(auc.auctionClosed, true);
assert.equal(auc.contract.declarer, 'N');
assert.equal(auc.contract.dummy, 'S');
assert.equal(auc.contract.redoubled, true);

const midAuction = analyzeBidding(bids.slice(0, 3));
assert.equal(isBidLegal({ type: 'DOUBLE' }, 'W', midAuction), true);
assert.equal(isBidLegal({ type: 'REDOUBLE' }, 'W', midAuction), false);

const pass4 = analyzeBidding([
  { seat: 'N', type: 'PASS' },
  { seat: 'E', type: 'PASS' },
  { seat: 'S', type: 'PASS' },
  { seat: 'W', type: 'PASS' }
]);
assert.equal(pass4.passedOut, true);

// 4. Trick winner with trump
const winner = determineTrickWinner(
  [
    { seat: 'W', card: { suit: 'D', rank: 'A' } },
    { seat: 'N', card: { suit: 'D', rank: 'K' } },
    { seat: 'E', card: { suit: 'H', rank: '2' } },
    { seat: 'S', card: { suit: 'D', rank: 'Q' } }
  ],
  'H'
);
assert.equal(winner, 'E');

// 5. Scoring
const s1 = calculateBridgeScore(
  { level: 3, denom: 'NT', declarer: 'S', dummy: 'N', doubled: false, redoubled: false },
  { NS: 10, EW: 3 },
  'None',
  {}
);
assert.equal(s1.awardSide, 'NS');
assert.equal(s1.points, 430);
assert.deepEqual(s1.breakdown.trickScore, [100, 0]);
assert.deepEqual(s1.breakdown.overtricks, [30, 0]);
assert.deepEqual(s1.breakdown.gameBonus, [300, 0]);
assert.deepEqual(s1.breakdown.boardScore, [430, 0]);

const s2 = calculateBridgeScore(
  { level: 6, denom: 'H', declarer: 'S', dummy: 'N', doubled: false, redoubled: false },
  { NS: 12, EW: 1 },
  'NS',
  {}
);
assert.equal(s2.points, 1430);
assert.deepEqual(s2.breakdown.slamBonus, [750, 0]);

const s3 = calculateBridgeScore(
  { level: 3, denom: 'NT', declarer: 'S', dummy: 'N', doubled: true, redoubled: false },
  { NS: 7, EW: 6 },
  'NS',
  {}
);
assert.equal(s3.awardSide, 'EW');
assert.equal(s3.points, 500);
assert.deepEqual(s3.breakdown.undertricks, [0, 500]);
assert.deepEqual(s3.breakdown.boardScore, [0, 500]);

// 6. Bray (Hearts) rules & Shoot the Moon scoring
assert.equal(cardPenaltyPoints({ suit: 'H', rank: '2' }), 1);
assert.equal(cardPenaltyPoints({ suit: 'S', rank: 'Q' }), 13);
assert.equal(cardPenaltyPoints({ suit: 'S', rank: 'A' }), 0);

const testHand = [
  { suit: 'C', rank: '2' },
  { suit: 'C', rank: 'K' },
  { suit: 'H', rank: 'A' },
  { suit: 'S', rank: 'Q' }
];
assert.equal(isHeartsCardPlayable({ suit: 'C', rank: '2' }, testHand, [], 0, false), true);
assert.equal(isHeartsCardPlayable({ suit: 'C', rank: 'K' }, testHand, [], 0, false), false);
assert.equal(isHeartsCardPlayable({ suit: 'H', rank: 'A' }, testHand, [], 1, false), false);
assert.equal(isHeartsCardPlayable({ suit: 'H', rank: 'A' }, testHand, [], 1, true), true);

assert.equal(
  determineHeartsTrickWinner([
    { seat: 'W', card: { suit: 'C', rank: '10' } },
    { seat: 'N', card: { suit: 'H', rank: 'A' } },
    { seat: 'E', card: { suit: 'C', rank: 'K' } },
    { seat: 'S', card: { suit: 'C', rank: '2' } }
  ]),
  'E'
);

const passRes = resolveHeartsPass(
  {
    N: hands.N,
    E: hands.E,
    S: hands.S,
    W: hands.W
  },
  {
    N: hands.N.slice(0, 3),
    E: hands.E.slice(0, 3),
    S: hands.S.slice(0, 3),
    W: hands.W.slice(0, 3)
  },
  'LEFT'
);
for (const s of SEATS) assert.equal(passRes[s].length, 13);

const moonRes = calculateHeartsHandResult({ N: 26, E: 0, S: 0, W: 0 }, { N: 10, E: 5, S: 2, W: 8 }, {});
assert.equal(moonRes.shotMoonBy, 'N');
assert.deepEqual(moonRes.deltaBySeat, { N: 0, E: 26, S: 26, W: 26 });

// 7. Validate sw.js syntax & manifest JSON
const swCode = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
new vm.Script(swCode, { filename: 'sw.js' });
const manifest = JSON.parse(fs.readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
assert.equal(manifest.display, 'standalone');

// 8. Validate local room log derivation & 24h TTL cleanup
const seats4 = {
  N: { uid: 'uN', name: 'Anika', isBot: false },
  E: { uid: 'uE', name: 'Vikram', isBot: true },
  S: { uid: 'uS', name: 'PK', isBot: false },
  W: { uid: 'uW', name: 'Dev', isBot: true }
};
const bridgeWait = { gameType: 'BRIDGE', phase: 'WAITING', handNumber: 0, seats: seats4, bids: [] };
const bridgeDeal = { ...bridgeWait, phase: 'BIDDING', handNumber: 1, dealer: 'N', vulnerability: 'None', turn: 'N' };
assert.equal(deriveRoomLogEvents(bridgeWait, bridgeDeal).length, 1);
assert.match(deriveRoomLogEvents(bridgeWait, bridgeDeal)[0], /Hand #1 dealt/);

const bridgeBid = { ...bridgeDeal, bids: [{ seat: 'N', type: 'BID', level: 1, denom: 'S' }], turn: 'E' };
assert.match(deriveRoomLogEvents(bridgeDeal, bridgeBid)[0], /Anika bids 1♠/);

const bridgeContract = {
  ...bridgeBid,
  phase: 'PLAYING',
  contract: { level: 1, denom: 'S', declarer: 'N', dummy: 'S', doubled: false, redoubled: false },
  turn: 'E'
};
assert.equal(deriveRoomLogEvents(bridgeBid, bridgeContract).length, 1);
assert.match(deriveRoomLogEvents(bridgeBid, bridgeContract)[0], /Contract: 1♠ by Anika/);

const bridgeTrick = {
  ...bridgeContract,
  tricksWon: { NS: 1, EW: 0 },
  lastTrick: { winner: 'N', cards: [{ seat: 'E', card: { suit: 'S', rank: '4' } }] }
};
assert.match(deriveRoomLogEvents(bridgeContract, bridgeTrick)[0], /Anika wins the trick \(1-0\)/);

const heartsPass = { gameType: 'HEARTS', phase: 'PASSING', handNumber: 1, passDir: 'LEFT', seats: seats4, heartsBroken: false, handPoints: { N: 0, E: 0, S: 0, W: 0 } };
const heartsPlay = { ...heartsPass, phase: 'PLAYING', turn: 'S' };
assert.match(deriveRoomLogEvents(heartsPass, heartsPlay)[0], /Cards passed \(LEFT\)\. PK leads 2♣/);

const heartsBreak = { ...heartsPlay, heartsBroken: true, currentTrick: [{ seat: 'S', card: { suit: 'H', rank: '2' } }] };
assert.match(deriveRoomLogEvents(heartsPlay, heartsBreak)[0], /PK broke Hearts/);

const heartsTrick = {
  ...heartsBreak,
  handPoints: { N: 0, E: 0, S: 3, W: 0 },
  lastTrick: { winner: 'S', cards: [{ seat: 'S', card: { suit: 'H', rank: '2' } }] }
};
assert.match(deriveRoomLogEvents(heartsBreak, heartsTrick)[0], /PK wins the trick \(\+3 pts\)/);

// Seat swap event
const swappedSeats = { ...seats4, N: seats4.S, S: seats4.N };
assert.match(deriveRoomLogEvents(bridgeWait, { ...bridgeWait, seats: swappedSeats })[0], /Swapped N \(Anika\) ↔ S \(PK\)/);

// Mock localStorage to verify 24h TTL pruning
const store = new Map();
globalThis.localStorage = {
  get length() { return store.size; },
  key: (i) => [...store.keys()][i] ?? null,
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k)
};
saveRoomLogs('111111', ['fresh line']);
store.set(`${LOG_KEY_PREFIX}222222`, JSON.stringify({ updatedAt: Date.now() - 25 * 60 * 60 * 1000, lines: ['old line'] }));
store.set(`${LOG_KEY_PREFIX}bad`, 'not-json');
store.set('bridgeonnet_player_name', 'PK');
const pruned = pruneExpiredRoomLogs(24 * 60 * 60 * 1000);
assert.equal(pruned, 2);
assert.deepEqual(loadRoomLogs('111111'), ['fresh line']);
assert.equal(store.get('bridgeonnet_player_name'), 'PK');
removeRoomLogs('111111');
assert.deepEqual(loadRoomLogs('111111'), []);
delete globalThis.localStorage;

// Verify empty / bot-only room cleanup helpers
assert.equal(hasHumanPlayers({ N: { uid: 'bot_N', isBot: true }, E: null, S: null, W: null }), false);
assert.equal(hasHumanPlayers({ N: { uid: 'u1', isBot: false }, E: { uid: 'bot_E', isBot: true } }), true);
assert.equal(
  applyPlayerLeaveToRoom(
    {
      hostUid: 'u1',
      seats: {
        N: { uid: 'u1', name: 'Host', isBot: false },
        E: { uid: 'bot_E', name: 'Vikram (Bot)', isBot: true },
        S: { uid: 'bot_S', name: 'Mira (Bot)', isBot: true },
        W: { uid: 'bot_W', name: 'Dev (Bot)', isBot: true }
      }
    },
    'u1'
  ),
  null
);
const roomAfterHostLeft = applyPlayerLeaveToRoom(
  {
    hostUid: 'u1',
    presence: { u2: { online: true } },
    seats: {
      N: { uid: 'u1', name: 'Host', isBot: false },
      E: { uid: 'u2', name: 'Friend', isBot: false },
      S: { uid: 'bot_S', name: 'Mira (Bot)', isBot: true },
      W: null
    }
  },
  'u1'
);
assert.equal(roomAfterHostLeft.hostUid, 'u2');
assert.equal(roomAfterHostLeft.seats.N, null);

// Call Break rules, scoring, bot AI, and log transitions
const cbHand = [
  { suit: 'H', rank: 'K' },
  { suit: 'H', rank: '5' },
  { suit: 'S', rank: '9' },
  { suit: 'S', rank: '4' },
  { suit: 'C', rank: 'A' }
];
const cbTrickH10 = [{ seat: 'W', card: { suit: 'H', rank: '10' } }];
// Must beat winning Heart if able
assert.equal(isCallBreakCardPlayable({ suit: 'H', rank: 'K' }, cbHand, cbTrickH10), true);
assert.equal(isCallBreakCardPlayable({ suit: 'H', rank: '5' }, cbHand, cbTrickH10), false);
// If a Spade already trumped Hearts, follower with Hearts just follows suit freely
const cbTrickTrumped = [
  { seat: 'W', card: { suit: 'H', rank: '10' } },
  { seat: 'N', card: { suit: 'S', rank: '2' } }
];
assert.equal(isCallBreakCardPlayable({ suit: 'H', rank: '5' }, cbHand, cbTrickTrumped), true);

// Void in Diamond lead: must over-trump 7S with 9S (not 4S, not CA)
const cbTrickDWith7S = [
  { seat: 'W', card: { suit: 'D', rank: 'A' } },
  { seat: 'N', card: { suit: 'S', rank: '7' } }
];
assert.equal(isCallBreakCardPlayable({ suit: 'S', rank: '9' }, cbHand, cbTrickDWith7S), true);
assert.equal(isCallBreakCardPlayable({ suit: 'S', rank: '4' }, cbHand, cbTrickDWith7S), false);
assert.equal(isCallBreakCardPlayable({ suit: 'C', rank: 'A' }, cbHand, cbTrickDWith7S), false);

// Void in Diamond lead when K♠ already played and we only hold 9♠/4♠: free to play anything
const cbTrickDWithKS = [
  { seat: 'W', card: { suit: 'D', rank: 'A' } },
  { seat: 'N', card: { suit: 'S', rank: 'K' } }
];
assert.equal(isCallBreakCardPlayable({ suit: 'C', rank: 'A' }, cbHand, cbTrickDWithKS), true);

assert.equal(
  determineCallBreakTrickWinner([
    { seat: 'W', card: { suit: 'D', rank: 'A' } },
    { seat: 'N', card: { suit: 'S', rank: '2' } },
    { seat: 'E', card: { suit: 'S', rank: '7' } },
    { seat: 'S', card: { suit: 'H', rank: 'K' } }
  ]),
  'E'
);

const cbBid = chooseCallBreakBid(cbHand);
assert.ok(cbBid >= 1 && cbBid <= 8);
const cbBotPick = chooseCallBreakCard(
  { hands: { S: cbHand }, currentTrick: cbTrickDWith7S, calls: { S: 3 }, tricksTaken: { S: 1 } },
  'S'
);
assert.deepEqual(cbBotPick, { suit: 'S', rank: '9' });

const cbRound5 = calculateCallBreakHandResult(
  { N: 3, E: 4, S: 2, W: 3 },
  { N: 5, E: 3, S: 2, W: 3 },
  { N: 10, E: 8.1, S: 9.2, W: 6 },
  CALLBREAK_TOTAL_ROUNDS,
  seats4
);
assert.equal(cbRound5.deltaBySeat.N, 3.2);
assert.equal(cbRound5.deltaBySeat.E, -4);
assert.equal(cbRound5.cumulativeBySeat.N, 13.2);
assert.equal(cbRound5.cumulativeBySeat.E, 4.1);
assert.equal(cbRound5.matchFinished, true);
assert.equal(cbRound5.winnerSeat, 'N');

// Call Break log diffing
const cbWait = { gameType: 'CALLBREAK', phase: 'WAITING', handNumber: 0, seats: seats4 };
const cbBidState = { gameType: 'CALLBREAK', phase: 'BIDDING', handNumber: 1, roundNumber: 1, dealer: 'N', turn: 'E', calls: {}, seats: seats4 };
assert.match(deriveRoomLogEvents(cbWait, cbBidState)[0], /Call Break Round #1 dealt/);
const cbCalled = { ...cbBidState, calls: { E: 3 }, turn: 'S' };
assert.match(deriveRoomLogEvents(cbBidState, cbCalled)[0], /Vikram calls 3/);

console.log('All Bridge Engine + SW + PWA + Local Log + Call Break checks passed!');
