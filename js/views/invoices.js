// Računi: list, detail, editor with live preview.
import { html, $, eur, money, fmtDate, nowLocal, parseNum, thisYear, download, toCSV, slug } from '../util.js';
import * as store from '../store.js';
import {
  newInvoiceDraft, finalizeInvoice, itemFromService, invoiceTotal, itemQty, itemAmount, patientsText,
  formatInvoiceNumber, nextInvoiceSeq,
} from '../model.js';
import { invoiceDoc, printDoc, fitPaper } from '../docs.js';
import { toast, confirmDialog, emptyState, icon } from '../ui.js';
import { openGeneplanetImport, takePendingDraft } from './gpimport.js';

let listYear = null;

export function renderInvoiceList(root, { state }) {
  const years = [...new Set([thisYear(), ...state.invoices.map((i) => i.year)])].sort((a, b) => b - a);
  if (!years.includes(listYear)) listYear = thisYear();
  const list = state.invoices.filter((i) => i.year === listYear).sort((a, b) => b.seq - a.seq);
  const sum = list.reduce((a, i) => a + i.total, 0);
  const unpaid = list.filter((i) => !i.paidAt).reduce((a, i) => a + i.total, 0);

  root.innerHTML = String(html`
    <div class="page-head">
      <div><h1>Računi</h1><p class="page-sub">Računi tvrtkama za testove i savjetovanja</p></div>
      <div class="row">
        <select id="year" class="select-auto" aria-label="Godina">${years.map((y) => html`<option ${y === listYear ? 'selected' : ''}>${y}</option>`)}</select>
        <button class="btn" id="csv" ${list.length ? '' : 'disabled'}>${icon('download')}Izvoz u Excel</button>
        <button class="btn" id="gp-import">${icon('inbox')}Uvezi iz GenePlaneta</button>
        <a class="btn primary" href="#/racuni/novi">${icon('plus')}Novi račun</a>
      </div>
    </div>
    ${list.length === 0 ? emptyState(`Nema računa za ${listYear}.`, html`<a class="btn primary" href="#/racuni/novi">${icon('plus')}Napravi prvi račun</a>`, 'invoice') : html`
    <section class="card flush">
      <table class="tbl hover inv-list">
        <thead><tr><th>Broj</th><th>Datum</th><th>Naručitelj</th><th>Usluge</th><th class="num">Iznos</th><th>Plaćeno</th></tr></thead>
        <tbody>
          ${list.map((inv) => html`
            <tr data-href="#/racuni/${inv.id}">
              <td><b class="inv-no">${inv.number}</b></td>
              <td>${fmtDate(inv.issuedAt)}</td>
              <td>${inv.company?.name}</td>
              <td class="muted clip">${inv.items.map((it) => `${it.name} ×${itemQty(it)}`).join(', ')}</td>
              <td class="num strong">${eur(inv.total)}</td>
              <td><label class="check inline status ${inv.paidAt ? 'is-paid' : 'is-open'}" data-stop><input type="checkbox" data-paid="${inv.id}" ${inv.paidAt ? 'checked' : ''}> ${inv.paidAt ? fmtDate(inv.paidAt) : 'čeka uplatu'}</label></td>
            </tr>`)}
        </tbody>
        <tfoot><tr><td colspan="4">Ukupno ${list.length} ${list.length === 1 ? 'račun' : 'računa'}${unpaid ? html` · <span class="warn-text">nenaplaćeno ${eur(unpaid)}</span>` : ''}</td><td class="num"><b>${eur(sum)}</b></td><td></td></tr></tfoot>
      </table>
    </section>`}
  `);

  $('#year', root).onchange = (e) => { listYear = Number(e.target.value); renderInvoiceList(root, { state }); };
  root.querySelectorAll('tr[data-href]').forEach((tr) => {
    tr.onclick = (e) => { if (!e.target.closest('[data-stop]')) location.hash = tr.dataset.href; };
  });
  root.querySelectorAll('[data-paid]').forEach((cb) => {
    cb.onchange = () => {
      store.update((s) => { const inv = s.invoices.find((i) => i.id === cb.dataset.paid); inv.paidAt = cb.checked ? new Date().toISOString().slice(0, 10) : null; });
      renderInvoiceList(root, { state: store.getState() });
    };
  });
  $('#gp-import', root).onclick = () => openGeneplanetImport();
  const csv = $('#csv', root);
  if (csv) csv.onclick = () => exportCSV(list, listYear);
}

