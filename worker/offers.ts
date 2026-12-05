/**
 * Angebote: Beträge, PDF und E-Mail. Die Daten liegen im Portal-Durable-Object
 * (worker/portal.ts), Preise und Pakete kommen aus src/data/packages.json.
 */
import packages from '../src/data/packages.json';
import site from '../src/data/site.json';
import { Pdf, wrap, textWidth } from './pdf';
import { BELEHRUNG, FORMULAR, FRUEHSTART } from '../src/config/widerruf';

export type Item = { title: string; desc: string; qty: number; unit: string; price: number };
export type Offer = Record<string, any> & { items: Item[] };

export const VAT = (packages as any).vat as { mode: string; rate: number };
export const SMALL_BUSINESS = /klein/i.test(VAT?.mode ?? '');
export const VAT_RATE = SMALL_BUSINESS ? 0 : Number(VAT?.rate ?? 19);
export const UNITS = ['pauschal', 'Monat', 'Stunde', 'Stück', 'Tag'];
/** Monatliche Positionen: Preis pro Monat, Menge = Mindestlaufzeit in Monaten. */
export const lineTotal = (i: Item) => (i.unit === 'Monat' ? i.price : Math.round(i.qty * i.price));

/** „1.290 €“ → 129000 (Cent) */
export const cents = (price: string) => {
  const m = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/.exec(price ?? '');
  return m ? Number(m[1].replace(/\./g, '')) * 100 + Number((m[2] ?? '0').padEnd(2, '0')) : 0;
};
export const eur = (c: number) =>
  (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

/** Auswahlliste fürs Studio: alle Pakete und Extras mit Preis. */
export function catalog() {
  const out: { group: string; slug: string; title: string; desc: string; unit: string; price: number }[] = [];
  for (const g of (packages as any).groups) {
    for (const i of g.items ?? []) {
      if (!i.price) continue;
      out.push({
        group: g.title,
        slug: i.slug,
        title: `${g.title}: ${i.title}`,
        desc: [i.footnote, ...(i.includes ?? []).slice(0, 6)].filter(Boolean).join(' · '),
        unit: /monat/i.test(i.unit ?? '') ? 'Monat' : 'pauschal',
        price: cents(i.price),
      });
    }
    for (const x of g.extras ?? []) {
      if (!x.price) continue;
      out.push({ group: g.title, slug: `${g.slug}-${x.title}`, title: `${g.title}: ${x.title}`, desc: (x.items ?? []).slice(0, 4).join(' · '), unit: /monat/i.test(x.unit ?? '') ? 'Monat' : 'pauschal', price: cents(x.price) });
    }
  }
  return out;
}

export function totals(o: Offer) {
  const part = (monthly: boolean) => {
    const items = o.items.filter((i) => (i.unit === 'Monat') === monthly);
    const sum = items.reduce((s, i) => s + lineTotal(i), 0);
    const discount = Math.round((sum * (Number(o.discount) || 0)) / 100);
    const net = sum - discount;
    const vat = Math.round((net * VAT_RATE) / 100);
    return { count: items.length, sum, discount, net, vat, gross: net + vat };
  };
  return { once: part(false), monthly: part(true) };
}

const fmtDate = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });
export const fmtDateTime = (t: number) =>
  new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Berlin' }) + ' Uhr';
export const validUntil = (o: Offer) => (o.sent || Date.now()) + (Number(o.valid_days) || 30) * 86_400_000;
const person = (site as any).person;
const contact = (site as any).contact;
const plural: Record<string, string> = { Monat: 'Monate', Stunde: 'Stunden', Stück: 'Stück', Tag: 'Tage' };
const qtyLabel = (i: Item) => (i.unit === 'pauschal' ? 'pauschal' : i.unit === 'Monat' ? `mind. ${String(i.qty).replace('.', ',')} ${i.qty === 1 ? 'Monat' : 'Monate'}` : `${String(i.qty).replace('.', ',')} ${i.qty === 1 ? i.unit : plural[i.unit] ?? i.unit}`);

