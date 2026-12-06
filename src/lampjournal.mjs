import {lampBoards, size, tables} from './stock.mjs';
import {openCard, slotLamp} from './lamp.mjs';

const matrix = tables.Signal;
export const lampTilesReady = session => session.reveals.length === 9;
export const lampDeck = session => session.placements.map(entry => entry.row);
export const lampDeckReady = session => session.placements.length === size;
export const lampCardsReady = session => session.cards.length === size && session.cards.every(card => card.opened);
export const lampProfile = session => session.cards.map(card => card.flips);

export function startLamp(lot, board = 'Uniform') {
  if (!Object.hasOwn(lampBoards, board) || typeof lot !== 'string' || !/^[A-F0-9]{12}$/.test(lot)) throw new Error('Invalid lamp board.');
  return {kind: 'Lamp', lot, board, reveals: [], placements: [],
    cards: lampBoards[board].map((flips, slot) => ({slot, flips, opened: false})), events: []};
}

export function readLampTile(session, cell) {
  const value = matrix[Math.floor(cell / 3)]?.[cell % 3];
  if (!Number.isInteger(cell) || value === undefined || session.reveals.some(entry => entry.cell === cell)) throw new Error('Read an unopened original tile.');
  const tile = {step: session.reveals.length + 1, cell, value, stamp: `${session.lot}-T${cell + 1}`};
  return {...session, reveals: [...session.reveals, tile]};
}

export function placeLamp(session, row) {
  if (!lampTilesReady(session) || lampDeckReady(session) || !matrix[row]) throw new Error('Read the board and choose a legal ticket.');
  const slot = session.placements.length;
  const ticket = {slot, row, stamp: `${session.lot}-S${slot + 1}-R${row + 1}`};
  return {...session, placements: [...session.placements, ticket]};
}

// Physically open one calibration card. The four marked/unmarked faces only
// exist after this real action; unopened slots stay unknown and may never be
// substituted by a preset label in a final signature.
export function flipLampCard(session, slot) {
  if (!lampTilesReady(session)) throw new Error('Read all nine payoff tiles before opening a calibration card.');
  if (!Number.isInteger(slot) || slot < 0 || slot >= size) throw new Error('Choose one of the eight slots.');
  const card = session.cards[slot];
  if (card.opened) throw new Error('This calibration card was already opened.');
  const seed = `${session.lot}/${session.board}/${slot + 1}`;
  const opened = openCard(seed, card.flips);
  const record = {slot, flips: card.flips, cardId: `${session.lot}-LMP-${String(slot + 1).padStart(2, '0')}`,
    faces: opened.faces, opened: true, step: session.cards.filter(c => c.opened).length + 1};
  const cards = session.cards.map((entry, i) => i === slot ? record : entry);
  return {...session, cards};
}

export function lampSeal(session) {
  if (!lampDeckReady(session)) throw new Error('Eight actual tickets are required.');
  let hash = 2166136261;
  const body = `${session.lot}/${session.board}/${session.reveals.map(e => `${e.cell}:${e.value}`)}/${lampDeck(session).join('')}/${lampProfile(session).join('')}`;
  for (const letter of body) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  return `LM-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

// One private round: uniform slot, then uniform face. Only the real Stripe/Dot
// lamp is public before the column lock. Slot, face and marked bit stay private.
export function lampAct(session, type, value, faceValue) {
  if (!lampDeckReady(session) || !lampCardsReady(session)) throw new Error('Finish the deck and open every real calibration card before drawing.');
  const last = session.events.at(-1);
  const completed = !last || last.type === 'score';
  const step = session.events.length + 1;
  let event;
  if (type === 'sample' && completed && Number.isInteger(value) && value >= 0 && value < size &&
      Number.isInteger(faceValue) && faceValue >= 0 && faceValue < 4) {
    const card = session.cards[value];
    const marked = card.faces[faceValue];
    const lamp = value % 2 ^ marked;
    event = {step, type, slot: value, face: faceValue, lamp};
  } else if (type === 'lock' && last?.type === 'sample' && Number.isInteger(value) && value >= 0 && value < 3) {
    event = {step, type, column: value};
  } else if (type === 'score' && last?.type === 'lock') {
    const sample = session.events.at(-2);
    const card = session.cards[sample.slot];
    const marked = card.faces[sample.face];
    const physical = sample.slot % 2;
    const row = session.placements[sample.slot].row;
    event = {step, type, slot: sample.slot, face: sample.face, physical, marked, lamp: sample.lamp,
      row, column: last.column, points: matrix[row][last.column]};
  } else {
    throw new Error('Complete the current lamp draw in order.');
  }
  return {...session, events: [...session.events, event]};
}

export function verifyLampSession(raw) {
  if (raw?.kind !== 'Lamp') throw new Error('A lamp session is required.');
  let rebuilt = startLamp(raw.lot, raw.board);
  if (![raw.reveals, raw.placements, raw.cards, raw.events].every(Array.isArray)) throw new Error('Original lamp event log required.');
  for (const entry of raw.reveals) rebuilt = readLampTile(rebuilt, entry.cell);
  for (const entry of raw.placements) rebuilt = placeLamp(rebuilt, entry.row);
  const openedSlots = raw.cards.filter(card => card.opened).map(card => card.slot);
  if (new Set(openedSlots).size !== openedSlots.length || openedSlots.some(slot => !raw.cards[slot].opened)) throw new Error('A calibration card was substituted.');
  for (const slot of openedSlots) rebuilt = flipLampCard(rebuilt, slot);
  for (const entry of raw.events) {
    rebuilt = entry.type === 'lock' ? lampAct(rebuilt, 'lock', entry.column)
      : entry.type === 'sample' ? lampAct(rebuilt, 'sample', entry.slot, entry.face)
      : lampAct(rebuilt, 'score');
  }
  if (JSON.stringify(raw) !== JSON.stringify(rebuilt)) throw new Error('The original tile, card, slot, or draw was altered.');
  return rebuilt;
}

export {slotLamp};
