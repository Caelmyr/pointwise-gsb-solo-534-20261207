import {calibrationImage, lampAnalysisCSV, lampOriginalCSV, oldCalibrationImage, restore, save} from './archive.mjs';
import {lampAnalysis, enumerateOutcomes, lampText} from './lamp.mjs';
import {flipLampCard, lampAct, lampCardsReady, lampDeck, lampDeckReady, lampProfile, lampSeal, lampTilesReady, placeLamp, readLampTile, startLamp} from './lampjournal.mjs';
import {cost, lampFractionText, lampPlans} from './lamporders.mjs';
import {columns, fees, lampBoards, lampLimitsValid, rows, tables} from './stock.mjs';

const q = id => document.getElementById(id);
const signal = tables.Signal;
const btn = (action, value, label, extra = '') => `<button type="button" data-action="${action}" data-value="${value}" ${extra}>${label}</button>`;
const lot = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const randomByte = mod => crypto.getRandomValues(new Uint32Array(1))[0] % mod;
const sleeveName = slot => slot % 2 ? 'Dot' : 'Stripe';
const ticket = row => ['Cu', 'Bl', 'Am'][row];

let data = {session: startLamp(lot()), desks: [], workOrders: [], selected: null, limits: {fee: 8, minimum: 0}, adopted: null, oldCalibration: null};

function notify(message, error = false) {
  q('notice').textContent = message;
  q('notice').classList.toggle('error', error);
}
const inSecret = () => ['sample', 'lock'].includes(data.session.events.at(-1)?.type);

function renderBoard() {
  const session = data.session;
  q('lot').textContent = `${session.board} · ${session.lot}`;
  q('board').innerHTML = `<table class="matrix"><thead><tr><th>Row</th>${columns.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${signal.map((line, r) => `<tr><th scope="row">${rows[r]}</th>${line.map((_, c) => {
    const cell = r * 3 + c;
    const found = session.reveals.find(e => e.cell === cell);
    return found ? `<td class="tile-read">${found.value}</td>` : `<td>${btn('tile', cell, 'Turn tile')}</td>`;
  }).join('')}</tr>`).join('')}</tbody></table>`;
  const ready = lampTilesReady(session);
  q('certificate').innerHTML = ready
    ? '<div class="math"><h3>Two public lamps</h3><p>The opponent sees only a Stripe or Dot lamp. The physical sleeve and the lit lamp can disagree. Each lamp class keeps its own worst column.</p></div>'
    : `<p class="summary">${session.reveals.length}/9 original tiles read.</p>`;
  q('original').disabled = !session.reveals.length;
  q('analysis').disabled = !(lampDeckReady(session) && lampCardsReady(session));
}

function renderRack() {
  const session = data.session;
  const actual = lampDeck(session);
  q('seal').textContent = lampDeckReady(session) ? lampSeal(session) : '';
  q('rack').innerHTML = `<ol class="slot-grid">${Array.from({length: 8}, (_, i) => {
    const r = actual[i];
    const card = session.cards[i];
    return `<li class="${r === undefined ? '' : `filled row-${r}`} ${sleeveName(i).toLowerCase()}"><small>${i + 1} ${i % 2 ? '○' : '▤'} · card ${card?.opened ? `${card.flips} flip` : 'unknown'}</small><strong>${r === undefined ? '·' : ticket(r)}</strong></li>`;
  }).join('')}</ol><p>${actual.length}/8 tickets · fee ${cost(actual)}</p>`;
  const ready = lampTilesReady(session);
  q('cards').innerHTML = `<h3>Real calibration cards</h3><p>Each card has four equally weighted faces; flips 0, 1 or 2 mean a marked-face probability of 0, 1/4 or 1/2. An unopened card stays unknown.</p><div class="tickets">${session.cards.map((card, i) => card.opened
    ? `<span class="card-chip opened" data-slot="${i}">${i + 1} ${sleeveName(i)} · ${card.flips} · ${card.faces.join('')}</span>`
    : btn('flip', i, `Open card ${i + 1} (${sleeveName(i)})`, ready ? 'class="primary"' : 'disabled')).join('')}</div>`;
  if (!ready) q('cards').innerHTML += '<p>Read all payoff tiles before opening cards or placing tickets.</p>';
  if (!lampDeckReady(session)) {
    q('cards').innerHTML += `<div class="tickets">${signal.map((_, r) => btn('place', r, `Place ${rows[r]} · ${fees[r]}`, ready ? 'class="primary"' : 'disabled')).join('')}</div>`;
  }
  renderPlanner();
}