/* ---------- PDF ------------------------------------------------------------ */
export function offerPdf(o: Offer): Uint8Array {
  o = { ...o, number: o.number || 'Entwurf' };
  const pdf = new Pdf();
  const L = 56, R = pdf.width - 56, ORANGE: [number, number, number] = [255, 80, 28], SOFT: [number, number, number] = [92, 92, 87];
  let y = 0;
  const header = (first: boolean) => {
    pdf.rect(0, 0, pdf.width, 6, ORANGE);
    pdf.text(L, 52, 'NullAchtNö', 20, { bold: true });
    pdf.text(L + textWidth('NullAchtNö', 20, true), 52, '.', 20, { bold: true, color: ORANGE });
    const a = person.address;
    const right = [person.name, a.street, `${a.zip} ${a.city}`, contact.email, 'damian-demsky.de'];
    right.forEach((t, i) => pdf.text(R, 40 + i * 12, t, 8.5, { align: 'right', color: SOFT }));
    y = first ? 130 : 110;
  };
  const footer = (n: number, total: number) => {
    pdf.line(L, 800, R, 800);
    pdf.text(L, 814, `${person.name} · ${person.address.street} · ${person.address.zip} ${person.address.city}${person.vatId ? ' · USt-IdNr. ' + person.vatId : ''}`, 7.5, { color: SOFT });
    pdf.text(R, 814, `Angebot ${o.number} · Seite ${n} von ${total}`, 7.5, { align: 'right', color: SOFT });
  };
  const need = (h: number) => { if (y + h > 780) { pdf.addPage(); header(false); } };

  header(true);
  pdf.text(L, y - 14, `${person.name} · ${person.address.street} · ${person.address.zip} ${person.address.city}`, 7, { color: SOFT });
  pdf.line(L, y - 10, L + 250, y - 10, 0.4);
  const to = [o.company, o.client, ...(String(o.address || '').split(/\r?\n/))].filter((s) => s && s.trim());
  to.forEach((t, i) => pdf.text(L, y + 6 + i * 13, t, 10));
  const meta: [string, string][] = [['Angebot', o.number], ['Datum', fmtDate(o.sent || Date.now())], ['Gültig bis', fmtDate(validUntil(o))]];
  meta.forEach(([k, v], i) => { pdf.text(R - 110, y + 6 + i * 13, k, 9, { color: SOFT }); pdf.text(R, y + 6 + i * 13, v, 9, { bold: true, align: 'right' }); });
  y += Math.max(to.length, 3) * 13 + 40;

  pdf.text(L, y, o.title || 'Angebot', 18, { bold: true });
  y += 22;
  if (o.intro) for (const l of wrap(o.intro, 10, R - L)) { need(14); pdf.text(L, y, l, 10); y += 14; }
  y += 14;

  const cQty = R - 190, cPrice = R - 95;
  const tableHead = () => {
    pdf.rect(L, y - 11, R - L, 18, [232, 228, 219]);
    pdf.text(L + 6, y + 1, 'Pos.', 8.5, { bold: true });
    pdf.text(L + 34, y + 1, 'Leistung', 8.5, { bold: true });
    pdf.text(cQty + 40, y + 1, 'Menge', 8.5, { bold: true, align: 'right' });
    pdf.text(cPrice, y + 1, 'Einzelpreis', 8.5, { bold: true, align: 'right' });
    pdf.text(R - 6, y + 1, 'Gesamt', 8.5, { bold: true, align: 'right' });
    y += 22;
  };
  tableHead();
  o.items.forEach((it, i) => {
    const tl = wrap(it.title, 10, cQty - L - 70, true);
    const dl = it.desc ? wrap(it.desc, 8.5, cQty - L - 70) : [];
    const h = tl.length * 13 + dl.length * 11 + 10;
    if (y + h > 780) { pdf.addPage(); header(false); tableHead(); }
    pdf.text(L + 6, y, String(i + 1), 10, { color: SOFT });
    tl.forEach((l, k) => pdf.text(L + 34, y + k * 13, l, 10, { bold: true }));
    dl.forEach((l, k) => pdf.text(L + 34, y + tl.length * 13 + k * 11, l, 8.5, { color: SOFT }));
    pdf.text(cQty + 40, y, qtyLabel(it), 9.5, { align: 'right' });
    pdf.text(cPrice, y, eur(it.price), 9.5, { align: 'right' });
    pdf.text(R - 6, y, eur(lineTotal(it)) + (it.unit === 'Monat' ? ' / Mon.' : ''), 9.5, { align: 'right' });
    y += h;
    pdf.line(L, y - 8, R, y - 8, 0.3);
  });

  const t = totals(o);
  const block = (label: string, p: ReturnType<typeof totals>['once'], suffix: string) => {
    if (!p.count) return;
    need(110);
    y += 6;
    const row = (k: string, v: string, bold = false, size = 9.5) => { pdf.text(R - 250, y, k, size, { bold, color: bold ? undefined : SOFT }); pdf.text(R - 6, y, v, size, { bold, align: 'right' }); y += size + 5; };
    pdf.text(R - 250, y, label, 8, { bold: true, color: ORANGE }); y += 13;
    if (p.discount) { row('Zwischensumme', eur(p.sum) + suffix); row(`Rabatt ${String(o.discount).replace('.', ',')} %`, '– ' + eur(p.discount) + suffix); }
    row(SMALL_BUSINESS ? 'Gesamtbetrag' : 'Summe netto', eur(p.net) + suffix, SMALL_BUSINESS);
    if (!SMALL_BUSINESS) {
      row(`zzgl. ${VAT_RATE} % USt`, eur(p.vat) + suffix);
      pdf.line(R - 250, y - 6, R, y - 6, 0.8, [23, 23, 23]);
      y += 9;
      row('Gesamt brutto', eur(p.gross) + suffix, true, 11);
    }
  };
  block(t.monthly.count ? 'EINMALIG' : 'SUMME', t.once, '');
  block('MONATLICH', t.monthly, ' / Mon.');

  y += 14;
  const notes = [
    SMALL_BUSINESS ? 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.' : `Alle Preise netto zzgl. ${VAT_RATE} % Umsatzsteuer, der Bruttobetrag ist oben ausgewiesen.`,
    `Dieses Angebot ist gültig bis ${fmtDate(validUntil(o))}.`,
    o.terms || '',
    'Du kannst das Angebot online über deinen Link annehmen oder mir einfach antworten.',
  ].filter(Boolean);
  for (const n of notes) for (const l of wrap(n, 8.5, R - L)) { need(12); pdf.text(L, y, l, 8.5, { color: SOFT }); y += 12; }
  if ((o.status === 'angenommen' || o.status === 'widerrufen') && o.accepted) {
    y += 10; need(30);
    pdf.text(L, y, `Angenommen am ${fmtDate(o.accepted)} von ${o.accepted_name}.`, 10, { bold: true, color: [31, 122, 77] });
    if (o.early_start) { y += 14; for (const l of wrap('Der Kunde hat verlangt, dass vor Ablauf der Widerrufsfrist mit der Leistung begonnen wird.', 8.5, R - L)) { need(12); pdf.text(L, y, l, 8.5, { color: SOFT }); y += 12; } }
  }
  // Privatkunden: Widerrufsbelehrung und Muster-Widerrufsformular auf eigener Seite
  if (!o.b2b) {
    pdf.addPage(); header(false);
    pdf.text(L, y, 'Widerrufsbelehrung', 15, { bold: true }); y += 12;
    pdf.text(L, y + 4, 'Gilt für Verbraucher. Für Unternehmer besteht kein gesetzliches Widerrufsrecht.', 8.5, { color: SOFT }); y += 22;
    for (const sec of BELEHRUNG) {
      need(30); pdf.text(L, y, sec.h, 10.5, { bold: true }); y += 15;
      for (const para of sec.p) { for (const l of wrap(para, 9, R - L)) { need(12); pdf.text(L, y, l, 9); y += 12; } y += 6; }
      y += 6;
    }
    need(160); y += 8;
    pdf.text(L, y, 'Muster-Widerrufsformular', 10.5, { bold: true }); y += 15;
    for (const para of FORMULAR) { for (const l of wrap(para, 9, R - L)) { need(12); pdf.text(L, y, l, 9); y += 12; } y += 4; }
  }
  pdf.pages.forEach((p, i) => { pdf.cur = p; footer(i + 1, pdf.pages.length); });
  return pdf.build(`Angebot ${o.number}`);
}

