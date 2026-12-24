// Sistematski nalazi: list, editor, print.
import { html, $, fmtDate, today, uid, money } from '../util.js';
import * as store from '../store.js';
import { reportDoc, printDoc, fitPaper } from '../docs.js';
import { fieldHTML, readForm, toast, confirmDialog, emptyState, icon } from '../ui.js';

let query = '';

export function renderReportList(root, { state }) {
  const q = query.trim().toLowerCase();
  const list = state.reports
    .filter((r) => !q || `${r.name} ${r.dob} ${r.dg}`.toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  root.innerHTML = String(html`
    <div class="page-head">
      <div><h1>Sistematski nalazi</h1><p class="page-sub">Nalazi ginekoloških i sistematskih pregleda</p></div>
      <div class="row">
        <label class="search">${icon('search')}<input id="q" type="search" placeholder="Traži po imenu ili dg.…" value="${query}" aria-label="Traži"></label>
        <a class="btn primary" href="#/nalazi/novi">${icon('plus')}Novi nalaz</a>
      </div>
    </div>
    ${state.reports.length === 0 ? emptyState('Još nema nalaza.', html`<a class="btn primary" href="#/nalazi/novi">${icon('plus')}Napravi prvi nalaz</a>`, 'report') : html`
    <section class="card flush">
      <table class="tbl hover">
        <thead><tr><th>Datum</th><th>Pacijentica</th><th>Datum rođenja</th><th>Dg.</th></tr></thead>
        <tbody>${list.map((r) => html`<tr data-href="#/nalazi/${r.id}"><td>${fmtDate(r.date)}</td><td><b>${r.name}</b></td><td>${r.dob}</td><td class="muted clip">${r.dg}</td></tr>`)}</tbody>
      </table>
      ${list.length === 0 ? html`<p class="muted pad center">Nema rezultata za „${query}“.</p>` : ''}
    </section>`}
  `);
  const qIn = $('#q', root);
  qIn.oninput = () => {
    query = qIn.value;
    const pos = qIn.selectionStart;
    renderReportList(root, { state });
    const n = $('#q', root);
    n.focus();
    n.setSelectionRange(pos, pos);
  };
  root.querySelectorAll('tr[data-href]').forEach((tr) => { tr.onclick = () => { location.hash = tr.dataset.href; }; });
}

const TEXT_FIELDS = [
  ['anamneza', 'Anamneza'],
  ['status', 'Ginekološki status'],
  ['uzv', 'UZV'],
  ['papa', 'PAPA test'],
  ['dg', 'Dg.'],
  ['preporuka', 'Preporuka (nije obavezno)'],
];

export function renderReportEdit(root, { state, params }) {
  const existing = params[0] ? state.reports.find((r) => r.id === params[0]) : null;
  if (params[0] && !existing) { root.innerHTML = String(emptyState('Nalaz nije pronađen.', html`<a class="btn" href="#/nalazi">Natrag</a>`, 'report')); return; }
  const rep = existing ? structuredClone(existing) : { id: null, date: today(), name: '', address: '', phone: '', dob: '', title: 'GINEKOLOŠKI PREGLED, UZV i PAPA test', anamneza: '', status: '', uzv: '', papa: '', dg: '', preporuka: '' };
  const svcOptions = state.services.filter((s) => !s.archived);
  const defaultSvc = svcOptions.find((s) => /sistematski/i.test(s.name)) || svcOptions.find((s) => s.payerId === '');
  const linkedEntry = existing?.entryId ? state.entries.find((e) => e.id === existing.entryId) : null;

  root.innerHTML = String(html`
    <div class="page-head">
      <div><a href="#/nalazi" class="back">${icon('back')}Nalazi</a><h1>${existing ? rep.name : 'Novi sistematski nalaz'}</h1></div>
      <div class="row">
        ${existing ? html`<button class="btn danger ghost" id="del">${icon('trash')}Obriši</button>` : ''}
        <button class="btn" id="save">${icon('check')}Spremi</button>
        <button class="btn primary" id="print">${icon('printer')}Spremi i ispiši / PDF</button>
      </div>
    </div>
    <div class="editor">
      <form class="card editor-form" id="f" onsubmit="return false">
        <div class="form-grid">
          <h3 class="form-section">${icon('users')}Pacijentica</h3>
          ${fieldHTML({ name: 'name', label: 'Ime i prezime pacijentice', value: rep.name, required: true })}
          ${fieldHTML({ name: 'date', label: 'Datum pregleda', type: 'date', value: rep.date, required: true })}
          ${fieldHTML({ name: 'dob', label: 'Datum rođenja', value: rep.dob, placeholder: 'npr. 12.03.1985.' })}
          ${fieldHTML({ name: 'phone', label: 'Telefon', value: rep.phone })}
          ${fieldHTML({ name: 'address', label: 'Adresa', value: rep.address, wide: true })}
          <h3 class="form-section">${icon('report')}Nalaz</h3>
          ${fieldHTML({ name: 'title', label: 'Naslov nalaza', value: rep.title, wide: true })}
          ${TEXT_FIELDS.map(([k, label]) => fieldHTML({ name: k, label, type: 'textarea', value: rep[k], rows: k === 'preporuka' ? 2 : 3, wide: true }))}
        </div>
        ${existing ? (linkedEntry ? html`<p class="note">${icon('check')}<span>Upisano u evidenciju: ${linkedEntry.name}, ${money(linkedEntry.amount)} €.</span></p>` : '') : html`
          <div class="log-link">
            <label class="check"><input type="checkbox" id="log" ${defaultSvc ? 'checked' : ''}> Upiši i u evidenciju (za statistiku) kao</label>
            <select id="log-svc">${svcOptions.map((s) => html`<option value="${s.id}" ${s.id === defaultSvc?.id ? 'selected' : ''}>${s.name}${s.price ? ` – ${money(s.price)} €` : ''}</option>`)}</select>
          </div>`}
        <p class="form-error" hidden></p>
      </form>
      <div class="editor-preview">
        <div class="preview-label">Pregled nalaza</div>
        <div class="paper small" id="preview"></div>
      </div>
    </div>
  `);

  const form = $('#f', root);
  const current = () => ({ ...rep, ...readForm(form) });
  const preview = () => { $('#preview', root).innerHTML = String(reportDoc(current(), store.getState().settings.issuer)); };
  form.addEventListener('input', preview);
  preview();
  fitPaper($('#preview', root));

  const save = () => {
    if (!form.reportValidity()) return null;
    const data = current();
    data.id ||= uid();
    data.updatedAt = new Date().toISOString();
    data.createdAt ||= data.updatedAt;
    const logIt = !existing && $('#log', root)?.checked;
    store.update((s) => {
      if (logIt) {
        const svc = s.services.find((x) => x.id === $('#log-svc', root).value);
        if (svc) {
          const entry = { id: uid(), date: data.date, serviceId: svc.id, name: svc.name, qty: 1, amount: svc.price || 0, note: data.name, createdAt: data.createdAt, reportId: data.id };
          s.entries.push(entry);
          data.entryId = entry.id;
        }
      }
      const i = s.reports.findIndex((r) => r.id === data.id);
      if (i >= 0) s.reports[i] = data; else s.reports.push(data);
    });
    return data;
  };

  $('#save', root).onclick = () => {
    const d = save();
    if (!d) return;
    toast('Nalaz spremljen');
    location.hash = `#/nalazi/${d.id}`;
  };
  $('#print', root).onclick = () => {
    const d = save();
    if (!d) return;
    printDoc(reportDoc(d, store.getState().settings.issuer), `Nalaz ${d.name} ${fmtDate(d.date).slice(0, -1)}`);
    if (!existing) setTimeout(() => { location.hash = `#/nalazi/${d.id}`; }, 300);
  };
  const del = $('#del', root);
  if (del) del.onclick = async () => {
    const hasEntry = !!linkedEntry;
    if (!(await confirmDialog(`Obrisati nalaz za ${rep.name}?${hasEntry ? ' Obrisat će se i pripadni upis u evidenciji.' : ''}`, { ok: 'Obriši', danger: true }))) return;
    store.update((s) => {
      s.reports = s.reports.filter((r) => r.id !== rep.id);
      if (hasEntry) s.entries = s.entries.filter((e) => e.id !== linkedEntry.id);
    });
    toast('Nalaz obrisan');
    location.hash = '#/nalazi';
  };
}
