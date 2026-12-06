import test from 'node:test';
import assert from 'node:assert/strict';
import {cardPattern, enumerateOutcomes, faceLamp, lampAnalysis, lampCounts, lampText} from '../src/lamp.mjs';
import {flipLampCard, lampAct, lampCardsReady, lampDeck, lampDeckReady, lampProfile, lampSeal, lampTilesReady, placeLamp, readLampTile, startLamp, verifyLampSession} from '../src/lampjournal.mjs';
import {lampPlans, lampFractionText} from '../src/lamporders.mjs';
import {openWorkOrder, installTicket, signWorkOrder, verifyWorkOrder, changeLimits, adoptOrder, workOrderFee} from '../src/lampwork.mjs';
import {openLampDesk, readLampSlot, lampDeskValue, verifyLampDesk} from '../src/lampdesk.mjs';
import {calibrationImage, calibrationSignature, lampAnalysisCSV, lampDeskCSV, lampOriginalCSV, oldCalibrationImage, restore, save} from '../src/archive.mjs';
import {lampBoards, lampReadOrder, tables} from '../src/stock.mjs';

const full = word => [...word].map(Number);
function shift(board, word, lot = '0123456789AB') {
  let s = startLamp(lot, board);
  for (let cell = 0; cell < 9; cell++) s = readLampTile(s, cell);
  if (word) for (const row of full(word)) s = placeLamp(s, row);
  for (let slot = 0; slot < 8; slot++) s = flipLampCard(s, slot);
  return s;
}
const prefixShift = (board, word) => {
  let s = startLamp('0123456789AB', board);
  for (let cell = 0; cell < 9; cell++) s = readLampTile(s, cell);
  for (const row of full(word).slice(0, 2)) s = placeLamp(s, row);
  for (let slot = 0; slot < 8; slot++) s = flipLampCard(s, slot);
  return s;
};

test('lamp / flip counts map to Stripe and Dot face counts per slot', () => {
  const counts = lampCounts(lampBoards.Pair);
  assert.deepEqual(counts.map(c => [c.stripe, c.dot]),
    [[2, 2], [2, 2], [2, 2], [2, 2], [4, 0], [0, 4], [4, 0], [0, 4]]);
  assert.deepEqual(lampCounts(lampBoards.Uniform).map(c => [c.stripe, c.dot]),
    [[3, 1], [1, 3], [3, 1], [1, 3], [3, 1], [1, 3], [3, 1], [1, 3]]);
});

test('lamp / Pair, Offset and Uneven reproduce every joint numerator and guarantee', () => {
  const cases = [
    ['Pair', '11000022', [[32, 24, 24], [32, 24, 24]], 48],
    ['Offset', '11000022', [[24, 28, 16], [40, 20, 32]], 36],
    ['Uneven', '11000022', [[16, 12, 12], [48, 36, 36]], 48]
  ];
  for (const [board, word, joint, numerator] of cases) {
    const result = lampAnalysis(word, lampBoards[board]);
    assert.deepEqual(result.joint, joint);
    assert.equal(result.guaranteeNumerator, numerator);
    assert.equal(lampText(result.guarantee), board === 'Offset' ? '9/8' : '3/2');
  }
  // Pair and Offset balance the lamps 16/16; Uneven does not.
  assert.deepEqual(lampAnalysis('11000022', lampBoards.Pair).denominator, [16, 16]);
  assert.deepEqual(lampAnalysis('11000022', lampBoards.Offset).denominator, [16, 16]);
  const uneven = lampAnalysis('11000022', lampBoards.Uneven);
  assert.deepEqual(uneven.denominator, [8, 24]);
  assert.deepEqual(uneven.classes.map(c => `${c.probability.numerator}/${c.probability.denominator}`), ['8/32', '24/32']);
});

test('lamp / the second real Uneven deck exposes 9/8 with the given tails', () => {
  const result = lampAnalysis('11000202', lampBoards.Uneven);
  assert.deepEqual(result.joint, [[24, 8, 20], [40, 40, 28]]);
  assert.equal(result.guaranteeNumerator, 36);
  assert.equal(lampText(result.guarantee), '9/8');
});

