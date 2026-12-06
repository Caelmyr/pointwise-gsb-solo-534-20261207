import {fees, lampBoards, size} from './stock.mjs';
import {lampAnalysis} from './lamp.mjs';
import {cost} from './orders.mjs';

export {cost};

// Enumerate every completion of a real physical prefix on a named lamp board.
// The guarantee uses each class's own worst column, summed over the 32 faces.
export function lampPlans(fixed, board = 'Uniform', limits = {fee: 8, minimum: 0}) {
  const profile = lampBoards[board];
  const eligible = [];
  function visit(deck) {
    const fee = cost(deck);
    if (fee > limits.fee) return;
    if (deck.length < size) {
      [0, 1, 2].forEach(row => visit([...deck, row]));
      return;
    }
    const result = lampAnalysis(deck.join(''), profile);
    if (result.guaranteeNumerator >= limits.minimum) {
      eligible.push({code: deck.join(''), fee, numerator: result.guaranteeNumerator,
        denominator: 32, joint: result.joint, counts: result.denominator});
    }
  }
  visit([...fixed]);
  const bestAtFee = new Map();
  for (const entry of eligible) bestAtFee.set(entry.fee, Math.max(bestAtFee.get(entry.fee) ?? -Infinity, entry.numerator));
  let best = -Infinity;
  const frontier = [];
  for (const [fee, numerator] of [...bestAtFee].sort((a, b) => a[0] - b[0])) {
    if (numerator > best) {
      best = numerator;
      frontier.push({fee, numerator, denominator: 32,
        options: eligible.filter(p => p.fee === fee && p.numerator === numerator)});
    }
  }
  return {eligible, frontier, total: 3 ** (size - fixed.length)};
}

export const lampFractionText = numerator => {
  const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a);
  const g = gcd(numerator, 32);
  return 32 / g === 1 ? String(numerator / g) : `${numerator / g}/${32 / g}`;
};
