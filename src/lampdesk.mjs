import {driftProfile, lampDesks, lampGate, lampReadOrder, size, tables} from './stock.mjs';
import {cardPattern} from './lamp.mjs';

const matrix = tables.Signal;
const deskIndex = desk => lampDesks.indexOf(desk);

function expectedFlips(desk, slot) {
  const index = deskIndex(desk);
  if (index === 0) return 1;                 // Good: the eight real Uniform cards
  if (index === 1) return driftProfile[slot]; // Drift: real Offset-style readings
  return 1;                                   // Covered: real 1s until slot 7 fails
}

function deskCardId(desk, slot) {
  return `LMP-${desk.toUpperCase().padEnd(7, 'X')}-${String(slot + 1).padStart(2, '0')}`;
}

// Each station opens from the same sealed source. Before any read it only
// holds the seal; its first real action must be slot 0.
export function openLampDesk(seal, desk) {
  if (!lampDesks.includes(desk)) throw new Error('Choose Good, Drift or Covered.');
  return {format: 'lamp-desk-v1', source: seal, desk, reads: []};
}

// A real local read. Good and Drift complete all eight; Covered cannot read
// slot 7 and keeps that slot unknown instead of borrowing the source value.
export function readLampSlot(run, slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= size) throw new Error('Choose a real slot number.');
  if (run.reads.some(entry => entry.slot === slot)) throw new Error('That slot was already read.');
  if (!run.reads.length && slot !== 0) throw new Error('Read slot 0 first on this independent station.');
  if (run.reads.length) {
    const expected = lampReadOrder[run.reads.length];
    if (slot !== expected) throw new Error(`The declared read order expects slot ${expected}.`);
  }
  const step = run.reads.length + 1;
  const covered = run.desk === 'Covered' && slot === 7;
  if (covered) {
    return {...run, reads: [...run.reads, {step, slot, cardId: deskCardId(run.desk, slot), flips: null, faces: null, covered: true}]};
  }
  const flips = expectedFlips(run.desk, slot);
  const faces = cardPattern(`${run.source}/${run.desk}/${slot + 1}`, flips);
  return {...run, reads: [...run.reads, {step, slot, cardId: deskCardId(run.desk, slot), flips, faces, covered: false}]};
}

// Station analysis uses only the cards this station really read. Covered or
// unread slots contribute nothing, so a missing value can never be filled in.
export function lampDeskValue(session, run, deck) {
  if (run.source !== session.seal) throw new Error('The station holds a different sealed source.');
  const joint = [[0, 0, 0], [0, 0, 0]];
  const denominator = [0, 0];
  const rows = [];
  for (const entry of run.reads) {
    const physical = entry.slot % 2;
    if (entry.covered) {
      rows.push({slot: entry.slot, cardId: entry.cardId, flips: null, stripe: null, dot: null,
        joint: [null, null], denominator: [null, null], conditionalMin: null});
      continue;
    }
    const stripe = physical === 0 ? 4 - entry.flips : entry.flips;
    const dot = 4 - stripe;
    denominator[0] += stripe;
    denominator[1] += dot;
    const line = [0, 0];
    for (let column = 0; column < 3; column++) {
      const value = matrix[deck[entry.slot]][column];
      joint[0][column] += stripe * value;
      joint[1][column] += dot * value;
    }
    const conditionalMin = Math.min(...joint.map((group, g) => Math.min(...group) / denominator[g]));
    rows.push({slot: entry.slot, cardId: entry.cardId, flips: entry.flips, stripe, dot,
      joint: joint.map(group => [...group]), denominator: [...denominator], conditionalMin});
  }
  const openCount = run.reads.filter(entry => !entry.covered).length;
  const hasGap = run.reads.some(entry => entry.covered) || openCount < size;
  let verdict = 'Pending', numerator = null;
  if (!hasGap) {
    numerator = Math.min(...joint[0]) + Math.min(...joint[1]);
    verdict = numerator >= lampGate ? 'Accepted' : 'Rejected';
  }
  return {joint, denominator, rows, verdict, numerator, gate: lampGate, openCount};
}

export function verifyLampDesk(session, raw, deck) {
  if (raw?.format !== 'lamp-desk-v1' || !lampDesks.includes(raw.desk)) throw new Error('Open an original lamp station record.');
  let rebuilt = openLampDesk(raw.source, raw.desk);
  if (rebuilt.source !== session.seal) throw new Error('The station source seal was changed.');
  if (!Array.isArray(raw.reads)) throw new Error('A station read log is required.');
  for (const entry of raw.reads) rebuilt = readLampSlot(rebuilt, entry.slot);
  if (JSON.stringify(raw) !== JSON.stringify(rebuilt)) throw new Error('A station number, slot, card, or reading was altered.');
  return rebuilt;
}