/* ---------- E-Mail --------------------------------------------------------- */
const escHtml = (s: string) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function offerMail(o: Offer, link: string, message: string) {
  const t = totals(o);
  const sumLine = [
    t.once.count ? `${eur(SMALL_BUSINESS ? t.once.net : t.once.gross)}${SMALL_BUSINESS ? '' : ' brutto'}${t.monthly.count ? ' einmalig' : ''}` : '',
    t.monthly.count ? `${eur(SMALL_BUSINESS ? t.monthly.net : t.monthly.gross)}${SMALL_BUSINESS ? '' : ' brutto'} pro Monat` : '',
  ].filter(Boolean).join(' und ');
  const hello = `Hallo ${o.client || ''}`.trim() + ',';
  const body = message?.trim() || `danke für deine Anfrage. Hier ist mein Angebot für „${o.title}“.`;
  const text = `${hello}\n\n${body}\n\nAngebot ${o.number}: ${sumLine}\nGültig bis ${fmtDate(validUntil(o))}\n\nHier kannst du es ansehen, als PDF laden und annehmen:\n${link}\n\nViele Grüße\n${person.name}\n${contact.email} · damian-demsky.de`;
  const html = `<!doctype html><html lang="de"><body style="margin:0;background:#f5f3ee;font-family:Helvetica,Arial,sans-serif;color:#171717">
<div style="max-width:560px;margin:0 auto;padding:28px 20px">
<p style="font-size:22px;font-weight:800;margin:0 0 24px">NullAchtNö<span style="color:#ff501c">.</span></p>
<div style="background:#fff;border:1px solid #d4d1c9;border-radius:4px;padding:24px">
<p style="margin:0 0 14px">${escHtml(hello)}</p>
<p style="margin:0 0 18px;white-space:pre-line">${escHtml(body)}</p>
<p style="margin:0;font-size:13px;color:#5c5c57">Angebot ${escHtml(o.number)}</p>
<p style="margin:2px 0 4px;font-size:20px;font-weight:700">${escHtml(o.title)}</p>
<p style="margin:0 0 20px;font-size:15px">${escHtml(sumLine)} · gültig bis ${fmtDate(validUntil(o))}</p>
<a href="${escHtml(link)}" style="display:inline-block;background:#ff501c;color:#171717;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:4px">Angebot ansehen →</a>
<p style="margin:18px 0 0;font-size:13px;color:#5c5c57">Dort kannst du es auch als PDF herunterladen und direkt annehmen.</p>
</div>
<p style="font-size:13px;color:#5c5c57;margin:20px 0 0">Viele Grüße<br>${escHtml(person.name)}<br>${escHtml(contact.email)} · damian-demsky.de</p>
</div></body></html>`;
  return { subject: `Dein Angebot ${o.number}: ${o.title}`.slice(0, 200), text, html };
}

