// Printable documents (A4): invoice and sistematski nalaz. Print -> "Spremi kao PDF".
import { html, raw, esc, money, fmtDate, fmtTime, $ } from './util.js';
import { itemQty, itemAmount, invoiceDescription } from './model.js';

const lines = (s) => raw(String(s || '').split('\n').map(esc).join('<br>'));
const blockLines = (s) => raw(String(s || '').split('\n').filter(Boolean).map((l) => `<div>${esc(l)}</div>`).join(''));

// "2026-12-07T19:00" -> "07.12.26." (as on the old Word invoices)
const shortDate = (iso) => { const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}.${m}.${y.slice(2)}.`; };

export function invoiceDoc(inv) {
  const issuer = inv.issuer;
  const company = inv.company || {};
  const total = inv.items.reduce((s, it) => s + itemAmount(it), 0);
  const heading = [issuer.practiceName, issuer.doctorName].filter(Boolean).join(' ');
  return html`
  <article class="doc doc-invoice">
    <header class="inv-issuer">
      <strong>${heading}</strong>
      ${issuer.address ? html`<div>${issuer.address}</div>` : ''}
      ${issuer.city ? html`<div>${issuer.city}</div>` : ''}
      ${issuer.oib ? html`<div>OIB: ${issuer.oib}</div>` : ''}
    </header>

    <div class="inv-buyer">
      <strong>${company.name}</strong>
      ${blockLines(company.address)}
      ${company.vatId ? html`<div>${company.vatId}</div>` : ''}
    </div>

    <h1 class="inv-title">Račun br. <b>${inv.number}</b></h1>

    <div class="inv-meta">
      <div>Datum i vrijeme izdavanja računa: ${shortDate(inv.issuedAt)} u ${fmtTime(inv.issuedAt)}</div>
      <div>Mjesto izdavanja računa: ${inv.place}</div>
    </div>

    <table class="inv-table">
      <colgroup><col class="c-no"><col class="c-svc"><col><col><col><col><col class="c-amt"></colgroup>
      <thead>
        <tr><th>R.<br>br.</th><th class="l">Usluga</th><th>J. mj.</th><th>Količina</th><th>Cijena (€)</th><th>PDV</th><th>Iznos (€)</th></tr>
      </thead>
      <tbody>
        ${inv.items.map((it, i) => html`
          <tr>
            <td>${i + 1}</td>
            <td class="l">${it.lineText}${inv.items.length > 1 && it.name !== it.lineText ? html` (${it.name})` : ''}</td>
            <td>${it.unit || 'kom'}</td>
            <td><b>${itemQty(it)}</b></td>
            <td>${money(it.price)}</td>
            <td>0,00 %</td>
            <td><b>${money(itemAmount(it))}</b></td>
          </tr>`)}
      </tbody>
    </table>

    <table class="inv-totals">
      <tr><td>Ukupan iznos:</td><td><b>${money(total)}</b></td></tr>
      <tr><td>Iznos poreza:</td><td>0,00</td></tr>
      <tr class="grand"><td>Ukupan iznos za naplatu:</td><td>${money(total)}</td></tr>
    </table>

    <div class="inv-text">
      <p class="tight">Način plaćanja: ${issuer.paymentMethod}.</p>
      <p class="indent">Opis izvršene usluge: ${invoiceDescription(inv)}</p>
      ${inv.note ? html`<p>${lines(inv.note)}</p>` : ''}
      ${company.vatNote ? html`<p class="gap">${company.vatNote}</p>` : ''}
      <p class="gap">
        Uplatu izvršiti na račun:<br>
        ${issuer.bank}<br>
        ${issuer.bankAddress}<br>
        IBAN: ${issuer.iban}
      </p>
    </div>

    <div class="inv-sign">
      <div>${issuer.signature}</div>
      ${issuer.signatureImage ? html`<img src="${issuer.signatureImage}" alt="">` : ''}
      ${issuer.signatureCode ? html`<div class="code">${issuer.signatureCode}</div>` : ''}
    </div>
  </article>`;
}

export function reportDoc(rep, issuer) {
  const section = (label, text) => (text ? html`<section class="rep-sec"><h3>${label}</h3><p>${lines(text)}</p></section>` : '');
  return html`
  <article class="doc doc-report">
    <header class="rep-head">
      <div class="rep-practice">${issuer.practiceName.toUpperCase()}</div>
      <div class="rep-doctor">${issuer.reportSignature}</div>
    </header>
    <table class="rep-patient">
      <tr><td>Pacijent: <strong>${rep.name}</strong></td><td>Datum pregleda: <strong>${fmtDate(rep.date)}</strong></td></tr>
      <tr><td>Adresa: ${rep.address}</td><td>Telefon: ${rep.phone}</td></tr>
      <tr><td>Spol: Ž</td><td>Datum rođenja: ${rep.dob}</td></tr>
    </table>
    <h2 class="rep-title">${rep.title || 'GINEKOLOŠKI PREGLED, UZV i PAPA test'}</h2>
    ${section('Anamneza', rep.anamneza)}
    ${section('Ginekološki status', rep.status)}
    ${section('UZV', rep.uzv)}
    ${section('PAPA test', rep.papa)}
    ${section('Dg.', rep.dg)}
    ${section('Preporuka', rep.preporuka)}
    <div class="doc-sign">
      ${issuer.reportSignature}<br>
      <span class="muted">${issuer.reportSignatureTitle}</span>
    </div>
    <footer class="rep-foot">
      ${issuer.city}, ${issuer.address}${issuer.phone ? html`, tel: ${issuer.phone}` : ''}${issuer.email ? html`, e-mail: ${issuer.email}` : ''}<br>
      ${issuer.reportFooterNote}
    </footer>
  </article>`;
}

// Prints one document. Chrome/Safari use document.title as the suggested PDF file name.
export function printDoc(docHtml, fileTitle) {
  const root = $('#print-root');
  root.innerHTML = String(docHtml);
  const prev = document.title;
  document.title = fileTitle;
  document.body.classList.add('printing');
  const done = () => {
    document.title = prev;
    document.body.classList.remove('printing');
    root.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
}

// Scales an A4 document to fit a preview box.
export function fitPaper(el) {
  if (!el) return;
  const set = () => el.style.setProperty('--s', String(el.clientWidth / 793.7));
  set();
  const ro = new ResizeObserver(() => { if (el.isConnected) set(); else ro.disconnect(); });
  ro.observe(el);
}
