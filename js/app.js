// Boot, app shell, hash router, remembered session.
import { html, $ } from './util.js';
import * as store from './store.js';
import { renderSetup, renderLock } from './views/setup.js';
import { renderStats } from './views/stats.js';
import { renderInvoiceList, renderInvoiceView, renderInvoiceEdit } from './views/invoices.js';
import { renderLog } from './views/log.js';
import { renderReportList, renderReportEdit } from './views/reports.js';
import { renderSettings } from './views/settings.js';
import { toast, icon } from './ui.js';

const app = $('#app');

const routes = [
  [/^\/?$/, renderStats, 'pregled'],
  [/^\/racuni$/, renderInvoiceList, 'racuni'],
  [/^\/racuni\/novi$/, renderInvoiceEdit, 'racuni'],
  [/^\/racuni\/([\w-]+)\/uredi$/, renderInvoiceEdit, 'racuni'],
  [/^\/racuni\/([\w-]+)$/, renderInvoiceView, 'racuni'],
  [/^\/evidencija$/, renderLog, 'evidencija'],
  [/^\/nalazi$/, renderReportList, 'nalazi'],
  [/^\/nalazi\/novi$/, (r, c) => renderReportEdit(r, { ...c, params: [] }), 'nalazi'],
  [/^\/nalazi\/([\w-]+)$/, renderReportEdit, 'nalazi'],
  [/^\/postavke$/, renderSettings, 'postavke'],
];

const NAV = [
  ['pregled', '#/', 'Pregled', 'chart'],
  ['racuni', '#/racuni', 'Računi', 'invoice'],
  ['evidencija', '#/evidencija', 'Evidencija', 'log'],
  ['nalazi', '#/nalazi', 'Nalazi', 'report'],
  ['postavke', '#/postavke', 'Postavke', 'settings'],
];

function shell() {
  app.innerHTML = String(html`
    <header class="topbar"><div class="topbar-in">
      <a class="brand" href="#/"><span class="brand-mark"><span class="emoji-mark" aria-hidden="true">🩺</span></span><span class="brand-name">Ordinacija</span></a>
      <nav class="nav">${NAV.map(([k, href, label, ic]) => html`<a href="${href}" data-nav="${k}">${icon(ic)}<span>${label}</span></a>`)}</nav>
      <button class="btn ghost small logout" id="lock" title="Odjava s ovog računala">${icon('logout')}<span>Odjava</span></button>
    </div></header>
    <div id="banner"></div>
    <main id="main"></main>`);
  $('#lock').onclick = doLock;
}

function backupBanner() {
  const el = $('#banner');
  if (!el) return;
  const s = store.getState();
  const last = s.settings.lastBackupAt ? new Date(s.settings.lastBackupAt) : null;
  const hasData = s.invoices.length || s.entries.length || s.reports.length;
  const days = last ? (Date.now() - last) / 86_400_000 : Infinity;
  el.innerHTML = hasData && days > 7 && !location.hash.startsWith('#/postavke')
    ? String(html`<div class="banner"><div class="banner-in">${icon('shield')}<span>${last ? `Zadnja sigurnosna kopija je od prije ${Math.floor(days)} dana.` : 'Još nisi spremila sigurnosnu kopiju podataka.'}</span><a href="#/postavke">Spremi kopiju sada</a></div></div>`)
    : '';
}

function route() {
  if (!store.isUnlocked()) return;
  if (!$('#main')) shell();
  const path = location.hash.replace(/^#/, '') || '/';
  const main = $('#main');
  for (const [re, view, nav] of routes) {
    const m = path.match(re);
    if (m) {
      document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === nav));
      backupBanner();
      try {
        view(main, { state: store.getState(), params: m.slice(1) });
      } catch (e) {
        console.error(e);
        main.innerHTML = String(html`<div class="card error-card"><h2>Ups, nešto je pošlo krivo</h2><p class="muted">${e.message}</p><a class="btn" href="#/">Na početak</a></div>`);
      }
      window.scrollTo(0, 0);
      return;
    }
  }
  location.hash = '#/';
}

async function doLock() {
  await store.logout();
  $('#modal-root').innerHTML = '';
  renderLock(app, started);
}

function started() {
  shell();
  route();
}

// Save before the tab closes.
window.addEventListener('pagehide', () => { store.flush(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.flush(); });

store.onSaveError((e) => toast(`Spremanje nije uspjelo: ${e.message}`, 'err'));
window.addEventListener('hashchange', route);

async function boot() {
  if (!window.isSecureContext || !crypto?.subtle || !window.indexedDB) {
    app.innerHTML = '<div class="center-page"><div class="card"><h1>Preglednik nije podržan</h1><p>Otvori aplikaciju preko https adrese u Chromeu, Edgeu, Firefoxu ili Safariju.</p></div></div>';
    return;
  }
  if (await store.hasVault()) {
    if (await store.resumeSession()) started();
    else renderLock(app, started);
  }
  else renderSetup(app, started);
}

boot();