test('lamp / wrong averaging methods cannot reproduce the true floor', () => {
  const result = lampAnalysis('11000202', lampBoards.Uneven);
  const equalWeighted = result.classes.reduce((sum, c) => sum + c.worstNumerator / c.denominator, 0) / 2;
  assert.ok(Math.abs(equalWeighted - 13 / 12) < 1e-12); // the exposed wrong average
  assert.ok(Math.abs(equalWeighted - 36 / 32) > 1e-12);
  const overallWorst = Math.min(...[0, 1, 2].map(c => result.joint[0][c] + result.joint[1][c])) / 32;
  assert.equal(overallWorst, 1.5);
  assert.ok(Math.abs(overallWorst - 9 / 8) > 1e-12);
  // The two legitimate weighted floors are identical (both equal the 32-face floor).
  assert.equal(result.weightedGuarantees[0].numerator, result.weightedGuarantees[1].numerator);
  assert.equal(result.weightedGuarantees[0].numerator, 36);
});

test('lamp / real cards enumerate 32 outcomes and keep the source one distinguishable from zero', () => {
  const s = shift('Uniform', '11000022');
  const outcomes = enumerateOutcomes(s.cards);
  assert.equal(outcomes.length, 32);
  assert.equal(outcomes.filter(o => o.lamp === 0).length, 16);
  assert.ok(s.cards.every(c => c.opened));
  const unknown = startLamp('0123456789AB', 'Uniform');
  assert.equal(unknown.cards[0].opened, false);
  assert.throws(() => enumerateOutcomes(unknown.cards));
});

test('lamp / a sampled face shows only the real lamp before the lock', () => {
  const s = shift('Uniform', '11000022');
  const sample = lampAct(s, 'sample', 4, 1);
  assert.equal(sample.events[0].lamp, 4 % 2 ^ s.cards[4].faces[1]);
  assert.ok(!('physical' in sample.events[0]) && !('marked' in sample.events[0]));
  const locked = lampAct(sample, 'lock', 2);
  const scored = lampAct(locked, 'score');
  const event = scored.events[2];
  assert.equal(event.slot, 4);
  assert.equal(event.marked, s.cards[4].faces[1]);
  assert.equal(event.points, tables.Signal[event.row][2]);
});

test('lamp / card pattern is reproducible from the seed and records real flips', () => {
  const again = cardPattern('0123456789AB/Uniform/1', 1);
  const s = shift('Uniform', '11000022');
  assert.deepEqual(s.cards[0].faces, cardPattern('0123456789AB/Uniform/1', 1));
  assert.deepEqual(again, s.cards[0].faces);
  assert.equal(again.reduce((a, b) => a + b, 0), 1);
});

test('lamp / altered tile, card, draw or slot is rejected on verification', () => {
  const s = shift('Pair', '11000022');
  assert.deepEqual(verifyLampSession(s), s);
  const mutations = [
    x => { x.cards[2].flips = 0; },
    x => { x.cards[2].faces = [1, 1, 1, 1]; },
    x => { x.placements[3].row = 2; },
    x => { x.reveals[0].value = 99; }
  ];
  for (const mutate of mutations) {
    const raw = structuredClone(s);
    mutate(raw);
    assert.throws(() => verifyLampSession(raw));
  }
});

test('lamp / Uniform work order enumeration matches every claimed count', () => {
  const result = lampPlans([1, 1], 'Uniform', {fee: 8, minimum: 0});
  assert.equal(result.total, 729);
  assert.equal(result.eligible.length, 363);
  assert.deepEqual(result.frontier.map(g => [g.fee, g.numerator, g.options.length]),
    [[3, 0, 20], [4, 32, 9], [5, 44, 6], [6, 46, 18], [8, 48, 9]]);
  assert.equal(lampPlans([1, 1], 'Uniform', {fee: 7, minimum: 48}).eligible.length, 0);
  assert.equal(lampPlans([1, 1], 'Uniform', {fee: 6, minimum: 46}).eligible.length, 18);
  assert.equal(lampPlans([1, 1], 'Uniform', {fee: 5, minimum: 44}).eligible.length, 6);
  assert.equal(lampFractionText(44), '11/8');
  assert.equal(lampFractionText(46), '23/16');
  // Equal-value points list genuinely different physical orders, with no synthetic steps.
  const sameValue = result.eligible.filter(p => p.fee === 5 && p.numerator === 44).map(p => p.code);
  assert.equal(new Set(sameValue).size, 6);
  assert.ok(sameValue.every(code => code.startsWith('11')));
});