function renderPlanner() {
  const session = data.session;
  if (!(lampDeckReady(session) && lampCardsReady(session))) {
    q('planner').innerHTML = '<p class="summary">Finish the deck and open all eight cards to enumerate the 729 completions from the real prefix.</p>';
    return;
  }
  const prefix = lampDeck(session).slice(0, 2);
  const result = lampPlans(prefix, session.board, data.limits);
  q('planner').innerHTML = `<div class="divider"></div><div class="controls"><label>Fee cap <input id="limit-fee" type="number" min="0" max="16" value="${data.limits.fee}"></label><label>Minimum numerator /32 <input id="limit-min" type="number" min="-96" max="80" value="${data.limits.minimum}"></label>${btn('limits', '', 'Recalculate', 'class="primary"')}</div><p class="summary" data-eligible="${result.eligible.length}">${result.eligible.length} feasible of ${result.total} physical orders</p><table class="frontier"><thead><tr><th>Fee</th><th>Guarantee</th><th>Orders</th></tr></thead><tbody>${result.frontier.map(g => `<tr><td>${g.fee}</td><td>${lampFractionText(g.numerator)}</td><td>${g.options.length}</td></tr>`).join('')}</tbody></table>`;
}

function renderAnalysis() {
  const session = data.session;
  if (!(lampDeckReady(session) && lampCardsReady(session))) { q('analysis-panel').innerHTML = '<p class="summary">Complete a real deck with eight opened cards.</p>'; return; }
  const word = lampDeck(session).join('');
  const analysis = lampAnalysis(word, lampProfile(session));
  const outcomes = enumerateOutcomes(session.cards);
  const stripeLit = outcomes.filter(o => o.lamp === 0).length;
  q('analysis-panel').innerHTML = `<div class="math" data-guarantee="${lampText(analysis.guarantee)}">
    <h3>Lamp probabilities · Stripe ${stripeLit}/32 · Dot ${32 - stripeLit}/32</h3>
    ${analysis.classes.map(c => `<p><strong>${c.label}</strong> shown with ${c.probability.numerator}/32 · joint A/B/C ${c.joint.join(' / ')} over ${c.denominator} faces · conditional ${c.conditional.map(v => lampText(v)).join(' / ')} · worst ${c.worstColumns.map(i => columns[i]).join('/')}</p>`).join('')}
    <p>Two weighted floors (identical): ${analysis.weightedGuarantees.map(g => `${g.name} ${lampText(g)}`).join(' · ')}</p>
    <p>Single overall worst column would wrongly give ${analysis.worstColumnTotal}/32; equal-weighted conditional means are never used.</p>
  </div>`;
}

