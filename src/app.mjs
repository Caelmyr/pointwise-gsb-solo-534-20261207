import {deskCSV, oldImage, originalCSV, restore, save} from './archive.mjs';
import {act, deck, deckReady, place, readTile, seal, start, tilesReady} from './journal.mjs';
import {deckValue, mixedCertificate} from './matrix.mjs';
import {cost, limitsValid, plans} from './orders.mjs';
import {deskValue, inspect, openDesk} from './receiver.mjs';
import {columns, defaultLimits, docks, examples, fees, orderedReads, prefixLength, rows, tables, valueText} from './stock.mjs';

const q = id => document.getElementById(id);
const f = value => valueText(value.n, value.d);
const signalName = slot => slot % 2 ? 'Dot' : 'Stripe';
const ticket = row => ['Cu', 'Bl', 'Am'][row];
const shorthand = word => [...word].map(ticket).join(' / ');
const lot = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), value => value.toString(16).padStart(2, '0')).join('').toUpperCase();
const randomSlot = () => crypto.getRandomValues(new Uint32Array(1))[0] % 8;
const btn = (action, value, label, options = '') => `<button type="button" data-action="${action}" data-value="${value}" ${options}>${label}</button>`;
const reason = {base: 'Ridge and Harbor both fit these totals. The six original cells are still needed for a payoff ruling.', signal: 'Split and Balanced both fit this ticket count. The physical Stripe and Dot slots are still needed for a payoff ruling.'};
let data = {session: start('Ridge', lot()), evidence: [], desks: [], selected: null, limits: defaultLimits('Ridge'), adopted: null, oldCard: null};

function notify(message, error = false) {
  q('notice').textContent = message;
  q('notice').classList.toggle('error', error);
}

function secretRound(session) {
  return session.kind === 'Signal' && ['sample', 'lock'].includes(session.events.at(-1)?.type);
}

function board(session, tiles, ready) {
  q('lot').textContent = session.lot;
  q('board').innerHTML = `<table class="matrix" aria-label="Original score tiles"><thead><tr><th>Row</th>${columns.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${tiles.map((line, r) => `<tr><th scope="row">${rows[r]}</th>${line.map((_, c) => {
    const evidence = session.reveals.find(e => e.cell === r * 3 + c);
    return evidence ? `<td class="tile-read" data-cell="${r * 3 + c}">${evidence.value}</td>` : `<td>${btn('tile', r * 3 + c, 'Turn tile', `aria-label="Read ${rows[r]} ${columns[c]}"`)}</td>`;
  }).join('')}</tr>`).join('')}</tbody></table>`;
  if (!ready) {
    q('certificate').innerHTML = `<p class="summary">${session.reveals.length}/${tiles.length * 3} original tiles read.</p>`;
  } else if (session.kind !== 'Signal') {
    const proof = mixedCertificate(tiles);
    q('certificate').innerHTML = `<div class="math" data-lower="${f(proof.lower)}" data-upper="${f(proof.dual.upper)}"><h3>Mixed strategy certificate</h3><p>Copper probability <strong>${f(proof.p)}</strong> · guaranteed expectation <strong>${f(proof.lower)}</strong> · ${proof.lower.n * 4 >= 7 * proof.lower.d ? 'Teaching gate accepted' : 'Teaching gate rejected'} at 7/4</p><p>Against A, B, C: ${proof.payoffs.map(f).join(' / ')}.</p><p>Column distribution A, B, C: ${proof.dual.weights.map(f).join(' / ')}. Row expectations: ${proof.dual.payoffs.map(f).join(' / ')}. Upper bound ${f(proof.dual.upper)}.</p></div>`;
  } else {
    q('certificate').innerHTML = '<div class="math"><h3>Two public signals</h3><p>The opponent sees the sleeve pattern and locks a column. Stripe and Dot each carry half the draws. Each can have its own worst column.</p></div>';
  }
  const comparisonReady = ready && (session.kind !== 'Signal' || Object.values(examples).includes(deck(session).join('')));
  q('retain').disabled = !comparisonReady || data.evidence.some(e => e.lot === session.lot);
  q('old').disabled = !ready || (session.kind === 'Signal' && !deckReady(session));
  q('original').disabled = !session.reveals.length;
  q('comparison').innerHTML = data.evidence.map(entry => {
    const matrix = tables[entry.kind];
    const word = deck(entry).join('');
    const value = entry.kind === 'Signal' ? valueText(deckValue(matrix, deck(entry), true).guarantee) : f(mixedCertificate(matrix).lower);
    const name = entry.kind === 'Signal' ? Object.keys(examples).find(key => examples[key] === word) : entry.kind;
    return `<div class="comparison-item small">${name} · ${entry.lot} · ${value} ${btn('evidence', entry.lot, 'Download retained CSV')}</div>`;
  }).join('');
  q('old-result').innerHTML = data.oldCard ? `<p class="summary" data-old-status="Pending"><strong>Old card · Pending</strong> ${reason[data.oldCard]}</p>` : '';
}

