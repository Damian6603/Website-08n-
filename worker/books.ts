/**
 * Buchhaltung im Studio: Rechnungen, Ausgaben (Belege), Übersicht mit
 * Umsatzsteuer, CSV-Export. Daten liegen im Portal-Durable-Object (SQLite).
 *
 * Regeln (GoBD / § 14 UStG):
 * - Rechnungsnummern fortlaufend je Jahr (RE-JJJJ-NNN), vergeben erst beim Festschreiben.
 * - Festgeschriebene Rechnungen sind unveränderlich und nicht löschbar.
 *   Korrektur nur über eine Stornorechnung.
 * - Absenderdaten werden beim Festschreiben in die Rechnung kopiert.
 */
import site from '../src/data/site.json';
import packages from '../src/data/packages.json';
import { Pdf, wrap, textWidth } from './pdf';
import { sendMail, base64, eur, type MailEnv } from './offers';

type Row = Record<string, any>;
export type Item = { title: string; desc: string; qty: number; unit: string; price: number };

const person = (site as any).person;
const contact = (site as any).contact;
const DAY = 86_400_000;
export const INV_UNITS = ['pauschal', 'Stunde', 'Tag', 'Monat', 'Stück'];
export const CATEGORIES = [
  'Software & Abos', 'Hardware & Technik', 'Material & Druck', 'Fremdleistungen', 'Werbung & Marketing',
  'Fahrtkosten', 'Reisekosten', 'Telefon & Internet', 'Büro & Miete', 'Weiterbildung', 'Versicherungen & Beiträge', 'Bankgebühren', 'Sonstiges',
];

/* ---------- Einstellungen ------------------------------------------------- */
export type Settings = {
  company: string; owner: string; street: string; zip: string; city: string; email: string; web: string;
  taxNo: string; vatId: string; iban: string; bic: string; bank: string;
  payDays: number; vatMode: 'regel' | 'klein'; taxBasis: 'ist' | 'soll'; footer: string;
};
export function defaultSettings(): Settings {
  const a = person.address ?? {};
  return {
    company: '', owner: person.name ?? '', street: a.street ?? '', zip: a.zip ?? '', city: a.city ?? '',
    email: contact.email ?? '', web: 'damian-demsky.de', taxNo: '', vatId: person.vatId ?? '', iban: '', bic: '', bank: '',
    payDays: 14, vatMode: /klein/i.test((packages as any).vat?.mode ?? '') ? 'klein' : 'regel', taxBasis: 'ist', footer: '',
  };
}
const s = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);
export function cleanSettings(b: Row, cur: Settings): Settings {
  const out = { ...cur };
  for (const k of ['company', 'owner', 'street', 'zip', 'city', 'email', 'web', 'taxNo', 'vatId', 'bic', 'bank'] as const) if (b[k] !== undefined) out[k] = s(b[k], 160);
  if (b.iban !== undefined) out.iban = s(b.iban, 40).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})/g, '$1 ').trim();
  if (b.footer !== undefined) out.footer = s(b.footer, 600);
  if (b.payDays !== undefined) out.payDays = Math.max(0, Math.min(120, Math.round(Number(b.payDays)) || 14));
  if (b.vatMode === 'regel' || b.vatMode === 'klein') out.vatMode = b.vatMode;
  if (b.taxBasis === 'ist' || b.taxBasis === 'soll') out.taxBasis = b.taxBasis;
  return out;
}
/** Was fehlt noch, damit eine Rechnung alle Pflichtangaben hat? */
export function settingsMissing(st: Settings) {
  const miss: string[] = [];
  if (!st.owner && !st.company) miss.push('Name oder Firma');
  if (!st.street || !st.zip || !st.city) miss.push('Anschrift');
  if (!st.taxNo && !st.vatId) miss.push('Steuernummer oder USt-IdNr.');
  return miss;
}

/* ---------- Beträge -------------------------------------------------------- */
export const line = (i: Item) => Math.round((Number(i.qty) || 0) * (Number(i.price) || 0));
export function invTotals(inv: Row) {
  const items: Item[] = Array.isArray(inv.items) ? inv.items : JSON.parse(inv.items || '[]');
  const sum = items.reduce((a, i) => a + line(i), 0);
  const discount = Math.round((sum * (Number(inv.discount) || 0)) / 100);
  const net = sum - discount;
  const rate = Number(inv.vat_rate) || 0;
  const vat = Math.round((net * rate) / 100);
  return { sum, discount, net, rate, vat, gross: net + vat };
}
export const dueDate = (inv: Row) => (inv.issued || Date.now()) + (Number(inv.due_days) || 0) * DAY;
export const isOverdue = (inv: Row) => inv.status === 'offen' && inv.kind !== 'storno' && dueDate(inv) < Date.now() - DAY;

