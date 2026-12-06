export const columns = ['A', 'B', 'C'];
export const rows = ['Copper', 'Blue', 'Amber'];
export const fees = [1, 0, 2];
export const size = 8;
export const tables = Object.freeze({Ridge: [[5, 0, 3], [-3, 4, 1]], Harbor: [[3, 2, 3], [-1, 2, 1]], Signal: [[5, 0, 3], [-3, 4, 1], [1, 2, -1]]});
export const prefixLength = kind => kind === 'Signal' ? 2 : 1;
export const orderedReads = kind => kind === 'Signal' ? [0, 1, 2, 3, 4, 5] : [0, 2, 1];
export const docks = kind => kind === 'Signal' ? ['Clear', 'Drag', 'Covered'] : ['Bay', 'Lag', 'Covered'];
export const threshold = 10; // Eighths of one point.
export const defaultLimits = kind => ({fee: kind === 'Signal' ? 8 : 7, minimum: kind === 'Signal' ? 0 : -8});
export const examples = Object.freeze({Split: '11000202', Balanced: '11000022'});

// Lamp boards: each entry is the eight real flip counts (one calibration card per slot).
export const lampBoards = Object.freeze({
  Pair: [2, 2, 2, 2, 0, 0, 0, 0],
  Offset: [2, 2, 2, 0, 0, 0, 0, 2],
  Uneven: [2, 0, 2, 0, 2, 0, 2, 0],
  Uniform: [1, 1, 1, 1, 1, 1, 1, 1]
});
export const lampDeck = '11000022';
export const unevenProbeDeck = '11000202';
export const lampDesks = ['Good', 'Drift', 'Covered'];
export const lampGate = 40; // Numerator over 32, i.e. 5/4.
export const lampDefaultLimits = {fee: 8, minimum: 0};
export const lampReadOrder = [0, 2, 4, 6, 1, 3, 5, 7];
export const driftProfile = [2, 2, 2, 0, 0, 0, 0, 2];

export function lampLimitsValid(limits) {
  return Number.isInteger(limits?.fee) && limits.fee >= 0 && limits.fee <= 16 &&
    Number.isInteger(limits.minimum) && limits.minimum >= -96 && limits.minimum <= 80;
}

export function localPlate(kind, dock, cell) {
  const dockIndex = docks(kind).indexOf(dock);
  if (dockIndex < 0 || !orderedReads(kind).includes(cell)) throw new Error('The local plate is absent.');
  const last = kind === 'Signal' ? 5 : 1;
  return {plate: `${kind === 'Signal' ? 'SIG' : 'RID'}-${[21, 47, 63][dockIndex]}-${cell + 1}`, cell,
    adjustment: dockIndex === 2 && cell === last ? null : dockIndex === 1 && cell === last ? -1 : 0};
}

export function oldTotals(tiles) {
  return {rowTotals: tiles.map(line => line.reduce((sum, value) => sum + value, 0)),
    columnTotals: columns.map((_, column) => tiles.reduce((sum, line) => sum + line[column], 0))};
}

export function valueText(numerator, denominator = 8) {
  if (numerator === null || numerator === undefined) return 'unread';
  let a = Math.abs(numerator), b = denominator;
  while (b) [a, b] = [b, a % b];
  return denominator / a === 1 ? String(numerator / a) : `${numerator / a}/${denominator / a}`;
}
