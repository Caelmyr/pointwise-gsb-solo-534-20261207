import {columns, size, tables} from './stock.mjs';

export function start(kind, lot) {
  if (!Object.hasOwn(tables, kind) || typeof lot !== 'string' || !/^[A-F0-9]{12}$/.test(lot)) throw new Error('Invalid original table.');
  return {kind, lot, reveals: [], placements: [], events: []};
}

export const tilesReady = session => session.reveals.length === tables[session.kind].length * 3;
export const deck = session => session.placements.map(entry => entry.row);
export const deckReady = session => session.placements.length === size;

export function readTile(session, cell) {
  const value = tables[session.kind][Math.floor(cell / 3)]?.[cell % 3];
  if (!Number.isInteger(cell) || value === undefined || session.reveals.some(entry => entry.cell === cell)) throw new Error('Read an unopened original tile.');
  const tile = {step: session.reveals.length + 1, cell, value, stamp: `${session.lot}-T${cell + 1}`};
  return {...session, reveals: [...session.reveals, tile]};
}

export function place(session, row) {
  if (!tilesReady(session) || deckReady(session) || !Number.isInteger(row) || !tables[session.kind][row]) throw new Error('Read the board and choose a legal ticket.');
  const slot = session.placements.length;
  const ticket = {slot, row, stamp: `${session.lot}-S${slot + 1}-R${row + 1}`};
  return {...session, placements: [...session.placements, ticket]};
}

export function seal(session) {
  if (!deckReady(session)) throw new Error('Eight actual tickets are required.');
  let hash = 2166136261;
  for (const letter of `${session.lot}/${session.kind}/${session.reveals.map(e => `${e.cell}:${e.value}`)}/${deck(session).join('')}`) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  return `ST-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

export function act(session, type, value) {
  if (!deckReady(session)) throw new Error('Finish the actual deck before drawing.');
  const last = session.events.at(-1);
  const completed = !last || last.type === 'score';
  const step = session.events.length + 1;
  const signal = session.kind === 'Signal';
  let event;
  if (type === 'lock' && ((signal && last?.type === 'sample') || (!signal && completed)) && Number.isInteger(value) && columns[value]) {
    event = {step, type, column: value};
  } else if (type === 'sample' && signal && completed && Number.isInteger(value) && value >= 0 && value < size) {
    event = {step, type, slot: value, label: value % 2};
  } else if (type === 'score' && last?.type === 'lock') {
    const slot = signal ? session.events.at(-2).slot : value;
    if (!Number.isInteger(slot) || slot < 0 || slot >= size) throw new Error('Invalid draw slot.');
    const row = session.placements[slot].row;
    event = {step, type, slot, row, column: last.column, points: tables[session.kind][row][last.column]};
  } else {
    throw new Error('Complete the current draw in order.');
  }
  return {...session, events: [...session.events, event]};
}

export function verifySession(raw) {
  let rebuilt = start(raw?.kind, raw?.lot);
  if (![raw.reveals, raw.placements, raw.events].every(Array.isArray)) throw new Error('Original event log required.');
  for (const entry of raw.reveals) rebuilt = readTile(rebuilt, entry.cell);
  for (const entry of raw.placements) rebuilt = place(rebuilt, entry.row);
  for (const entry of raw.events) rebuilt = act(rebuilt, entry.type, entry.type === 'lock' ? entry.column : entry.slot);
  if (JSON.stringify(raw) !== JSON.stringify(rebuilt)) throw new Error('The original tile, slot, or draw was altered.');
  return rebuilt;
}
