// Flattens invoices, evidencija and početno stanje into one list of records.
import { itemQty, itemAmount, PRIVATE } from './model.js';
import { round2 } from './util.js';

// record: { year, month (0-11 | null), serviceId, name, payerId, qty, amount, source }
export function allRecords(s) {
  const out = [];
  const svc = (id) => s.services.find((x) => x.id === id);
  for (const inv of s.invoices) {
    if (inv.cancelled) continue;
    const year = Number(inv.issuedAt.slice(0, 4));
    const month = Number(inv.issuedAt.slice(5, 7)) - 1;
    for (const it of inv.items) {
      out.push({
        year, month, serviceId: it.serviceId, name: svc(it.serviceId)?.name || it.name,
        payerId: inv.companyId || 'x', qty: itemQty(it), amount: itemAmount(it), source: 'invoice', paid: !!inv.paidAt,
      });
    }
  }
  for (const e of s.entries) {
    const sv = svc(e.serviceId);
    out.push({
      year: Number(e.date.slice(0, 4)), month: Number(e.date.slice(5, 7)) - 1, serviceId: e.serviceId,
      name: sv?.name || e.name || 'Ostalo', payerId: sv?.payerId ?? PRIVATE, qty: Number(e.qty) || 0, amount: Number(e.amount) || 0, source: 'entry',
    });
  }
  for (const o of s.opening) {
    const sv = svc(o.serviceId);
    out.push({
      year: Number(o.year), month: o.month === null || o.month === '' || o.month === undefined ? null : Number(o.month),
      serviceId: o.serviceId, name: sv?.name || o.name || 'Ostalo', payerId: sv?.payerId ?? PRIVATE,
      qty: Number(o.qty) || 0, amount: Number(o.amount) || 0, source: 'opening',
    });
  }
  return out;
}

export function yearsWithData(records) {
  return [...new Set(records.map((r) => r.year))].filter(Boolean).sort((a, b) => b - a);
}

export function sumBy(records, keyFn) {
  const m = new Map();
  for (const r of records) {
    const k = keyFn(r);
    const cur = m.get(k) || { key: k, qty: 0, amount: 0, name: r.name };
    cur.qty += r.qty;
    cur.amount = round2(cur.amount + r.amount);
    m.set(k, cur);
  }
  return [...m.values()];
}

export const totals = (records) => ({
  qty: records.reduce((a, r) => a + r.qty, 0),
  amount: round2(records.reduce((a, r) => a + r.amount, 0)),
});
