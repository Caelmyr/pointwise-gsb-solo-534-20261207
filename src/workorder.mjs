import {restore} from './archive.mjs';
import {lampFractionText} from './lamporders.mjs';
import {adoptOrder, changeLimits, installTicket, openWorkOrder, recalc, signWorkOrder, workOrderFee} from './lampwork.mjs';
import {lampSeal} from './lampjournal.mjs';
import {fees, lampBoards, rows, size} from './stock.mjs';

const q = id => document.getElementById(id);
const btn = (action, value, label, extra = '') => `<button type="button" data-action="${action}" data-value="${value}" ${extra}>${label}</button>`;
let session = null;
let order = null;

function notify(message, error = false) {
  q('notice').textContent = message;
  q('notice').classList.toggle('error', error);
}
function download(content, type, file) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = file; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function render() {
  if (!session) return;
  q('order-panel').hidden = false;
  const deck = [...order.prefix, ...order.placed];
  q('source-info').innerHTML = `Source <strong>${session.lot}</strong> · board ${session.board} · prefix ${order.prefix.join('/')} · ${session.cards.filter(c => c.opened).length} real cards · seal <span class="stamp">${lampSeal({...session, placements: Array.from({length: size}, (_, i) => ({slot: i, row: deck[i] ?? 0}))})}</span>`;
  const {eligible, total} = recalc(order, order.limits, lampBoards[order.board]);
  const byValue = new Map();
  for (const p of eligible) byValue.set(`${p.fee}:${p.numerator}`, (byValue.get(`${p.fee}:${p.numerator}`) ?? 0) + 1);
  q('plans').innerHTML = `<p class="summary" data-eligible="${eligible.length}">${eligible.length} feasible of ${total} completions from the real prefix under fee ${order.limits.fee} and floor ${order.limits.minimum}/32.</p>
    <select id="plan-choice" aria-label="Choose a completion">${eligible.slice(0, 60).map(p => `<option value="${p.code}">${p.code} · fee ${p.fee} · ${lampFractionText(p.numerator)}</option>`).join('')}</select>
    ${btn('adopt', '', 'Adopt this order')}`;
  const nextSlot = deck.length;
  q('install').innerHTML = nextSlot >= size ? '<p>All eight slots are occupied.</p>'
    : rows.map((name, r) => btn('install', r, `${name} · fee ${fees[r]}`, 'class="primary"')).join('');
  q('order-state').innerHTML = `<p>Installed ${deck.join(' / ')} · total fee ${workOrderFee(order)} · adopted ${order.adopted ?? 'manual'}${order.signoff ? `</p><div class="verdict-Accepted round-card"><strong>Signed</strong> · ${order.signoff.guarantee} · fee ${order.signoff.fee} · ${order.signoff.readCards.length} real cards · ${order.signoff.adopted}</div>` : ''}`;
}

q('source').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const opened = restore(await file.text());
    if (opened.session.kind !== 'Lamp') throw new Error('Open a lamp shift archive.');
    session = opened.session;
    if (session.placements.length < 2) throw new Error('The source must carry at least two real installed tickets.');
    order = openWorkOrder(session, {fee: Number(q('limit-fee').value), minimum: Number(q('limit-min').value)});
    notify('Source archive verified. Continue from the real prefix.');
    render();
  } catch (error) { notify(error.message, true); session = null; }
  finally { event.target.value = ''; }
};

q('recalc').onclick = () => {
  try {
    order = changeLimits(order, {fee: Number(q('limit-fee').value), minimum: Number(q('limit-min').value)});
    notify('Limits recalculated from the same real prefix.');
    render();
  } catch (error) { notify(error.message, true); }
};

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button || !order) return;
  try {
    if (button.dataset.action === 'install') {
      order = installTicket(order, Number(button.dataset.value), session);
    } else if (button.dataset.action === 'adopt') {
      order = adoptOrder(order, q('plan-choice').value);
    }
    notify('');
    render();
  } catch (error) { notify(error.message, true); }
});

q('save-order').onclick = () => { if (order) download(JSON.stringify(order, null, 2) + '\n', 'application/json', `workorder-${order.lot}.json`); };
q('sign').onclick = () => {
  try { order = signWorkOrder(order, session); notify('Work order signed after rechecking score, fee, real cards and adoption.'); render(); }
  catch (error) { notify(error.message, true); }
};
q('order-file').onchange = async event => {
  const file = event.target.files[0];
  if (!file || !session) { notify('Open the source archive first.', true); return; }
  try {
    const raw = JSON.parse(await file.text());
    const {verifyWorkOrder} = await import('./lampwork.mjs');
    order = verifyWorkOrder(raw, session);
    notify('Saved work order verified against the source cards.');
    render();
  } catch (error) { notify(error.message, true); }
  finally { event.target.value = ''; }
};