function rack(session, tiles, ready) {
  const isSignal = session.kind === 'Signal';
  const actual = deck(session), word = actual.join('');
  const complete = deckReady(session);
  q('seal').textContent = complete ? seal(session) : '';
  q('rack').innerHTML = `<ol class="slot-grid" aria-label="Actual ticket slots">${Array.from({length: 8}, (_, i) => {
    const r = actual[i];
    return `<li class="${r === undefined ? '' : `filled row-${r}`} ${isSignal ? signalName(i).toLowerCase() : ''}" aria-label="Slot ${i + 1}${isSignal ? ` ${signalName(i)}` : ''} ${rows[r] ?? 'empty'}"><small>${i + 1}${isSignal ? ` ${i % 2 ? '○' : '▤'}` : ''}</small><strong>${r === undefined ? '·' : ticket(r)}</strong></li>`;
  }).join('')}</ol><p>${actual.length} of 8 actual tickets · fee ${cost(actual)}${isSignal ? ' · ▤ Stripe / ○ Dot' : ''}</p>${!ready ? '<p>Read all score tiles before placing tickets.</p>' : complete ? '' : `<div class="tickets">${tiles.map((_, i) => btn('place', i, `Place ${rows[i]} · ${fees[i]}`, 'class="primary"')).join('')}${data.adopted ? btn('advance', '', `Place planned ${rows[Number(data.adopted[actual.length])]}`) : ''}</div>`}`;
  if (complete) {
    const value = deckValue(tiles, actual, isSignal);
    q('planner').innerHTML = `<div class="math" data-guarantee="${valueText(value.guarantee)}"><h3>Actual guarantee ${valueText(value.guarantee)}</h3>${value.groups.map((g, i) => `<p>${isSignal ? `${signalName(i)} · ` : ''}A / B / C: ${g.map(v => valueText(v, value.counts[i])).join(' / ')} · limiting ${g.flatMap((v, c) => v === Math.min(...g) ? [columns[c]] : []).join(' / ')}</p>`).join('')}</div>`;
    return;
  }
  if (!ready || actual.length < prefixLength(session.kind)) {
    q('planner').innerHTML = `<p class="summary">Place ${isSignal ? 'the first two tickets' : 'the first ticket'} to compare plans from your fixed physical prefix.</p>`;
    return;
  }
  const result = plans(tiles, actual, data.limits, isSignal);
  const options = result.frontier.flatMap(g => g.options);
  q('planner').innerHTML = `<div class="divider"></div><h3>Plan from actual prefix ${shorthand(word)}</h3><div class="controls"><label>Fee cap <input id="limit-fee" type="number" min="0" max="16" value="${data.limits.fee}"></label><label>Minimum <input id="limit-min" type="number" min="-3" max="5" step="0.125" value="${data.limits.minimum / 8}"></label>${btn('limits', '', 'Recalculate', 'class="primary"')}</div><p class="summary" data-eligible="${result.eligible.length}">${result.eligible.length} feasible physical orders${options.length ? ` · ${options.length} on the frontier` : ''}</p>${options.length ? `<table class="frontier" aria-label="Nondominated cost and guarantee"><thead><tr><th>Fee</th><th>Guarantee</th><th>Orders</th></tr></thead><tbody>${result.frontier.map(g => `<tr class="front-line" data-fee="${g.fee}" data-guarantee="${valueText(g.guarantee)}" data-count="${g.options.length}"><td>${g.fee}</td><td>${valueText(g.guarantee)}</td><td>${g.options.length}</td></tr>`).join('')}</tbody></table><div class="choose-row"><select id="plan-choice" aria-label="Physical order">${options.map(p => `<option value="${p.code}">${shorthand(p.code)} · ${p.fee} / ${valueText(p.guarantee)}</option>`).join('')}</select>${btn('adopt', '', 'Choose order')}</div>` : ''}${data.adopted ? `<p class="summary" data-adopted="${data.adopted}">Chosen ${shorthand(data.adopted)}. Place each remaining ticket yourself.</p>` : ''}`;
}

