// First run (password, practice details, starting numbers) and the lock screen.
import { html, $, uid, parseNum, round2, thisYear, money, pickFile, readFileText } from '../util.js';
import { stateFromSeed, PRIVATE } from '../model.js';
import { SEED } from '../seed.js';
import * as store from '../store.js';
import { WrongPassword, openWithPassword } from '../crypto.js';
import { fieldHTML, readForm, toast, confirmDialog, icon } from '../ui.js';

const MIN_PW = 8;

export function renderSetup(root, done) {
  let draft = stateFromSeed(null);
  let password = '';

  const shell = (inner, step) => {
    root.innerHTML = String(html`
      <div class="center-page">
        <div class="card setup">
          <div class="brand big"><span class="brand-mark"><span class="emoji-mark" aria-hidden="true">🩺</span></span><span class="brand-name">Ordinacija</span></div>
          ${step ? html`<ol class="steps">${['Lozinka', 'Podaci ordinacije', 'Početno stanje'].map((s, i) => html`<li class="${i + 1 === step ? 'on' : i + 1 < step ? 'done' : ''}">${s}</li>`)}</ol>` : ''}
          ${inner}
        </div>
      </div>`);
  };

  function welcome() {
    shell(html`
      <h1>Dobrodošla!</h1>
      <p class="lead">Ovdje se rade računi, sistematski nalazi i vodi statistika ordinacije.</p>
      <ul class="features">
        <li>${icon('invoice')}<span><b>Računi</b> za testove, spremni za ispis i PDF</span></li>
        <li>${icon('chart')}<span><b>Statistika</b> po mjesecima, uslugama i naručiteljima</span></li>
        <li>${icon('lock')}<span><b>Privatno</b> – podaci ostaju samo na ovom računalu, šifrirani tajnom lozinkom</span></li>
      </ul>
      <div class="stack">
        <button class="btn primary big" id="new">Započni</button>
        <button class="btn big" id="restore">${icon('upload')}Imam sigurnosnu kopiju – vrati podatke</button>
      </div>`);
    $('#new').onclick = stepPassword;
    $('#restore').onclick = restore;
  }

  async function restore() {
    const file = await pickFile();
    if (!file) return;
    const text = await readFileText(file);
    shell(html`
      <h1>Vraćanje kopije</h1>
      <p>Datoteka: <b>${file.name}</b></p>
      <form id="f" class="form-grid one">${fieldHTML({ name: 'pw', label: 'Lozinka s kojom je kopija spremljena', type: 'password', required: true, autocomplete: 'current-password' })}</form>
      <p class="form-error" hidden></p>
      <div class="row-end"><button class="btn" id="back">Natrag</button><button class="btn primary" id="go">Vrati podatke</button></div>`);
    $('#back').onclick = welcome;
    const go = async () => {
      const err = $('.form-error');
      $('#go').disabled = true;
      $('#go').textContent = 'Otključavam…';
      try {
        await store.restoreFromBackup(text, readForm($('#f')).pw);
        toast('Podaci vraćeni');
        done();
      } catch (e) {
        err.hidden = false;
        err.textContent = e instanceof WrongPassword ? 'Kriva lozinka.' : e.message;
        $('#go').disabled = false;
        $('#go').textContent = 'Vrati podatke';
      }
    };
    $('#go').onclick = go;
    $('#f').onsubmit = (e) => { e.preventDefault(); go(); };
  }

  function stepPassword() {
    shell(html`
      <h1>Tajna lozinka</h1>
      <p>Upiši lozinku koju ste dogovorili. Bez nje se aplikacija ne može otvoriti, a njome se i šifriraju svi podaci. Nakon prijave ovo računalo te pamti ${store.SESSION_DAYS} dana.</p>
      <form id="f" class="form-grid one">
        ${fieldHTML({ name: 'pw', label: 'Lozinka', type: 'password', required: true, autocomplete: 'current-password' })}
        ${SEED ? '' : fieldHTML({ name: 'pw2', label: 'Ponovi lozinku', type: 'password', required: true, autocomplete: 'new-password', hint: 'Aplikacija još nema tajnu lozinku (js/seed.js), pa se lozinka bira sada.' })}
      </form>
      <p class="form-error" hidden></p>
      <div class="row-end"><button class="btn" id="back">Natrag</button><button class="btn primary" id="next">Dalje</button></div>`, 1);
    $('#back').onclick = welcome;
    const next = async () => {
      const { pw, pw2 } = readForm($('#f'));
      const err = $('.form-error');
      const btn = $('#next');
      err.hidden = true;
      if (SEED) {
        btn.disabled = true;
        btn.textContent = 'Provjeravam…';
        try {
          const { data } = await openWithPassword(SEED, pw);
          draft = stateFromSeed(data);
        } catch {
          err.hidden = false;
          err.textContent = 'Kriva lozinka.';
          btn.disabled = false;
          btn.textContent = 'Dalje';
          return;
        }
      } else {
        err.hidden = false;
        if (pw.length < MIN_PW) { err.textContent = `Lozinka mora imati barem ${MIN_PW} znakova.`; return; }
        if (pw !== pw2) { err.textContent = 'Lozinke se ne podudaraju.'; return; }
      }
      password = pw;
      stepPractice();
    };
    $('#next').onclick = next;
    $('#f').onsubmit = (e) => { e.preventDefault(); next(); };
  }

  function stepPractice() {
    const i = draft.settings.issuer;
    const year = thisYear();
    shell(html`
      <h1>Podaci ordinacije</h1>
      <p>Ovo se ispisuje na računima i nalazima. Provjeri i ispravi ako treba – sve se može promijeniti i kasnije u <b>Postavkama</b>.</p>
      <form id="f" class="form-grid">
        ${fieldHTML({ name: 'practiceName', label: 'Naziv ordinacije', value: i.practiceName, wide: true })}
        ${fieldHTML({ name: 'doctorName', label: 'Ime i prezime', value: i.doctorName })}
        ${fieldHTML({ name: 'oib', label: 'OIB', value: i.oib })}
        ${fieldHTML({ name: 'address', label: 'Adresa', value: i.address })}
        ${fieldHTML({ name: 'city', label: 'Poštanski broj i grad', value: i.city })}
        ${fieldHTML({ name: 'iban', label: 'IBAN', value: i.iban })}
        ${fieldHTML({ name: 'bank', label: 'Banka', value: i.bank })}
        ${fieldHTML({ name: 'lastSeq', label: `Broj zadnjeg računa izdanog u ${year}. (npr. 39 za račun 39/${String(year).slice(-2)})`, type: 'number', value: '0', hint: 'Ako ove godine još nema računa, ostavi 0. Sljedeći račun dobit će idući broj, a 1. siječnja brojevi kreću ispočetka.', wide: true })}
      </form>
      <div class="row-end"><button class="btn" id="back">Natrag</button><button class="btn primary" id="next">Dalje</button></div>`, 2);
    $('#back').onclick = stepPassword;
    $('#next').onclick = () => {
      const v = readForm($('#f'));
      const lastSeq = Math.max(0, Math.floor(parseNum(v.lastSeq) || 0));
      delete v.lastSeq;
      Object.assign(i, v);
      if (lastSeq) draft.counters[year] = lastSeq;
      stepOpening();
    };
  }

  function stepOpening() {
    const year = thisYear();
    const rows = draft.services.filter((s) => !s.archived);
    shell(html`
      <h1>Početno stanje</h1>
      <p>Što je do sad napravljeno <b>u ${year}. godini</b> prije ove aplikacije, da statistika bude potpuna. Upiši koliko je čega bilo; iznos se izračuna sam iz cijene, a možeš ga i prepraviti. Prazno = ništa. Ranije godine i točne mjesece možeš dodati kasnije u <b>Postavke → Početno stanje</b>.</p>
      <table class="tbl opening-grid">
        <thead><tr><th>Usluga</th><th class="num">Cijena (€)</th><th class="num">Broj</th><th class="num">Iznos (€)</th></tr></thead>
        <tbody>
          ${rows.map((s) => html`
            <tr data-id="${s.id}">
              <td>${s.name}<br><small class="muted">${s.payerId === PRIVATE ? 'pacijenti plaćaju sami' : 'račun tvrtki'}</small></td>
              <td class="num"><input name="price" inputmode="decimal" value="${s.price ? money(s.price) : ''}" placeholder="0,00"></td>
              <td class="num"><input name="qty" inputmode="numeric" placeholder="0"></td>
              <td class="num"><input name="amount" inputmode="decimal" placeholder="0,00"></td>
            </tr>`)}
        </tbody>
      </table>
      <p class="form-error" hidden></p>
      <div class="row-end"><button class="btn" id="back">Natrag</button><button class="btn primary" id="finish">Završi i otvori aplikaciju</button></div>`, 3);

    root.querySelectorAll('tr[data-id]').forEach((tr) => {
      const amount = tr.querySelector('[name=amount]');
      const sync = () => {
        const p = parseNum(tr.querySelector('[name=price]').value) || 0;
        const q = parseNum(tr.querySelector('[name=qty]').value) || 0;
        amount.placeholder = money(round2(p * q));
      };
      tr.addEventListener('input', (e) => { if (e.target !== amount) sync(); });
    });
    $('#back').onclick = stepPractice;
    $('#finish').onclick = async () => {
      for (const tr of root.querySelectorAll('tr[data-id]')) {
        const svc = draft.services.find((s) => s.id === tr.dataset.id);
        const price = parseNum(tr.querySelector('[name=price]').value);
        const qty = parseNum(tr.querySelector('[name=qty]').value);
        const amountTxt = tr.querySelector('[name=amount]').value;
        if ([price, qty, parseNum(amountTxt)].some(Number.isNaN)) {
          const err = $('.form-error');
          err.hidden = false;
          err.textContent = `Neispravan broj u retku „${svc.name}“.`;
          return;
        }
        svc.price = price || 0;
        const amount = amountTxt.trim() ? parseNum(amountTxt) : round2((price || 0) * (qty || 0));
        if (qty || amount) draft.opening.push({ id: uid(), year, month: null, serviceId: svc.id, qty: qty || 0, amount, note: 'Uneseno pri postavljanju' });
      }
      $('#finish').disabled = true;
      $('#finish').textContent = 'Spremam…';
      await store.createVault(password, draft);
      toast('Sve je spremno!');
      done();
    };
  }

  welcome();
}

