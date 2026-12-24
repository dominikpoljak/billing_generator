// Stacked bar chart in plain SVG with hover tooltips and a table view.
import { html, esc, eur, int } from './util.js';

// Validated categorical palette (fixed order, never cycled). Slot 8 = "Ostalo".
export const SERIES_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#9a9a9a'];

/**
 * categories: string[]; series: [{ name, color, values: number[], qty?: number[] }]
 */
export function stackedBars(el, { categories, series, height = 280, valueFmt = eur }) {
  const W = Math.max(el.clientWidth || 720, 320);
  const H = height;
  const m = { t: 12, r: 8, b: 28, l: 64 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const stackTotals = categories.map((_, i) => series.reduce((a, s) => a + (s.values[i] || 0), 0));
  const maxV = niceMax(Math.max(1, ...stackTotals));
  const band = iw / categories.length;
  const bw = Math.min(44, band * 0.62);
  const y = (v) => m.t + ih - (v / maxV) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxV);

  let bars = '';
  categories.forEach((cat, i) => {
    const x = m.l + band * i + (band - bw) / 2;
    let acc = 0;
    const segs = series.map((s) => ({ s, v: s.values[i] || 0 })).filter((d) => d.v > 0);
    segs.forEach((d, j) => {
      const y0 = y(acc);
      const y1 = y(acc + d.v);
      acc += d.v;
      const gap = j > 0 ? 2 : 0; // 2px surface gap between stacked segments
      const h = Math.max(0, y0 - y1 - gap);
      const top = j === segs.length - 1;
      const r = top ? Math.min(4, h, bw / 2) : 0;
      bars += pathRect(x, y1, bw, h, r, d.s.color);
    });
    // Hit target: the whole column, bigger than the marks.
    bars += `<rect class="hit" x="${m.l + band * i}" y="${m.t}" width="${band}" height="${ih}" data-i="${i}" fill="transparent"/>`;
  });

  const grid = ticks.map((t) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" class="grid${t === 0 ? ' base' : ''}"/><text x="${m.l - 10}" y="${y(t) + 4}" class="axis" text-anchor="end">${esc(compact(t))}</text>`).join('');
  const labels = categories.map((c, i) => `<text x="${m.l + band * i + band / 2}" y="${H - 8}" class="axis" text-anchor="middle">${esc(c)}</text>`).join('');

  const legend = series.length > 1
    ? html`<div class="legend">${series.map((s) => html`<span><i style="background:${s.color}"></i>${s.name}</span>`)}</div>` : '';

  el.innerHTML = `${legend}<div class="chart-wrap"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafikon">${grid}${bars}${labels}</svg><div class="tooltip" hidden></div></div>`;

  const tip = el.querySelector('.tooltip');
  el.querySelectorAll('.hit').forEach((hit) => {
    const i = Number(hit.dataset.i);
    hit.addEventListener('mouseenter', () => {
      const rows = series.filter((s) => s.values[i]).map((s) => html`<div class="tt-row"><i style="background:${s.color}"></i><span>${s.name}</span><b>${valueFmt(s.values[i])}</b>${s.qty ? html`<small>${int(s.qty[i])}×</small>` : ''}</div>`);
      tip.innerHTML = String(html`<div class="tt-title">${categories[i]}</div>${rows.length ? rows : html`<div class="muted">Nema podataka</div>`}<div class="tt-total">Ukupno <b>${valueFmt(stackTotals[i])}</b></div>`);
      tip.hidden = false;
      const x = m.l + band * i + band / 2;
      const left = Math.min(Math.max(x - 130, 0), W - 260);
      tip.style.left = `${left}px`;
      tip.style.top = `${Math.max(0, y(stackTotals[i]) - 12)}px`;
      hit.classList.add('on');
    });
    hit.addEventListener('mouseleave', () => { tip.hidden = true; hit.classList.remove('on'); });
  });
}

function pathRect(x, y, w, h, r, fill) {
  if (h <= 0) return '';
  if (!r) return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
  // Rounded top only; bottom stays anchored to the baseline.
  return `<path d="M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z" fill="${fill}"/>`;
}

function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const f of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (f * p >= v) return f * p;
  return 10 * p;
}

function compact(v) {
  if (v >= 1000) return `${(v / 1000).toLocaleString('hr-HR', { maximumFractionDigits: 1 })}k €`;
  return `${Math.round(v)} €`;
}

export function chartTable(categories, series, valueFmt = eur) {
  return html`
    <table class="tbl compact">
      <thead><tr><th></th>${series.map((s) => html`<th class="num">${s.name}</th>`)}<th class="num">Ukupno</th></tr></thead>
      <tbody>${categories.map((c, i) => html`<tr><td>${c}</td>${series.map((s) => html`<td class="num">${s.values[i] ? valueFmt(s.values[i]) : '–'}</td>`)}<td class="num"><b>${valueFmt(series.reduce((a, s) => a + (s.values[i] || 0), 0))}</b></td></tr>`)}</tbody>
    </table>`;
}