/* ---------- Datumsangaben -------------------------------------------------- */
const de = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });
const isoDe = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('.') : iso);
export function serviceText(inv: Row) {
  const f = inv.service_from, t = inv.service_to;
  if (f && t && f !== t) return `${isoDe(f)} – ${isoDe(t)}`;
  return f ? isoDe(f) : t ? isoDe(t) : '';
}
/** Leistungszeitraum um einen Monat verschieben (für Folgerechnungen). */
export function shiftMonth(iso: string, last = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 1)); // nächster Monat, 1.
  if (last) d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
}
export const monthRange = (base = new Date()) => {
  const y = base.getFullYear(), m = base.getMonth();
  const p = (n: number) => String(n).padStart(2, '0');
  const last = new Date(y, m + 1, 0).getDate();
  return { from: `${y}-${p(m + 1)}-01`, to: `${y}-${p(m + 1)}-${p(last)}` };
};

/* ---------- PDF ------------------------------------------------------------ */
const KIND: Record<string, string> = { rechnung: 'Rechnung', abschlag: 'Anzahlungsrechnung', storno: 'Stornorechnung' };
export function invoicePdf(inv: Row): Uint8Array {
  const st: Settings = inv.seller ? JSON.parse(inv.seller) : defaultSettings();
  const items: Item[] = JSON.parse(inv.items || '[]');
  const t = invTotals(inv);
  const number = inv.number || 'Entwurf';
  const pdf = new Pdf();
  const L = 56, R = pdf.width - 56;
  const ORANGE: [number, number, number] = [255, 80, 28], SOFT: [number, number, number] = [92, 92, 87];
  const sender = [st.company, st.owner].filter(Boolean);
  let y = 0;
  const header = (first: boolean) => {
    pdf.rect(0, 0, pdf.width, 6, ORANGE);
    pdf.text(L, 52, 'NullAchtNö', 20, { bold: true });
    pdf.text(L + textWidth('NullAchtNö', 20, true), 52, '.', 20, { bold: true, color: ORANGE });
    const right = [...sender, st.street, `${st.zip} ${st.city}`, st.email, st.web].filter(Boolean);
    right.forEach((x, i) => pdf.text(R, 40 + i * 12, x, 8.5, { align: 'right', color: SOFT }));
    y = first ? 140 : 120;
  };
  const need = (h: number) => { if (y + h > 740) { pdf.addPage(); header(false); } };
  header(true);
  pdf.text(L, y - 14, `${sender.join(' · ')} · ${st.street} · ${st.zip} ${st.city}`, 7, { color: SOFT });
  pdf.line(L, y - 10, L + 250, y - 10, 0.4);
  const to = [inv.company, inv.client, ...String(inv.address || '').split(/\r?\n/)].filter((x) => x && String(x).trim());
  to.forEach((x, i) => pdf.text(L, y + 6 + i * 13, x, 10));
  const meta: [string, string][] = [
    [KIND[inv.kind] ? `${KIND[inv.kind]} Nr.` : 'Rechnung Nr.', number],
    ['Rechnungsdatum', de(inv.issued || Date.now())],
    ['Leistungsdatum', serviceText(inv) || de(inv.issued || Date.now())],
  ];
  if (inv.kind !== 'storno') meta.push(['Zahlbar bis', de(dueDate(inv))]);
  meta.forEach(([k, v], i) => { pdf.text(R - 130, y + 6 + i * 13, k, 9, { color: SOFT }); pdf.text(R, y + 6 + i * 13, v, 9, { bold: true, align: 'right' }); });
  y += Math.max(to.length, meta.length) * 13 + 40;

  pdf.text(L, y, `${KIND[inv.kind] || 'Rechnung'} ${number}${inv.title ? ': ' + inv.title : ''}`.slice(0, 90), 16, { bold: true });
  y += 22;
  if (inv.intro) for (const l of wrap(inv.intro, 10, R - L)) { need(14); pdf.text(L, y, l, 10); y += 14; }
  y += 12;

  const cQty = R - 190, cPrice = R - 95;
  const head = () => {
    pdf.rect(L, y - 11, R - L, 18, [232, 228, 219]);
    pdf.text(L + 6, y + 1, 'Pos.', 8.5, { bold: true });
    pdf.text(L + 34, y + 1, 'Leistung', 8.5, { bold: true });
    pdf.text(cQty + 40, y + 1, 'Menge', 8.5, { bold: true, align: 'right' });
    pdf.text(cPrice, y + 1, 'Einzelpreis', 8.5, { bold: true, align: 'right' });
    pdf.text(R - 6, y + 1, 'Gesamt', 8.5, { bold: true, align: 'right' });
    y += 22;
  };
  head();
  items.forEach((it, i) => {
    const tl = wrap(it.title, 10, cQty - L - 70, true);
    const dl = it.desc ? wrap(it.desc, 8.5, cQty - L - 70) : [];
    const h = tl.length * 13 + dl.length * 11 + 10;
    if (y + h > 740) { pdf.addPage(); header(false); head(); }
    pdf.text(L + 6, y, String(i + 1), 10, { color: SOFT });
    tl.forEach((l, k) => pdf.text(L + 34, y + k * 13, l, 10, { bold: true }));
    dl.forEach((l, k) => pdf.text(L + 34, y + tl.length * 13 + k * 11, l, 8.5, { color: SOFT }));
    const q = it.unit === 'pauschal' ? 'pauschal' : `${String(it.qty).replace('.', ',')} ${it.unit}`;
    pdf.text(cQty + 40, y, q, 9.5, { align: 'right' });
    pdf.text(cPrice, y, eur(it.price), 9.5, { align: 'right' });
    pdf.text(R - 6, y, eur(line(it)), 9.5, { align: 'right' });
    y += h;
    pdf.line(L, y - 8, R, y - 8, 0.3);
  });

  need(110);
  y += 8;
  const row = (k: string, v: string, bold = false, size = 9.5) => { pdf.text(R - 250, y, k, size, { bold, color: bold ? undefined : SOFT }); pdf.text(R - 6, y, v, size, { bold, align: 'right' }); y += size + 5; };
  if (t.discount) { row('Zwischensumme', eur(t.sum)); row(`Rabatt ${String(inv.discount).replace('.', ',')} %`, '– ' + eur(t.discount)); }
  if (st.vatMode === 'klein') {
    pdf.line(R - 250, y - 6, R, y - 6, 0.8, [23, 23, 23]); y += 9;
    row('Rechnungsbetrag', eur(t.gross), true, 11);
  } else {
    row('Summe netto', eur(t.net));
    row(`zzgl. ${t.rate} % USt`, eur(t.vat));
    pdf.line(R - 250, y - 6, R, y - 6, 0.8, [23, 23, 23]); y += 9;
    row('Rechnungsbetrag', eur(t.gross), true, 11);
  }

  y += 14;
  const notes: string[] = [];
  if (st.vatMode === 'klein') notes.push('Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.');
  else if (!t.rate && inv.vat_note) notes.push(inv.vat_note);
  if (inv.kind === 'storno' && inv.ref_number) notes.push(`Diese Stornorechnung hebt die Rechnung ${inv.ref_number} vollständig auf.`);
  if (inv.kind !== 'storno' && t.gross > 0) {
    notes.push(`Bitte überweise ${eur(t.gross)} bis zum ${de(dueDate(inv))} unter Angabe der Rechnungsnummer ${number}.`);
  }
  if (inv.note) notes.push(inv.note);
  for (const n of notes) { for (const l of wrap(n, 9, R - L)) { need(13); pdf.text(L, y, l, 9); y += 13; } y += 3; }

  // Fußzeile mit Pflichtangaben und Bank auf jeder Seite
  const foot1 = [[...sender].join(' · '), `${st.street}, ${st.zip} ${st.city}`, st.email].filter(Boolean).join(' · ');
  const foot2 = [st.taxNo ? `Steuernummer ${st.taxNo}` : '', st.vatId ? `USt-IdNr. ${st.vatId}` : ''].filter(Boolean).join(' · ');
  const foot3 = [st.bank, st.iban ? `IBAN ${st.iban}` : '', st.bic ? `BIC ${st.bic}` : ''].filter(Boolean).join(' · ');
  const footLines = [foot1, foot2, foot3, st.footer].filter(Boolean).flatMap((x) => wrap(x, 7.5, R - L - 90));
  pdf.pages.forEach((p, i) => {
    pdf.cur = p;
    const top = 812 - footLines.length * 10;
    pdf.line(L, top - 4, R, top - 4);
    footLines.forEach((l, k) => pdf.text(L, top + 8 + k * 10, l, 7.5, { color: SOFT }));
    pdf.text(R, top + 8, `${number} · Seite ${i + 1}/${pdf.pages.length}`, 7.5, { align: 'right', color: SOFT });
  });
  return pdf.build(`${KIND[inv.kind] || 'Rechnung'} ${number}`);
}