export function renderLock(root, done) {
  root.innerHTML = String(html`
    <div class="center-page">
      <div class="card lock">
        <div class="lock-mark"><span class="emoji-mark" aria-hidden="true">🩺</span></div>
        <h1>Dobro došli natrag</h1>
        <p class="muted">Upiši lozinku za ulaz u Ordinaciju.</p>
        <form id="f" class="form-grid one">
          ${fieldHTML({ name: 'pw', label: 'Lozinka', type: 'password', required: true, autocomplete: 'current-password' })}
        </form>
        <p class="form-error" hidden></p>
        <button class="btn primary big" id="go">Otključaj</button>
        <button class="link-btn" id="forgot">Zaboravila sam lozinku</button>
      </div>
    </div>`);
  const go = async () => {
    const btn = $('#go');
    const err = $('.form-error');
    btn.disabled = true;
    btn.textContent = 'Otključavam…';
    try {
      await store.unlock(readForm($('#f')).pw);
      done();
    } catch (e) {
      err.hidden = false;
      err.textContent = e instanceof WrongPassword ? 'Kriva lozinka, pokušaj ponovo.' : `Greška: ${e.message}`;
      btn.disabled = false;
      btn.textContent = 'Otključaj';
      $('#f-pw').select();
    }
  };
  $('#go').onclick = go;
  $('#f').onsubmit = (e) => { e.preventDefault(); go(); };
  $('#forgot').onclick = async () => {
    const ok = await confirmDialog('Bez lozinke podatke nije moguće otvoriti. Možeš obrisati podatke s ovog računala i vratiti ih iz sigurnosne kopije (za kopiju trebaš lozinku s kojom je spremljena). Obrisati podatke s ovog računala?', { ok: 'Obriši i kreni ispočetka', danger: true });
    if (!ok) return;
    const sure = await confirmDialog('Sigurno? Ovo se ne može poništiti.', { ok: 'Da, obriši', danger: true });
    if (!sure) return;
    await store.wipeEverything();
    location.reload();
  };
}