export function acceptMail(o: Offer, link: string) {
  const hello = `Hallo ${o.accepted_name || o.client || ''}`.trim() + ',';
  const lines = [
    hello, '',
    `danke! Du hast mein Angebot ${o.number} („${o.title}“) am ${fmtDate(o.accepted)} angenommen. Im Anhang findest du es noch einmal als PDF.`,
    '',
    o.b2b ? '' : o.early_start
      ? `Du hast verlangt, dass ich schon vor Ablauf der Widerrufsfrist anfange:\n„${FRUEHSTART}“\n`
      : 'Ich fange nach Ablauf der 14-tägigen Widerrufsfrist an. Wenn es schneller gehen soll, sag mir kurz Bescheid.\n',
    o.b2b ? '' : `Deine Widerrufsbelehrung und das Muster-Widerrufsformular stehen im PDF. Widerrufen kannst du auch direkt auf deiner Angebotsseite:\n${link}\n`,
    'Ich melde mich mit den nächsten Schritten.', '',
    'Viele Grüße', person.name, `${contact.email} · damian-demsky.de`,
  ].filter((l, i, a) => !(l === '' && a[i - 1] === ''));
  return { subject: `Bestätigung: Angebot ${o.number} angenommen`.slice(0, 200), text: lines.join('\n') };
}

/** Eingangsbestätigung nach § 356a Abs. 4 BGB: Inhalt des Widerrufs plus Datum und Uhrzeit des Eingangs. */
export function withdrawalMail(name: string, contract: string, at: number, note: string) {
  const text = `Hallo ${name},\n\nhiermit bestätige ich den Eingang deines Widerrufs.\n\nEingegangen am: ${fmtDateTime(at)}\nName: ${name}\nVertrag: ${contract}\nErklärung: Widerruf des Vertrags${note ? '\nDeine Nachricht: ' + note : ''}\n\nOb und in welchem Umfang der Widerruf wirksam ist, prüfe ich noch und melde mich bei dir.\n\nViele Grüße\n${person.name}\n${person.address.street}, ${person.address.zip} ${person.address.city}\n${contact.email}`;
  return { subject: `Eingangsbestätigung deines Widerrufs (${contract})`.slice(0, 200), text };
}

export type MailEnv = { RESEND_API_KEY?: string; CONTACT_FROM?: string; CONTACT_TO?: string; OFFER_FROM?: string };
export const mailReady = (env: MailEnv) => !!(env.RESEND_API_KEY && (env.OFFER_FROM || env.CONTACT_FROM));

export async function sendMail(env: MailEnv, msg: { to: string[]; subject: string; text: string; html?: string; reply_to?: string; bcc?: string[]; attachments?: { filename: string; content: string }[] }) {
  if (!mailReady(env)) return { ok: false, error: 'Der Mailversand ist noch nicht eingerichtet.' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.OFFER_FROM || env.CONTACT_FROM, ...msg }),
    });
    if (!res.ok) {
      console.error('Resend', res.status, await res.text().catch(() => ''));
      return { ok: false, error: 'Der Mailversand ist fehlgeschlagen.' };
    }
    return { ok: true };
  } catch (e) {
    console.error(e);
    return { ok: false, error: 'Der Mailversand ist fehlgeschlagen.' };
  }
}

export const base64 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