/* ---------- E-Mails -------------------------------------------------------- */
export function invoiceMail(inv: Row, reminder = false) {
  const st: Settings = inv.seller ? JSON.parse(inv.seller) : defaultSettings();
  const t = invTotals(inv);
  const hello = `Hallo ${inv.client || ''}`.trim() + ',';
  const bank = st.iban ? `\n\nBankverbindung:\n${[st.company || st.owner, st.bank, 'IBAN ' + st.iban, st.bic ? 'BIC ' + st.bic : ''].filter(Boolean).join('\n')}\nVerwendungszweck: ${inv.number}` : '';
  const body = reminder
    ? `ich habe noch keinen Zahlungseingang für meine Rechnung ${inv.number} vom ${de(inv.issued)} über ${eur(t.gross)} gesehen (fällig seit ${de(dueDate(inv))}). Vielleicht ist sie untergegangen, kein Problem. Ich hänge sie dir hier noch einmal an.\n\nFalls du schon überwiesen hast, betrachte diese Mail bitte als erledigt.`
    : inv.kind === 'storno'
      ? `anbei die Stornorechnung ${inv.number} zur Rechnung ${inv.ref_number}.`
      : `danke für die Zusammenarbeit! Anbei meine Rechnung ${inv.number}${inv.title ? ` für „${inv.title}“` : ''} über ${eur(t.gross)}.\n\nZahlbar bis ${de(dueDate(inv))}.`;
  const text = `${hello}\n\n${body}${inv.kind === 'storno' ? '' : bank}\n\nViele Grüße\n${st.owner}\n${st.email} · ${st.web}`;
  const subject = reminder ? `Zahlungserinnerung: Rechnung ${inv.number}` : `${KIND[inv.kind] || 'Rechnung'} ${inv.number}${inv.title ? ': ' + inv.title : ''}`;
  return { subject: subject.slice(0, 200), text };
}

