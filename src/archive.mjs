import {deskValue, verifyDesk} from './receiver.mjs';
import {deck, deckReady, seal, tilesReady, verifySession} from './journal.mjs';
import {limitsValid} from './orders.mjs';
import {lampBoards, columns, examples, oldTotals, prefixLength, rows, tables, valueText} from './stock.mjs';
import {lampCounts, lampAnalysis} from './lamp.mjs';
import {lampDeckReady, lampProfile, lampSeal, verifyLampSession} from './lampjournal.mjs';
import {lampDeskValue, verifyLampDesk} from './lampdesk.mjs';
import {verifyWorkOrder} from './lampwork.mjs';

export function save(data) {
  return JSON.stringify({format: data.session?.kind === 'Lamp' ? 'lamp-table-v2' : 'signal-table-v1', ...data}, null, 2) + '\n';
}

// Anonymous calibration aggregates: ticket color counts, flip-count histogram
// (four 0s and four 2s for Pair/Offset), and total Stripe/Dot lamp faces.
// No material name, card id, or slot position is ever drawn.
function calibrationSummary(deckWord, profile) {
  const ticketCounts = [0, 1, 2].map(row => [...deckWord].filter(ch => Number(ch) === row).length);
  const histogram = [0, 1, 2, 3, 4].map(flips => profile.filter(value => value === flips).length);
  const lamps = lampCounts(profile);
  const stripeLamps = lamps.reduce((sum, lamp) => sum + lamp.stripe, 0);
  return {ticketCounts, histogram, stripeLamps, dotLamps: 32 - stripeLamps};
}

function drawSummaryBars(ctx, width, height, summary, modern) {
  ctx.fillStyle = modern ? '#f4f1ea' : '#e9e2d4';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = modern ? '#22303c' : '#3b304b';
  ctx.font = 'bold 18px serif';
  ctx.fillText(modern ? 'Calibration summary' : 'Calibration card', 18, 30);
  ctx.font = '12px monospace';
  const groups = [
    {label: 'Cu/Bl/Am', values: summary.ticketCounts, color: modern ? '#3f6d8e' : '#8d759b'},
    {label: 'flip 0-4', values: summary.histogram, color: modern ? '#7a8b57' : '#a98f5e'},
    {label: 'lamp S/D', values: [summary.stripeLamps, summary.dotLamps], color: modern ? '#8e5d3f' : '#7e5a6b'}
  ];
  groups.forEach((group, g) => {
    const top = 52 + g * 40;
    ctx.fillStyle = modern ? '#22303c' : '#3b304b';
    ctx.fillText(group.label, 18, top + 12);
    group.values.forEach((value, i) => {
      ctx.fillStyle = group.color;
      ctx.fillRect(96 + i * 56, top, Math.max(2, value * 10), 14);
      ctx.fillStyle = modern ? '#22303c' : '#3b304b';
      ctx.fillText(String(value), 100 + i * 56, top + 27);
    });
  });
}

export function calibrationImage(canvas, deckWord, profile, modern = true) {
  const ctx = canvas.getContext('2d');
  const summary = calibrationSummary(deckWord, profile);
  drawSummaryBars(ctx, canvas.width, canvas.height, summary, modern);
  return summary;
}

// Two renderers, but the only difference is style. Because Pair and Offset
// share every aggregate, their downloaded PNGs of the same style are identical.
export function oldCalibrationImage(canvas, deckWord, profile) {
  return calibrationImage(canvas, deckWord, profile, false);
}

export function calibrationSignature(deckWord, profile) {
  const summary = calibrationSummary(deckWord, profile);
  return JSON.stringify(summary);
}