function draw(session) {
  if (!deckReady(session)) { q('game').innerHTML = '<p>Finish the ticket rack to play a round.</p>'; return; }
  const current = session.events.at(-1);
  const isSignal = session.kind === 'Signal';
  const completed = !current || current.type === 'score';
  let next;
  if (isSignal && completed) next = `<p>Draw a uniform slot and show its sleeve to the opponent.</p>${btn('sample', '', 'Draw private slot', 'class="primary"')}`;
  else if (current?.type === 'lock') next = `<p>Column <strong>${columns[current.column]}</strong> locked.</p>${btn('score', '', isSignal ? 'Reveal and score' : 'Draw and score', 'class="primary"')}`;
  else next = `<p>${isSignal ? `Public sleeve <strong data-sleeve="${signalName(current.label)}">${signalName(current.label)}</strong>.` : 'The opponent commits a column before the uniform draw.'}</p><div class="actions">${columns.map((c, i) => btn('lock', i, `Lock column ${c}`, 'class="primary"')).join('')}</div>`;
  const lastScore = completed ? current : null;
  q('game').innerHTML = `${next}${lastScore ? `<div class="round-card" data-last-score="${lastScore.points}">Slot ${lastScore.slot + 1} · ${rows[lastScore.row]} vs ${columns[lastScore.column]} · row ${lastScore.points}, column ${-lastScore.points}</div>` : ''}`;
}

function receivers(session) {
  if (!deckReady(session)) { q('receivers').innerHTML = '<p>Finish one physical deck. All desks will receive that same seal.</p>'; return; }
  const selected = data.desks.find(r => r.desk === data.selected);
  const deskButtons = docks(session.kind).map(name => btn('desk', name, name, `aria-pressed="${name === data.selected}"`)).join('');
  let body = '';
  if (selected) {
    const result = deskValue(session, selected);
    const nextCell = orderedReads(session.kind)[selected.reads.length];
    body = `<div class="receipt ${result.verdict}" data-verdict="${result.verdict}" data-local-guarantee="${valueText(result.guarantee)}"><strong>${result.verdict}</strong> · ${selected.source} · ${valueText(result.guarantee)} / gate 5/4</div><table class="local" aria-label="Local column expectations"><thead><tr><th scope="col">${session.kind === 'Signal' ? 'Sleeve' : 'Column'}</th>${columns.map(c => `<th scope="col">${c}</th>`).join('')}<th scope="col">Limiting</th></tr></thead><tbody>${result.totals.map((line, j) => `<tr><th scope="row">${session.kind === 'Signal' ? signalName(j) : 'Hidden'}</th>${line.map(v => `<td>${valueText(v, result.counts[j])}</td>`).join('')}<td>${result.limits[j].map(c => columns[c]).join(' / ') || '—'}</td></tr>`).join('')}</tbody></table><p class="summary">${selected.reads.map(e => `${e.plate} ${e.adjustment ?? 'covered'}`).join(' · ') || 'No local plate read.'}</p><div class="actions">${nextCell === undefined ? '' : btn('inspect', '', `Read ${session.kind === 'Signal' ? `${signalName(Math.floor(nextCell / 3))} ` : ''}${columns[nextCell % 3]} plate`, 'class="primary"')}${selected.reads.length ? btn('receipt', '', 'Download desk CSV') : ''}</div>`;
  }
  q('receivers').innerHTML = `<div class="chips">${deskButtons}</div>${body}`;
}

function render() {
  const {session} = data;
  const tiles = tables[session.kind], ready = tilesReady(session), privateDraw = secretRound(session);
  q('sources').innerHTML = `<div class="source-actions">${Object.keys(tables).map(kind => btn('table', kind, kind, `aria-pressed="${kind === session.kind}"`)).join('')}</div>${btn('new', '', `New ${session.kind} shift`)}`;
  q('sources').hidden = privateDraw;
  q('load').disabled = privateDraw;
  q('save').disabled = privateDraw;
  board(session, tiles, ready);
  rack(session, tiles, ready);
  draw(session);
  receivers(session);
  for (const id of ['matrix-heading', 'deck-heading', 'desk-heading']) q(id).closest('section').hidden = privateDraw;
}

function download(content, type, file) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], {type}));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = file; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function changeTable(kind) {
  data = {...data, session: start(kind, lot()), desks: [], selected: null, limits: defaultLimits(kind), adopted: null};
}

