import {lampBoards, size} from './stock.mjs';
import {lampAnalysis} from './lamp.mjs';
import {cost, lampFractionText} from './lamporders.mjs';
import {lampSeal} from './lampjournal.mjs';

const stamp = (lot, slot) => `${lot}-S${slot + 1}`;

// A continuation work order always starts from a sealed source archive with a
// real physical prefix already installed and real calibration cards attached.
export function openWorkOrder(session, limits = {fee: 8, minimum: 0}) {
  if (session.kind !== 'Lamp' || session.placements.length < 2) throw new Error('Open a lamp shift with at least two real tickets installed.');
  const prefix = session.placements.map(entry => entry.row);
  return {
    format: 'lamp-workorder-v1',
    source: session.lot,
    board: session.board,
    lot: session.lot,
    prefix,
    prefixStamps: session.placements.map((entry, slot) => stamp(session.lot, slot)),
    sourceSeal: null,
    placed: [],
    placedStamps: [],
    sourceCards: session.cards.filter(card => card.opened).map(card => ({slot: card.slot, cardId: card.cardId, flips: card.flips})),
    limits: {...limits},
    adopted: null,
    signoff: null
  };
}

export function workOrderFee(order) {
  return cost([...order.prefix, ...order.placed]);
}

// Recompute every remaining completion from the actual fixed prefix. Limits
// only ever tighten or loosen the search; they never change the real tickets.
export function recalc(order, limits, profile) {
  const fixed = [...order.prefix, ...order.placed];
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
      eligible.push({code: deck.join(''), fee, numerator: result.guaranteeNumerator});
    }
  }
  visit(fixed);
  return {eligible, total: 3 ** (size - fixed.length)};
}

export function workOrderPlans(order, limits = order.limits) {
  return recalc(order, limits, lampBoards[order.board]);
}

// Place the next physical ticket. A chosen plan is abandoned as soon as the
// actual placement deviates from it; no synthetic steps are ever inserted.
export function installTicket(order, row, session) {
  if (order.signoff) throw new Error('A signed work order cannot be changed.');
  if (!Number.isInteger(row) || row < 0 || row > 2) throw new Error('Choose Copper, Blue or Amber.');
  const next = order.placed.length;
  const slot = order.prefix.length + next;
  if (slot > size - 1) throw new Error('All eight slots are occupied.');
  const actual = session.placements[slot];
  if (!actual || actual.row !== row) throw new Error('The placement must match a real ticket in the source shift.');
  const placed = [...order.placed, row];
  let adopted = order.adopted;
  if (adopted && Number(adopted[slot]) !== row) adopted = null;
  return {...order, placed, placedStamps: [...order.placedStamps, stamp(order.lot, slot)], adopted, limits: {...order.limits}};
}

export function adoptOrder(order, code) {
  if (!/^[012]{8}$/.test(code) || !code.startsWith(order.prefix.join('')) ||
      code.slice(order.prefix.length, order.prefix.length + order.placed.length) !== order.placed.join('')) {
    throw new Error('Choose a completion that keeps the real installed prefix.');
  }
  return {...order, adopted: code};
}

export function changeLimits(order, limits) {
  if (order.signoff) throw new Error('A signed work order cannot be changed.');
  if (!Number.isInteger(limits.fee) || !Number.isInteger(limits.minimum)) throw new Error('Use integer fee and guarantee numerators.');
  let adopted = order.adopted;
  if (adopted) {
    const result = lampAnalysis(adopted, lampBoards[order.board]);
    if (cost([...adopted].map(Number)) > limits.fee || result.guaranteeNumerator < limits.minimum) adopted = null;
  }
  return {...order, limits: {...limits}, adopted};
}

// Final signature. Every requirement is rechecked against real records:
// actual completed score, fee, the cards actually read, and plan adoption.
// An unopened calibration slot can never be filled from a preset label.
export function signWorkOrder(order, session) {
  if (order.signoff) throw new Error('This work order is already signed.');
  const deck = [...order.prefix, ...order.placed];
  if (deck.length !== size) throw new Error('Install all eight tickets before signing.');
  if (session.lot !== order.lot || session.board !== order.board) throw new Error('The source shift does not match the work order.');
  const actualDeck = session.placements.map(entry => entry.row);
  if (actualDeck.join('') !== deck.join('')) throw new Error('The installed order does not match the source slots.');
  const unopened = session.cards.filter(card => !card.opened);
  if (unopened.length) throw new Error(`Slot ${unopened[0].slot + 1} has no real calibration read; a preset label cannot sign it.`);
  const profile = session.cards.map(card => card.flips);
  if (profile.join('') !== lampBoards[session.board].join('')) throw new Error('The calibration profile was altered.');
  const result = lampAnalysis(deck.join(''), profile);
  const fee = cost(deck);
  if (fee > order.limits.fee || result.guaranteeNumerator < order.limits.minimum) throw new Error('The completed order fails its own limits.');
  if (order.adopted && order.adopted !== deck.join('')) throw new Error('The adopted plan was not actually followed.');
  return {...order, sourceSeal: lampSeal(session), signoff: {
    deck: deck.join(''), fee, numerator: result.guaranteeNumerator, denominator: 32,
    guarantee: lampFractionText(result.guaranteeNumerator),
    readCards: session.cards.map(card => card.cardId),
    adopted: order.adopted ?? 'manual',
    at: new Date(0).toISOString().slice(0, 10)
  }};
}

export function verifyWorkOrder(raw, session) {
  const required = ['format', 'source', 'board', 'lot', 'prefix', 'placed', 'sourceCards', 'limits', 'adopted', 'signoff'];
  if (raw?.format !== 'lamp-workorder-v1' || required.some(key => !(key in raw))) throw new Error('Open an original lamp work order.');
  if (session.lot !== raw.lot || session.board !== raw.board) throw new Error('The work order belongs to another source shift.');
  let rebuilt = openWorkOrder({...session, placements: session.placements.slice(0, raw.prefix.length)}, raw.limits);
  rebuilt.source = raw.source;
  rebuilt.sourceCards = raw.sourceCards;
  if (raw.adopted) rebuilt = adoptOrder(rebuilt, raw.adopted);
  for (const row of raw.placed) rebuilt = installTicket(rebuilt, row, session);
  if (raw.signoff) rebuilt = signWorkOrder({...rebuilt, sourceSeal: raw.sourceSeal}, session);
  if (JSON.stringify(raw) !== JSON.stringify(rebuilt)) throw new Error('The work order ticket, card, limit, or signature was altered.');
  return rebuilt;
}
