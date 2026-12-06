import {calibrationSignature, lampDeskCSV, oldCalibrationImage, restore} from './archive.mjs';
import {openLampDesk, readLampSlot, lampDeskValue, verifyLampDesk} from './lampdesk.mjs';
import {lampDeck, lampSeal} from './lampjournal.mjs';
import {lampBoards, lampDesks, lampReadOrder} from './stock.mjs';

const q = id => document.getElementById(id);
const btn = (action, value, label, extra = '') => `<button type="button" data-action="${action}" data-value="${value}" ${extra}>${label}</button>`;
let session = null;
let seal = null;
let deckWord = [];
const runs = new Map();
let selected = null;
const calibrationArchives = [];
let pendingSignature = null;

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

function renderDesk() {
  const run = runs.get(selected);
  const result = lampDeskValue({...session, seal}, run, deckWord);
  const nextSlot = lampReadOrder[run.reads.length];
  const rows = result.rows.map(r => `<tr class="desk-read"><td>${r.slot}</td><td>${r.cardId}</td><td>${r.flips === null ? 'covered' : r.flips}</td><td>${r.joint[0] === null ? '' : r.joint[0].join('/')}</td><td>${r.joint[1] === null ? '' : r.joint[1].join('/')}</td><td>${r.conditionalMin ?? ''}</td></tr>`).join('');
  q('desk-body').innerHTML = `<div class="round-card verdict-${result.verdict}"><strong>${result.verdict}</strong> · gate 5/4 (40/32)${result.numerator === null ? '' : ` · floor ${result.numerator}/32`}</div>
    <table><thead><tr><th>Slot</th><th>Card</th><th>Flips</th><th>Stripe joint</th><th>Dot joint</th><th>Cond. min</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="summary">Real read order keeps the true slot numbers: ${lampReadOrder.join(', ')}</p>
    ${nextSlot === undefined ? '' : btn('read', nextSlot, `Read real slot ${nextSlot}`, 'class="primary"')}`;
}

function render() {
  if (!session) return;
  q('stations-panel').hidden = false;
  q('source-info').innerHTML = `Sealed source <span class="stamp">${seal}</span> · ${session.board} · deck ${deckWord.join('')}`;
  q('desk-chips').innerHTML = lampDesks.map(name => btn('desk', name, name, `aria-pressed="${name === selected}"`)).join('');
  if (selected) renderDesk();
}

q('source').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const opened = restore(await file.text());
    if (opened.session.kind !== 'Lamp') throw new Error('Open a sealed lamp archive.');
    session = opened.session;
    deckWord = lampDeck(session);
    if (deckWord.length !== 8 || session.cards.some(c => !c.opened)) throw new Error('The source must be a fully flipped sealed lamp board.');
    seal = lampSeal(session);
    for (const name of lampDesks) runs.set(name, openLampDesk(seal, name));
    selected = null;
    notify('One sealed source loaded. Open each independent station and read slot 0 first.');
    render();
  } catch (error) { notify(error.message, true); session = null; }
  finally { event.target.value = ''; }
};

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button || !session) return;
  try {
    if (button.dataset.action === 'desk') {
      selected = button.dataset.value;
    } else if (button.dataset.action === 'read') {
      const run = runs.get(selected);
      runs.set(selected, readLampSlot(run, Number(button.dataset.value)));
    }
    render();
  } catch (error) { notify(error.message, true); }
});

q('desk-csv').onclick = () => {
  if (!selected) return notify('Choose a station first.', true);
  download(lampDeskCSV({...session, seal}, runs.get(selected)), 'text/csv', `${selected}-${seal}.csv`);
};

// Old calibration PNG: register as Pending against the two ambiguous boards.
q('old-png').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  const canvas = q('card');
  const ctx = canvas.getContext('2d');
  try {
    if (file.type !== 'image/png') throw new Error('Open a PNG calibration card.');
    const bitmap = await createImageBitmap(file);
    if (bitmap.width !== canvas.width || bitmap.height !== canvas.height) { bitmap.close(); throw new Error('Calibration card dimensions do not match.'); }
    ctx.drawImage(bitmap, 0, 0); bitmap.close();
    const original = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let matched = false;
    for (const board of ['Pair', 'Offset']) {
      oldCalibrationImage(canvas, '11000022', lampBoards[board]);
      if (ctx.getImageData(0, 0, canvas.width, canvas.height).data.every((v, i) => v === original[i])) matched = true;
    }
    if (!matched) throw new Error('No anonymous calibration summary matches this PNG.');
    pendingSignature = calibrationSignature('11000022', lampBoards.Pair);
    q('old-result').innerHTML = '<p class="pending-note" data-old-status="Pending"><strong>Old calibration card · Pending</strong> Pair and Offset both fit these aggregates. Resolve it with two genuinely flipped calibration archives; the deck name cannot identify the board.</p>';
    notify('Old calibration PNG registered as Pending.');
  } catch (error) { notify(error.message, true); }
  finally { event.target.value = ''; }
};

async function addCalibration(input) {
  const file = input.files[0];
  if (!file) return null;
  const opened = restore(await file.text());
  if (opened.session.kind !== 'Lamp') throw new Error('Open a real lamp calibration archive.');
  return {board: opened.session.board, profile: opened.session.cards.map(c => c.flips), lot: opened.session.lot};
}

for (const [id, index] of [['cal1', 0], ['cal2', 1]]) {
  q(id).onchange = async event => {
    try {
      const record = await addCalibration(event.target);
      if (!record) return;
      calibrationArchives[index] = record;
      if (pendingSignature && calibrationArchives.filter(Boolean).length === 2) {
        const [a, b] = calibrationArchives;
        if (a.lot === b.lot) throw new Error('Use two independently flipped archives.');
        // Resolution relies on the per-slot flip profiles only, never on the
        // deck/board name. Both must reproduce the registered aggregates, and
        // the two profiles must differ so one matches Pair and one Offset.
        for (const record of calibrationArchives) {
          if (calibrationSignature('11000022', record.profile) !== pendingSignature) {
            throw new Error('A real card set does not reproduce the registered aggregates.');
          }
        }
        if (a.profile.join('') === b.profile.join('')) throw new Error('The two archives carry the same flip profile; they cannot separate Pair from Offset.');
        const nameOf = profile => profile.join('') === lampBoards.Pair.join('') ? 'the Pair profile'
          : profile.join('') === lampBoards.Offset.join('') ? 'the Offset profile' : 'an unrecognized profile';
        q('old-result').innerHTML = `<p class="round-card verdict-Accepted" data-old-status="Resolved"><strong>Resolved</strong> from real per-slot flips: archive 1 is ${nameOf(a.profile)}, archive 2 is ${nameOf(b.profile)}. The anonymous PNG was identified by card flips, not by any deck name.</p>`;
        notify('Pending card resolved with two independent real-flip archives.');
      }
    } catch (error) { notify(error.message, true); }
    finally { event.target.value = ''; }
  };
}
