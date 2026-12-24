// "Uvezi iz GenePlaneta": pick patients copied by the bookmarklet and turn them into invoice(s).
import { html, $, fmtDate, nowLocal, today, money } from '../util.js';
import * as store from '../store.js';
import { modal, toast, icon } from '../ui.js';
import { parsePayload, niceName, billedBarcodes, guessServices, SKIP, BOOKMARKLET_HREF, BILLED_OUTSIDE } from '../geneplanet.js';
import { itemFromService, newInvoiceDraft, finalizeInvoice, nextInvoiceSeq } from '../model.js';

let pending = null; // draft handed to the invoice editor
export const takePendingDraft = () => { const d = pending; pending = null; return d; };

// Shows the paste box straight away and, in parallel, tries to read the clipboard
// (Chrome may ask once for permission). Whichever delivers the data first wins.
export function openGeneplanetImport() {
  const dlg = pasteDialog();
  navigator.clipboard?.readText?.().then((text) => {
    const payload = parsePayload(text);
    if (payload && dlg.isOpen()) { dlg.close(); choose(payload); }
  }).catch(() => { /* no permission: the paste box is already there */ });
}

function pasteDialog() {
  let open = true;
  const m = modal({
    onClose: () => { open = false; },
    title: 'Uvoz iz GenePlaneta',
    wide: true,
    body: html`
      <ol class="gp-steps">
        <li>Otvori <b>doctors.geneplanet.com → Patients</b>.</li>
        <li>Klikni oznaku <b>„➜ Račun“</b> u traci s oznakama (postavlja se jednom, u <a href="#/postavke" data-close>Postavkama</a>).</li>
        <li>Vrati se ovdje i klikni <b>„Uvezi iz GenePlaneta“</b>, ili zalijepi (⌘V) u polje ispod.</li>
      </ol>
      <textarea id="gp-paste" rows="4" placeholder="Zalijepi ovdje (⌘V)…" aria-label="Zalijepi podatke iz GenePlaneta"></textarea>
      <p class="form-error" hidden>To nisu podaci iz GenePlaneta. Klikni „➜ Račun“ na stranici Patients pa pokušaj ponovo.</p>`,
    actions: [{ label: 'Zatvori' }],
  });
  m.el.querySelector('[data-close]')?.addEventListener('click', () => m.close());
  const ta = $('#gp-paste', m.el);
  ta.addEventListener('input', () => {
    const p = parsePayload(ta.value);
    if (p) { m.close(); choose(p); } else if (ta.value.trim()) $('.form-error', m.el).hidden = false;
  });
  return { close: m.close, isOpen: () => open };
}

