import {deckValue} from './matrix.mjs';
import {fees, size} from './stock.mjs';

export function cost(deck) { return deck.reduce((sum, row) => sum + fees[row], 0); }

export function limitsValid(limits) {
  return Number.isInteger(limits?.fee) && limits.fee >= 0 && limits.fee <= 16 &&
    Number.isInteger(limits.minimum) && limits.minimum >= -24 && limits.minimum <= 40;
}

export function plans(tiles, fixed, limits, signal = false) {
  if (!limitsValid(limits)) return {eligible: [], frontier: []};
  const eligible = [];
  function visit(deck) {
    const fee = cost(deck);
    if (fee > limits.fee) return;
    if (deck.length < size) {
      tiles.forEach((_, row) => visit([...deck, row]));
      return;
    }
    const outcome = deckValue(tiles, deck, signal);
    if (outcome.guarantee >= limits.minimum) eligible.push({code: deck.join(''), fee, ...outcome});
  }
  visit(fixed);
  const bestAtFee = new Map();
  for (const entry of eligible) bestAtFee.set(entry.fee, Math.max(bestAtFee.get(entry.fee) ?? -Infinity, entry.guarantee));
  let best = -Infinity;
  const frontier = [];
  for (const [fee, guarantee] of [...bestAtFee].sort((a, b) => a[0] - b[0])) {
    if (guarantee > best) {
      best = guarantee;
      frontier.push({fee, guarantee, options: eligible.filter(p => p.fee === fee && p.guarantee === guarantee)});
    }
  }
  return {eligible, frontier};
}