export async function mailInvoice(env: MailEnv, inv: Row, reminder = false) {
  if (!inv.email) return { ok: false, error: 'Beim Kunden ist keine E-Mail-Adresse eingetragen.' };
  const m = invoiceMail(inv, reminder);
  return sendMail(env, {
    to: [inv.email],
    bcc: env.CONTACT_TO ? env.CONTACT_TO.split(',').map((x) => x.trim()) : undefined,
    reply_to: env.CONTACT_TO?.split(',')[0]?.trim(),
    ...m,
    attachments: [{ filename: `${(KIND[inv.kind] || 'Rechnung').replace(/\s/g, '-')}-${inv.number}.pdf`, content: base64(invoicePdf(inv)) }],
  });
}

/* ---------- Ausgaben ------------------------------------------------------- */
export const expenseVat = (gross: number, rate: number) => Math.round((gross * rate) / (100 + rate));

/* ---------- Übersicht ------------------------------------------------------ */
export function summary(invoices: Row[], expenses: Row[], year: number, st: Settings) {
  const months = Array.from({ length: 12 }, (_, m) => ({ m: m + 1, income: 0, incomeNet: 0, vatOut: 0, invoiced: 0, expenses: 0, expensesNet: 0, vatIn: 0 }));
  const inYear = (t: number) => t && new Date(t).getFullYear() === year;
  const mon = (t: number) => new Date(t).getMonth();
  let open = 0, overdue = 0, openCount = 0, overdueCount = 0;
  for (const inv of invoices) {
    if (inv.status === 'entwurf') continue;
    const t = invTotals(inv);
    if (inYear(inv.issued)) months[mon(inv.issued)].invoiced += t.gross;
    // Ist: Zahlungseingang zählt. Storno ohne Zahlung: Original und Storno heben sich auf.
    const payT = inv.paid;
    if (payT && inYear(payT)) {
      const mm = months[mon(payT)];
      mm.income += t.gross; mm.incomeNet += t.net;
      if (st.taxBasis === 'ist') mm.vatOut += t.vat;
    }
    if (st.taxBasis === 'soll' && inYear(inv.issued)) months[mon(inv.issued)].vatOut += t.vat;
    if (inv.status === 'offen' && inv.kind !== 'storno') {
      open += t.gross; openCount++;
      if (isOverdue(inv)) { overdue += t.gross; overdueCount++; }
    }
  }
  for (const e of expenses) {
    const t = Date.parse(e.date + 'T12:00:00');
    if (!inYear(t)) continue;
    const mm = months[mon(t)];
    mm.expenses += e.gross; mm.expensesNet += e.gross - e.vat;
    if (st.vatMode !== 'klein') mm.vatIn += e.vat;
  }
  const sum = (k: keyof (typeof months)[number]) => months.reduce((a, x) => a + (x[k] as number), 0);
  const quarters = [0, 1, 2, 3].map((q) => {
    const ms = months.slice(q * 3, q * 3 + 3);
    const vatOut = ms.reduce((a, x) => a + x.vatOut, 0), vatIn = ms.reduce((a, x) => a + x.vatIn, 0);
    return { q: q + 1, vatOut, vatIn, due: vatOut - vatIn };
  });
  const byCat: Record<string, number> = {};
  for (const e of expenses) if (inYear(Date.parse(e.date + 'T12:00:00'))) byCat[e.category] = (byCat[e.category] ?? 0) + (st.vatMode === 'klein' ? e.gross : e.gross - e.vat);
  return {
    year, months, quarters, byCat,
    income: sum('income'), incomeNet: sum('incomeNet'), expenses: sum('expenses'), expensesNet: sum('expensesNet'),
    // Gewinn nach EÜR: bei Regelbesteuerung netto gerechnet (USt ist durchlaufend)
    profit: st.vatMode === 'klein' ? sum('income') - sum('expenses') : sum('incomeNet') - sum('expensesNet'),
    vatOut: sum('vatOut'), vatIn: sum('vatIn'), invoiced: sum('invoiced'),
    open, openCount, overdue, overdueCount,
  };
}