test('lamp / work orders run from a real prefix and sign only with real cards', () => {
  for (const word of ['11000001', '11000022']) {
    const source = prefixShift('Uniform', word);
    const complete = shift('Uniform', word, '0123456789AB');
    let order = openWorkOrder(source, {fee: 8, minimum: 0});
    for (const row of full(word).slice(2)) order = installTicket(order, row, complete);
    assert.equal(workOrderFee(order), [...word].reduce((sum, ch) => sum + [1, 0, 2][Number(ch)], 0));
    order = signWorkOrder(order, complete);
    assert.equal(order.signoff.guarantee, word === '11000001' ? '11/8' : '3/2');
    assert.equal(order.signoff.readCards.length, 8);
    assert.deepEqual(verifyWorkOrder(structuredClone(order), complete), order);
  }
});

test('lamp / unopened calibration slots can never be signed with preset labels', () => {
  const source = prefixShift('Uniform', '11000022');
  const incomplete = structuredClone(source);
  incomplete.cards[5] = {slot: 5, flips: 1, opened: false};
  const complete = shift('Uniform', '11000022', '0123456789AB');
  let order = openWorkOrder(source, {fee: 8, minimum: 0});
  for (const row of full('11000022').slice(2)) order = installTicket(order, row, complete);
  assert.throws(() => signWorkOrder(order, {...complete, cards: incomplete.cards}));
});

test('lamp / each real work order can be resumed on an independent cold page after slot three', () => {
  for (const word of ['11000001', '11000022']) {
    // The source archive is saved with a real two-ticket prefix and real cards.
    const source = prefixShift('Uniform', word);
    const packet = {session: source, desks: [], workOrders: [], selected: null,
      limits: {fee: 8, minimum: 0}, adopted: null, oldCalibration: null};
    const reopened = restore(save(packet)).session;
    assert.deepEqual(reopened.placements.map(e => e.row), [1, 1]);
    // A separately built full source represents the later physical completion.
    const complete = shift('Uniform', word, '0123456789AB');
    let order = openWorkOrder(reopened, {fee: 8, minimum: 0});
    for (const row of full(word).slice(2)) order = installTicket(order, row, complete);
    const signed = signWorkOrder(order, complete);
    assert.deepEqual(verifyWorkOrder(structuredClone(signed), complete), signed);
  }
});

test('lamp / limit changes recompute from the real prefix and abandon a broken plan', () => {
  const source = prefixShift('Uniform', '11000022');
  let order = openWorkOrder(source, {fee: 8, minimum: 0});
  order = adoptOrder(order, '11000022');
  const tighter = changeLimits(order, {fee: 5, minimum: 48});
  assert.equal(tighter.adopted, null);
  assert.equal(changeLimits(order, {fee: 8, minimum: 0}).adopted, '11000022');
});

test('lamp / the three stations share one seal and give accept, reject and pending', () => {
  const s = shift('Uniform', '11000022');
  const seal = lampSeal(s);
  const deck = lampDeck(s);
  const outcomes = {};
  for (const name of ['Good', 'Drift', 'Covered']) {
    let run = openLampDesk(seal, name);
    assert.throws(() => readLampSlot(run, 2)); // slot 0 must be first
    for (const slot of lampReadOrder) {
      try { run = readLampSlot(run, slot); } catch { /* Covered slot 7 */ }
    }
    const value = lampDeskValue({...s, seal}, run, deck);
    outcomes[name] = {run, value};
    assert.deepEqual(verifyLampDesk({...s, seal}, structuredClone(run), deck), run);
  }
  assert.equal(outcomes.Good.value.verdict, 'Accepted');
  assert.equal(outcomes.Good.value.numerator, 48);
  assert.equal(outcomes.Drift.value.verdict, 'Rejected');
  assert.equal(outcomes.Drift.value.numerator, 36);
  assert.equal(outcomes.Covered.value.verdict, 'Pending');
  assert.equal(outcomes.Covered.value.numerator, null);
  // The covered slot keeps seven real card ids and never borrows the source 1.
  const covered = outcomes.Covered.run.reads;
  assert.equal(covered.filter(r => !r.covered).length, 7);
  assert.equal(covered.at(-1).flips, null);
});

