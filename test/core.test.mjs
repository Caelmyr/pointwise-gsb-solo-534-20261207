import test from 'node:test';
import assert from 'node:assert/strict';
import {columns, defaultLimits, docks, examples, localPlate, oldTotals, orderedReads, tables, valueText} from '../src/stock.mjs';
import {deckValue, exact, mixedCertificate} from '../src/matrix.mjs';
import {cost, limitsValid, plans} from '../src/orders.mjs';
import {act, deck, place, readTile, seal, start, tilesReady, verifySession} from '../src/journal.mjs';
import {deskValue, inspect, openDesk, verifyDesk} from '../src/receiver.mjs';
import {deskCSV, originalCSV, restore, save} from '../src/archive.mjs';
const code = text => [...text].map(Number);
const original = (kind = 'Ridge', word = '', lot = '001122AABBCC') => {
  let shift = start(kind, lot);
  for (let cell = 0; cell < tables[kind].length * 3; cell++) shift = readTile(shift, cell);
  for (const row of code(word)) shift = place(shift, row);
  return shift;
};
const readAll = (session, desk) => orderedReads(session.kind).reduce(run => inspect(session, run), openDesk(session, desk));
const packet = (session, desks = []) => ({session, desks, evidence: [], selected: desks[0]?.desk ?? null, adopted: null, oldCard: null, limits: defaultLimits(session.kind)});

test('stock / equal five old totals', () => assert.deepEqual(oldTotals(tables.Ridge), oldTotals(tables.Harbor)));
test('stock / final plates are local and actual', () => assert.deepEqual(docks('Ridge').map(d => localPlate('Ridge', d, 1).adjustment), [0, -1, null]));
test('stock / signal classes expose separate plate codes', () => assert.notEqual(localPlate('Signal', 'Clear', 0).plate, localPlate('Signal', 'Clear', 3).plate));
test('stock / read order retains the unread final plate', () => assert.deepEqual(orderedReads('Ridge').map(i => columns[i]), ['A', 'C', 'B']));
test('stock / signed and unknown display', () => assert.deepEqual([valueText(-12), valueText(0), valueText(null)], ['-3/2', '0', 'unread']));

test('matrix / Ridge true lower and dual upper', () => {
  const result = mixedCertificate(tables.Ridge);
  assert.deepEqual([result.p, result.lower, result.dual.upper], [exact(7,12), exact(5,3), exact(5,3)]);
  assert.deepEqual(result.dual.weights, [exact(1,3), exact(2,3), exact(0)]);
  assert.deepEqual(result.payoffs, [exact(5,3), exact(5,3), exact(13,6)]);
});
test('matrix / Harbor B upper and pure Copper lower', () => {
  const result = mixedCertificate(tables.Harbor);
  assert.deepEqual([result.p, result.lower, result.dual.upper], [exact(1), exact(2), exact(2)]);
  assert.deepEqual(result.dual.weights, [exact(0), exact(1), exact(0)]);
});
test('matrix / constant payoff lines do not divide by zero', () => assert.deepEqual(mixedCertificate([[1,1,1], [1,1,1]]).lower, exact(1)));
test('matrix / same composition can have different disclosed values', () => {
  assert.deepEqual(code(examples.Split).sort(), code(examples.Balanced).sort());
  assert.deepEqual(Object.values(examples).map(word => deckValue(tables.Signal, code(word), true).guarantee), [6, 12]);
});
test('matrix / five Copper columns preserve signed scores', () => assert.deepEqual(deckValue(tables.Ridge, code('10000011')), {groups:[[16,12,18]], counts:[8], guarantee:12}));

test('orders / binary fixed physical prefix, 120 plans and four frontiers', () => {
  const result = plans(tables.Ridge, [1], defaultLimits('Ridge'));
  assert.equal(result.eligible.length, 120);
  assert.deepEqual(result.frontier.map(g => [g.fee,g.guarantee,g.options.length]), [[2,-8,21],[3,0,35],[4,8,35],[5,12,21]]);
  assert.ok(result.eligible.every(p => p.code.startsWith('1')));
});
test('orders / hard fee caps change actual completions', () => assert.deepEqual([[4,12],[5,12],[3,0]].map(([fee,minimum]) => plans(tables.Ridge,[1],{fee,minimum}).eligible.length), [0,21,35]));
test('orders / signal frontier retains distinct slot placements', () => {
  const result = plans(tables.Signal, [1,1], defaultLimits('Signal'), true);
  assert.equal(result.eligible.length,319);
  assert.deepEqual(result.frontier.map(g => [g.fee,g.guarantee,g.options.length]), [[3,0,18],[4,8,9],[6,10,18],[8,12,9]]);
});
test('orders / signal hard gate is impossible or 18', () => assert.deepEqual([[7,12], [6,9]].map(([fee,minimum]) => plans(tables.Signal,[1,1],{fee,minimum},true).eligible.length),[0,18]));
test('orders / limits reject nonintegral fee and quarter-of-eighth values', () => assert.deepEqual([limitsValid({fee:.5,minimum:0}),limitsValid({fee:5,minimum:.25}),cost([0,1,2,2])],[false,false,5]));

