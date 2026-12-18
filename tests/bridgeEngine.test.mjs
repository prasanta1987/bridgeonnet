import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  analyzeBidding,
  calculateBridgeScore,
  canonicalToVisual,
  createSortedHands,
  determineTrickWinner,
  generateRoomCode,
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

console.log('All Bridge Engine + SW + PWA checks passed!');