export function restore(text) {
  const data = JSON.parse(text);
  if (data?.session?.kind === 'Lamp') return restoreLamp(data);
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

function restoreLamp(data) {
  if (data.format !== 'lamp-table-v2' || !Array.isArray(data.desks) || !Array.isArray(data.workOrders)) throw new Error('Open a lamp-table-v2 shift JSON.');
  const session = verifyLampSession(data.session);
  const deckWord = session.placements.map(entry => entry.row);
  const seal = lampDeckReady(session) ? lampSeal(session) : null;
  const desks = data.desks.map(run => verifyLampDesk({...session, seal}, run, deckWord));
  if (new Set(desks.map(d => d.desk)).size !== desks.length || (data.selected !== null && !desks.some(d => d.desk === data.selected))) throw new Error('Choose a lamp station from the original reads.');
  const workOrders = data.workOrders.map(order => verifyWorkOrder(order, session));
  return {session, desks, workOrders, selected: data.selected ?? null,
    limits: data.limits ?? {fee: 8, minimum: 0}, adopted: data.adopted ?? null,
    oldCalibration: data.oldCalibration ?? null};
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

// Original lamp record: tiles, physical tickets, every real calibration card,
// and the private draw sequence only once a round is fully scored. A round in
// progress (sampled or locked but not scored) never reaches a download.
export function lampOriginalCSV(session) {
  const source = lampDeckReady(session) ? lampSeal(session) : '';
  const lines = ['lot,seal,board,event,step,slot,stamp_or_card,detail,value'];
  session.reveals.forEach(e => lines.push([session.lot, source, session.board, 'tile', e.step, e.cell, e.stamp, '', e.value].join(',')));
  session.placements.forEach(e => lines.push([session.lot, source, session.board, 'ticket', e.slot + 1, e.slot, e.stamp, rows[e.row], ''].join(',')));
  session.cards.filter(c => c.opened).forEach(c => lines.push([session.lot, source, session.board, 'card', c.step, c.slot, c.cardId, `flips=${c.flips};faces=${c.faces.join('')}`, ''].join(',')));
  const roundClosed = !session.events.length || session.events.at(-1).type === 'score';
  if (roundClosed) {
    session.events.forEach(e => {
      const detail = e.type === 'sample' ? `face=${e.face};lamp=${['Stripe', 'Dot'][e.lamp]}`
        : e.type === 'lock' ? `column=${columns[e.column]}`
        : `face=${e.face};sleeve=${['Stripe', 'Dot'][e.physical]};marked=${e.marked};lamp=${['Stripe', 'Dot'][e.lamp]};row=${rows[e.row]};column=${columns[e.column]}`;
      lines.push([session.lot, source, session.board, e.type, e.step, e.slot ?? '', '', detail, e.points ?? ''].join(','));
    });
  }
  return lines.join('\n') + '\n';
}

// One CSV per station. Every read row carries the running joint numerators of
// both classes, their denominators, the conditional floor and the final verdict.
export function lampDeskCSV(session, run) {
  const deckWord = session.placements.map(entry => entry.row);
  const result = lampDeskValue(session, run, deckWord);
  const header = 'seal,desk,slot,card_id,actual_flips,stripe_joint,dot_joint,stripe_denominator,dot_denominator,conditional_minimum,verdict';
  const text = value => value === null || value === undefined ? '' : value;
  const body = result.rows.map(row => [
    run.source, run.desk, row.slot, row.cardId, text(row.flips),
    row.joint[0] === null ? '' : row.joint[0].join('/'),
    row.joint[1] === null ? '' : row.joint[1].join('/'),
    text(row.denominator[0]), text(row.denominator[1]),
    row.conditionalMin === null ? '' : row.conditionalMin,
    result.verdict
  ].join(','));
  return header + '\n' + body.join('\n') + '\n';
}

// Full 32-face enumeration used by the analysis page and the test suite.
export function lampAnalysisCSV(session) {
  if (session.kind !== 'Lamp' || !lampDeckReady(session)) throw new Error('Complete a real lamp deck first.');
  const profile = lampProfile(session);
  const deckWord = session.placements.map(entry => entry.row).join('');
  const analysis = lampAnalysis(deckWord, profile);
  const lines = ['slot,face,physical_sleeve,marked,lamp_shown'];
  for (let slot = 0; slot < 8; slot++) {
    for (let face = 0; face < 4; face++) {
      const marked = session.cards[slot].opened ? session.cards[slot].faces[face] : '';
      lines.push([slot, face, ['Stripe', 'Dot'][slot % 2], marked, marked === '' ? '' : ['Stripe', 'Dot'][slot % 2 ^ marked]].join(','));
    }
  }
  lines.push('', 'class,probability,joint_A,joint_B,joint_C,denominator,worst_columns,conditional_A,conditional_B,conditional_C');
  analysis.classes.forEach(c => lines.push([
    c.label, `${c.probability.numerator}/${c.probability.denominator}`, ...c.joint, c.denominator,
    c.worstColumns.map(i => columns[i]).join('/'),
    ...c.conditional.map(v => `${v.numerator}/${v.denominator}`)
  ].join(',')));
  lines.push('guarantee,,,,,,,,,' + `${analysis.guarantee.numerator}/${analysis.guarantee.denominator}`);
  return lines.join('\n') + '\n';
}
