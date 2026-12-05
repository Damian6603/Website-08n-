/**
 * Studio-API für die Buchhaltung: /api/studio/books, /invoices, /expenses.
 * Wird von worker/portal.ts aufgerufen (nach Anmeldung und X-Studio-Prüfung).
 */
import {
  defaultSettings, cleanSettings, settingsMissing, invTotals, invoicePdf, mailInvoice, summary, invoicesCsv, expensesCsv,
  expenseVat, monthRange, shiftMonth, isOverdue, dueDate, INV_UNITS, CATEGORIES, type Settings, type Item,
} from './books';
import { mailReady, totals as offerTotals } from './offers';

type Row = Record<string, any>;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const err = (status: number, error: string) => json({ error }, status);
const clean = (v: unknown, max = 300) => String(v ?? '').trim().slice(0, max);
const rid = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
const iso = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : '');
const MAX_BELEG = 15 * 1024 * 1024;

export function booksSchema(sql: any) {
  sql.exec(`
    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY, number TEXT UNIQUE, kind TEXT DEFAULT 'rechnung', status TEXT DEFAULT 'entwurf',
      offer TEXT, project TEXT, ref TEXT, ref_number TEXT, client TEXT, company TEXT, email TEXT, address TEXT,
      title TEXT, intro TEXT, note TEXT, items TEXT DEFAULT '[]', discount REAL DEFAULT 0, vat_rate REAL, vat_note TEXT,
      service_from TEXT, service_to TEXT, due_days INTEGER, issued INTEGER, paid INTEGER, emailed INTEGER, reminded INTEGER,
      seller TEXT, created INTEGER, updated INTEGER);
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY, date TEXT, vendor TEXT, category TEXT, note TEXT, gross INTEGER, vat_rate REAL, vat INTEGER,
      file TEXT, file_name TEXT, created INTEGER);
  `);
}