test('journal / real reads are compulsory before ticket placements', () => {
  const session = start('Ridge','001122AABBCC');
  assert.throws(() => place(session,0));
  assert.throws(() => readTile(readTile(session,2),2));
  assert.equal(tilesReady(original()),true);
});
test('journal / placement tracks original slot and seal', () => {
  const session = original('Ridge','10000011');
  assert.equal(deck(session).join(''),'10000011');
  assert.equal(session.placements[0].stamp,'001122AABBCC-S1-R2');
  assert.notEqual(seal(session),seal(original('Ridge','10000011','001122AABBCD')));
  assert.throws(() => place(session,0));
});
test('journal / binary lock must precede actual score', () => {
  const session = original('Ridge','10000011');
  assert.throws(() => act(session,'score',0));
  const done = act(act(session,'lock',0),'score',0);
  assert.deepEqual(done.events.at(-1),{step:2,type:'score',slot:0,row:1,column:0,points:-3});
});
test('journal / signal only scores the slot sampled before the lock', () => {
  const session = original('Signal',examples.Balanced);
  assert.throws(() => act(session,'lock',1));
  const sample = act(session,'sample',6);
  assert.equal(sample.events[0].label,0);
  const outcome = act(act(sample,'lock',2),'score',0);
  assert.deepEqual(outcome.events.at(-1),{step:3,type:'score',slot:6,row:2,column:2,points:-1});
});
test('journal / verifies original tile, ticket and draw without substitution', () => {
  const session = act(act(original('Ridge','10000011'),'lock',0),'score',0);
  assert.deepEqual(verifySession(session),session);
  const deltas = [a => {a.reveals[3].value=8;},a => {a.placements[2].stamp='wrong';},a => {a.events[1].points=20;}];
  for (const mutate of deltas) {const raw=structuredClone(session); mutate(raw); assert.throws(() => verifySession(raw));}
});

test('receiving / exact Ridge seal yields accept, reject, pending', () => {
  const session = original('Ridge','10000011');
  assert.deepEqual(docks('Ridge').map(name => {
    const run = readAll(session, name), result = deskValue(session,run);
    return [run.source,result.verdict,result.guarantee];
  }), [[seal(session),'Accepted',12],[seal(session),'Rejected',4],[seal(session),'Pending',null]]);
});
test('receiving / an unread local plate cannot inherit source', () => {
  const session = original('Ridge','10000011');
  const run = inspect(session,openDesk(session,'Bay'));
  assert.deepEqual(deskValue(session,run).totals,[[16,null,null]]);
});
test('receiving / independent Signal reads change only the actual Dot C', () => {
  const session = original('Signal',examples.Balanced);
  assert.deepEqual(docks('Signal').map(n => deskValue(session,readAll(session,n)).totals), [[[8,6,6],[8,6,6]],[[8,6,6],[8,6,2]],[[8,6,6],[8,6,null]]]);
});
test('receiving / conditional negative adjustment can reverse the combined ruling', () => {
  const session = original('Signal',examples.Balanced);
  assert.deepEqual(docks('Signal').map(n => deskValue(session,readAll(session,n)).guarantee),[12,8,null]);
});
test('receiving / altered reading, source, stamp and excess read rejected', () => {
  const session = original('Signal',examples.Balanced), passed = readAll(session,'Clear');
  assert.deepEqual(verifyDesk(session,passed),passed);
  assert.throws(() => inspect(session,passed));
  assert.throws(() => verifyDesk(session,{...passed,source:'ST-OTHER'}));
  for (const changes of [{adjustment:-2},{plate:'wrong'}]) {
    const raw = structuredClone(passed);
    Object.assign(raw.reads[0],changes);
    assert.throws(() => verifyDesk(session,raw));
  }
});

test('archive / prefix survives round trip with selected plan and old summary', () => {
  const data = packet(original('Ridge','10'));
  data.adopted = '10000011'; data.oldCard = 'base';
  assert.deepEqual(restore(save(data)),data);
});
test('archive / one real local plate restores independently', () => {
  const session = original('Ridge','10000011');
  const data = packet(session,[inspect(session,openDesk(session,'Lag'))]);
  assert.deepEqual(restore(save(data)),data);
});
test('archive / forged plan, duplicated desk and bogus card rejected', () => {
  const session = original('Signal',examples.Balanced), raw = packet(session,[openDesk(session,'Covered')]);
  for (const changed of [{adopted:'00000000'}, {desks:[...raw.desks,...raw.desks]}, {oldCard:'accepted'}]) assert.throws(() => restore(save({...raw,...changed})));
});
test('archive / actual CSV preserves signed tile, ticket and scored column', () => {
  const session = act(act(original('Ridge','10000011'),'lock',0),'score',0);
  const csv = originalCSV(session);
  assert.match(csv,/tile,4,3,001122AABBCC-T4,-3/);
  assert.match(csv,/ticket,1,0,001122AABBCC-S1-R2,,Blue/);
  assert.match(csv,/score,2,0,,-3,Blue,A/);
});
test('archive / unknown local CSV remains empty and pending', () => {
  const session = original('Signal',examples.Balanced);
  const csv = deskCSV(session, readAll(session,'Covered'));
  assert.match(csv,/Covered,6,SIG-63-6,Dot,C,,,,,Pending/);
  assert.equal(csv.trimEnd().split('\n').length,7);
});