test('lamp / station tampering with source, desk, slot or reading is rejected', () => {
  const s = shift('Uniform', '11000022');
  const seal = lampSeal(s);
  let run = openLampDesk(seal, 'Drift');
  for (const slot of lampReadOrder) { try { run = readLampSlot(run, slot); } catch {} }
  assert.throws(() => verifyLampDesk({...s, seal}, {...run, source: 'LM-OTHER'}, lampDeck(s)));
  const wrongSlot = structuredClone(run);
  wrongSlot.reads[1].slot = 7;
  assert.throws(() => verifyLampDesk({...s, seal}, wrongSlot, lampDeck(s)));
  const filled = structuredClone(run);
  const coveredDesk = openLampDesk(seal, 'Covered');
  const covered = lampReadOrder.reduce((r, slot) => { try { return readLampSlot(r, slot); } catch { return r; } }, coveredDesk);
  const fake = structuredClone(covered);
  fake.reads[7].flips = 1;
  assert.throws(() => verifyLampDesk({...s, seal}, fake, lampDeck(s)));
});

test('lamp / station CSV keeps the seal, true slots, both numerators and verdict', () => {
  const s = shift('Uniform', '11000022');
  const seal = lampSeal(s);
  let run = openLampDesk(seal, 'Good');
  for (const slot of lampReadOrder) run = readLampSlot(run, slot);
  const csv = lampDeskCSV({...s, seal}, run);
  assert.match(csv, /seal,desk,slot,card_id,actual_flips,stripe_joint,dot_joint/);
  assert.match(csv, new RegExp(`${seal},Good,0,`));
  assert.match(csv, /Accepted/);
  assert.equal(csv.trimEnd().split('\n').length, 9);
});

test('lamp / original CSV records real cards and the full private draw only after scoring', () => {
  let s = shift('Pair', '11000022');
  const mid = lampAct(s, 'sample', 2, 0);
  const locked = lampAct(mid, 'lock', 1);
  // Before the round closes, no download may carry the private slot or face.
  assert.equal(/sample|lock/.test(lampOriginalCSV(locked)), false);
  assert.equal(/face=0/.test(lampOriginalCSV(locked)), false);
  s = lampAct(locked, 'score');
  const csv = lampOriginalCSV(s);
  assert.match(csv, /card,1,0,.*flips=2/);
  assert.match(csv, /sample,1,2,.*face=0/);
  assert.match(csv, /score,3,2,.*sleeve=Stripe/);
});

test('lamp / analysis CSV enumerates all 32 faces with class conditioning', () => {
  const s = shift('Offset', '11000022');
  const csv = lampAnalysisCSV(s);
  assert.equal((csv.match(/^[0-7],[0-3],/gm) || []).length, 32);
  assert.match(csv, /Stripe,16\/32,24,28,16,16/);
  assert.match(csv, /Dot,16\/32,40,20,32,16/);
  assert.match(csv, /guarantee,.*(9\/8|36\/32)/);
});

test('lamp / anonymous calibration PNGs of Pair and Offset are byte identical', () => {
  const canvas = {width: 324, height: 176, getContext() { return makeCtx(); }};
  function makeCtx() {
    const grid = () => Array.from({length: 324 * 176 * 4}, () => 0);
    let current = grid();
    return {
      fillRect: () => {}, fillText: () => {},
      set fillStyle(_) {}, getImageData: () => ({data: current}),
      _reset: () => { current = grid(); }
    };
  }
  const png = (modern, board) => {
    calibrationImage(canvas, '11000022', lampBoards[board], modern);
    return canvas.getContext().getImageData().data.join('');
  };
  const oldPng = board => { oldCalibrationImage(canvas, '11000022', lampBoards[board]); return canvas.getContext().getImageData().data.join(''); };
  assert.equal(calibrationSignature('11000022', lampBoards.Pair), calibrationSignature('11000022', lampBoards.Offset));
  assert.equal(png(true, 'Pair'), png(true, 'Offset'));
  assert.equal(oldPng('Pair'), oldPng('Offset'));
  assert.notEqual(calibrationSignature('11000022', lampBoards.Uneven), calibrationSignature('11000022', lampBoards.Pair));
});

test('lamp / full shift round trip preserves cards, work orders and stations', () => {
  const s = shift('Uniform', '11000022');
  const seal = lampSeal(s);
  let run = openLampDesk(seal, 'Good');
  run = readLampSlot(run, 0);
  let order = openWorkOrder(prefixShift('Uniform', '11000022'));
  const packet = {session: s, desks: [run], workOrders: [order], selected: 'Good', limits: {fee: 8, minimum: 0}, adopted: null, oldCalibration: null};
  const restored = restore(save(packet));
  assert.equal(restored.session.kind, 'Lamp');
  assert.equal(restored.desks[0].desk, 'Good');
  assert.deepEqual(restored.workOrders[0].prefix, [1, 1]);
});