function dispatch(action, value) {
  const session = data.session;
  if (secretRound(session) && !['lock', 'score'].includes(action)) return;
  switch (action) {
    case 'table': if (session.kind !== value) changeTable(value); break;
    case 'new': changeTable(session.kind); break;
    case 'tile': data.session = readTile(session, Number(value)); break;
    case 'place':
    case 'advance': {
      const row = action === 'place' ? Number(value) : Number(data.adopted?.[session.placements.length]);
      if (data.adopted && Number(data.adopted[session.placements.length]) !== row) data.adopted = null;
      data.session = place(session, row);
      break;
    }
    case 'limits': {
      const cap = q('limit-fee'), floor = q('limit-min');
      const limits = {fee: cap.valueAsNumber, minimum: floor.valueAsNumber * 8};
      if (!limitsValid(limits)) throw new Error('Use a whole-number cap and a minimum in eighth-point increments.');
      data.limits = limits;
      if (data.adopted) {
        const planned = [...data.adopted].map(Number);
        if (cost(planned) > limits.fee || deckValue(tables[session.kind], planned, session.kind === 'Signal').guarantee < limits.minimum) data.adopted = null;
      }
      break;
    }
    case 'adopt': data.adopted = q('plan-choice').value; break;
    case 'sample': data.session = act(session, 'sample', randomSlot()); break;
    case 'lock': data.session = act(session, 'lock', Number(value)); break;
    case 'score': data.session = act(session, 'score', session.kind === 'Signal' ? undefined : randomSlot()); break;
    case 'desk':
      if (!data.desks.some(r => r.desk === value)) data.desks = [...data.desks, openDesk(session, value)];
      data.selected = value; break;
    case 'inspect': data.desks = data.desks.map(r => r.desk === data.selected ? inspect(session, r) : r); break;
    case 'receipt': download(deskCSV(session, data.desks.find(r => r.desk === data.selected)), 'text/csv', `${data.selected}-plates.csv`); break;
    case 'evidence': download(originalCSV(data.evidence.find(r => r.lot === value)), 'text/csv', `retained-${value}.csv`); break;
    default: return;
  }
  notify('');
  render();
}

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  try { dispatch(button.dataset.action, button.dataset.value); }
  catch (error) { notify(error.message, true); }
});
q('save').onclick = () => { if (!secretRound(data.session)) download(save(data), 'application/json', `signal-${data.session.lot}.json`); };
q('original').onclick = () => download(originalCSV(data.session), 'text/csv', `original-${data.session.lot}.csv`);
q('retain').onclick = () => {data.evidence = [...data.evidence, data.session]; notify('Original comparison record retained.'); render();};
q('old').onclick = () => {
  oldImage(q('card'), data.session.kind, deck(data.session));
  q('card').toBlob(blob => download(blob, 'image/png', 'old-summary.png'));
};
q('load').onchange = async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > 1000000) throw new Error('Shift archive exceeds the file limit.');
    const archive = restore(await file.text());
    if (secretRound(archive.session)) throw new Error('Finish the private draw before reopening a shift.');
    data = archive; notify('Shift opened and actual reads checked.'); render();
  } catch (error) { notify(error.message, true); }
  finally { input.value = ''; }
};
q('old-card').onchange = async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  const card = q('card');
  const ctx = card.getContext('2d');
  try {
    if (file.size > 400000 || file.type !== 'image/png') throw new Error('Open one old PNG card from this table.');
    const bitmap = await createImageBitmap(file);
    if (bitmap.width !== card.width || bitmap.height !== card.height) { bitmap.close(); throw new Error('Old card dimensions do not match.'); }
    ctx.drawImage(bitmap, 0, 0); bitmap.close();
    const original = ctx.getImageData(0, 0, card.width, card.height).data;
    let recognized = null;
    for (const [kind, actual] of [['Ridge', null], ['Signal', [...examples.Split].map(Number)]]) {
      oldImage(card, kind, actual);
      if (ctx.getImageData(0, 0, card.width, card.height).data.every((v, i) => v === original[i])) recognized = kind === 'Ridge' ? 'base' : 'signal';
    }
    if (!recognized) throw new Error('This card does not match an ambiguous teaching summary.');
    data.oldCard = recognized; notify('Old card registered for additional evidence.'); render();
  } catch (error) { notify(error.message, true); }
  finally { input.value = ''; }
};
render();
