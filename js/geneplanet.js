// GenePlanet import: a bookmarklet reads the Patients table on doctors.geneplanet.com
// and copies it to the clipboard; the app turns it into invoice items.
// Nothing is sent anywhere: the data goes portal page -> clipboard -> this app.

// Runs on doctors.geneplanet.com/patients. Must stay self-contained (it becomes a javascript: URL),
// with no // comments inside (newlines are collapsed). Rows without a name cell belong to the patient above.
function bookmarklet() {
  var MON = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var say = function (msg, bad) {
    var d = document.createElement('div');
    d.textContent = msg;
    d.style.cssText = 'position:fixed;top:20px;right:20px;z-index:2147483647;padding:14px 18px;border-radius:10px;font:600 15px system-ui,sans-serif;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.25);background:' + (bad ? '#c0392b' : '#1c6a64');
    document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 4500);
  };
  if (!/geneplanet\.com$/.test(location.hostname)) { say('Otvori GenePlanet → Patients pa klikni ponovo.', true); return; }
  var rows = [];
  var name = '';
  document.querySelectorAll('table tbody tr').forEach(function (tr) {
    var c = [].map.call(tr.querySelectorAll('td'), function (td) { return (td.innerText || '').trim(); });
    var k = -1;
    for (var i = 0; i < c.length; i++) if (/^\d{2}[A-Z]\d{6,}$/.test(c[i])) { k = i; break; }
    if (k < 0) return;
    if (k >= 1 && c[0]) name = c[0].split('\n')[0].trim();
    var d = (c[k + 1] || '').match(/(\d{1,2}) (\w{3}) (\d{4})/);
    rows.push({
      name: name,
      barcode: c[k],
      date: d && MON[d[2]] ? d[3] + '-' + pad(MON[d[2]]) + '-' + pad(+d[1]) : '',
      service: c[k + 3] || '',
      status: c[k + 4] || '',
    });
  });
  if (!rows.length) { say('Nisam našao pacijentice. Otvori stranicu Patients pa klikni ponovo.', true); return; }
  var text = JSON.stringify({ ordinacija: 'geneplanet', v: 1, copiedAt: new Date().toISOString(), rows: rows });
  var ok = function () { say('✓ Kopirano ' + rows.length + ' pacijentica. Sad u aplikaciji klikni „Uvezi iz GenePlaneta“.'); };
  var fallback = function () {
    var t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); ok(); } catch (e) { say('Kopiranje nije uspjelo.', true); }
    t.remove();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fallback);
  else fallback();
}

export const BOOKMARKLET_HREF = `javascript:(${bookmarklet.toString().replace(/\n\s*/g, ' ')})();void 0`;

export function parsePayload(text) {
  try {
    const p = JSON.parse(String(text || '').trim());
    if (p && p.ordinacija === 'geneplanet' && Array.isArray(p.rows)) return p;
  } catch { /* not ours */ }
  return null;
}

// "MAJA BLAŽEKOVIĆ ĐOREVIĆ" -> "Maja Blažeković Đorević"; mixed-case names are left alone.
export function niceName(s) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s\-'])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}

// barcode -> invoice number, for every patient already on an invoice
export const BILLED_OUTSIDE = 'ranije (Word)';
export function billedBarcodes(state) {
  const m = new Map();
  for (const bc of Object.keys(state.gpBilled || {})) m.set(bc, BILLED_OUTSIDE);
  for (const inv of state.invoices) {
    for (const it of inv.items) for (const p of it.patients || []) if (p.barcode) m.set(p.barcode.trim().toUpperCase(), inv.number);
  }
  return m;
}

export const SKIP = 'skip';

// GenePlanet product name -> our service name.
const COMPONENT = [
  [/^nifty pro twins$/, 'NIFTY Pro Twins'],
  [/^nifty twins$/, 'NIFTY Twins'],
  [/^nifty (basic|standard|plus|pro|premium)$/, (m) => `NIFTY ${m[1][0].toUpperCase()}${m[1].slice(1)}`],
  [/^nifty rh$/, 'NIFTY Rh'],
  [/^nifty cf ?& ?sma( carrier)?$/, 'NIFTY CF & SMA'],
  [/^venisafe materna$/, 'Venisafe Materna'],
];

// "NIFTY Pro (NIFTY Pro + NIFTY CF & SMA Carrier)" -> ["NIFTY Pro", "NIFTY CF & SMA"]
export function packageServiceNames(gpService) {
  const inner = gpService.match(/\((.*)\)\s*$/);
  const parts = (inner ? inner[1] : gpService).split('+').map((x) => x.trim().toLowerCase()).filter(Boolean);
  let names = [];
  for (const part of parts) {
    const rule = COMPONENT.find(([re]) => re.test(part));
    if (!rule) return null;
    names.push(typeof rule[1] === 'function' ? rule[1](part.match(rule[0])) : rule[1]);
  }
  // Venisafe next to a NIFTY test is the add-on; CF & SMA together with Rh is billed as Combo.
  if (names.length > 1) names = names.map((n) => (n === 'Venisafe Materna' ? 'Venisafe Materna add-on' : n));
  if (names.includes('NIFTY CF & SMA') && names.includes('NIFTY Rh')) {
    names = names.filter((n) => n !== 'NIFTY CF & SMA' && n !== 'NIFTY Rh').concat('NIFTY Combo (CF & SMA + Rh)');
  }
  return names;
}

// Remembered choice first, otherwise derived from the package. Returns service ids, or SKIP.
export function guessServices(state, gpService) {
  const live = (id) => state.services.some((s) => s.id === id && !s.archived);
  const remembered = state.gpMap?.[gpService];
  if (remembered === SKIP) return SKIP;
  if (Array.isArray(remembered) && remembered.length && remembered.every(live)) return remembered;
  const names = packageServiceNames(gpService);
  if (!names) return [];
  const ids = names.map((n) => state.services.find((s) => !s.archived && s.name.toLowerCase() === n.toLowerCase())?.id);
  return ids.every(Boolean) ? ids : [];
}
