export function exact(numerator, denominator = 1) {
  if (denominator < 0) return exact(-numerator, -denominator);
  let a = Math.abs(numerator), b = denominator;
  while (b) [a, b] = [b, a % b];
  return {n: numerator / a, d: denominator / a};
}

const compare = (a, b) => a.n * b.d - b.n * a.d;
const within = ({n, d}) => n >= 0 && n <= d;
const weighted = (p, start, slope) => exact(start * p.d + slope * p.n, p.d);
const smallest = values => values.reduce((a, b) => compare(a, b) <= 0 ? a : b);
const largest = values => values.reduce((a, b) => compare(a, b) >= 0 ? a : b);

export function mixedCertificate(tiles) {
  const copper = tiles[0], blue = tiles[1];
  const slopes = copper.map((value, column) => value - blue[column]);
  const candidates = [exact(0), exact(1)];
  for (let j = 0; j < 3; j++) {
    for (let k = j + 1; k < 3; k++) {
      if (slopes[j] !== slopes[k]) {
        const p = exact(blue[k] - blue[j], slopes[j] - slopes[k]);
        if (within(p)) candidates.push(p);
      }
    }
  }
  const primal = candidates.map(p => {
    const payoffs = blue.map((value, column) => weighted(p, value, slopes[column]));
    return {p, payoffs, lower: smallest(payoffs)};
  }).sort((a, b) => compare(b.lower, a.lower) || compare(b.p, a.p))[0];

  const distributions = [0, 1, 2].map(j => [0, 1, 2].map(k => exact(Number(j === k))));
  for (let j = 0; j < 3; j++) {
    for (let k = j + 1; k < 3; k++) {
      if (slopes[j] !== slopes[k]) {
        const q = exact(-slopes[k], slopes[j] - slopes[k]);
        if (within(q)) distributions.push([0, 1, 2].map(i => i === j ? q : i === k ? exact(q.d - q.n, q.d) : exact(0)));
      }
    }
  }
  const dual = distributions.map(weights => {
    const denominator = weights.find(w => w.d > 1)?.d ?? 1;
    const payoffs = tiles.map(row => exact(row.reduce((sum, value, j) => sum + value * weights[j].n * (denominator / weights[j].d), 0), denominator));
    return {weights, payoffs, upper: largest(payoffs)};
  }).sort((a, b) => compare(a.upper, b.upper))[0];
  if (compare(primal.lower, dual.upper) !== 0) throw new Error('The two certificates disagree.');
  return {...primal, dual};
}

export function deckValue(tiles, deck, signal = false) {
  const groups = Array.from({length: signal ? 2 : 1}, () => [0, 0, 0]);
  const counts = Array(groups.length).fill(0);
  deck.forEach((row, slot) => {
    const group = signal ? slot % 2 : 0;
    counts[group]++;
    tiles[row].forEach((value, column) => { groups[group][column] += value; });
  });
  return {groups, counts, guarantee: groups.reduce((sum, totals) => sum + Math.min(...totals), 0)};
}
