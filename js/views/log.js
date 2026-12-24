// Evidencija: quick log of services without an invoice (3D ultrazvuk, pregledi…).
import { html, $, eur, money, fmtDate, today, parseNum, round2, uid, MONTHS, int, download, toCSV } from '../util.js';
import * as store from '../store.js';
import { payerName } from '../model.js';
import { toast, confirmDialog, emptyState, icon } from '../ui.js';

let month = null; // "YYYY-MM"

export function renderLog(root, { state }) {
  month ||= today().slice(0, 7);
  const services = state.services.filter((s) => !s.archived);
  // Services billed through invoices are usually logged there; show private ones first.
  const sorted = [...services].sort((a, b) => (a.payerId === '' ? 0 : 1) - (b.payerId === '' ? 0 : 1));
  const list = state.entries.filter((e) => e.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const total = list.reduce((a, e) => a + e.amount, 0);
  const qty = list.reduce((a, e) => a + e.qty, 0);
  const [y, m] = month.split('-').map(Number);
  const last = state.lastEntry || {};
  const defSvc = services.find((s) => s.id === last.serviceId) || sorted[0];

  root.innerHTML = String(html`
    <div class="page-head">
      <div><h1>Evidencija usluga</h1><p class="page-sub">Usluge bez računa tvrtki – npr. 3D ultrazvuk ili pregled plaćen na licu mjesta. Sve se odmah računa u statistiku.</p></div>
      <button class="btn" id="csv">${icon('download')}Izvoz u Excel</button>
    </div>

    ${services.length === 0 ? emptyState('Nema usluga. Dodaj ih u Postavkama.', html`<a class="btn primary" href="#/postavke">Postavke</a>`, 'tag') : html`
    <form class="card quick-add" id="add" onsubmit="return false">
      <div class="quick-add-title">${icon('plus')}Brzi upis</div>
      <div class="field"><label for="q-date">Datum</label><input id="q-date" type="date" value="${today()}" max="${today()}"></div>
      <div class="field grow"><label for="q-svc">Usluga</label>
        <select id="q-svc">${sorted.map((s) => html`<option value="${s.id}" data-price="${s.price}" ${s.id === defSvc?.id ? 'selected' : ''}>${s.name}${s.price ? ` – ${money(s.price)} €` : ''}</option>`)}</select></div>
      <div class="field narrow"><label for="q-qty">Broj</label><input id="q-qty" inputmode="numeric" value="1"></div>
      <div class="field narrow"><label for="q-amount">Iznos (€)</label><input id="q-amount" inputmode="decimal" value="${money(defSvc?.price || 0)}"></div>
      <div class="field grow"><label for="q-note">Bilješka (nije obavezno)</label><input id="q-note" placeholder="npr. ime pacijentice"></div>
      <button class="btn primary" id="q-save">${icon('check')}Upiši</button>
    </form>`}

    <div class="page-head sub">
      <div class="month-nav">
        <button class="icon-btn round" id="prev" aria-label="Prethodni mjesec">${icon('left')}</button>
        <h2>${MONTHS[m - 1]} ${y}.</h2>
        <button class="icon-btn round" id="next" aria-label="Sljedeći mjesec">${icon('right')}</button>
      </div>
      <div class="month-sum"><span>${int(qty)} usluga</span><b>${eur(total)}</b></div>
    </div>
    ${list.length === 0 ? html`<p class="empty slim">Nema upisa za ovaj mjesec.</p>` : html`
    <section class="card flush">
      <table class="tbl">
        <thead><tr><th>Datum</th><th>Usluga</th><th class="num">Broj</th><th class="num">Iznos</th><th>Bilješka</th><th></th></tr></thead>
        <tbody>${list.map((e) => html`
          <tr>
            <td>${fmtDate(e.date)}</td>
            <td><span class="cell-main">${state.services.find((s) => s.id === e.serviceId)?.name || e.name}</span><small class="muted">${payerName(state, state.services.find((s) => s.id === e.serviceId)?.payerId ?? '')}</small></td>
            <td class="num">${e.qty}</td>
            <td class="num strong">${eur(e.amount)}</td>
            <td class="muted">${e.note}</td>
            <td class="num"><button class="icon-btn danger-hover" data-del="${e.id}" title="Obriši" aria-label="Obriši">${icon('trash')}</button></td>
          </tr>`)}</tbody>
      </table>
    </section>`}
  `);

  const svcSel = $('#q-svc', root);
  if (svcSel) {
    const qtyIn = $('#q-qty', root);
    const amtIn = $('#q-amount', root);
    const recalc = () => {
      const price = Number(svcSel.selectedOptions[0].dataset.price) || 0;
      amtIn.value = money(round2(price * (parseNum(qtyIn.value) || 0)));
    };
    svcSel.onchange = recalc;
    qtyIn.oninput = recalc;
    const add = () => {
      const date = $('#q-date', root).value;
      const qty = Math.floor(parseNum(qtyIn.value));
      const amount = parseNum(amtIn.value);
      if (!date) return toast('Upiši datum', 'err');
      if (!(qty > 0)) return toast('Broj mora biti barem 1', 'err');
      if (Number.isNaN(amount)) return toast('Neispravan iznos', 'err');
      const svc = state.services.find((s) => s.id === svcSel.value);
      store.update((s) => {
        s.entries.push({ id: uid(), date, serviceId: svc.id, name: svc.name, qty, amount: round2(amount), note: $('#q-note', root).value.trim(), createdAt: new Date().toISOString() });
        s.lastEntry = { serviceId: svc.id };
      });
      month = date.slice(0, 7);
      toast(`Upisano: ${svc.name}`);
      renderLog(root, { state: store.getState() });
      $('#q-qty', root)?.focus();
    };
    $('#q-save', root).onclick = add;
    $('#add', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  }

  const shift = (d) => {
    const dt = new Date(y, m - 1 + d, 1);
    month = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    renderLog(root, { state: store.getState() });
  };
  $('#prev', root).onclick = () => shift(-1);
  const nextBtn = $('#next', root);
  if (month >= today().slice(0, 7)) nextBtn.disabled = true;
  nextBtn.onclick = () => shift(1);
  root.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      if (!(await confirmDialog('Obrisati ovaj upis?', { ok: 'Obriši', danger: true }))) return;
      store.update((s) => { s.entries = s.entries.filter((e) => e.id !== b.dataset.del); });
      renderLog(root, { state: store.getState() });
    };
  });
  $('#csv', root).onclick = () => {
    const rows = [['Datum', 'Usluga', 'Broj', 'Iznos', 'Bilješka']];
    [...state.entries].sort((a, b) => a.date.localeCompare(b.date)).forEach((e) => rows.push([fmtDate(e.date), state.services.find((s) => s.id === e.serviceId)?.name || e.name, e.qty, e.amount, e.note]));
    download(`evidencija-${today()}.csv`, toCSV(rows), 'text/csv;charset=utf-8');
  };
}
