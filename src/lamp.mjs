import {tables, size} from './stock.mjs';

const code = word => [...String(word)].map(Number);
const signal = tables.Signal;

// Deterministic four-face pattern for a real calibration card. The pattern always
// contains exactly `flips` marked faces; the seed decides which faces are marked,
// so a genuinely opened card can be re-created from the original record.
export function cardPattern(seed, flips) {
  if (!Number.isInteger(flips) || flips < 0 || flips > 4) throw new Error('A calibration card records 0, 1 or 2 marked faces of four.');
  let state = 2166136261;
  const mix = text => {
    for (const ch of text) state = Math.imul(state ^ ch.charCodeAt(0), 16777619);
  };
  mix(seed);
  const order = [0, 1, 2, 3];
  for (let i = 3; i > 0; i--) {
    mix(String(i));
    const j = (state >>> 0) % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const faces = [0, 0, 0, 0];
  for (const face of order.slice(0, flips)) faces[face] = 1;
  return faces;
}

export function openCard(seed, flips) {
  const faces = cardPattern(seed, flips);
  return {flips, faces, opened: true};
}

// Lamp counts for one slot. Stripe slots (even) show Stripe on the unmarked
// faces; Dot slots (odd) show Stripe only on the marked faces.
export function slotLamp(slot, flips) {
  if (slot < 0 || slot >= size) throw new Error('Slots run from 0 to 7.');
  const physical = slot % 2; // 0 = Stripe sleeve, 1 = Dot sleeve
  const stripe = physical === 0 ? 4 - flips : flips;
  return {physical, stripe, dot: 4 - stripe};
}

export function lampCounts(profile) {
  if (profile.length !== size) throw new Error('A lamp board has eight slots.');
  return profile.map((flips, slot) => slotLamp(slot, flips));
}

// Full analysis from a deck word and an eight-entry flip profile.
export function lampAnalysis(deckWord, profile) {
  const deck = code(deckWord);
  if (deck.length !== size || profile.length !== size) throw new Error('Eight tickets and eight cards are required.');
  const lamps = lampCounts(profile);
  const joint = [[0, 0, 0], [0, 0, 0]];
  const denominator = [0, 0];
  for (let slot = 0; slot < size; slot++) {
    const {stripe, dot} = lamps[slot];
    denominator[0] += stripe;
    denominator[1] += dot;
    for (let column = 0; column < 3; column++) {
      const value = signal[deck[slot]][column];
      joint[0][column] += stripe * value;
      joint[1][column] += dot * value;
    }
  }
  const classes = ['Stripe', 'Dot'].map((label, g) => {
    const conditional = joint[g].map(numerator => ({numerator, denominator: denominator[g]}));
    const worst = Math.min(...joint[g]);
    const worstColumns = joint[g].flatMap((value, column) => value === worst ? [column] : []);
    return {label, denominator: denominator[g], probability: {numerator: denominator[g], denominator: 32},
      joint: joint[g], conditional, worstNumerator: worst, worstColumns};
  });
  const worstColumnTotal = Math.min(...[0, 1, 2].map(c => joint[0][c] + joint[1][c]));
  const guaranteeNumerator = Math.min(...joint[0]) + Math.min(...joint[1]);
  // The two weighted floor guarantees are algebraically identical. The first
  // sums the per-class joint minima; the second weights each class's own
  // conditional floor by its real lamp probability (denominator / 32) and
  // rescales to a numerator over 32. Equal-weighting the conditional means,
  // or taking one overall worst column, would both be wrong.
  const weightedGuarantees = [
    {name: 'class-floor', numerator: guaranteeNumerator, denominator: 32},
    {name: 'weighted-conditional', numerator: classes.reduce((sum, c) => sum + (c.worstNumerator / c.denominator) * c.denominator, 0), denominator: 32}
  ];
  return {lamps, joint, denominator, classes, worstColumnTotal,
    guaranteeNumerator, guarantee: {numerator: guaranteeNumerator, denominator: 32},
    weightedGuarantees};
}

// Enumerate the 32 equally likely (slot, face) outcomes against the actual
// calibration cards. Each row records the physical sleeve, the real marked
// bit, and the lamp the opponent would actually see.
export function enumerateOutcomes(cards) {
  if (cards.length !== size || cards.some(card => !card?.opened)) throw new Error('Open all eight real calibration cards first.');
  const outcomes = [];
  for (let slot = 0; slot < size; slot++) {
    for (let face = 0; face < 4; face++) {
      const physical = slot % 2;
      const marked = cards[slot].faces[face];
      outcomes.push({slot, face, physical, marked, lamp: physical ^ marked});
    }
  }
  return outcomes;
}

// Resolve the real lamp shown on one sampled face using an actual card pattern.
export function faceLamp(slot, faces, face) {
  if (face < 0 || face > 3) throw new Error('Each card has four faces.');
  const physical = slot % 2;
  const marked = faces[face];
  return {slot, face, physical, marked, lamp: physical ^ marked}; // 0 = Stripe shown, 1 = Dot shown
}

export function lampText({numerator, denominator}) {
  const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a);
  const g = gcd(numerator, denominator);
  return denominator / g === 1 ? String(numerator / g) : `${numerator / g}/${denominator / g}`;
}
