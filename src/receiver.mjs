import {deckValue} from './matrix.mjs';
import {deck, seal} from './journal.mjs';
import {localPlate, orderedReads, tables, threshold} from './stock.mjs';

export function openDesk(session, desk) {
  localPlate(session.kind, desk, 0);
  return {source: seal(session), desk, reads: []};
}

export function inspect(session, run) {
  if (run.source !== seal(session)) throw new Error('The desk holds a different sealed deck.');
  const readOrder = orderedReads(session.kind);
  const cell = readOrder[run.reads.length];
  if (cell === undefined) throw new Error('The final local plate was visited.');
  const reading = localPlate(session.kind, run.desk, cell);
  return {...run, reads: [...run.reads, {step: run.reads.length + 1, ...reading}]};
}

export function deskValue(session, run) {
  if (run.source !== seal(session)) throw new Error('The desk holds a different sealed deck.');
  const source = deckValue(tables[session.kind], deck(session), session.kind === 'Signal');
  const totals = source.groups.map((line, group) => line.map((value, column) => {
    const found = run.reads.find(entry => entry.cell === group * 3 + column);
    return found?.adjustment == null ? null : value + found.adjustment * source.counts[group];
  }));
  const minima = totals.map(line => line.includes(null) ? null : Math.min(...line));
  const guarantee = minima.includes(null) ? null : minima.reduce((sum, point) => sum + point, 0);
  const limits = totals.map((line, group) => line.flatMap((v, column) => v !== null && v === minima[group] ? [column] : []));
  return {totals, counts: source.counts, minima, limits, guarantee, verdict: guarantee === null ? 'Pending' : guarantee >= threshold ? 'Accepted' : 'Rejected'};
}

export function verifyDesk(session, raw) {
  let rebuilt = openDesk(session, raw?.desk);
  if (!Array.isArray(raw.reads)) throw new Error('Local plate log required.');
  for (const _ of raw.reads) rebuilt = inspect(session, rebuilt);
  if (JSON.stringify(raw) !== JSON.stringify(rebuilt)) throw new Error('Local plate, reading, sequence, or seal was altered.');
  return rebuilt;
}
