// Data model, defaults and pure helpers (no DOM, no storage).
import { uid, round2, thisYear } from './util.js';

export const SCHEMA = 1;
export const PRIVATE = ''; // payerId for "pacijent plaća sam" (no invoice)

// Starting values, taken from the old Word templates. Everything is editable in Postavke.
// Blank by design: the real details come from the encrypted js/seed.js (see scripts/make-seed.mjs)
// or are typed in during setup. Nothing personal lives in the public code.
export function defaultIssuer() {
  return {
    practiceName: '', doctorName: '', address: '', city: '', oib: '', phone: '', email: '',
    place: '', paymentMethod: 'transakcijski račun', bank: '', bankAddress: '', iban: '',
    signature: '', signatureCode: '', signatureImage: '',
    reportSignature: '', reportSignatureTitle: '', reportFooterNote: '',
  };
}

// Starting data from the decrypted seed replaces the generic defaults.
export function stateFromSeed(seed) {
  const s = emptyState();
  if (!seed) return s;
  s.settings.issuer = { ...defaultIssuer(), ...seed.issuer };
  if (Array.isArray(seed.companies)) s.companies = seed.companies;
  if (Array.isArray(seed.services)) s.services = seed.services;
  if (seed.invoiceNumberFormat) s.settings.invoiceNumberFormat = seed.invoiceNumberFormat;
  return s;
}

export function emptyState() {
  const geneplanet = {
    id: uid(),
    name: 'GenePlanet d.o.o.',
    address: 'Cesta na Poljane 24\n1210 Ljubljana – Šentvid\nSlovenija',
    vatId: 'VAT: SI33554030',
    vatNote: 'Oslobođeno plaćanja PDV-a prema čl. 17, st. 1 Zakona o PDV-u.',
  };
  // GenePlanet fees (honorar ordinacije, ne EUP cijena za pacijenticu).
  const gp = (name, price, test = name) => ({
    id: uid(),
    name,
    price,
    payerId: geneplanet.id,
    unit: 'kom',
    lineText: `Medicinsko liječničko savjetovanje uz test ${test.startsWith('NIFTY') ? 'NIFTY' : test}`,
    descriptionText: `Konzultacije za test ${test} s pacijenticom`,
    needsPatients: true,
    archived: false,
  });
  const priv = (name, price) => ({
    id: uid(), name, price, payerId: PRIVATE, unit: 'kom', lineText: name, descriptionText: name,
    needsPatients: false, archived: false,
  });
  return {
    schema: SCHEMA,
    createdAt: new Date().toISOString(),
    settings: {
      issuer: defaultIssuer(),
      invoiceNumberFormat: '{n}/{yy}',
      lastBackupAt: null,
    },
    counters: {}, // { "2026": 39 } = zadnji broj izdan izvan aplikacije
    companies: [geneplanet],
    services: [
      gp('NIFTY Basic', 159.27),
      gp('NIFTY Standard', 172.54),
      gp('NIFTY Twins', 172.54),
      gp('NIFTY Plus', 199.08),
      gp('NIFTY Pro', 260.0),
      gp('NIFTY Pro Twins', 260.0),
      gp('NIFTY Premium', 400.0),
      gp('NIFTY Rh', 20.0),
      gp('NIFTY CF & SMA', 30.0),
      gp('NIFTY Combo (CF & SMA + Rh)', 45.0, 'NIFTY Combo'),
      gp('Venisafe Materna add-on', 40.0, 'Venisafe Materna'),
      gp('Venisafe Materna', 70.0),
      priv('3D ultrazvuk', 0),
      priv('Ginekološki pregled', 0),
      priv('Sistematski pregled', 0),
    ],
    invoices: [],
    entries: [], // evidencija usluga koje se ne fakturiraju (npr. ultrazvuk)
    opening: [], // početno stanje: { id, year, month|null, serviceId, qty, amount, note }
    reports: [], // sistematski nalazi
  };
}