function exportCSV(list, year) {
  const rows = [['Broj', 'Datum', 'Vrijeme', 'Naručitelj', 'Usluga', 'Količina', 'Cijena', 'Iznos', 'Pacijenti', 'Plaćeno']];
  for (const inv of [...list].sort((a, b) => a.seq - b.seq)) {
    for (const it of inv.items) {
      rows.push([inv.number, fmtDate(inv.issuedAt), inv.issuedAt.slice(11, 16), inv.company?.name, it.name, itemQty(it), it.price, itemAmount(it), patientsText(it.patients || []), inv.paidAt ? fmtDate(inv.paidAt) : '']);
    }
  }
  download(`racuni-${year}.csv`, toCSV(rows), 'text/csv;charset=utf-8');
}

export function renderInvoiceView(root, { state, params }) {
  const inv = state.invoices.find((i) => i.id === params[0]);
  if (!inv) { root.innerHTML = String(emptyState('Račun nije pronađen.', html`<a class="btn" href="#/racuni">Natrag na račune</a>`, 'invoice')); return; }
  const fileName = `Racun ${inv.number.replace(/\//g, '-')} ${inv.company?.name || ''} ${fmtDate(inv.issuedAt).slice(0, -1)}`;
  root.innerHTML = String(html`
    <div class="page-head">
      <div><a href="#/racuni" class="back">${icon('back')}Računi</a><h1>Račun ${inv.number}</h1>
        <p class="page-sub">${inv.company?.name} · ${fmtDate(inv.issuedAt)} · <span class="badge ${inv.paidAt ? 'ok' : 'warn'}">${inv.paidAt ? `plaćeno ${fmtDate(inv.paidAt)}` : 'čeka uplatu'}</span></p></div>
      <div class="row">
        <button class="btn" id="dup">${icon('copy')}Kopiraj u novi</button>
        <a class="btn" href="#/racuni/${inv.id}/uredi">${icon('edit')}Uredi</a>
        <button class="btn ${inv.paidAt ? 'is-on' : ''}" id="paid" title="${inv.paidAt ? 'Klikni ako račun ipak nije plaćen' : 'Označi da je uplata stigla'}">${inv.paidAt ? 'Plaćeno ✓' : 'Označi kao plaćeno'}</button>
        <button class="btn primary" id="print">${icon('printer')}Ispiši / spremi PDF</button>
      </div>
    </div>
    <p class="note">${icon('info')}<span>Za PDF klikni „Ispiši / spremi PDF“ i u prozoru za ispis odaberi <b>Spremi kao PDF</b> (Mac: dolje lijevo „PDF“ → „Spremi kao PDF“).</span></p>
    <div class="paper-wrap"><div class="paper">${invoiceDoc(inv)}</div></div>
    <div class="row-end"><button class="btn danger ghost" id="del">${icon('trash')}Obriši račun</button></div>
  `);
  $('#print', root).onclick = () => printDoc(invoiceDoc(inv), fileName);
  $('#paid', root).onclick = async () => {
    if (inv.paidAt && !(await confirmDialog(`Račun ${inv.number} je označen kao plaćen ${fmtDate(inv.paidAt)}. Vratiti ga na „nije plaćeno“?`, { ok: 'Da, nije plaćeno' }))) return;
    store.update((s) => { const i = s.invoices.find((x) => x.id === inv.id); i.paidAt = i.paidAt ? null : new Date().toISOString().slice(0, 10); });
    renderInvoiceView(root, { state: store.getState(), params });
  };
  $('#dup', root).onclick = () => { sessionStorage.setItem('dupInvoice', inv.id); location.hash = '#/racuni/novi'; };
  $('#del', root).onclick = async () => {
    const s = store.getState();
    const isLast = nextInvoiceSeq(s, inv.year) === inv.seq + 1;
    const msg = isLast
      ? `Obrisati račun ${inv.number}? Sljedeći račun ponovno će dobiti broj ${inv.number}.`
      : `Obrisati račun ${inv.number}? To nije zadnji račun, pa će u brojevima ostati rupa. Ako je račun već poslan, bolje ga je ostaviti.`;
    if (!(await confirmDialog(msg, { ok: 'Obriši', danger: true }))) return;
    store.update((st) => {
      st.invoices = st.invoices.filter((x) => x.id !== inv.id);
      // If the deleted invoice was the counter's own number, step the counter back too.
      if (isLast && Number(st.counters[inv.year]) === inv.seq) st.counters[inv.year] = inv.seq - 1;
    });
    toast('Račun obrisan');
    location.hash = '#/racuni';
  };
}