/* ---------- CSV ------------------------------------------------------------ */
const csvCell = (v: unknown) => {
  const x = String(v ?? '');
  return /[";\n\r]/.test(x) || /^[=+\-@]/.test(x) ? `"${x.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : x;
};
const num = (c: number) => (c / 100).toFixed(2).replace('.', ',');
export function csv(rows: (string | number)[][]) {
  return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}
export function invoicesCsv(invoices: Row[], year: number) {
  const rows: (string | number)[][] = [['Rechnungsnummer', 'Art', 'Rechnungsdatum', 'Leistungsdatum', 'Kunde', 'Titel', 'Netto', 'USt-Satz', 'USt', 'Brutto', 'Status', 'Bezahlt am', 'Bezug']];
  for (const inv of invoices) {
    if (inv.status === 'entwurf' || new Date(inv.issued).getFullYear() !== year) continue;
    const t = invTotals(inv);
    rows.push([inv.number, KIND[inv.kind] || 'Rechnung', de(inv.issued), serviceText(inv), [inv.company, inv.client].filter(Boolean).join(', '), inv.title || '', num(t.net), `${t.rate} %`, num(t.vat), num(t.gross), inv.status, inv.paid ? de(inv.paid) : '', inv.ref_number || '']);
  }
  return csv(rows);
}
export function expensesCsv(expenses: Row[], year: number) {
  const rows: (string | number)[][] = [['Datum', 'Lieferant', 'Kategorie', 'Beschreibung', 'Netto', 'USt-Satz', 'Vorsteuer', 'Brutto', 'Beleg']];
  for (const e of expenses) {
    if (!String(e.date).startsWith(String(year))) continue;
    rows.push([isoDe(e.date), e.vendor, e.category, e.note || '', num(e.gross - e.vat), `${e.vat_rate} %`, num(e.vat), num(e.gross), e.file_name || '']);
  }
  return csv(rows);
}