export function migrate(s) {
  if (!s || typeof s !== 'object') throw new Error('Neispravni podaci');
  const base = emptyState();
  for (const k of ['companies', 'services', 'invoices', 'entries', 'opening', 'reports']) if (!Array.isArray(s[k])) s[k] = [];
  s.settings = { ...base.settings, ...(s.settings || {}) };
  s.settings.issuer = { ...defaultIssuer(), ...(s.settings.issuer || {}) };
  s.counters ||= {};
  s.gpMap ||= {};
  s.gpBilled ||= {}; // barcodes billed outside the app (old Word invoices)
  s.schema = SCHEMA;
  return s;
}

// ---------- invoices ----------

export function formatInvoiceNumber(fmt, seq, year) {
  return (fmt || '{n}/{yy}')
    .replace('{n}', String(seq))
    .replace('{yyyy}', String(year))
    .replace('{yy}', String(year).slice(-2));
}

export function nextInvoiceSeq(s, year) {
  const used = s.invoices.filter((i) => i.year === year).map((i) => i.seq);
  return Math.max(Number(s.counters[year]) || 0, 0, ...used) + 1;
}

export function itemQty(item) {
  return item.needsPatients ? item.patients.length : Number(item.qty) || 0;
}
export function itemAmount(item) {
  return round2(itemQty(item) * (Number(item.price) || 0));
}
export function invoiceTotal(inv) {
  return round2(inv.items.reduce((sum, it) => sum + itemAmount(it), 0));
}

export function patientsText(patients) {
  return patients
    .filter((p) => p.name || p.barcode)
    .map((p) => (p.barcode ? `${p.name}, barkod: ${p.barcode}` : p.name))
    .join('; ');
}

export function invoiceDescription(inv) {
  return inv.items
    .map((it) => {
      const pts = it.needsPatients ? patientsText(it.patients) : '';
      return pts ? `${it.descriptionText} ${pts}` : it.descriptionText;
    })
    .filter(Boolean)
    .join('. ');
}

export function itemFromService(svc) {
  return {
    serviceId: svc.id,
    name: svc.name,
    lineText: svc.lineText || svc.name,
    descriptionText: svc.descriptionText || svc.name,
    unit: svc.unit || 'kom',
    price: svc.price,
    needsPatients: !!svc.needsPatients,
    patients: svc.needsPatients ? [{ name: '', barcode: '' }] : [],
    qty: 1,
  };
}

export function newInvoiceDraft(s, companyId, issuedAt) {
  const year = Number(issuedAt.slice(0, 4)) || thisYear();
  const company = s.companies.find((c) => c.id === companyId) || s.companies[0];
  const svc = s.services.find((x) => !x.archived && company && x.payerId === company.id);
  return {
    id: null,
    year,
    seq: nextInvoiceSeq(s, year),
    issuedAt,
    place: s.settings.issuer.place,
    companyId: company?.id || null,
    items: svc ? [itemFromService(svc)] : [],
    note: '',
    paidAt: null,
  };
}

// Freeze company + issuer details into the invoice, so later edits in Postavke
// never change invoices that were already issued.
export function finalizeInvoice(s, draft) {
  const company = s.companies.find((c) => c.id === draft.companyId);
  const inv = structuredClone(draft);
  inv.id ||= uid();
  inv.number = formatInvoiceNumber(s.settings.invoiceNumberFormat, inv.seq, inv.year);
  inv.company = company ? { name: company.name, address: company.address, vatId: company.vatId, vatNote: company.vatNote } : inv.company;
  inv.issuer = { ...s.settings.issuer };
  inv.total = invoiceTotal(inv);
  inv.updatedAt = new Date().toISOString();
  inv.createdAt ||= inv.updatedAt;
  return inv;
}

export function payerName(s, payerId) {
  if (!payerId) return 'Pacijenti (privatno)';
  return s.companies.find((c) => c.id === payerId)?.name || 'Nepoznato';
}

export function serviceName(s, serviceId, fallback = 'Ostalo') {
  return s.services.find((x) => x.id === serviceId)?.name || fallback;
}