export async function booksApi(p: any, req: Request, res: string, id?: string, sub?: string): Promise<Response> {
  const m = req.method;
  const url = new URL(req.url);
  const settings = (): Settings => ({ ...defaultSettings(), ...JSON.parse(p.one("SELECT v FROM meta WHERE k='books'")?.v ?? '{}') });
  const inv = (i: string) => p.one('SELECT * FROM invoices WHERE id=?', i) as Row | undefined;
  const out = (r: Row) => ({ ...r, items: JSON.parse(r.items || '[]'), seller: undefined, totals: invTotals(r), due: dueDate(r), overdue: isOverdue(r) });
  const log = (text: string) => p.sql.exec('INSERT INTO log VALUES (?,?,?,?)', '__books', Date.now(), 'studio', text);
  const cleanItems = (items: unknown): Item[] =>
    (Array.isArray(items) ? items : []).slice(0, 60).map((i: Row) => ({
      title: clean(i.title, 200), desc: clean(i.desc, 1000),
      qty: Math.max(-100000, Math.min(100000, Number(i.qty) || 0)),
      unit: INV_UNITS.includes(i.unit) ? i.unit : 'pauschal',
      price: Math.max(-100_000_000, Math.min(100_000_000, Math.round(Number(i.price) || 0))),
    }));

  /* ---------- Übersicht, Einstellungen, Export ---------- */
  if (res === 'books') {
    if (!id && m === 'GET') {
      const st = settings();
      const invoices = p.all('SELECT * FROM invoices ORDER BY COALESCE(issued, created) DESC LIMIT 1000').map(out);
      const expenses = p.all('SELECT * FROM expenses ORDER BY date DESC, created DESC LIMIT 2000');
      const offers = p.all("SELECT id, number, title, client, company, status, items, project FROM offers WHERE status IN ('angenommen','gesendet','aenderung') ORDER BY updated DESC LIMIT 100")
        .map((o: Row) => ({ id: o.id, number: o.number, title: o.title, client: o.company || o.client, status: o.status, project: o.project, monthly: JSON.parse(o.items || '[]').some((i: Row) => i.unit === 'Monat') }));
      return json({ settings: st, missing: settingsMissing(st), mail: mailReady(p.env), units: INV_UNITS, categories: CATEGORIES, invoices, expenses, offers });
    }
    if (id === 'settings' && m === 'PATCH') {
      const b = (await req.json().catch(() => ({}))) as Row;
      const st = cleanSettings(b, settings());
      p.sql.exec('INSERT OR REPLACE INTO meta VALUES (?, ?)', 'books', JSON.stringify(st));
      return json({ settings: st, missing: settingsMissing(st) });
    }
    if (id === 'summary' && m === 'GET') {
      const year = Number(url.searchParams.get('year')) || new Date().getFullYear();
      const st = settings();
      return json(summary(p.all('SELECT * FROM invoices'), p.all('SELECT * FROM expenses'), year, st));
    }
    if (id === 'export' && m === 'GET') {
      const year = Number(url.searchParams.get('year')) || new Date().getFullYear();
      const type = url.searchParams.get('type') === 'ausgaben' ? 'ausgaben' : 'rechnungen';
      const body = type === 'ausgaben' ? expensesCsv(p.all('SELECT * FROM expenses ORDER BY date'), year) : invoicesCsv(p.all('SELECT * FROM invoices ORDER BY number'), year);
      return new Response(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${type}-${year}.csv"`, 'Cache-Control': 'no-store' } });
    }
    return err(404, 'Unbekannt');
  }

  /* ---------- Rechnungen ---------- */
  if (res === 'invoices') {
    if (!id) {
      if (m !== 'POST') return err(405, 'Nicht erlaubt');
      const b = (await req.json().catch(() => ({}))) as Row;
      const st = settings();
      const now = Date.now();
      const nid = rid();
      const mr = monthRange();
      const base: Row = { kind: 'rechnung', client: '', company: '', email: '', address: '', title: '', intro: '', note: '', items: [] as Item[], discount: 0, offer: null, project: null, service_from: new Date().toISOString().slice(0, 10), service_to: '' };
      if (b.from) {
        // Folgerechnung: Kopie als Entwurf, Leistungszeitraum einen Monat weiter
        const src = inv(b.from);
        if (!src) return err(404, 'Rechnung nicht gefunden');
        Object.assign(base, { client: src.client, company: src.company, email: src.email, address: src.address, title: src.title, intro: src.intro, note: src.note, items: JSON.parse(src.items), discount: src.discount, offer: src.offer, project: src.project });
        const isMonth = /-01$/.test(src.service_from || '') && src.service_to && shiftMonth(src.service_from, true) && src.service_to.slice(0, 7) === src.service_from.slice(0, 7);
        base.service_from = isMonth ? shiftMonth(src.service_from) : base.service_from;
        base.service_to = isMonth ? shiftMonth(src.service_from, true) : '';
        if (src.kind === 'storno') base.items = base.items.map((i: Item) => ({ ...i, price: -i.price }));
      } else if (b.offer) {
        const o = p.one('SELECT * FROM offers WHERE id=?', b.offer);
        if (!o) return err(404, 'Angebot nicht gefunden');
        const items: Item[] = JSON.parse(o.items || '[]');
        Object.assign(base, { client: o.client, company: o.company, email: o.email, address: o.address, title: o.title, offer: o.id, project: o.project, discount: o.discount || 0 });
        const mode = b.mode;
        if (mode === 'abschlag') {
          const pct = Math.max(1, Math.min(100, Number(b.pct) || 50));
          const t = offerTotals({ ...o, items });
          base.kind = 'abschlag';
          base.discount = 0;
          base.intro = `Wie vereinbart berechne ich eine Anzahlung von ${pct} % auf mein Angebot ${o.number}.`;
          base.items = [{ title: `Anzahlung ${pct} % auf Angebot ${o.number}`, desc: o.title, qty: 1, unit: 'pauschal', price: Math.round((t.once.net * pct) / 100) }];
        } else if (mode === 'monat') {
          base.items = items.filter((i) => i.unit === 'Monat').map((i) => ({ ...i, qty: 1 }));
          if (o.discount) { base.items.push({ title: `Rabatt ${String(o.discount).replace('.', ',')} %`, desc: `laut Angebot ${o.number}`, qty: 1, unit: 'pauschal', price: -Math.round((base.items.reduce((a: number, i: Item) => a + i.price, 0) * o.discount) / 100) }); base.discount = 0; }
          base.service_from = mr.from; base.service_to = mr.to;
          base.intro = `Für ${new Date(mr.from + 'T12:00:00').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })} berechne ich wie vereinbart:`;
        } else {
          base.items = items.filter((i) => i.unit !== 'Monat');
          // Rabatt aus dem Angebot als eigene Zeile, damit Anzahlungen korrekt abgezogen werden
          if (o.discount) { base.items.push({ title: `Rabatt ${String(o.discount).replace('.', ',')} %`, desc: `laut Angebot ${o.number}`, qty: 1, unit: 'pauschal', price: -Math.round((base.items.reduce((a: number, i: Item) => a + Math.round(i.qty * i.price), 0) * o.discount) / 100) }); }
          base.discount = 0;
          base.intro = `Wie in meinem Angebot ${o.number} vereinbart, berechne ich:`;
          // bereits gestellte Anzahlungen abziehen
          const prior = p.all("SELECT number, items, discount, vat_rate FROM invoices WHERE offer=? AND kind='abschlag' AND status IN ('offen','bezahlt')", o.id);
          for (const a of prior) base.items.push({ title: `abzüglich Anzahlung ${a.number}`, desc: 'netto', qty: 1, unit: 'pauschal', price: -invTotals(a).net });
        }
      } else if (b.project) {
        // Rechnung direkt aus einem Projekt (ohne Angebot): Kunde und Titel übernehmen
        const pr = p.one('SELECT * FROM projects WHERE id=?', b.project);
        if (!pr) return err(404, 'Projekt nicht gefunden');
        Object.assign(base, { client: pr.client, email: pr.email, title: pr.title, project: pr.id });
        const from = p.one("SELECT company, address FROM inquiries WHERE email=? AND email<>'' ORDER BY created DESC LIMIT 1", pr.email);
        if (from) Object.assign(base, { company: from.company || '', address: from.address || '' });
      }
      p.sql.exec(
        `INSERT INTO invoices (id, kind, status, offer, project, client, company, email, address, title, intro, note, items, discount, vat_rate, service_from, service_to, due_days, created, updated)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        nid, base.kind, 'entwurf', base.offer, base.project, clean(base.client, 200), clean(base.company, 200), clean(base.email, 200), clean(base.address, 600),
        clean(base.title, 200), clean(base.intro, 3000), clean(base.note, 3000), JSON.stringify(cleanItems(base.items)), Number(base.discount) || 0,
        st.vatMode === 'klein' ? 0 : 19, base.service_from, base.service_to || '', st.payDays, now, now,
      );
      return json(out(inv(nid)!));
    }
    const r = inv(id);
    if (!r) return err(404, 'Rechnung nicht gefunden');

    if (!sub) {
      if (m === 'GET') return json(out(r));
      if (m === 'DELETE') {
        if (r.status !== 'entwurf') {
          // Festgeschriebene Rechnung nur mit ausdrücklicher Bestätigung (Rechnungsnummer eintippen)
          const conf = new URL(req.url).searchParams.get('confirm');
          if (conf !== r.number) return err(400, 'Zum Löschen bitte die Rechnungsnummer genau eintippen.');
          // Storno gelöscht: die stornierte Rechnung wieder auf ihren Zahlstatus setzen
          if (r.kind === 'storno' && r.ref) p.sql.exec("UPDATE invoices SET status=CASE WHEN paid THEN 'bezahlt' ELSE 'offen' END WHERE id=? AND status='storniert'", r.ref);
          // war es die zuletzt vergebene Nummer, wird sie wieder frei (keine Lücke)
          const mm = /^RE-(\d{4})-(\d+)$/.exec(r.number || '');
          if (mm) {
            const key = `inv-seq-${mm[1]}`;
            if (Number(p.one('SELECT v FROM meta WHERE k=?', key)?.v ?? 0) === Number(mm[2])) p.sql.exec('INSERT OR REPLACE INTO meta VALUES (?, ?)', key, String(Number(mm[2]) - 1));
          }
        }
        p.sql.exec('DELETE FROM invoices WHERE id=?', id);
        return json({ ok: true });
      }
      if (m === 'PATCH') {
        const b = (await req.json().catch(() => ({}))) as Row;
        if (r.status !== 'entwurf') {
          // nur Zahlungsstatus darf sich noch ändern
          if (b.paid !== undefined) {
            const d = iso(b.paid);
            const t = d ? Date.parse(d + 'T12:00:00') : null;
            const status = t ? 'bezahlt' : r.kind === 'storno' ? r.status : 'offen';
            if (r.status === 'storniert' && t === null) return err(400, 'Die Rechnung ist storniert.');
            p.sql.exec('UPDATE invoices SET paid=?, status=?, updated=? WHERE id=?', t, r.status === 'storniert' ? 'storniert' : status, Date.now(), id);
            log(`${r.number}: ${t ? 'bezahlt am ' + d : 'Zahlung zurückgenommen'}`);
            return json(out(inv(id)!));
          }
          return err(400, 'Eine festgeschriebene Rechnung kann nicht mehr geändert werden. Für Korrekturen erstelle eine Stornorechnung.');
        }
        for (const k of ['client', 'company', 'email', 'title'] as const) if (typeof b[k] === 'string') p.sql.exec(`UPDATE invoices SET ${k}=? WHERE id=?`, clean(b[k], 200), id);
        for (const k of ['address', 'intro', 'note', 'vat_note'] as const) if (typeof b[k] === 'string') p.sql.exec(`UPDATE invoices SET ${k}=? WHERE id=?`, clean(b[k], 3000), id);
        if (b.items) p.sql.exec('UPDATE invoices SET items=? WHERE id=?', JSON.stringify(cleanItems(b.items)), id);
        if (b.discount !== undefined) p.sql.exec('UPDATE invoices SET discount=? WHERE id=?', Math.max(0, Math.min(100, Number(String(b.discount).replace(',', '.')) || 0)), id);
        if (b.vat_rate !== undefined && settings().vatMode !== 'klein') p.sql.exec('UPDATE invoices SET vat_rate=? WHERE id=?', [19, 7, 0].includes(Number(b.vat_rate)) ? Number(b.vat_rate) : 19, id);
        if (b.due_days !== undefined) p.sql.exec('UPDATE invoices SET due_days=? WHERE id=?', Math.max(0, Math.min(120, Math.round(Number(b.due_days)) || 0)), id);
        if (b.service_from !== undefined) p.sql.exec('UPDATE invoices SET service_from=? WHERE id=?', iso(b.service_from), id);
        if (b.service_to !== undefined) p.sql.exec('UPDATE invoices SET service_to=? WHERE id=?', iso(b.service_to), id);
        p.sql.exec('UPDATE invoices SET updated=? WHERE id=?', Date.now(), id);
        return json(out(inv(id)!));
      }
      return err(405, 'Nicht erlaubt');
    }
    if (sub === 'pdf' && m === 'GET') {
      const view = r.status === 'entwurf' ? { ...r, seller: JSON.stringify(settings()) } : r;
      return new Response(invoicePdf(view), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="Rechnung-${r.number || 'Entwurf'}.pdf"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    }
    if (sub === 'issue' && m === 'POST') {
      if (r.status !== 'entwurf') return err(400, 'Die Rechnung ist schon festgeschrieben.');
      const st = settings();
      const miss = settingsMissing(st);
      if (miss.length) return err(400, `Bitte trag zuerst in den Einstellungen ein: ${miss.join(', ')}.`);
      const items = JSON.parse(r.items || '[]');
      if (!items.length) return err(400, 'Die Rechnung hat noch keine Positionen.');
      if (!r.client && !r.company) return err(400, 'Bitte trag den Namen des Kunden ein.');
      if (!String(r.address || '').trim()) return err(400, 'Bitte trag die Anschrift des Kunden ein. Sie ist auf Rechnungen Pflicht.');
      if (!r.service_from && !r.service_to) return err(400, 'Bitte trag das Leistungsdatum oder den Leistungszeitraum ein.');
      if (st.vatMode !== 'klein' && !Number(r.vat_rate) && !String(r.vat_note || '').trim()) return err(400, 'Bei 0 % USt brauchst du einen Hinweis, warum (z. B. Reverse Charge).');
      const b = (await req.json().catch(() => ({}))) as Row;
      const y = new Date().getFullYear();
      const key = `inv-seq-${y}`;
      const n = Number(p.one('SELECT v FROM meta WHERE k=?', key)?.v ?? 0) + 1;
      p.sql.exec('INSERT OR REPLACE INTO meta VALUES (?, ?)', key, String(n));
      const number = `RE-${y}-${String(n).padStart(3, '0')}`;
      const now = Date.now();
      p.sql.exec("UPDATE invoices SET number=?, status='offen', issued=?, seller=?, vat_rate=?, updated=? WHERE id=?", number, now, JSON.stringify(st), st.vatMode === 'klein' ? 0 : r.vat_rate, now, id);
      log(`${number} festgeschrieben`);
      const fresh = inv(id)!;
      let mail: Row = { ok: false, error: null };
      if (b.email) {
        mail = await mailInvoice(p.env, fresh);
        if (mail.ok) p.sql.exec('UPDATE invoices SET emailed=? WHERE id=?', Date.now(), id);
      }
      return json({ invoice: out(inv(id)!), emailed: !!mail.ok, mailError: b.email && !mail.ok ? mail.error : null });
    }
    if ((sub === 'mail' || sub === 'remind') && m === 'POST') {
      if (r.status === 'entwurf') return err(400, 'Erst festschreiben, dann verschicken.');
      const mail = await mailInvoice(p.env, r, sub === 'remind');
      if (!mail.ok) return err(400, mail.error || 'Der Mailversand ist fehlgeschlagen.');
      p.sql.exec(`UPDATE invoices SET ${sub === 'remind' ? 'reminded' : 'emailed'}=? WHERE id=?`, Date.now(), id);
      log(`${r.number}: ${sub === 'remind' ? 'Zahlungserinnerung' : 'Rechnung'} per Mail verschickt`);
      return json(out(inv(id)!));
    }
    if (sub === 'storno' && m === 'POST') {
      if (r.status === 'entwurf') return err(400, 'Einen Entwurf kannst du einfach löschen.');
      if (r.kind === 'storno') return err(400, 'Eine Stornorechnung kann nicht storniert werden.');
      if (r.status === 'storniert') return err(400, 'Die Rechnung ist schon storniert.');
      const y = new Date().getFullYear();
      const key = `inv-seq-${y}`;
      const n = Number(p.one('SELECT v FROM meta WHERE k=?', key)?.v ?? 0) + 1;
      p.sql.exec('INSERT OR REPLACE INTO meta VALUES (?, ?)', key, String(n));
      const number = `RE-${y}-${String(n).padStart(3, '0')}`;
      const items = JSON.parse(r.items || '[]').map((i: Item) => ({ ...i, price: -i.price }));
      const now = Date.now();
      const nid = rid();
      // war die Rechnung schon bezahlt, ist die Storno als Erstattung offen; sonst erledigt
      p.sql.exec(
        `INSERT INTO invoices (id, number, kind, status, offer, project, ref, ref_number, client, company, email, address, title, intro, items, discount, vat_rate, vat_note, service_from, service_to, due_days, issued, seller, created, updated)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        nid, number, 'storno', r.status === 'bezahlt' ? 'offen' : 'erledigt', r.offer, r.project, r.id, r.number, r.client, r.company, r.email, r.address,
        r.title, `Hiermit storniere ich die Rechnung ${r.number} vom ${new Date(r.issued).toLocaleDateString('de-DE')}.`, JSON.stringify(items), r.discount, r.vat_rate, r.vat_note, r.service_from, r.service_to, 0, now, r.seller, now, now,
      );
      p.sql.exec("UPDATE invoices SET status='storniert', updated=? WHERE id=?", now, id);
      log(`${r.number} storniert durch ${number}`);
      return json(out(inv(nid)!));
    }
    return err(404, 'Unbekannt');
  }

  /* ---------- Ausgaben ---------- */
  if (res === 'expenses') {
    const readForm = async () => {
      const ct = req.headers.get('Content-Type') || '';
      if (ct.includes('multipart/form-data')) {
        const f = await req.formData();
        const o: Row = {};
        for (const [k, v] of f.entries()) o[k] = v;
        return o;
      }
      return (await req.json().catch(() => ({}))) as Row;
    };
    const fields = (b: Row, cur?: Row) => {
      const gross = b.gross !== undefined ? Math.max(-100_000_000, Math.min(100_000_000, Math.round(Number(String(b.gross).replace(/\./g, '').replace(',', '.')) * 100) || 0)) : cur?.gross ?? 0;
      const rate = b.vat_rate !== undefined ? ([19, 7, 0].includes(Number(b.vat_rate)) ? Number(b.vat_rate) : 19) : cur?.vat_rate ?? 19;
      return {
        date: b.date !== undefined ? iso(b.date) || new Date().toISOString().slice(0, 10) : cur?.date,
        vendor: b.vendor !== undefined ? clean(b.vendor, 160) : cur?.vendor ?? '',
        category: b.category !== undefined ? (CATEGORIES.includes(String(b.category)) ? String(b.category) : 'Sonstiges') : cur?.category ?? 'Sonstiges',
        note: b.note !== undefined ? clean(b.note, 600) : cur?.note ?? '',
        gross, vat_rate: rate, vat: expenseVat(gross, rate),
      };
    };
    const attach = async (eid: string, file: unknown, cur?: Row) => {
      if (!(file instanceof File) || !file.size) return;
      if (file.size > MAX_BELEG) throw new Error('Beleg zu groß (max. 15 MB).');
      if (!/^(image\/|application\/pdf)/.test(file.type)) throw new Error('Bitte ein Foto oder eine PDF hochladen.');
      if (cur?.file) p.deleteFile(cur.file);
      const fid = await p.saveFile('__belege', 'beleg', file);
      p.sql.exec('UPDATE expenses SET file=?, file_name=? WHERE id=?', fid, clean(file.name, 160), eid);
    };
    if (!id) {
      if (m !== 'POST') return err(405, 'Nicht erlaubt');
      const b = await readForm();
      const f = fields(b);
      if (!f.vendor) return err(400, 'Bitte gib an, wo du gekauft hast.');
      if (!f.gross) return err(400, 'Bitte gib den Betrag ein.');
      const eid = rid();
      p.sql.exec('INSERT INTO expenses (id, date, vendor, category, note, gross, vat_rate, vat, created) VALUES (?,?,?,?,?,?,?,?,?)', eid, f.date, f.vendor, f.category, f.note, f.gross, f.vat_rate, f.vat, Date.now());
      try { await attach(eid, b.file); } catch (e) { p.sql.exec('DELETE FROM expenses WHERE id=?', eid); return err(400, (e as Error).message); }
      return json(p.one('SELECT * FROM expenses WHERE id=?', eid));
    }
    const e = p.one('SELECT * FROM expenses WHERE id=?', id);
    if (!e) return err(404, 'Ausgabe nicht gefunden');
    if (m === 'PATCH' || m === 'POST') {
      const b = await readForm();
      const f = fields(b, e);
      p.sql.exec('UPDATE expenses SET date=?, vendor=?, category=?, note=?, gross=?, vat_rate=?, vat=? WHERE id=?', f.date, f.vendor, f.category, f.note, f.gross, f.vat_rate, f.vat, id);
      try { await attach(id, b.file, e); } catch (x) { return err(400, (x as Error).message); }
      return json(p.one('SELECT * FROM expenses WHERE id=?', id));
    }
    if (m === 'DELETE') {
      if (e.file) p.deleteFile(e.file);
      p.sql.exec('DELETE FROM expenses WHERE id=?', id);
      log(`Ausgabe gelöscht: ${e.date} ${e.vendor} ${(e.gross / 100).toFixed(2)} €`);
      return json({ ok: true });
    }
    return err(405, 'Nicht erlaubt');
  }
  return err(404, 'Unbekannt');
}
