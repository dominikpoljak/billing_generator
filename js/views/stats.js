// Pregled: KPI tiles, monthly stacked chart by service, breakdowns.
import { html, eur, int, MONTHS_SHORT, MONTHS, thisYear, round2 } from '../util.js';
import { allRecords, yearsWithData, sumBy, totals } from '../stats.js';
import { stackedBars, chartTable, SERIES_COLORS } from '../chart.js';
import { payerName } from '../model.js';
import { emptyState, icon } from '../ui.js';

let selected = null; // year or 'all'

export function renderStats(root, { state }) {
  const recs = allRecords(state);
  const years = yearsWithData(recs);
  if (!years.includes(thisYear())) years.unshift(thisYear());
  if (selected === null || (selected !== 'all' && !years.includes(selected))) selected = thisYear();
  const all = selected === 'all';
  const inScope = all ? recs : recs.filter((r) => r.year === selected);

  // Fixed color per service, by its position in the service list (color follows the entity).
  const order = state.services.map((s) => s.id);
  const colorOf = (id) => {
    const i = order.indexOf(id);
    return i >= 0 && i < 7 ? SERIES_COLORS[i] : SERIES_COLORS[7];
  };
  const seriesKey = (r) => {
    const i = order.indexOf(r.serviceId);
    return i >= 0 && i < 7 ? r.serviceId : 'other';
  };

  const t = totals(inScope);
  const unpaid = state.invoices.filter((i) => !i.paidAt && !i.cancelled && (all || i.year === selected));
  const unpaidSum = round2(unpaid.reduce((a, i) => a + i.total, 0));

  let catLabels; let catOf;
  if (all) {
    catLabels = [...years].sort((a, b) => a - b).map(String);
    catOf = (r) => catLabels.indexOf(String(r.year));
  } else {
    const hasUnassigned = inScope.some((r) => r.month === null);
    catLabels = [...(hasUnassigned ? ['prije'] : []), ...MONTHS_SHORT];
    catOf = (r) => (r.month === null ? 0 : r.month + (hasUnassigned ? 1 : 0));
  }
  const groups = sumBy(inScope, seriesKey);
  const seriesIds = order.filter((id) => groups.some((g) => g.key === id));
  if (groups.some((g) => g.key === 'other')) seriesIds.push('other');
  const series = seriesIds.map((id) => {
    const values = catLabels.map(() => 0);
    const qty = catLabels.map(() => 0);
    inScope.filter((r) => seriesKey(r) === id).forEach((r) => {
      const c = catOf(r);
      values[c] = round2(values[c] + r.amount);
      qty[c] += r.qty;
    });
    const name = id === 'other' ? 'Ostalo' : state.services.find((s) => s.id === id)?.name;
    return { name, color: colorOf(id === 'other' ? null : id), values, qty };
  });

  // KPI context
  const monthsElapsed = all ? null : selected === thisYear() ? new Date().getMonth() + 1 : 12;
  const avgMonth = monthsElapsed ? t.amount / monthsElapsed : null;
  const prevYearSamePeriod = !all && selected === thisYear()
    ? totals(recs.filter((r) => r.year === selected - 1 && r.month !== null && r.month < monthsElapsed)).amount : null;
  const thisMonth = !all && selected === thisYear() ? totals(inScope.filter((r) => r.month === new Date().getMonth())).amount : null;
  const best = !all ? catLabels.map((c, i) => ({ c, i, v: series.reduce((a, s) => a + s.values[i], 0) })).filter((x) => x.c !== 'prije').sort((a, b) => b.v - a.v)[0] : null;

  const byService = sumBy(inScope, (r) => r.serviceId || r.name).sort((a, b) => b.amount - a.amount);
  const byPayer = sumBy(inScope, (r) => r.payerId).sort((a, b) => b.amount - a.amount);
  const bySource = sumBy(inScope, (r) => r.source);
  const srcLabel = { invoice: 'Računi', entry: 'Evidencija', opening: 'Početno stanje' };

  root.innerHTML = String(html`
    <div class="page-head">
      <div><h1>Pregled</h1><p class="page-sub">Prihodi i usluge ${all ? 'kroz sve godine' : `u ${selected}. godini`}</p></div>
      <div class="seg" role="tablist">
        ${years.map((y) => html`<button class="${selected === y ? 'on' : ''}" data-year="${y}">${y}</button>`)}
        <button class="${all ? 'on' : ''}" data-year="all">Sve godine</button>
      </div>
    </div>

    ${recs.length === 0 ? emptyState('Još nema podataka. Napravi prvi račun, upiši uslugu u Evidenciju ili dodaj početno stanje u Postavkama.', html`<a class="btn primary" href="#/racuni/novi">${icon('plus')}Novi račun</a>`, 'chart') : html`
    <div class="tiles">
      <div class="tile hero"><span class="tile-label">${icon('euro')}Ukupno ${all ? 'sve godine' : `${selected}.`}</span><span class="tile-value">${eur(t.amount)}</span>
        ${prevYearSamePeriod ? html`<span class="tile-sub">${pct(prevYearSamePeriod, t.amount)} u odnosu na isto razdoblje ${selected - 1}.</span>` : ''}</div>
      ${thisMonth !== null ? html`<div class="tile"><span class="tile-label">${icon('calendar')}Ovaj mjesec</span><span class="tile-value">${eur(thisMonth)}</span><span class="tile-sub">${MONTHS[new Date().getMonth()]} ${selected}.</span></div>` : ''}
      ${avgMonth !== null ? html`<div class="tile"><span class="tile-label">${icon('trend')}Prosjek po mjesecu</span><span class="tile-value">${eur(avgMonth)}</span>${best && best.v ? html`<span class="tile-sub">Najbolji: ${MONTHS[MONTHS_SHORT.indexOf(best.c)]} <span class="nowrap">(${eur(best.v)})</span></span>` : ''}</div>` : ''}
      <div class="tile"><span class="tile-label">${icon('users')}Usluga / pacijentica</span><span class="tile-value">${int(t.qty)}</span><span class="tile-sub">${all ? 'ukupno' : `u ${selected}.`}</span></div>
      <a class="tile link ${unpaid.length ? 'warn' : 'ok'}" href="#/racuni"><span class="tile-label">${icon('clock')}Nenaplaćeni računi</span><span class="tile-value">${eur(unpaidSum)}</span><span class="tile-sub">${unpaid.length ? `${unpaid.length} ${unpaid.length === 1 ? 'račun čeka' : 'računa čeka'} uplatu →` : 'Sve je plaćeno ✓'}</span></a>
    </div>

    <section class="card chart-card">
      <div class="card-head"><h2>${all ? 'Prihod po godinama' : `Prihod po mjesecima – ${selected}.`}</h2><span class="muted small">Prijeđi mišem preko stupca za detalje</span></div>
      <div id="chart"></div>
      <details><summary>Prikaži kao tablicu</summary>${chartTable(catLabels, series)}</details>
      ${!all && catLabels[0] === 'prije' ? html`<p class="muted small">„prije“ = početno stanje bez točnog mjeseca.</p>` : ''}
    </section>

    <div class="two-col">
      <section class="card">
        <h2>Po uslugama</h2>
        <table class="tbl">
          <thead><tr><th>Usluga</th><th class="num">Broj</th><th class="num">Iznos</th><th class="num">Udio</th></tr></thead>
          <tbody>${byService.map((g) => html`<tr><td><span class="dot" style="background:${colorOf(g.key)}"></span>${g.name}</td><td class="num">${int(g.qty)}</td><td class="num">${eur(g.amount)}</td><td class="num">${shareCell(g.amount, t.amount, colorOf(g.key))}</td></tr>`)}</tbody>
        </table>
      </section>
      <section class="card">
        <h2>Tko plaća</h2>
        <table class="tbl">
          <thead><tr><th>Naručitelj</th><th class="num">Broj</th><th class="num">Iznos</th><th class="num">Udio</th></tr></thead>
          <tbody>${byPayer.map((g) => html`<tr><td>${payerName(state, g.key)}</td><td class="num">${int(g.qty)}</td><td class="num">${eur(g.amount)}</td><td class="num">${shareCell(g.amount, t.amount)}</td></tr>`)}</tbody>
        </table>
        <h3 class="mt sub-h">Odakle su podaci</h3>
        <table class="tbl compact">
          <tbody>${bySource.map((g) => html`<tr><td>${srcLabel[g.key]}</td><td class="num">${int(g.qty)}</td><td class="num">${eur(g.amount)}</td></tr>`)}</tbody>
        </table>
      </section>
    </div>`}
  `);

  root.querySelectorAll('[data-year]').forEach((b) => {
    b.onclick = () => {
      selected = b.dataset.year === 'all' ? 'all' : Number(b.dataset.year);
      renderStats(root, { state });
    };
  });
  const chartEl = root.querySelector('#chart');
  if (chartEl) {
    const draw = () => stackedBars(chartEl, { categories: catLabels, series });
    draw();
    const ro = new ResizeObserver(() => { if (chartEl.isConnected) draw(); else ro.disconnect(); });
    ro.observe(chartEl);
  }
}

function share(part, whole) {
  return whole ? `${Math.round((part / whole) * 100)} %` : '–';
}

function shareCell(part, whole, color = '') {
  const p = whole ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0;
  return html`<span class="share"><span class="share-bar"><i style="width:${p.toFixed(1)}%;${color ? `background:${color}` : ''}"></i></span><span class="share-pct">${share(part, whole)}</span></span>`;
}

function pct(prev, cur) {
  if (!prev) return '';
  const d = ((cur - prev) / prev) * 100;
  return html`<span class="delta ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲ +' : '▼ '}${Math.round(d)} %</span>`;
}