export function renderInvoiceEdit(root, { state, params }) {
  const editing = params[0] ? state.invoices.find((i) => i.id === params[0]) : null;
  let draft;
  if (editing) {
    draft = structuredClone(editing);
  } else {
    const dupId = sessionStorage.getItem('dupInvoice');
    sessionStorage.removeItem('dupInvoice');
    const src = dupId && state.invoices.find((i) => i.id === dupId);
    draft = newInvoiceDraft(state, src?.companyId || state.companies[0]?.id, nowLocal());
    if (src) draft.items = structuredClone(src.items).map((it) => ({ ...it, patients: it.needsPatients ? [{ name: '', barcode: '' }] : [] }));
    const fromGp = takePendingDraft();
    if (fromGp) draft = fromGp;
  }

  if (!state.companies.length) {
    root.innerHTML = String(emptyState('Prvo dodaj tvrtku (naručitelja) kojoj se izdaju računi.', html`<a class="btn primary" href="#/postavke">Postavke → Tvrtke</a>`, 'building'));
    return;
  }

  const servicesFor = (companyId) => state.services.filter((s) => !s.archived && s.payerId === companyId);
  const otherServices = (companyId) => state.services.filter((s) => !s.archived && s.payerId !== companyId);

  function render() {
    const company = state.companies.find((c) => c.id === draft.companyId);
    const own = servicesFor(draft.companyId);
    const other = otherServices(draft.companyId);
    const numberTaken = state.invoices.some((i) => i.year === draft.year && i.seq === Number(draft.seq) && i.id !== draft.id);
    root.innerHTML = String(html`
      <div class="page-head">
        <div><a href="${editing ? `#/racuni/${editing.id}` : '#/racuni'}" class="back">${icon('back')}${editing ? 'Natrag' : 'Računi'}</a><h1>${editing ? `Uredi račun ${editing.number}` : 'Novi račun'}</h1></div>
      </div>
      <div class="editor">
        <form class="card editor-form" id="f" onsubmit="return false">
          <div class="form-grid">
            <div class="field wide"><label for="company">Naručitelj (kome ide račun)</label>
              <select id="company">${state.companies.map((c) => html`<option value="${c.id}" ${c.id === draft.companyId ? 'selected' : ''}>${c.name}</option>`)}</select>
            </div>
            <div class="field"><label for="seq">Broj računa</label>
              <div class="input-suffix"><input id="seq" inputmode="numeric" value="${draft.seq}"><span>${formatInvoiceNumber(state.settings.invoiceNumberFormat, '', draft.year).replace(/^\//, '/')}</span></div>
              ${numberTaken ? html`<small class="hint warn-text">Taj broj već postoji u ${draft.year}.!</small>` : ''}
            </div>
            <div class="field"><label for="issuedAt">Datum i vrijeme</label><input id="issuedAt" type="datetime-local" value="${draft.issuedAt}"></div>
            <div class="field"><label for="place">Mjesto izdavanja</label><input id="place" value="${draft.place}"></div>
          </div>

          <h2 class="mt section-title">Stavke</h2>
          ${draft.items.length === 0 ? html`<p class="muted">Dodaj barem jednu uslugu.</p>` : ''}
          ${draft.items.map((it, i) => html`
            <div class="item-card" data-i="${i}">
              <div class="item-head">
                <select data-f="service">
                  <optgroup label="${company?.name || ''}">${own.map((s) => html`<option value="${s.id}" ${s.id === it.serviceId ? 'selected' : ''}>${s.name}</option>`)}</optgroup>
                  ${other.length ? html`<optgroup label="Ostale usluge">${other.map((s) => html`<option value="${s.id}" ${s.id === it.serviceId ? 'selected' : ''}>${s.name}</option>`)}</optgroup>` : ''}
                  ${!state.services.some((s) => s.id === it.serviceId) ? html`<option value="${it.serviceId}" selected>${it.name}</option>` : ''}
                </select>
                <label class="price">Cijena (€) <input data-f="price" inputmode="decimal" value="${money(it.price)}"></label>
                ${it.needsPatients ? '' : html`<label class="price">Količina <input data-f="qty" inputmode="numeric" value="${it.qty}"></label>`}
                <button class="icon-btn" data-remove title="Ukloni stavku" aria-label="Ukloni stavku">${icon('trash')}</button>
              </div>
              ${it.needsPatients ? html`
                <div class="patients">
                  ${it.patients.map((p, j) => html`
                    <div class="patient-row" data-j="${j}">
                      <span class="n">${j + 1}.</span>
                      <input data-f="pname" placeholder="Ime i prezime pacijentice" value="${p.name}">
                      <input data-f="barcode" placeholder="Barkod" value="${p.barcode}">
                      <button class="icon-btn" data-premove title="Ukloni" aria-label="Ukloni pacijenticu" ${it.patients.length === 1 ? 'disabled' : ''}>${icon('x')}</button>
                    </div>`)}
                  <button class="btn small soft" data-padd>${icon('plus')}Dodaj pacijenticu</button>
                </div>` : ''}
              <div class="item-total">${itemQty(it)} × ${money(it.price)} € = <b>${eur(itemAmount(it))}</b></div>
            </div>`)}
          <button class="btn dashed" id="add-item" ${state.services.some((s) => !s.archived) ? '' : 'disabled'}>${icon('plus')}Dodaj uslugu</button>

          <div class="field wide mt"><label for="note">Dodatna napomena na računu (nije obavezno)</label><textarea id="note" rows="2">${draft.note}</textarea></div>

          <div class="editor-total">Ukupno: <b>${eur(invoiceTotal(draft))}</b></div>
          <p class="form-error" hidden></p>
          <div class="row-end">
            <a class="btn" href="${editing ? `#/racuni/${editing.id}` : '#/racuni'}">Odustani</a>
            <button class="btn primary" id="save">${editing ? 'Spremi promjene' : 'Spremi račun'}</button>
          </div>
        </form>
        <div class="editor-preview">
          <div class="preview-label">Pregled računa</div>
          <div class="paper small" id="preview"></div>
        </div>
      </div>
    `);
    bind();
    preview();
    fitPaper($('#preview', root));
  }

  function preview() {
    const p = $('#preview', root);
    if (!p) return;
    const inv = finalizeInvoice(store.getState(), { ...draft, seq: Number(draft.seq) || 0 });
    p.innerHTML = String(invoiceDoc(inv));
    const tot = $('.editor-total b', root);
    if (tot) tot.textContent = eur(invoiceTotal(draft));
    root.querySelectorAll('.item-card').forEach((card) => {
      const it = draft.items[Number(card.dataset.i)];
      card.querySelector('.item-total').innerHTML = String(html`${itemQty(it)} × ${money(it.price)} € = <b>${eur(itemAmount(it))}</b>`);
    });
  }

  function bind() {
    $('#company', root).onchange = (e) => {
      draft.companyId = e.target.value;
      // Swap items to this company's services when the current ones belong to someone else.
      const own = servicesFor(draft.companyId);
      if (own.length && draft.items.every((it) => !own.some((s) => s.id === it.serviceId))) {
        draft.items = [itemFromService(own[0])];
      }
      render();
    };
    $('#seq', root).oninput = (e) => { draft.seq = e.target.value.replace(/\D/g, ''); preview(); };
    $('#seq', root).onchange = () => render();
    $('#issuedAt', root).onchange = (e) => {
      const v = e.target.value;
      if (!v) return;
      const y = Number(v.slice(0, 4));
      draft.issuedAt = v;
      if (y !== draft.year && !editing) { draft.year = y; draft.seq = nextInvoiceSeq(store.getState(), y); render(); return; }
      draft.year = y;
      preview();
    };
    $('#place', root).oninput = (e) => { draft.place = e.target.value; preview(); };
    $('#note', root).oninput = (e) => { draft.note = e.target.value; preview(); };
    $('#add-item', root).onclick = () => {
      const own = servicesFor(draft.companyId);
      const svc = own[0] || state.services.find((s) => !s.archived);
      draft.items.push(itemFromService(svc));
      render();
    };
    root.querySelectorAll('.item-card').forEach((card) => {
      const i = Number(card.dataset.i);
      const it = draft.items[i];
      card.querySelector('[data-f=service]').onchange = (e) => {
        const svc = state.services.find((s) => s.id === e.target.value);
        const fresh = itemFromService(svc);
        if (fresh.needsPatients && it.needsPatients) fresh.patients = it.patients;
        draft.items[i] = fresh;
        render();
      };
      card.querySelector('[data-f=price]').oninput = (e) => { it.price = parseNum(e.target.value) || 0; preview(); };
      const qty = card.querySelector('[data-f=qty]');
      if (qty) qty.oninput = (e) => { it.qty = Math.max(0, Math.floor(parseNum(e.target.value) || 0)); preview(); };
      card.querySelector('[data-remove]').onclick = () => { draft.items.splice(i, 1); render(); };
      card.querySelectorAll('.patient-row').forEach((row) => {
        const j = Number(row.dataset.j);
        row.querySelector('[data-f=pname]').oninput = (e) => { it.patients[j].name = e.target.value; preview(); };
        row.querySelector('[data-f=barcode]').oninput = (e) => { it.patients[j].barcode = e.target.value; preview(); };
        row.querySelector('[data-premove]').onclick = () => { it.patients.splice(j, 1); render(); };
      });
      const padd = card.querySelector('[data-padd]');
      if (padd) padd.onclick = () => {
        it.patients.push({ name: '', barcode: '' });
        render();
        root.querySelector(`.item-card[data-i="${i}"] .patient-row:last-of-type [data-f=pname]`)?.focus();
      };
    });
    $('#save', root).onclick = save;
  }

  function save() {
    const err = $('.form-error', root);
    const fail = (m) => { err.hidden = false; err.textContent = m; };
    const s = store.getState();
    draft.seq = Number(draft.seq);
    if (!draft.seq || draft.seq < 1) return fail('Upiši broj računa.');
    if (s.invoices.some((i) => i.year === draft.year && i.seq === draft.seq && i.id !== draft.id)) return fail(`Račun broj ${draft.seq} u ${draft.year}. već postoji.`);
    if (!draft.items.length) return fail('Dodaj barem jednu uslugu.');
    for (const it of draft.items) {
      if (it.needsPatients) {
        it.patients = it.patients.filter((p) => p.name.trim() || p.barcode.trim());
        if (!it.patients.length) { it.patients = [{ name: '', barcode: '' }]; render(); return fail(`Upiši barem jednu pacijenticu za „${it.name}“.`); }
        const bad = it.patients.find((p) => !p.name.trim() || !p.barcode.trim());
        if (bad) { render(); return fail('Svaka pacijentica treba imati ime i barkod.'); }
      } else if (!(it.qty > 0)) {
        return fail(`Količina za „${it.name}“ mora biti barem 1.`);
      }
    }
    const inv = finalizeInvoice(s, draft);
    store.update((st) => {
      const idx = st.invoices.findIndex((x) => x.id === inv.id);
      if (idx >= 0) st.invoices[idx] = inv; else st.invoices.push(inv);
    });
    toast(editing ? 'Promjene spremljene' : `Račun ${inv.number} spremljen`);
    location.hash = `#/racuni/${inv.id}`;
  }

  render();
}

export const invoiceFileSlug = (inv) => slug(`racun-${inv.number}`);