function choose(payload) {
  const state = store.getState();
  const billed = billedBarcodes(state);
  // First time nothing is known about the old Word invoices, so nothing is pre-selected.
  const firstTime = billed.size === 0;
  const services = state.services.filter((s) => !s.archived);
  // Start the list at the newest patient that is already on an invoice (everything after it is new).
  // First time (nothing billed through the app yet): from the start of this month.
  const billedDates = payload.rows.filter((r) => r.date && billed.has(String(r.barcode).toUpperCase())).map((r) => r.date).sort();
  let from = billedDates.length ? billedDates[billedDates.length - 1] : `${today().slice(0, 8)}01`;

  // Unique by barcode; keep portal order (newest first).
  const seen = new Set();
  const rows = payload.rows.filter((r) => r.barcode && !seen.has(r.barcode) && seen.add(r.barcode)).map((r) => {
    const onInvoice = billed.get(r.barcode.toUpperCase()) || '';
    const ids = guessServices(state, r.service); // array of service ids, or SKIP
    return {
      ...r,
      name: niceName(r.name),
      onInvoice,
      ids,
      auto: guessServices({ ...state, gpMap: {} }, r.service),
      checked: !firstTime && !onInvoice && !/cancel/i.test(r.status) && Array.isArray(ids) && ids.length > 0,
    };
  });

  const m = modal({
    title: 'Uvoz iz GenePlaneta',
    wide: true,
    body: html`<div id="gp-body"></div>`,
    actions: [
      { label: 'Označi odabrane kao već naplaćene', kind: 'ghost', onClick: () => { markBilled(); return false; } },
      { label: 'Odustani' },
      { label: 'Napravi račun od odabranih', kind: 'primary', onClick: () => create(m) },
    ],
  });
  m.el.querySelector('.modal').classList.add('modal-xl');

  const visible = () => rows.filter((r) => !r.date || r.date >= from);
  const ok = (r) => Array.isArray(r.ids) && r.ids.length > 0;
  const svcOf = (id) => services.find((s) => s.id === id);
  const comboLabel = (ids) => `${ids.map((id) => svcOf(id)?.name).join(' + ')} (${money(ids.reduce((a, id) => a + (svcOf(id)?.price || 0), 0))} €)`;
  const selValue = (r) => (r.ids === SKIP ? SKIP : !ok(r) ? '' : r.ids.length > 1 ? 'combo' : r.ids[0]);

  function render() {
    const vis = visible();
    const chosen = vis.filter((r) => r.checked);
    const hidden = rows.length - vis.length;
    $('#gp-body', m.el).innerHTML = String(html`
      ${firstTime && !rows.some((r) => r.onInvoice) ? html`<div class="gp-note">
        <b>Prvi uvoz.</b> Aplikacija još ne zna koje su pacijentice već naplaćene starim Word računima.
        Kvačicom odaberi te stare pacijentice i klikni <b>„Označi odabrane kao već naplaćene“</b>. One više neće biti ponuđene.
        Zatim odaberi one koje idu na novi račun i klikni <b>„Napravi račun od odabranih“</b>.
      </div>` : html`<p class="gp-lead">Kvačicom su označene pacijentice koje još nisu naplaćene, i one idu na novi račun. Sive su već na nekom računu.</p>`}
      <div class="gp-toolbar">
        <label>Vađenje krvi od <input type="date" id="gp-from" value="${from}"></label>
        <span class="muted small">${vis.length} prikazano${hidden ? `, ${hidden} starijih skriveno` : ''} · odabrano <b>${chosen.length}</b></span>
      </div>
      <div class="gp-table-wrap">
        <table class="tbl compact gp-table">
          <thead><tr><th><input type="checkbox" id="gp-all" aria-label="Odaberi sve" ${chosen.length && chosen.length === vis.filter((r) => !r.onInvoice).length ? 'checked' : ''}></th><th>Pacijentica</th><th>Barkod</th><th>Vađenje</th><th>Na GenePlanetu</th><th>Naplati kao</th></tr></thead>
          <tbody>${vis.map((r) => html`
            <tr class="${r.onInvoice ? 'is-billed' : ''} ${r.checked ? 'is-on' : ''}" data-bc="${r.barcode}">
              <td><input type="checkbox" data-pick ${r.checked ? 'checked' : ''} aria-label="Odaberi ${r.name}"></td>
              <td><b>${r.name}</b>${r.onInvoice ? html`<div class="small warn-text">${r.onInvoice === BILLED_OUTSIDE ? 'već naplaćeno ranije' : `već na računu ${r.onInvoice}`}</div>` : ''}${/cancel/i.test(r.status) ? html`<div class="small warn-text">otkazano</div>` : ''}</td>
              <td class="mono">${r.barcode}</td>
              <td class="nowrap">${r.date ? fmtDate(r.date) : '–'}</td>
              <td class="small">${r.service}</td>
              <td><select data-svc aria-label="Usluga za ${r.name}">
                <option value="" ${selValue(r) === '' ? 'selected' : ''}>— odaberi —</option>
                ${ok(r) && r.ids.length > 1 ? html`<option value="combo" selected>${comboLabel(r.ids)}</option>` : ''}
                ${!(ok(r) && r.ids.length > 1) && Array.isArray(r.auto) && r.auto.length > 1 ? html`<option value="combo">${comboLabel(r.auto)}</option>` : ''}
                ${services.map((s) => html`<option value="${s.id}" ${selValue(r) === s.id ? 'selected' : ''}>${s.name}${s.price ? ` (${money(s.price)} €)` : ''}</option>`)}
                <option value="${SKIP}" ${r.ids === SKIP ? 'selected' : ''}>ne naplaćuje se</option>
              </select></td>
            </tr>`)}</tbody>
        </table>
      </div>
      ${vis.length === 0 ? html`<p class="muted">Nema pacijentica od tog datuma. Pomakni datum unatrag.</p>` : ''}
      <div class="gp-split">
        <label class="check"><input type="radio" name="gp-split" value="one" checked> Jedan račun sa svim testovima</label>
        <label class="check"><input type="radio" name="gp-split" value="per"> Poseban račun za svaku vrstu testa</label>
      </div>
      <p class="muted small">Paketi se naplaćuju po dijelovima (npr. NIFTY Pro + CF & SMA). Ako nešto promijeniš u „Naplati kao“, odabir se pamti za idući put. Cijene se mijenjaju u Postavke → Usluge.</p>
      <p class="form-error" hidden></p>`);

    $('#gp-from', m.el).onchange = (e) => { from = e.target.value || '0000-00-00'; render(); };
    $('#gp-all', m.el).onchange = (e) => { vis.forEach((r) => { if (!r.onInvoice) r.checked = e.target.checked && ok(r); }); render(); };
    m.el.querySelectorAll('tr[data-bc]').forEach((tr) => {
      const r = rows.find((x) => x.barcode === tr.dataset.bc);
      tr.querySelector('[data-pick]').onchange = (e) => { r.checked = e.target.checked; render(); };
      tr.querySelector('[data-svc]').onchange = (e) => {
        const v = e.target.value;
        const ids = v === SKIP ? SKIP : v === 'combo' ? (r.ids.length > 1 ? r.ids : r.auto) : v ? [v] : [];
        // Same GenePlanet package -> same choice for the other rows too.
        rows.forEach((o) => { if (o.service === r.service) { o.ids = ids; if (!ok(o)) o.checked = false; } });
        if (ok(r) && !r.onInvoice) r.checked = true;
        render();
      };
    });
  }

  function markBilled() {
    const picked = visible().filter((r) => r.checked);
    if (!picked.length) { toast('Prvo kvačicom odaberi pacijentice koje su već naplaćene.', 'err'); return; }
    store.update((st) => {
      st.gpBilled ||= {};
      picked.forEach((r) => { st.gpBilled[r.barcode.toUpperCase()] = r.date || true; });
    });
    picked.forEach((r) => { r.onInvoice = BILLED_OUTSIDE; r.checked = false; });
    toast(`${picked.length} označeno kao već naplaćeno`);
    render();
  }

  function create(mm) {
    const err = $('.form-error', mm.el);
    const fail = (t) => { err.hidden = false; err.textContent = t; return false; };
    const picked = visible().filter((r) => r.checked);
    if (!picked.length) return fail('Odaberi barem jednu pacijenticu.');
    const missing = picked.find((r) => !ok(r));
    if (missing) return fail(`Za „${missing.name}“ odaberi uslugu (stupac „Naplati kao“).`);
    const split = mm.el.querySelector('input[name=gp-split]:checked').value === 'per';

    // Remember package -> service choices.
    store.update((s) => {
      s.gpMap ||= {};
      rows.forEach((r) => { if (r.ids === SKIP || ok(r)) s.gpMap[r.service] = r.ids; });
    });

    const st = store.getState();
    // Group: payer -> service -> patients (portal order is newest first; invoices list oldest first).
    const groups = new Map();
    for (const r of [...picked].reverse()) {
      // With "per test" the main test decides the invoice; add-ons (Rh, CF & SMA…) go with it.
      const main = st.services.find((s) => s.id === r.ids[0]);
      const key = split ? `${main.payerId}|${main.id}` : main.payerId;
      if (!groups.has(key)) groups.set(key, { payerId: main.payerId, items: new Map() });
      const g = groups.get(key);
      for (const id of r.ids) {
        const svc = st.services.find((s) => s.id === id);
        if (!g.items.has(id)) g.items.set(id, { ...itemFromService(svc), patients: [] });
        g.items.get(id).patients.push({ name: r.name, barcode: r.barcode });
      }
    }

    const drafts = [...groups.values()].map((g) => {
      const d = newInvoiceDraft(st, g.payerId || st.companies[0]?.id, nowLocal());
      d.companyId = g.payerId || d.companyId;
      const order = (it) => st.services.findIndex((x) => x.id === it.serviceId);
      d.items = [...g.items.values()].sort((x, y) => order(x) - order(y));
      return d;
    });

    if (drafts.length === 1) {
      pending = drafts[0];
      mm.close();
      go('#/racuni/novi');
      return true;
    }
    // Several invoices: number them in sequence and save directly.
    const made = [];
    store.update((s) => {
      for (const d of drafts) {
        d.seq = nextInvoiceSeq(s, d.year);
        const inv = finalizeInvoice(s, d);
        s.invoices.push(inv);
        made.push(inv.number);
      }
    });
    toast(`Napravljeni računi: ${made.join(', ')}`);
    mm.close();
    go('#/racuni');
    return true;
  }

  render();
}

// Navigate, re-rendering even when we are already on that route.
function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export function bookmarkletLink() {
  return html`<a class="bookmarklet" href="${BOOKMARKLET_HREF}" title="Povuci me u traku s oznakama" onclick="return false">${icon('copy')}➜ Račun</a>`;
}