function renderGame() {
  const session = data.session;
  if (!(lampDeckReady(session) && lampCardsReady(session))) { q('game').innerHTML = '<p>Finish the deck and open all cards to draw.</p>'; return; }
  const last = session.events.at(-1);
  const completed = !last || last.type === 'score';
  let next;
  if (completed) next = `<p>Uniform slot and uniform face are drawn together. Only the lit lamp is public.</p>${btn('sample', '', 'Draw private slot & face', 'class="primary"')}`;
  else if (last.type === 'sample') next = `<p>Public lamp <strong data-lamp="${last.lamp}">${['Stripe', 'Dot'][last.lamp]}</strong>. The slot, face, sleeve and marked bit stay hidden until you lock.</p><div class="actions">${columns.map((c, i) => btn('lock', i, `Lock ${c}`, 'class="primary"')).join('')}</div>`;
  else next = '';
  const score = last?.type === 'score' ? last : null;
  q('game').innerHTML = `${next}${score ? `<div class="round-card" data-last-score="${score.points}">Revealed slot ${score.slot + 1} · face ${score.face + 1} · ${sleeveName(score.slot)} sleeve · marked ${score.marked} · lamp ${['Stripe', 'Dot'][score.lamp]} · ${rows[score.row]} vs ${columns[score.column]} · row ${score.points}</div>` : ''}`;
}

function render() {
  const hidden = inSecret();
  q('sources').hidden = hidden;
  q('save').disabled = hidden;
  q('load').disabled = hidden;
  q('sources').innerHTML = `<div class="source-actions">${Object.keys(lampBoards).map(name => btn('board', name, name, `aria-pressed="${name === data.session.board}"`)).join('')}</div>${btn('new', '', `New ${data.session.board} shift`)}`;
  renderBoard(); renderRack(); renderAnalysis(); renderGame();
  for (const id of ['matrix-heading', 'deck-heading', 'analysis-heading']) q(id).closest('section').hidden = hidden;
}

function download(content, type, file) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], {type}));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = file; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dispatch(action, value) {
  const session = data.session;
  if (inSecret() && !['lock', 'score'].includes(action)) return;
  switch (action) {
    case 'board': if (session.board !== value) data = {...data, session: startLamp(lot(), value), desks: [], workOrders: [], adopted: null}; break;
    case 'new': data = {...data, session: startLamp(lot(), session.board), desks: [], workOrders: [], adopted: null}; break;
    case 'tile': data.session = readLampTile(session, Number(value)); break;
    case 'place': data.session = placeLamp(session, Number(value)); break;
    case 'flip': data.session = flipLampCard(session, Number(value)); break;
    case 'limits': {
      const limits = {fee: q('limit-fee').valueAsNumber, minimum: q('limit-min').valueAsNumber};
      if (!lampLimitsValid(limits)) throw new Error('Use integer limits within range.');
      data.limits = limits;
      break;
    }
    case 'sample': data.session = lampAct(session, 'sample', randomByte(8), randomByte(4)); break;
    case 'lock': data.session = lampAct(session, 'lock', Number(value)); break;
    case 'score': data.session = lampAct(session, 'score'); break;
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
q('save').onclick = () => { if (!inSecret()) download(save(data), 'application/json', `lamp-${data.session.lot}.json`); };
q('original').onclick = () => download(lampOriginalCSV(data.session), 'text/csv', `lamp-original-${data.session.lot}.csv`);
q('analysis').onclick = () => download(lampAnalysisCSV(data.session), 'text/csv', `lamp-analysis-${data.session.lot}.csv`);
q('png-new').onclick = () => {
  calibrationImage(q('card'), lampDeck(data.session).join(''), lampProfile(data.session), true);
  q('card').toBlob(blob => download(blob, 'image/png', `calibration-new-${data.session.board}.png`));
};
q('png-old').onclick = () => {
  oldCalibrationImage(q('card'), lampDeck(data.session).join(''), lampProfile(data.session));
  q('card').toBlob(blob => download(blob, 'image/png', `calibration-old-${data.session.board}.png`));
};
q('load').onchange = async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > 1000000) throw new Error('Shift archive exceeds the file limit.');
    const opened = restore(await file.text());
    if (opened.session.kind !== 'Lamp') throw new Error('Open a lamp shift on this page.');
    if (['sample', 'lock'].includes(opened.session.events.at(-1)?.type)) throw new Error('Finish the private draw before reopening.');
    data = opened;
    notify('Lamp shift opened and every original card and draw was checked.');
    render();
  } catch (error) { notify(error.message, true); }
  finally { input.value = ''; }
};
render();
