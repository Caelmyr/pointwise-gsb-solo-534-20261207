import {deskValue, verifyDesk} from './receiver.mjs';
import {deck, deckReady, seal, tilesReady, verifySession} from './journal.mjs';
import {limitsValid} from './orders.mjs';
import {columns, examples, oldTotals, prefixLength, rows, tables, valueText} from './stock.mjs';

export function save(data) { return JSON.stringify({format: 'signal-table-v1', ...data}, null, 2) + '\n'; }

export function restore(text) {
  const data = JSON.parse(text);
  if (data?.format !== 'signal-table-v1' || !limitsValid(data.limits) || !Array.isArray(data.desks) || !Array.isArray(data.evidence)) throw new Error('Open a Signal Table shift JSON.');
  const session = verifySession(data.session);
  const evidence = data.evidence.map(entry => {
    const actual = verifySession(entry);
    if (!tilesReady(actual) || (actual.kind === 'Signal' && !Object.values(examples).includes(deck(actual).join('')))) throw new Error('A comparison record needs actual original reads.');
    return actual;
  });
  if (new Set(evidence.map(e => e.lot)).size !== evidence.length) throw new Error('A comparison record occurs twice.');
  const desks = data.desks.map(deskRun => verifyDesk(session, deskRun));
  if (new Set(desks.map(d => d.desk)).size !== desks.length || (data.selected !== null && !desks.some(d => d.desk === data.selected))) throw new Error('Choose a desk from the original reads.');
  const actual = deck(session).join('');
  const alphabet = session.kind === 'Signal' ? /^[012]{8}$/ : /^[01]{8}$/;
  if (data.adopted !== null && (actual.length < prefixLength(session.kind) || !alphabet.test(data.adopted) || !data.adopted.startsWith(actual))) throw new Error('The planned order conflicts with the original slots.');
  if (data.oldCard !== null && data.oldCard !== 'base' && data.oldCard !== 'signal') throw new Error('Unknown summary card.');
  return {session, evidence, desks, selected: data.selected, limits: data.limits, adopted: data.adopted, oldCard: data.oldCard};
}

export function oldImage(canvas, kind, actual = null) {
  const ctx = canvas.getContext('2d');
  const signal = kind === 'Signal';
  const data = signal ? [0, 1, 2].map(row => actual.filter(r => r === row).length) : Object.values(oldTotals(tables[kind])).flat();
  ctx.fillStyle = '#ede6db'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#3b304b'; ctx.font = 'bold 20px serif';
  ctx.fillText(signal ? 'Ticket totals' : 'Payoff totals', 20, 33);
  ctx.font = '14px monospace';
  data.forEach((value, i) => {
    const label = signal ? rows[i] : i < 2 ? rows[i] : columns[i - 2];
    ctx.fillStyle = '#3b304b'; ctx.fillText(label, 20, 64 + i * 23);
    ctx.fillStyle = '#8d759b'; ctx.fillRect(106, 52 + i * 23, value * 22, 14);
    ctx.fillStyle = '#3b304b'; ctx.fillText(String(value), 291, 64 + i * 23);
  });
}

export function originalCSV(session) {
  const source = deckReady(session) ? seal(session) : '';
  const records = session.reveals.map(e => [session.lot, source, 'tile', e.step, e.cell, e.stamp, e.value]);
  records.push(...session.placements.map(e => [session.lot, source, 'ticket', e.slot + 1, e.slot, e.stamp, '', rows[e.row]]));
  records.push(...session.events.map(e => [session.lot, source, e.type, e.step, e.slot ?? '', e.label ?? '', e.points ?? '', e.row === undefined ? '' : rows[e.row], columns[e.column] ?? '']));
  return 'lot,seal,event,step,cell_or_slot,stamp_or_label,value,row,column\n' + records.map(row => row.join(',')).join('\n') + '\n';
}

export function deskCSV(session, desk) {
  const result = deskValue(session, desk);
  return 'seal,desk,step,plate,signal,column,adjustment,local_expectation,limiting_columns,guarantee,verdict\n' + desk.reads.map(e => {
    const group = Math.floor(e.cell / 3), column = e.cell % 3;
    return [desk.source, desk.desk, e.step, e.plate, session.kind === 'Signal' ? ['Stripe', 'Dot'][group] : 'Hidden', columns[column], e.adjustment ?? '',
      result.totals[group][column] === null ? '' : valueText(result.totals[group][column], result.counts[group]), result.limits[group].map(c => columns[c]).join('/'),
      result.guarantee === null ? '' : valueText(result.guarantee), result.verdict].join(',');
  }).join('\n') + '\n';
}
