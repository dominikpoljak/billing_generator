// Postavke: backup, companies, services, opening balances, practice data, security.
import { html, $, eur, money, fmtDate, parseNum, round2, uid, thisYear, MONTHS, download, pickFile, readFileText, today } from '../util.js';
import * as store from '../store.js';
import { PRIVATE, payerName, formatInvoiceNumber, nextInvoiceSeq } from '../model.js';
import { WrongPassword } from '../crypto.js';
import { bookmarkletLink } from './gpimport.js';
import { SERIES_COLORS } from '../chart.js';
import { formDialog, fieldHTML, readForm, toast, confirmDialog, icon } from '../ui.js';

// Group headings inside the practice form, keyed by field index.
const PRACTICE_SECTIONS = { 0: ['Ordinacija i kontakt', 'building'], 7: ['Plaćanje', 'euro'], 12: ['Potpis i nalaz', 'pen'] };

export function renderSettings(root, ctx) {
  const state = store.getState();
  const rerender = () => renderSettings(root, ctx);
  const s = state.settings;
  const year = thisYear();
  const payerOptions = [{ value: PRIVATE, label: 'Pacijenti (plaćaju sami, bez računa tvrtki)' }, ...state.companies.map((c) => ({ value: c.id, label: c.name }))];
  const svcOptions = state.services.map((x) => ({ value: x.id, label: x.name + (x.archived ? ' (arhivirano)' : '') }));
  const opening = [...state.opening].sort((a, b) => b.year - a.year || (a.month ?? -1) - (b.month ?? -1));

  root.innerHTML = String(html`
    <div class="page-head"><div><h1>Postavke</h1><p class="page-sub">Usluge, cijene, tvrtke, podaci ordinacije i sigurnosna kopija</p></div></div>
    <nav class="toc">
      <a href="#s-backup" data-scroll>${icon('shield')}Sigurnosna kopija</a><a href="#s-services" data-scroll>${icon('tag')}Usluge i cijene</a><a href="#s-companies" data-scroll>${icon('building')}Tvrtke</a><a href="#s-geneplanet" data-scroll>${icon('inbox')}GenePlanet uvoz</a>
      <a href="#s-opening" data-scroll>${icon('history')}Početno stanje</a><a href="#s-practice" data-scroll>${icon('report')}Podaci ordinacije</a><a href="#s-numbers" data-scroll>${icon('hash')}Brojevi računa</a><a href="#s-security" data-scroll>${icon('lock')}Odjava i brisanje</a>
    </nav>

    <section class="card highlight" id="s-backup">
      <h2 class="h-ico">${icon('shield')}Sigurnosna kopija</h2>
      <p>Podaci su spremljeni samo u ovom pregledniku na ovom računalu. <b>Redovito spremi kopiju</b> (npr. na USB, Google Drive ili iCloud). Kopija je zaključana istom lozinkom, pa je sigurno čuvati je bilo gdje. Istu kopiju možeš otvoriti i na drugom računalu.</p>
      <p class="muted">Zadnja kopija: <span class="badge ${s.lastBackupAt ? 'ok' : 'warn'}">${s.lastBackupAt ? fmtDate(s.lastBackupAt.slice(0, 10)) : 'još nikad'}</span></p>
      <div class="row">
        <button class="btn primary" id="backup">${icon('download')}Spremi kopiju</button>
        <button class="btn" id="restore">${icon('upload')}Vrati podatke iz kopije…</button>
      </div>
    </section>

    <section class="card" id="s-services">
      <div class="card-head"><h2 class="h-ico">${icon('tag')}Usluge i cijene</h2><button class="btn" id="svc-add">${icon('plus')}Nova usluga</button></div>
      <p class="muted small">Redoslijed određuje boje u statistici. Usluga koja se više ne radi može se arhivirati – ostaje u statistici, ali je nema u izborniku.</p>
      <table class="tbl">
        <thead><tr><th></th><th>Usluga</th><th class="num">Cijena</th><th>Tko plaća</th><th>Pacijentice + barkod</th><th></th></tr></thead>
        <tbody>${state.services.map((x, i) => html`
          <tr class="${x.archived ? 'archived' : ''}">
            <td class="nowrap order"><button class="icon-btn" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Gore">${icon('up')}</button><button class="icon-btn" data-down="${i}" ${i === state.services.length - 1 ? 'disabled' : ''} aria-label="Dolje">${icon('down')}</button></td>
            <td><span class="dot" style="background:${i < 7 ? SERIES_COLORS[i] : SERIES_COLORS[7]}"></span><b>${x.name}</b>${x.archived ? html` <span class="pill">arhivirano</span>` : ''}</td>
            <td class="num">${x.price ? eur(x.price) : html`<span class="warn-text">nema cijene</span>`}</td>
            <td>${payerName(state, x.payerId)}</td>
            <td>${x.needsPatients ? html`<span class="badge">da</span>` : html`<span class="muted">ne</span>`}</td>
            <td class="num"><button class="btn small" data-svc="${x.id}">${icon('edit')}Uredi</button></td>
          </tr>`)}</tbody>
      </table>
    </section>

    <section class="card" id="s-geneplanet">
      <div class="card-head"><h2 class="h-ico">${icon('inbox')}GenePlanet uvoz</h2></div>
      <p>Gumb koji s GenePlaneta jednim klikom prenosi pacijentice (ime, barkod, vrstu testa) u novi račun. Podaci ne idu nikamo, samo se kopiraju s te stranice u ovu aplikaciju.</p>
      <ol class="gp-steps">
        <li>Ako ne vidiš traku s oznakama u Chromeu, pritisni <kbd>⌘</kbd> <kbd>Shift</kbd> <kbd>B</kbd>.</li>
        <li>Mišem <b>povuci</b> ovaj gumb u traku s oznakama: ${bookmarkletLink()}</li>
        <li>Na <b>doctors.geneplanet.com → Patients</b> klikni oznaku „➜ Račun“, pa ovdje u <a href="#/racuni">Računima</a> klikni „Uvezi iz GenePlaneta“.</li>
      </ol>
      ${Object.keys(state.gpMap || {}).length ? html`<p class="muted small">Zapamćeno ${Object.keys(state.gpMap).length} GenePlanet usluga. <button class="link-btn inline" id="gp-forget">Zaboravi odabire</button></p>` : ''}
      ${Object.keys(state.gpBilled || {}).length ? html`<p class="muted small">${Object.keys(state.gpBilled).length} pacijentica označeno kao „već naplaćeno ranije“. <button class="link-btn inline" id="gp-unbill">Poništi te oznake</button></p>` : ''}
    </section>

    <section class="card" id="s-companies">
      <div class="card-head"><h2 class="h-ico">${icon('building')}Tvrtke (naručitelji)</h2><button class="btn" id="co-add">${icon('plus')}Nova tvrtka</button></div>
      ${state.companies.length === 0 ? html`<p class="muted">Nema tvrtki.</p>` : html`
      <table class="tbl">
        <thead><tr><th>Naziv</th><th>Adresa</th><th>PDV / VAT</th><th></th></tr></thead>
        <tbody>${state.companies.map((c) => html`<tr><td><b>${c.name}</b></td><td class="muted">${c.address.replace(/\n/g, ', ')}</td><td class="muted">${c.vatId}</td><td class="num"><button class="btn small" data-co="${c.id}">${icon('edit')}Uredi</button></td></tr>`)}</tbody>
      </table>`}
    </section>

    <section class="card" id="s-opening">
      <div class="card-head"><h2 class="h-ico">${icon('history')}Početno stanje</h2><button class="btn" id="op-add">${icon('plus')}Dodaj</button></div>
      <p class="muted small">Ono što je napravljeno prije aplikacije. Može se upisati za cijelu godinu odjednom ili po mjesecima (onda je statistika po mjesecima točnija).</p>
      ${opening.length === 0 ? html`<p class="muted">Još ništa nije upisano.</p>` : html`
      <table class="tbl">
        <thead><tr><th>Razdoblje</th><th>Usluga</th><th class="num">Broj</th><th class="num">Iznos</th><th>Bilješka</th><th></th></tr></thead>
        <tbody>${opening.map((o) => html`<tr><td>${o.month === null || o.month === undefined ? `cijela ${o.year}.` : `${MONTHS[o.month]} ${o.year}.`}</td><td>${state.services.find((x) => x.id === o.serviceId)?.name || o.name}</td><td class="num">${o.qty}</td><td class="num">${eur(o.amount)}</td><td class="muted">${o.note}</td><td class="num"><button class="btn small" data-op="${o.id}">${icon('edit')}Uredi</button></td></tr>`)}</tbody>
      </table>`}
    </section>

    <section class="card" id="s-practice">
      <h2 class="h-ico">${icon('report')}Podaci ordinacije</h2>
      <p class="muted small">Promjene vrijede za nove račune i nalaze. Već izdani računi ostaju kakvi su bili.</p>
      <form id="practice" class="form-grid" onsubmit="return false">
        ${[
          ['practiceName', 'Naziv ordinacije', true], ['doctorName', 'Ime i prezime'], ['oib', 'OIB'], ['address', 'Adresa'], ['city', 'Poštanski broj i grad'],
          ['phone', 'Telefon'], ['email', 'E-mail'], ['place', 'Mjesto izdavanja računa'], ['paymentMethod', 'Način plaćanja'], ['bank', 'Banka'], ['bankAddress', 'Adresa banke'], ['iban', 'IBAN'],
          ['signature', 'Potpis na računu', true], ['signatureCode', 'Broj ispod potpisa na računu', true], ['reportSignature', 'Potpis na nalazu'], ['reportSignatureTitle', 'Titula ispod potpisa na nalazu'], ['reportFooterNote', 'Poruka na dnu nalaza', true],
        ].map(([k, label, wide], i) => html`${PRACTICE_SECTIONS[i] ? html`<h3 class="form-section">${icon(PRACTICE_SECTIONS[i][1])}${PRACTICE_SECTIONS[i][0]}</h3>` : ''}${fieldHTML({ name: k, label, value: s.issuer[k], wide })}`)}
      </form>
      <div class="sig-box">
        <div>
          <h3>Potpis na računu</h3>
          <p class="muted small">Slika potpisa (PNG ili JPG, najbolje s prozirnom ili bijelom pozadinom). Ispisuje se iznad imena na računu.</p>
          <div class="row"><button class="btn" id="sig-upload">${s.issuer.signatureImage ? 'Zamijeni sliku…' : 'Dodaj sliku potpisa…'}</button>${s.issuer.signatureImage ? html`<button class="btn ghost danger" id="sig-remove">Ukloni</button>` : ''}</div>
        </div>
        <div class="sig-preview">${s.issuer.signatureImage ? html`<img src="${s.issuer.signatureImage}" alt="Potpis">` : html`<span class="muted small">Nema potpisa</span>`}</div>
      </div>
      <div class="row-end"><button class="btn primary" id="practice-save">Spremi podatke</button></div>
    </section>

    <section class="card" id="s-numbers">
      <h2 class="h-ico">${icon('hash')}Brojevi računa</h2>
      <form id="numbers" class="form-grid" onsubmit="return false">
        ${fieldHTML({ name: 'fmt', label: 'Oblik broja', value: s.invoiceNumberFormat, hint: '{n} = redni broj, {yy} = godina s dvije znamenke, {yyyy} = cijela godina. Npr. {n}/{yy} → 40/26' })}
        ${fieldHTML({ name: 'counter', label: `Zadnji broj izdan izvan aplikacije u ${year}.`, value: String(state.counters[year] || 0), hint: `Sljedeći račun bit će ${formatInvoiceNumber(s.invoiceNumberFormat, nextInvoiceSeq(state, year), year)}` })}
      </form>
      <div class="row-end"><button class="btn primary" id="numbers-save">Spremi</button></div>
    </section>

    <section class="card" id="s-security">
      <h2 class="h-ico">${icon('lock')}Prijava</h2>
      <p class="muted">Ovo računalo ostaje prijavljeno ${store.SESSION_DAYS} dana od zadnje prijave. „Odjava“ gore desno odmah traži lozinku ponovo.</p>
      <details class="mt danger-zone"><summary>Opasna zona</summary>
        <p>Briše sve podatke s ovog računala. Prije toga spremi kopiju!</p>
        <button class="btn danger" id="wipe">Obriši sve podatke s ovog računala</button>
      </details>
    </section>
  `);

  root.querySelectorAll('[data-scroll]').forEach((a) => {
    a.onclick = (e) => { e.preventDefault(); $(a.getAttribute('href'), root).scrollIntoView({ behavior: 'smooth' }); };
  });

  // ---- backup
  $('#backup', root).onclick = async () => {
    const env = await store.backupEnvelope();
    download(`ordinacija-kopija-${today()}.json`, JSON.stringify(env), 'application/json');
    toast('Kopija spremljena u Preuzimanja (Downloads)');
    rerender();
  };
  $('#restore', root).onclick = async () => {
    const file = await pickFile();
    if (!file) return;
    const text = await readFileText(file);
    formDialog({
      title: 'Vrati podatke iz kopije',
      fields: [{ name: 'pw', label: 'Lozinka s kojom je kopija spremljena', type: 'password', required: true }],
      submitLabel: 'Vrati',
      onSubmit: async ({ pw }) => {
        const ok = await confirmDialog(`Svi sadašnji podaci zamijenit će se podacima iz „${file.name}“. Nastaviti?`, { ok: 'Zamijeni', danger: true });
        if (!ok) return 'Odustala si.';
        try {
          await store.replaceWithBackup(text, pw);
        } catch (e) {
          return e instanceof WrongPassword ? 'Kriva lozinka.' : e.message;
        }
        toast('Podaci vraćeni iz kopije');
        rerender();
        return null;
      },
    });
  };

  const gpUnbill = $('#gp-unbill', root);
  if (gpUnbill) gpUnbill.onclick = async () => {
    if (!(await confirmDialog('Poništiti oznake „već naplaćeno ranije“? Te pacijentice ponovo će se nuditi pri uvozu.', { ok: 'Poništi' }))) return;
    store.update((st) => { st.gpBilled = {}; });
    rerender();
  };
  const gpForget = $('#gp-forget', root);
  if (gpForget) gpForget.onclick = () => { store.update((st) => { st.gpMap = {}; }); toast('Odabiri zaboravljeni'); rerender(); };

  // ---- services
  const editService = (svc) => {
    const isNew = !svc;
    svc ||= { id: uid(), name: '', price: 0, payerId: state.companies[0]?.id ?? PRIVATE, unit: 'kom', lineText: '', descriptionText: '', needsPatients: false, archived: false };
    formDialog({
      title: isNew ? 'Nova usluga' : `Uredi: ${svc.name}`,
      fields: [
        { name: 'name', label: 'Naziv (kratko, za izbornike i statistiku)', value: svc.name, required: true, placeholder: 'npr. NIFTY Pro' },
        { name: 'price', label: 'Cijena (€)', type: 'number', value: money(svc.price), required: true },
        { name: 'payerId', label: 'Tko plaća', type: 'select', value: svc.payerId, options: payerOptions, wide: true },
        { name: 'lineText', label: 'Tekst stavke na računu', value: svc.lineText, wide: true, placeholder: 'npr. Medicinsko liječničko savjetovanje uz test NIFTY', hint: 'Ako je prazno, koristi se naziv.' },
        { name: 'descriptionText', label: 'Opis izvršene usluge na računu', value: svc.descriptionText, wide: true, placeholder: 'npr. Konzultacije za test NIFTY Pro s pacijenticom', hint: 'Iza ovoga se automatski dodaju imena i barkodovi pacijentica.' },
        { name: 'unit', label: 'Jedinica mjere', value: svc.unit || 'kom' },
        { name: 'needsPatients', label: 'Na računu se upisuju pacijentice s barkodom (količina = broj pacijentica)', type: 'checkbox', value: svc.needsPatients, wide: true },
        ...(isNew ? [] : [{ name: 'archived', label: 'Arhivirano (više se ne radi)', type: 'checkbox', value: svc.archived }]),
      ],
      extraActions: isNew ? [] : [{
        label: 'Obriši', kind: 'danger ghost',
        onClick: async () => {
          const used = state.invoices.some((i) => i.items.some((it) => it.serviceId === svc.id)) || state.entries.some((e) => e.serviceId === svc.id) || state.opening.some((o) => o.serviceId === svc.id);
          if (used) { toast('Usluga se koristi u računima ili statistici – umjesto brisanja je arhiviraj.', 'err'); return false; }
          if (!(await confirmDialog(`Obrisati uslugu „${svc.name}“?`, { ok: 'Obriši', danger: true }))) return false;
          store.update((st) => { st.services = st.services.filter((x) => x.id !== svc.id); });
          rerender();
          return true;
        },
      }],
      onSubmit: (v) => {
        const price = parseNum(v.price);
        if (Number.isNaN(price) || price < 0) return 'Neispravna cijena.';
        const data = { ...svc, ...v, price: round2(price), name: v.name.trim(), lineText: v.lineText.trim() || v.name.trim(), descriptionText: v.descriptionText.trim() || v.name.trim() };
        store.update((st) => {
          const i = st.services.findIndex((x) => x.id === svc.id);
          if (i >= 0) st.services[i] = data; else st.services.push(data);
        });
        toast('Usluga spremljena');
        rerender();
        return null;
      },
    });
  };
  $('#svc-add', root).onclick = () => editService(null);
  root.querySelectorAll('[data-svc]').forEach((b) => { b.onclick = () => editService(state.services.find((x) => x.id === b.dataset.svc)); });
  const move = (i, d) => store.update((st) => { const [x] = st.services.splice(i, 1); st.services.splice(i + d, 0, x); });
  root.querySelectorAll('[data-up]').forEach((b) => { b.onclick = () => { move(Number(b.dataset.up), -1); rerender(); }; });
  root.querySelectorAll('[data-down]').forEach((b) => { b.onclick = () => { move(Number(b.dataset.down), 1); rerender(); }; });

  // ---- companies
  const editCompany = (co) => {
    const isNew = !co;
    co ||= { id: uid(), name: '', address: '', vatId: '', vatNote: 'Oslobođeno plaćanja PDV-a prema čl. 17, st. 1 Zakona o PDV-u.' };
    formDialog({
      title: isNew ? 'Nova tvrtka' : `Uredi: ${co.name}`,
      fields: [
        { name: 'name', label: 'Naziv tvrtke', value: co.name, required: true, wide: true },
        { name: 'address', label: 'Adresa (svaki red posebno)', type: 'textarea', value: co.address, wide: true },
        { name: 'vatId', label: 'OIB / VAT broj (kako piše na računu)', value: co.vatId, placeholder: 'npr. VAT: SI33554030 ili OIB: 12345678901', wide: true },
        { name: 'vatNote', label: 'Napomena o PDV-u na računu', type: 'textarea', rows: 2, value: co.vatNote, wide: true },
      ],
      extraActions: isNew ? [] : [{
        label: 'Obriši', kind: 'danger ghost',
        onClick: async () => {
          if (state.services.some((x) => x.payerId === co.id)) { toast('Neke usluge su vezane uz ovu tvrtku – prvo ih promijeni.', 'err'); return false; }
          if (!(await confirmDialog(`Obrisati „${co.name}“? Već izdani računi ostaju.`, { ok: 'Obriši', danger: true }))) return false;
          store.update((st) => { st.companies = st.companies.filter((c) => c.id !== co.id); });
          rerender();
          return true;
        },
      }],
      onSubmit: (v) => {
        store.update((st) => {
          const i = st.companies.findIndex((c) => c.id === co.id);
          const data = { ...co, ...v, name: v.name.trim() };
          if (i >= 0) st.companies[i] = data; else st.companies.push(data);
        });
        toast('Tvrtka spremljena');
        rerender();
        return null;
      },
    });
  };
  $('#co-add', root).onclick = () => editCompany(null);
  root.querySelectorAll('[data-co]').forEach((b) => { b.onclick = () => editCompany(state.companies.find((c) => c.id === b.dataset.co)); });

  // ---- opening balances
  const editOpening = (o) => {
    const isNew = !o;
    o ||= { id: uid(), year, month: null, serviceId: state.services[0]?.id, qty: 0, amount: 0, note: '' };
    formDialog({
      title: isNew ? 'Dodaj početno stanje' : 'Uredi početno stanje',
      fields: [
        { name: 'year', label: 'Godina', type: 'number', value: String(o.year), required: true },
        { name: 'month', label: 'Mjesec', type: 'select', value: o.month ?? '', options: [{ value: '', label: 'cijela godina / ne znam' }, ...MONTHS.map((m, i) => ({ value: i, label: m }))] },
        { name: 'serviceId', label: 'Usluga', type: 'select', value: o.serviceId, options: svcOptions, wide: true },
        { name: 'qty', label: 'Broj', type: 'number', value: String(o.qty) },
        { name: 'amount', label: 'Iznos (€) – prazno = broj × cijena', type: 'number', value: isNew ? '' : money(o.amount) },
        { name: 'note', label: 'Bilješka', value: o.note, wide: true },
      ],
      extraActions: isNew ? [] : [{
        label: 'Obriši', kind: 'danger ghost',
        onClick: () => { store.update((st) => { st.opening = st.opening.filter((x) => x.id !== o.id); }); rerender(); return true; },
      }],
      onSubmit: (v) => {
        const y = Math.floor(parseNum(v.year));
        const qty = parseNum(v.qty);
        if (!(y > 1990 && y <= year)) return 'Neispravna godina.';
        if (Number.isNaN(qty) || qty < 0) return 'Neispravan broj.';
        const svc = state.services.find((x) => x.id === v.serviceId);
        const amount = v.amount.trim() ? parseNum(v.amount) : round2((svc?.price || 0) * qty);
        if (Number.isNaN(amount)) return 'Neispravan iznos.';
        const data = { ...o, year: y, month: v.month === '' ? null : Number(v.month), serviceId: v.serviceId, name: svc?.name, qty, amount: round2(amount), note: v.note };
        store.update((st) => {
          const i = st.opening.findIndex((x) => x.id === o.id);
          if (i >= 0) st.opening[i] = data; else st.opening.push(data);
        });
        rerender();
        return null;
      },
    });
  };
  $('#op-add', root).onclick = () => editOpening(null);
  root.querySelectorAll('[data-op]').forEach((b) => { b.onclick = () => editOpening(state.opening.find((x) => x.id === b.dataset.op)); });

  // ---- practice, numbers, security
  $('#practice-save', root).onclick = () => {
    store.update((st) => { Object.assign(st.settings.issuer, readForm($('#practice', root))); });
    toast('Podaci spremljeni');
  };
  $('#sig-upload', root).onclick = async () => {
    const file = await pickFile('image/png,image/jpeg');
    if (!file) return;
    if (file.size > 1_500_000) return toast('Slika je prevelika (najviše 1,5 MB)', 'err');
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    store.update((st) => { st.settings.issuer.signatureImage = url; });
    toast('Potpis spremljen');
    rerender();
  };
  const sigRm = $('#sig-remove', root);
  if (sigRm) sigRm.onclick = () => { store.update((st) => { st.settings.issuer.signatureImage = ''; }); rerender(); };
  $('#numbers-save', root).onclick = () => {
    const v = readForm($('#numbers', root));
    const n = Math.floor(parseNum(v.counter));
    if (!v.fmt.includes('{n}')) return toast('Oblik broja mora sadržavati {n}', 'err');
    if (Number.isNaN(n) || n < 0) return toast('Neispravan broj', 'err');
    store.update((st) => { st.settings.invoiceNumberFormat = v.fmt.trim(); st.counters[year] = n; });
    toast('Spremljeno');
    rerender();
  };
  $('#wipe', root).onclick = async () => {
    if (!(await confirmDialog('Obrisati SVE podatke s ovog računala? Bez sigurnosne kopije ne mogu se vratiti.', { ok: 'Obriši sve', danger: true }))) return;
    if (!(await confirmDialog('Zadnja provjera – stvarno obrisati sve?', { ok: 'Da, obriši sve', danger: true }))) return;
    await store.wipeEverything();
    location.hash = '';
    location.reload();
  };
}
