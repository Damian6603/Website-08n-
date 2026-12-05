/**
 * Kundenportal: ein Durable Object mit eigener SQLite-Datenbank (kostenloser
 * Cloudflare-Tarif). Hier liegen Kunden, Projekte, Schritte, Freigaben,
 * Dateien (in Stücken à 1,5 MB), Verlauf und die Anmeldung für das Studio.
 *
 *   /api/studio/*  nur für Damian (Sitzungs-Cookie nach Passwort-Login)
 *   /api/k/:code/* für Kunden, nur mit dem geheimen Projektlink
 *
 * Erstes Passwort: /studio fragt nach dem Einrichtungscode (SETUP_CODE_SHA256
 * in wrangler.toml ist nur dessen Hash). Danach gilt nur noch das Passwort.
 */
import { DurableObject } from 'cloudflare:workers';
import { booksSchema, booksApi } from './books-api';
import { isOverdue, invTotals, invoicePdf, dueDate } from './books';
import { catalog, totals, offerPdf, offerMail, acceptMail, withdrawalMail, fmtDateTime, sendMail, mailReady, base64, validUntil, UNITS, VAT_RATE, SMALL_BUSINESS, type Offer, type MailEnv } from './offers';

export interface PortalEnv extends MailEnv {
  SETUP_CODE_SHA256?: string;
}

type Row = Record<string, any>;
const CHUNK = 1_500_000;
const MAX_FILE = 30 * 1024 * 1024;
const SESSION_DAYS = 180;
const LINK_DAYS = 120;
const DAY = 86_400_000;
/** Angebote, die der Kunde noch annehmen oder ändern lassen kann */
const OPEN = ['gesendet', 'aenderung'];

const TEMPLATES: Record<string, string[]> = {
  foto: ['Briefing', 'Shooting', 'Auswahl', 'Bearbeitung', 'Fertig'],
  design: ['Briefing', 'Entwurf', 'Korrektur', 'Reinzeichnung', 'Fertig'],
  branding: ['Briefing', 'Ideen', 'Entwurf', 'Ausarbeitung', 'Übergabe'],
  video: ['Konzept', 'Dreh', 'Schnitt', 'Feedback', 'Fertig'],
  anderes: ['Start', 'In Arbeit', 'Fertig'],
};

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
const err = (status: number, message: string) => json({ error: message }, status);

const rand = (bytes = 16) => {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const ALPHA = 'abcdefghijkmnpqrstuvwxyz23456789';
const linkCode = () => {
  const a = crypto.getRandomValues(new Uint8Array(14));
  const s = [...a].map((b) => ALPHA[b % ALPHA.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 9)}-${s.slice(9)}`;
};
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function pbkdf2(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100_000 },
    key,
    256,
  );
  return hex(bits);
}
const safeEq = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
};
const clean = (v: unknown, max = 300) => String(v ?? '').trim().slice(0, max);

export class Portal extends DurableObject<PortalEnv> {
  sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: PortalEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
      CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER);
      CREATE TABLE IF NOT EXISTS attempts (ip TEXT, at INTEGER);
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY, code TEXT UNIQUE, client TEXT, email TEXT, title TEXT, type TEXT,
        steps TEXT, step INTEGER DEFAULT 0, favs TEXT DEFAULT '[]', sent INTEGER DEFAULT 0,
        unlocked INTEGER DEFAULT 0, archived INTEGER DEFAULT 0, note TEXT DEFAULT '',
        created INTEGER, updated INTEGER, expires INTEGER);
      CREATE TABLE IF NOT EXISTS approvals (
        id TEXT PRIMARY KEY, project TEXT, name TEXT, question TEXT, state TEXT DEFAULT 'offen',
        comment TEXT DEFAULT '', file TEXT, created INTEGER, answered INTEGER);
      CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY, project TEXT, kind TEXT, name TEXT, mime TEXT, size INTEGER,
        chunks INTEGER, pos INTEGER DEFAULT 0, created INTEGER);
      CREATE TABLE IF NOT EXISTS chunks (file TEXT, n INTEGER, data BLOB, PRIMARY KEY (file, n));
      CREATE TABLE IF NOT EXISTS log (project TEXT, at INTEGER, who TEXT, text TEXT);
    `);
    // v2: Dateien können auch Links auf externen Speicher sein (Drive, Dropbox …)
    if (!this.all('PRAGMA table_info(files)').some((c) => c.name === 'url')) this.sql.exec('ALTER TABLE files ADD COLUMN url TEXT');
    // v3: Anfragen aus dem Kontaktformular und Angebote
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS inquiries (
        id TEXT PRIMARY KEY, created INTEGER, status TEXT DEFAULT 'neu', name TEXT, email TEXT, company TEXT,
        site TEXT, topic TEXT, areas TEXT, paket TEXT, paket_slug TEXT, budget TEXT, start TEXT, message TEXT, mailed INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS offers (
        id TEXT PRIMARY KEY, code TEXT UNIQUE, number TEXT, inquiry TEXT, project TEXT, client TEXT, company TEXT,
        email TEXT, address TEXT, title TEXT, intro TEXT, terms TEXT, items TEXT DEFAULT '[]', discount REAL DEFAULT 0,
        valid_days INTEGER DEFAULT 30, status TEXT DEFAULT 'entwurf', created INTEGER, updated INTEGER, sent INTEGER,
        emailed INTEGER DEFAULT 0, accepted INTEGER, accepted_name TEXT, viewed INTEGER);
    `);
    const ic = this.all('PRAGMA table_info(inquiries)').map((c) => c.name);
    if (!ic.includes('address')) this.sql.exec('ALTER TABLE inquiries ADD COLUMN address TEXT');
    if (!ic.includes('offer')) this.sql.exec('ALTER TABLE inquiries ADD COLUMN offer TEXT');
    // v5: Buchhaltung (Rechnungen, Ausgaben)
    booksSchema(this.sql);
    // v4: Privat- oder Geschäftskunde, früher Leistungsbeginn, Widerruf (§ 356a BGB)
    const oc = this.all('PRAGMA table_info(offers)').map((c) => c.name);
    for (const [c, t] of [['b2b', 'INTEGER DEFAULT 0'], ['early_start', 'INTEGER DEFAULT 0'], ['withdrawn', 'INTEGER'], ['withdrawn_name', 'TEXT'], ['withdrawn_email', 'TEXT'], ['change_note', 'TEXT'], ['change_at', 'INTEGER'], ['change_count', 'INTEGER DEFAULT 0'], ['replaces', 'TEXT'], ['replaced_by', 'TEXT']])
      if (!oc.includes(c)) this.sql.exec(`ALTER TABLE offers ADD COLUMN ${c} ${t}`);
  }

  /* ---------- Hilfen ------------------------------------------------------ */
  one(q: string, ...p: any[]): Row | undefined {
    return this.sql.exec(q, ...p).toArray()[0] as Row | undefined;
  }
  all(q: string, ...p: any[]): Row[] {
    return this.sql.exec(q, ...p).toArray() as Row[];
  }
  log(project: string, who: 'studio' | 'kunde', text: string) {
    this.sql.exec('INSERT INTO log VALUES (?,?,?,?)', project, Date.now(), who, clean(text, 300));
  }
  touch(id: string) {
    const now = Date.now();
    this.sql.exec('UPDATE projects SET updated=?, expires=MAX(expires, ?) WHERE id=?', now, now + LINK_DAYS * DAY, id);
  }
  project(row: Row) {
    return { ...row, steps: JSON.parse(row.steps || '[]'), favs: JSON.parse(row.favs || '[]') };
  }
  fileRows(project: string) {
    return this.all('SELECT id, kind, name, mime, size, created, url FROM files WHERE project=? ORDER BY kind, pos, created', project);
  }
  /** Startseite „Heute“: alles, was gerade auf Damian wartet. Neueste/dringendste zuerst. */
  todo() {
    type T = { kind: string; tone: string; title: string; sub: string; at: number; mode: string; id: string; prio: number };
    const out: T[] = [];
    const add = (t: T) => out.push(t);
    const safe = (fn: () => void) => { try { fn(); } catch (e) { console.error(e); } };
    safe(() => { for (const q of this.all("SELECT id, name, company, topic, paket, created FROM inquiries WHERE status='neu' AND COALESCE(topic,'') <> 'Änderungswunsch'"))
      add({ kind: 'Anfrage', tone: q.topic === 'Widerruf' ? 'danger' : 'acc', title: q.topic === 'Widerruf' ? `Widerruf von ${q.company || q.name}` : `Neue Anfrage von ${q.company || q.name}`, sub: q.paket ? String(q.paket).replace(/\s*\(.*\)$/, '') : q.topic || '', at: q.created, mode: 'inq', id: q.id, prio: q.topic === 'Widerruf' ? 0 : 2 }); });
    safe(() => { for (const o of this.all("SELECT id, number, title, client, company, status, change_at, sent, valid_days, updated, withdrawn FROM offers WHERE status IN ('aenderung','entwurf','gesendet')")) {
      const who = o.company || o.client || 'ohne Kunde';
      if (o.status === 'aenderung') add({ kind: 'Angebot', tone: 'acc', title: `Änderungswunsch zu ${o.number}`, sub: `${who} · ${o.title}`, at: o.change_at, mode: 'off', id: o.id, prio: 1 });
      else if (o.status === 'entwurf') add({ kind: 'Angebot', tone: '', title: 'Angebot noch nicht verschickt', sub: `${who} · ${o.title || 'ohne Titel'}`, at: o.updated, mode: 'off', id: o.id, prio: 4 });
      else if (o.status === 'gesendet' && validUntil(o as Offer) < Date.now()) add({ kind: 'Angebot', tone: '', title: `${o.number} ist abgelaufen`, sub: `${who} · nachhaken oder neue Version`, at: validUntil(o as Offer), mode: 'off', id: o.id, prio: 5 });
    } });
    safe(() => { for (const a of this.all("SELECT a.id, a.name, a.comment, a.answered, a.project, p.title, p.client FROM approvals a JOIN projects p ON p.id=a.project WHERE a.state='änderung' AND p.archived=0 AND NOT EXISTS (SELECT 1 FROM approvals b WHERE b.project=a.project AND b.created > a.created)"))
      add({ kind: 'Freigabe', tone: 'acc', title: `Änderung gewünscht: ${a.name}`, sub: `${a.client} · ${a.comment ? String(a.comment).slice(0, 90) : a.title}`, at: a.answered, mode: 'proj', id: a.project, prio: 1 }); });
    safe(() => { for (const a of this.all("SELECT a.name, a.answered, a.project, p.client FROM approvals a JOIN projects p ON p.id=a.project WHERE a.state='freigegeben' AND p.archived=0 AND a.answered > ?", Date.now() - 3 * DAY))
      add({ kind: 'Freigabe', tone: 'ok', title: `Freigegeben: ${a.name}`, sub: `${a.client} · weiter geht's`, at: a.answered, mode: 'proj', id: a.project, prio: 3 }); });
    safe(() => { for (const p of this.all("SELECT id, title, client, updated FROM projects WHERE archived=0 AND sent=1 AND unlocked=0 AND type='foto'"))
      add({ kind: 'Projekt', tone: 'acc', title: 'Bildauswahl ist da', sub: `${p.client} · ${p.title}`, at: p.updated, mode: 'proj', id: p.id, prio: 2 }); });
    safe(() => { for (const i of this.all("SELECT * FROM invoices WHERE status IN ('offen','entwurf')")) {
      const who = i.company || i.client || 'ohne Kunde';
      if (i.status === 'entwurf') add({ kind: 'Rechnung', tone: '', title: 'Rechnungsentwurf fertig machen', sub: `${who} · ${i.title || ''}`, at: i.updated, mode: 'buch', id: i.id, prio: 4 });
      else if (isOverdue(i)) add({ kind: 'Rechnung', tone: 'danger', title: `${i.number} ist überfällig`, sub: `${who} · ${(invTotals(i).gross / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`, at: i.issued, mode: 'buch', id: i.id, prio: 1 });
    } });
    return out.sort((a, b) => a.prio - b.prio || (b.at || 0) - (a.at || 0)).slice(0, 60);
  }

  /** Festgeschriebene Rechnungen eines Projekts (direkt oder über das Angebot des Projekts). */
  clientInvoices(pid: string): Row[] {
    try {
      return this.all("SELECT * FROM invoices WHERE status <> 'entwurf' AND number IS NOT NULL AND (project=? OR offer IN (SELECT id FROM offers WHERE project=?)) ORDER BY issued DESC", pid, pid);
    } catch { return []; }
  }

  waiting(p: Row) {
    const open = this.one("SELECT COUNT(*) AS n FROM approvals WHERE project=? AND state='offen'", p.id)?.n ?? 0;
    const gallery = this.one("SELECT COUNT(*) AS n FROM files WHERE project=? AND kind='gallery'", p.id)?.n ?? 0;
    return open > 0 || (gallery > 0 && !p.sent);
  }

  async saveFile(project: string, kind: string, file: File, pos = 0) {
    if (file.size > MAX_FILE) throw new Error('Datei zu groß (max. 30 MB pro Datei)');
    const id = rand(10);
    const buf = new Uint8Array(await file.arrayBuffer());
    const n = Math.max(1, Math.ceil(buf.length / CHUNK));
    for (let i = 0; i < n; i++) this.sql.exec('INSERT INTO chunks VALUES (?,?,?)', id, i, buf.subarray(i * CHUNK, (i + 1) * CHUNK));
    this.sql.exec(
      'INSERT INTO files (id, project, kind, name, mime, size, chunks, pos, created) VALUES (?,?,?,?,?,?,?,?,?)',
      id, project, kind, clean(file.name, 160) || 'datei', clean(file.type, 100) || 'application/octet-stream', buf.length, n, pos, Date.now(),
    );
    return id;
  }
  deleteFile(id: string) {
    this.sql.exec('DELETE FROM chunks WHERE file=?', id);
    this.sql.exec('DELETE FROM files WHERE id=?', id);
  }
  serveFile(f: Row, download: boolean) {
    let n = 0;
    const body = new ReadableStream({
      pull: (c) => {
        const r = this.one('SELECT data FROM chunks WHERE file=? AND n=?', f.id, n++);
        if (!r) return c.close();
        c.enqueue(new Uint8Array(r.data as ArrayBuffer));
      },
    });
    const name = encodeURIComponent(f.name);
    return new Response(body, {
      headers: {
        'Content-Type': f.mime,
        'Content-Length': String(f.size),
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${name}`,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      },
    });
  }

  /* ---------- Anmeldung --------------------------------------------------- */
  authed(req: Request) {
    const m = (req.headers.get('Cookie') || '').match(/(?:^|;\s*)nan_s=([a-f0-9]{64})/);
    if (!m) return false;
    const s = this.one('SELECT expires FROM sessions WHERE token=?', m[1]);
    return !!s && s.expires > Date.now();
  }
  async newSession() {
    const token = rand(32);
    const expires = Date.now() + SESSION_DAYS * DAY;
    this.sql.exec('DELETE FROM sessions WHERE expires < ?', Date.now());
    this.sql.exec('INSERT INTO sessions VALUES (?,?)', token, expires);
    return `nan_s=${token}; Path=/api/studio; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}`;
  }
  tooMany(ip: string) {
    const since = Date.now() - 15 * 60_000;
    this.sql.exec('DELETE FROM attempts WHERE at < ?', since);
    return (this.one('SELECT COUNT(*) AS n FROM attempts WHERE ip=?', ip)?.n ?? 0) >= 8;
  }

  async auth(req: Request, action: string) {
    const ip = req.headers.get('CF-Connecting-IP') || 'local';
    const hasPw = !!this.one("SELECT v FROM meta WHERE k='pw'");
    if (action === 'me') return json({ authed: this.authed(req), setup: !hasPw });
    if (action === 'logout') {
      const m = (req.headers.get('Cookie') || '').match(/nan_s=([a-f0-9]{64})/);
      if (m) this.sql.exec('DELETE FROM sessions WHERE token=?', m[1]);
      return json({ ok: true }, 200, { 'Set-Cookie': 'nan_s=; Path=/api/studio; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
    }
    if (req.method !== 'POST') return err(405, 'Nicht erlaubt');
    if (this.tooMany(ip)) return err(429, 'Zu viele Versuche. Bitte in 15 Minuten nochmal.');
    const body = (await req.json().catch(() => ({}))) as Row;
    const password = String(body.password ?? '');
    if (action === 'setup' || action === 'password') {
      if (password.length < 10) return err(400, 'Das Passwort braucht mindestens 10 Zeichen.');
      if (action === 'setup') {
        if (hasPw) return err(400, 'Das Passwort ist schon eingerichtet.');
        const expected = (this.env.SETUP_CODE_SHA256 || '').toLowerCase();
        const got = await sha256(String(body.code ?? '').trim().toLowerCase());
        if (!expected || !safeEq(got, expected)) {
          this.sql.exec('INSERT INTO attempts VALUES (?,?)', ip, Date.now());
          return err(403, 'Der Einrichtungscode stimmt nicht.');
        }
      } else if (!this.authed(req)) return err(401, 'Bitte anmelden.');
      const salt = rand(16);
      this.sql.exec("INSERT OR REPLACE INTO meta VALUES ('pw', ?)", `${salt}:${await pbkdf2(password, salt)}`);
      this.sql.exec('DELETE FROM sessions');
      return json({ ok: true }, 200, { 'Set-Cookie': await this.newSession() });
    }
    if (action === 'login') {
      const stored = this.one("SELECT v FROM meta WHERE k='pw'")?.v as string | undefined;
      if (!stored) return err(400, 'Noch kein Passwort eingerichtet.');
      const [salt, hash] = stored.split(':');
      if (!safeEq(await pbkdf2(password, salt), hash)) {
        this.sql.exec('INSERT INTO attempts VALUES (?,?)', ip, Date.now());
        return err(403, 'Das Passwort stimmt nicht.');
      }
      return json({ ok: true }, 200, { 'Set-Cookie': await this.newSession() });
    }
    return err(404, 'Unbekannt');
  }

  /* ---------- Studio ------------------------------------------------------ */
  async studio(req: Request, parts: string[]) {
    const [res, id, sub, sid] = parts;
    const m = req.method;
    if (res === 'auth') return this.auth(req, id);
    if (!this.authed(req)) return err(401, 'Bitte anmelden.');
    if (m !== 'GET' && req.headers.get('X-Studio') !== '1') return err(403, 'Ungültige Anfrage');

    if (res === 'overview' && m === 'GET') {
      const rows = this.all('SELECT * FROM projects ORDER BY archived, updated DESC');
      const used = this.one('SELECT COALESCE(SUM(size),0) AS s FROM files')?.s ?? 0;
      return json({
        used,
        templates: TEMPLATES,
        newInquiries: this.one("SELECT COUNT(*) AS n FROM inquiries WHERE status='neu'")?.n ?? 0,
        todo: this.todo(),
        openOffers: this.one("SELECT COUNT(*) AS n FROM offers WHERE status IN ('entwurf','gesendet')")?.n ?? 0,
        mail: mailReady(this.env),
        projects: rows.map((r) => ({ ...this.project(r), waiting: this.waiting(r) })),
      });
    }
    if (res === 'inquiries' || res === 'offers') return this.sales(req, res, id, sub);
    if (res === 'books' || res === 'invoices' || res === 'expenses') return booksApi(this, req, res, id, sub);
    if (res === 'files' && id && m === 'GET') {
      const f = this.one('SELECT * FROM files WHERE id=?', id);
      if (f?.kind === 'link') return Response.redirect(f.url, 302);
      return f ? this.serveFile(f, new URL(req.url).searchParams.has('dl')) : err(404, 'Nicht gefunden');
    }
    if (res !== 'projects') return err(404, 'Unbekannt');

    if (!id) {
      if (m !== 'POST') return err(405, 'Nicht erlaubt');
      const b = (await req.json().catch(() => ({}))) as Row;
      const type = TEMPLATES[b.type] ? b.type : 'anderes';
      const pid = rand(8);
      const now = Date.now();
      if (!clean(b.title) || !clean(b.client)) return err(400, 'Kunde und Projekt fehlen.');
      this.sql.exec(
        'INSERT INTO projects (id, code, client, email, title, type, steps, created, updated, expires) VALUES (?,?,?,?,?,?,?,?,?,?)',
        pid, linkCode(), clean(b.client, 120), clean(b.email, 160), clean(b.title, 160), type, JSON.stringify(TEMPLATES[type]), now, now, now + LINK_DAYS * DAY,
      );
      this.log(pid, 'studio', 'Projekt angelegt');
      return json({ id: pid });
    }
    const p = this.one('SELECT * FROM projects WHERE id=?', id);
    if (!p) return err(404, 'Projekt nicht gefunden');

    if (!sub) {
      if (m === 'GET') {
        return json({
          ...this.project(p),
          waiting: this.waiting(p),
          approvals: this.all('SELECT * FROM approvals WHERE project=? ORDER BY created DESC', id),
          files: this.fileRows(id),
          log: this.all('SELECT * FROM log WHERE project=? ORDER BY at DESC LIMIT 80', id),
        });
      }
      if (m === 'DELETE') {
        for (const f of this.all('SELECT id FROM files WHERE project=?', id)) this.deleteFile(f.id);
        this.sql.exec('DELETE FROM approvals WHERE project=?', id);
        this.sql.exec('DELETE FROM log WHERE project=?', id);
        this.sql.exec('DELETE FROM projects WHERE id=?', id);
        return json({ ok: true });
      }
      if (m === 'PATCH') {
        const b = (await req.json().catch(() => ({}))) as Row;
        const steps = JSON.parse(p.steps);
        if (Array.isArray(b.steps)) {
          const s = b.steps.map((x: unknown) => clean(x, 60)).filter(Boolean).slice(0, 30);
          if (s.length >= 2) {
            this.sql.exec('UPDATE projects SET steps=?, step=MIN(step, ?) WHERE id=?', JSON.stringify(s), s.length - 1, id);
            this.log(id, 'studio', 'Schritte angepasst');
          }
        }
        if (Number.isInteger(b.step)) {
          const cur = JSON.parse(this.one('SELECT steps FROM projects WHERE id=?', id)!.steps);
          const st = Math.max(0, Math.min(cur.length - 1, b.step));
          this.sql.exec('UPDATE projects SET step=? WHERE id=?', st, id);
          this.log(id, 'studio', `Status: ${cur[st]}`);
        }
        for (const k of ['client', 'email', 'title', 'note'] as const)
          if (typeof b[k] === 'string') this.sql.exec(`UPDATE projects SET ${k}=? WHERE id=?`, clean(b[k], k === 'note' ? 2000 : 160), id);
        if (typeof b.unlocked === 'boolean') {
          this.sql.exec('UPDATE projects SET unlocked=? WHERE id=?', b.unlocked ? 1 : 0, id);
          this.log(id, 'studio', b.unlocked ? 'Fertige Dateien freigeschaltet' : 'Downloads gesperrt');
        }
        if (typeof b.archived === 'boolean') this.sql.exec('UPDATE projects SET archived=? WHERE id=?', b.archived ? 1 : 0, id);
        if (b.resetSelection) {
          this.sql.exec('UPDATE projects SET sent=0 WHERE id=?', id);
          this.log(id, 'studio', 'Auswahl wieder geöffnet');
        }
        if (b.newCode) {
          this.sql.exec('UPDATE projects SET code=?, expires=? WHERE id=?', linkCode(), Date.now() + LINK_DAYS * DAY, id);
          this.log(id, 'studio', 'Neuer Kundenlink erzeugt, der alte gilt nicht mehr');
        }
        void steps;
        this.touch(id);
        return json({ ok: true });
      }
      return err(405, 'Nicht erlaubt');
    }

    if (sub === 'files') {
      if (m === 'POST') {
        const form = await req.formData();
        const kind = ['file', 'gallery'].includes(String(form.get('kind'))) ? String(form.get('kind')) : 'file';
        const files = form.getAll('file').filter((f): f is File => f instanceof File);
        if (!files.length) return err(400, 'Keine Datei');
        let pos = (this.one('SELECT COALESCE(MAX(pos),0) AS p FROM files WHERE project=? AND kind=?', id, kind)?.p ?? 0) + 1;
        try {
          for (const f of files) await this.saveFile(id, kind, f, pos++);
        } catch (e) {
          return err(413, (e as Error).message);
        }
        this.log(id, 'studio', kind === 'gallery' ? `${files.length} Bild(er) in die Galerie geladen` : `${files.length} Datei(en) hochgeladen`);
        this.touch(id);
        return json({ ok: true });
      }
      if (m === 'DELETE' && sid) {
        const f = this.one('SELECT * FROM files WHERE id=? AND project=?', sid, id);
        if (!f) return err(404, 'Nicht gefunden');
        this.deleteFile(sid);
        if (f.kind === 'gallery') {
          const favs = JSON.parse(p.favs).filter((x: string) => x !== sid);
          this.sql.exec('UPDATE projects SET favs=? WHERE id=?', JSON.stringify(favs), id);
        }
        return json({ ok: true });
      }
    }

    if (sub === 'links' && m === 'POST') {
      const b = (await req.json().catch(() => ({}))) as Row;
      let url: URL;
      try {
        url = new URL(String(b.url ?? '').trim());
      } catch {
        return err(400, 'Das ist kein gültiger Link.');
      }
      if (url.protocol !== 'https:') return err(400, 'Der Link muss mit https:// beginnen.');
      const name = clean(b.name, 160) || url.hostname;
      const pos = (this.one("SELECT COALESCE(MAX(pos),0) AS p FROM files WHERE project=? AND kind IN ('file','link')", id)?.p ?? 0) + 1;
      this.sql.exec(
        'INSERT INTO files (id, project, kind, name, mime, size, chunks, pos, created, url) VALUES (?,?,?,?,?,?,?,?,?,?)',
        rand(10), id, 'link', name, 'text/uri-list', 0, 0, pos, Date.now(), url.toString().slice(0, 2000),
      );
      this.log(id, 'studio', `Link hinzugefügt: ${name}`);
      this.touch(id);
      return json({ ok: true });
    }

    if (sub === 'approvals') {
      if (m === 'POST') {
        const form = await req.formData();
        const name = clean(form.get('name'), 160);
        if (!name) return err(400, 'Name fehlt');
        const f = form.get('file');
        let fid: string | null = null;
        try {
          if (f instanceof File && f.size) fid = await this.saveFile(id, 'approval', f);
        } catch (e) {
          return err(413, (e as Error).message);
        }
        this.sql.exec(
          'INSERT INTO approvals (id, project, name, question, file, created) VALUES (?,?,?,?,?,?)',
          rand(8), id, name, clean(form.get('question'), 1000) || 'Bitte freigeben.', fid, Date.now(),
        );
        this.log(id, 'studio', `Zur Freigabe: ${name}`);
        this.touch(id);
        // Kunde per Mail informieren
        let mail: { ok: boolean; error?: string } = { ok: false };
        const pr = this.one('SELECT * FROM projects WHERE id=?', id);
        if (form.get('notify') === 'on' && pr?.email) {
          const link = `${new URL(req.url).origin}/k/${pr.code}`;
          const q = clean(form.get('question'), 1000);
          mail = await sendMail(this.env, {
            to: [pr.email],
            reply_to: this.env.CONTACT_TO?.split(',')[0]?.trim(),
            subject: `Zur Freigabe: ${name}`.slice(0, 200),
            text: `Hallo${pr.client ? ' ' + pr.client : ''},\n\nfür „${pr.title}“ gibt es etwas Neues zum Anschauen: ${name}.${q ? `\n\n${q}` : ''}\n\nHier kannst du es ansehen und freigeben oder Änderungen wünschen:\n${link}\n\nViele Grüße\nDamian Demsky\nhello@damian-demsky.de · damian-demsky.de`,
          });
          if (mail.ok) this.log(id, 'studio', `Mail an ${pr.email}: Freigabe ${name}`);
        }
        return json({ ok: true, mailed: mail.ok, mailError: form.get('notify') === 'on' && !mail.ok ? mail.error || 'Keine E-Mail-Adresse' : null });
      }
      if (m === 'DELETE' && sid) {
        const a = this.one('SELECT * FROM approvals WHERE id=? AND project=?', sid, id);
        if (a?.file) this.deleteFile(a.file);
        this.sql.exec('DELETE FROM approvals WHERE id=? AND project=?', sid, id);
        return json({ ok: true });
      }
    }
    return err(404, 'Unbekannt');
  }

  /* ---------- Kunde ------------------------------------------------------- */
  async client(req: Request, parts: string[]) {
    const [code, sub, sid] = parts;
    const p = code ? this.one('SELECT * FROM projects WHERE code=? AND archived=0', code) : undefined;
    if (!p || p.expires < Date.now()) return err(404, 'Dieser Link ist nicht (mehr) gültig.');
    const m = req.method;
    const files = this.fileRows(p.id);
    const finalsOpen = p.type !== 'foto' || !!p.unlocked;

    if (!sub && m === 'GET') {
      const steps = JSON.parse(p.steps);
      return json({
        client: p.client,
        title: p.title,
        type: p.type,
        steps,
        step: p.step,
        sent: !!p.sent,
        unlocked: !!p.unlocked,
        favs: JSON.parse(p.favs),
        note: p.note,
        approvals: this.all(
          'SELECT id, name, question, state, comment, file, created, answered FROM approvals WHERE project=? ORDER BY created DESC',
          p.id,
        ).map((a) => ({ ...a, mime: a.file ? this.one('SELECT mime FROM files WHERE id=?', a.file)?.mime : null })),
        gallery: files.filter((f) => f.kind === 'gallery').map((f) => ({ id: f.id, name: f.name })),
        files: finalsOpen ? files.filter((f) => f.kind === 'file' || f.kind === 'link').sort((a, b) => a.created - b.created).map(({ id, name, size, mime, kind, url }) => ({ id, name, size, mime, link: kind === 'link' ? url : null })) : [],
        filesLocked: !finalsOpen && files.some((f) => f.kind === 'file' || f.kind === 'link'),
        invoices: this.clientInvoices(p.id).map((i) => ({ id: i.id, number: i.number, kind: i.kind, status: i.status, issued: i.issued, due: dueDate(i), paid: i.paid, gross: invTotals(i).gross, overdue: isOverdue(i) })),
      });
    }
    if (sub === 'rechnung' && sid && m === 'GET') {
      const i = this.clientInvoices(p.id).find((x) => x.id === sid);
      if (!i) return err(404, 'Nicht gefunden');
      return new Response(invoicePdf(i), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `${new URL(req.url).searchParams.has('dl') ? 'attachment' : 'inline'}; filename="Rechnung-${i.number}.pdf"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    }
    if (sub === 'files' && sid && m === 'GET') {
      const f = files.find((x) => x.id === sid);
      if (!f || f.kind === 'link' || (f.kind === 'file' && !finalsOpen)) return err(404, 'Nicht gefunden');
      const full = this.one('SELECT * FROM files WHERE id=?', sid)!;
      // Entwürfe und Galerie nur ansehen, nicht herunterladen; nur finale Dateien als Download
      return this.serveFile(full, full.kind === 'file' && new URL(req.url).searchParams.has('dl'));
    }
    if (m !== 'POST') return err(405, 'Nicht erlaubt');
    const b = (await req.json().catch(() => ({}))) as Row;
    if (sub === 'approvals' && sid) {
      const a = this.one("SELECT * FROM approvals WHERE id=? AND project=? AND state='offen'", sid, p.id);
      if (!a) return err(404, 'Diese Freigabe ist schon erledigt.');
      const ok = b.action === 'ok';
      const comment = clean(b.comment, 1500);
      if (!ok && !comment) return err(400, 'Bitte schreib kurz, was anders werden soll.');
      this.sql.exec('UPDATE approvals SET state=?, comment=?, answered=? WHERE id=?', ok ? 'freigegeben' : 'änderung', comment, Date.now(), sid);
      this.log(p.id, 'kunde', ok ? `Freigegeben: ${a.name}` : `Änderung gewünscht: ${a.name}`);
      this.sql.exec('UPDATE projects SET updated=? WHERE id=?', Date.now(), p.id);
      return json({ ok: true });
    }
    if (sub === 'favs') {
      if (p.sent) return err(400, 'Die Auswahl ist schon abgeschickt.');
      const ids = new Set(files.filter((f) => f.kind === 'gallery').map((f) => f.id));
      const favs = (Array.isArray(b.favs) ? b.favs : []).filter((x: unknown) => typeof x === 'string' && ids.has(x)).slice(0, 500);
      this.sql.exec('UPDATE projects SET favs=? WHERE id=?', JSON.stringify(favs), p.id);
      if (b.send) {
        if (!favs.length) return err(400, 'Bitte wähle mindestens ein Bild.');
        this.sql.exec('UPDATE projects SET sent=1, updated=? WHERE id=?', Date.now(), p.id);
        this.log(p.id, 'kunde', `Auswahl abgeschickt: ${favs.length} Bilder`);
      }
      return json({ ok: true });
    }
    return err(404, 'Unbekannt');
  }


  /* ---------- Anfragen und Angebote --------------------------------------- */
  async storeInquiry(req: Request) {
    const b = (await req.json().catch(() => ({}))) as Row;
    const id = rand(8);
    this.sql.exec(
      'INSERT INTO inquiries (id, created, name, email, company, site, topic, areas, paket, paket_slug, budget, start, message, mailed) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id, Date.now(), clean(b.name, 120), clean(b.email, 200), clean(b.company, 160), clean(b.site, 200), clean(b.topic, 80),
      clean(b.areas, 300), clean(b.paket, 200), clean(b.paketSlug, 120), clean(b.budget, 80), clean(b.start, 120), clean(b.message, 5000), b.mailed ? 1 : 0,
    );
    if (clean(b.address)) this.sql.exec('UPDATE inquiries SET address=? WHERE id=?', clean(b.address, 300), id);
    return json({ id });
  }
  offerRow(r: Row): Offer {
    return { ...r, items: JSON.parse(r.items || '[]'), totals: undefined } as Offer;
  }
  offerOut(r: Row, deep = true): Row {
    const o = this.offerRow(r);
    // Neue Version: vorherige Fassung samt Änderungswunsch mitgeben
    const p = deep && r.replaces ? this.one('SELECT * FROM offers WHERE id=?', r.replaces) : undefined;
    return { ...o, totals: totals(o), validUntil: validUntil(o), link: `/angebot/${o.code}`, prev: p ? this.offerOut(p, false) : null };
  }
  nextNumber() {
    const y = new Date().getFullYear();
    const key = `offer-seq-${y}`;
    const n = Number(this.one('SELECT v FROM meta WHERE k=?', key)?.v ?? 0) + 1;
    this.sql.exec('INSERT OR REPLACE INTO meta VALUES (?, ?)', key, String(n));
    return `AN-${y}-${String(n).padStart(3, '0')}`;
  }
  cleanItems(v: unknown) {
    if (!Array.isArray(v)) return [];
    return v.slice(0, 60).map((i: Row) => ({
      title: clean(i.title, 200),
      desc: clean(i.desc, 1500),
      qty: Math.max(0, Math.min(9999, Math.round(Number(String(i.qty).replace(',', '.')) * 100) / 100 || 0)),
      unit: UNITS.includes(i.unit) ? i.unit : 'pauschal',
      price: Math.max(-10_000_000, Math.min(100_000_000, Math.round(Number(i.price) || 0))),
    })).filter((i) => i.title);
  }

  async sales(req: Request, res: string, id?: string, sub?: string) {
    const m = req.method;
    const origin = new URL(req.url).origin;
    if (res === 'inquiries') {
      if (!id && m === 'GET') {
        const rows = this.all('SELECT * FROM inquiries ORDER BY created DESC LIMIT 300');
        const offers = this.all('SELECT id, inquiry, number, status FROM offers WHERE inquiry IS NOT NULL');
        const ref = (oid: string) => { const o = this.one('SELECT * FROM offers WHERE id=?', oid); return o ? this.offerOut(o) : null; };
        return json({ inquiries: rows.map((r) => ({ ...r, offers: offers.filter((o) => o.inquiry === r.id), ref: r.offer ? ref(r.offer) : null })) });
      }
      if (id && m === 'PATCH') {
        const b = (await req.json().catch(() => ({}))) as Row;
        if (['neu', 'gelesen', 'erledigt'].includes(b.status)) this.sql.exec('UPDATE inquiries SET status=? WHERE id=?', b.status, id);
        return json({ ok: true });
      }
      if (id && m === 'DELETE') {
        this.sql.exec('DELETE FROM inquiries WHERE id=?', id);
        return json({ ok: true });
      }
      return err(405, 'Nicht erlaubt');
    }

    // Angebote
    if (!id) {
      if (m === 'GET') {
        return json({
          offers: this.all('SELECT * FROM offers ORDER BY updated DESC LIMIT 300').map((r) => this.offerOut(r)),
          catalog: catalog(),
          units: UNITS,
          vatRate: VAT_RATE,
          smallBusiness: SMALL_BUSINESS,
          mail: mailReady(this.env),
        });
      }
      if (m !== 'POST') return err(405, 'Nicht erlaubt');
      const b = (await req.json().catch(() => ({}))) as Row;
      const inq = b.inquiry ? this.one('SELECT * FROM inquiries WHERE id=?', b.inquiry) : undefined;
      const src = b.from ? this.one('SELECT * FROM offers WHERE id=?', b.from) : undefined;
      const oid = rand(8);
      const now = Date.now();
      let items: unknown[] = [];
      if (src) items = JSON.parse(src.items);
      else if (inq?.paket_slug) {
        const c = catalog().find((x) => x.slug === inq.paket_slug);
        if (c) items = [{ title: c.title, desc: c.desc, qty: c.unit === 'Monat' ? 3 : 1, unit: c.unit, price: c.price }];
      }
      const title = src?.title ?? (inq ? (inq.paket ? inq.paket.replace(/\s*\(.*\)$/, '').replace(' · ', ': ') : inq.areas || 'Dein Projekt') : 'Neues Angebot');
      this.sql.exec(
        'INSERT INTO offers (id, code, inquiry, client, company, email, address, title, intro, terms, items, discount, valid_days, created, updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        oid, linkCode(), src?.inquiry ?? inq?.id ?? null, src?.client ?? inq?.name ?? '', src?.company ?? inq?.company ?? '', src?.email ?? inq?.email ?? '',
        src?.address ?? inq?.address ?? '', title, src?.intro ?? (inq ? 'danke für deine Anfrage. Wie besprochen, hier mein Angebot:' : ''), src?.terms ?? '',
        JSON.stringify(items), src?.discount ?? 0, src?.valid_days ?? 30, now, now,
      );
      if (src?.b2b || (!src && inq?.company)) this.sql.exec('UPDATE offers SET b2b=1 WHERE id=?', oid);
      if (src && src.status !== 'entwurf') this.sql.exec('UPDATE offers SET replaces=? WHERE id=?', src.id, oid);
      if (inq && inq.status === 'neu') this.sql.exec("UPDATE inquiries SET status='gelesen' WHERE id=?", inq.id);
      return json({ id: oid });
    }
    const r = this.one('SELECT * FROM offers WHERE id=?', id);
    if (!r) return err(404, 'Angebot nicht gefunden');

    if (!sub) {
      if (m === 'GET') return json(this.offerOut(r));
      if (m === 'DELETE') {
        this.sql.exec('DELETE FROM offers WHERE id=?', id);
        return json({ ok: true });
      }
      if (m === 'PATCH') {
        const b = (await req.json().catch(() => ({}))) as Row;
        if (r.status !== 'entwurf') {
          if (['gesendet', 'aenderung', 'angenommen', 'abgelehnt', 'widerrufen'].includes(b.status)) {
            this.sql.exec('UPDATE offers SET status=?, updated=? WHERE id=?', b.status, Date.now(), id);
            return json({ ok: true });
          }
          return err(400, 'Ein verschicktes Angebot kann nicht mehr geändert werden. Erstelle eine neue Version.');
        }
        for (const k of ['client', 'company', 'email', 'title'] as const) if (typeof b[k] === 'string') this.sql.exec(`UPDATE offers SET ${k}=? WHERE id=?`, clean(b[k], 200), id);
        for (const k of ['address', 'intro', 'terms'] as const) if (typeof b[k] === 'string') this.sql.exec(`UPDATE offers SET ${k}=? WHERE id=?`, clean(b[k], 3000), id);
        if (b.items) this.sql.exec('UPDATE offers SET items=? WHERE id=?', JSON.stringify(this.cleanItems(b.items)), id);
        if (b.b2b !== undefined) this.sql.exec('UPDATE offers SET b2b=? WHERE id=?', b.b2b ? 1 : 0, id);
        if (b.discount !== undefined) this.sql.exec('UPDATE offers SET discount=? WHERE id=?', Math.max(0, Math.min(100, Number(String(b.discount).replace(',', '.')) || 0)), id);
        if (b.valid_days !== undefined) this.sql.exec('UPDATE offers SET valid_days=? WHERE id=?', Math.max(1, Math.min(365, Math.round(Number(b.valid_days)) || 30)), id);
        this.sql.exec('UPDATE offers SET updated=? WHERE id=?', Date.now(), id);
        return json(this.offerOut(this.one('SELECT * FROM offers WHERE id=?', id)!));
      }
      return err(405, 'Nicht erlaubt');
    }
    if (sub === 'pdf' && m === 'GET') return this.pdfResponse(r);
    if (sub === 'send' && m === 'POST') {
      const b = (await req.json().catch(() => ({}))) as Row;
      const o = this.offerRow(r);
      if (r.status === 'entwurf') {
        if (!o.items.length) return err(400, 'Das Angebot hat noch keine Positionen.');
        if (!o.client && !o.company) return err(400, 'Bitte trag den Namen des Kunden ein.');
        const number = r.number || this.nextNumber();
        this.sql.exec("UPDATE offers SET status='gesendet', number=?, sent=?, updated=? WHERE id=?", number, Date.now(), Date.now(), id);
        // Neue Version nach Änderungswunsch: alte Version zeigt dann auf die neue
        if (r.replaces) this.sql.exec("UPDATE offers SET status='ersetzt', replaced_by=?, updated=? WHERE id=? AND status IN ('gesendet','aenderung')", r.code, Date.now(), r.replaces);
      }
      const fresh = this.offerRow(this.one('SELECT * FROM offers WHERE id=?', id)!);
      let mail = { ok: false, error: '' as string | undefined };
      if (b.email !== false && fresh.email) {
        const msg = offerMail(fresh, `${origin}/angebot/${fresh.code}`, clean(b.message, 3000));
        mail = await sendMail(this.env, {
          to: [fresh.email],
          bcc: this.env.CONTACT_TO ? this.env.CONTACT_TO.split(',').map((x) => x.trim()) : undefined,
          reply_to: this.env.CONTACT_TO?.split(',')[0]?.trim(),
          ...msg,
          attachments: [{ filename: `Angebot-${fresh.number}.pdf`, content: base64(offerPdf(fresh)) }],
        });
        if (mail.ok) this.sql.exec('UPDATE offers SET emailed=? WHERE id=?', Date.now(), id);
      } else if (b.email !== false) mail.error = 'Keine E-Mail-Adresse eingetragen.';
      if (fresh.inquiry) this.sql.exec("UPDATE inquiries SET status='erledigt' WHERE id=?", fresh.inquiry);
      return json({ ok: true, emailed: mail.ok, mailError: mail.ok ? null : mail.error, offer: this.offerOut(this.one('SELECT * FROM offers WHERE id=?', id)!) });
    }
    if (sub === 'project' && m === 'POST') return json({ id: this.projectFromOffer(r).id });
    return err(404, 'Unbekannt');
  }

  /** Projekt im Kundenportal aus einem Angebot anlegen (oder das vorhandene zurückgeben). */
  projectFromOffer(r: Row): Row {
    const ex = r.project ? this.one('SELECT id, code FROM projects WHERE id=?', r.project) : undefined;
    if (ex) return ex;
    {
      const pid = rand(8);
      const now = Date.now();
      // Projekttyp aus dem Angebot erraten, Schritte kann Damian danach anpassen
      const txt = `${r.title} ${JSON.parse(r.items || '[]').map((i: Row) => i.title).join(' ')}`;
      const type = /foto|shooting|bilder/i.test(txt) ? 'foto' : /brand|logo|corporate/i.test(txt) ? 'branding' : /video|reel|film|dreh/i.test(txt) ? 'video' : /design|plakat|flyer|grafik|layout|verpackung/i.test(txt) ? 'design' : 'anderes';
      const steps = TEMPLATES[type];
      this.sql.exec(
        'INSERT INTO projects (id, code, client, email, title, type, steps, created, updated, expires) VALUES (?,?,?,?,?,?,?,?,?,?)',
        pid, linkCode(), clean(r.company || r.client, 120), clean(r.email, 160), clean(r.title, 160), type, JSON.stringify(steps), now, now, now + LINK_DAYS * DAY,
      );
      this.log(pid, 'studio', `Projekt aus Angebot ${r.number} angelegt`);
      this.sql.exec('UPDATE offers SET project=? WHERE id=?', pid, r.id);
      return this.one('SELECT id, code FROM projects WHERE id=?', pid)!;
    }
  }

  pdfResponse(r: Row) {
    const o = this.offerRow(r);
    return new Response(offerPdf(o), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="Angebot-${o.number || 'Entwurf'}.pdf"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  /** Widerrufsbutton nur bei Privatkunden, ab Annahme 14 Tage lang (großzügig: plus 1 Tag). */
  withdrawable(r: Row) {
    return !r.b2b && r.status === 'angenommen' && !!r.accepted && Date.now() < r.accepted + 15 * DAY;
  }

  /** Widerruf über die Online-Funktion (§ 356a BGB): speichern, Eingang bestätigen, Damian informieren. */
  async storeWithdrawal(req: Request, b: Row, r: Row | undefined) {
    if (clean(b.fax)) return json({ ok: true, at: Date.now() }); // Honeypot
    const name = clean(b.name, 120);
    const email = clean(b.email, 200);
    const contract = r ? `Angebot ${r.number}: ${r.title}` : clean(b.contract, 300);
    const note = clean(b.note, 2000);
    if (!name) return err(400, 'Bitte trag deinen Namen ein.');
    if (!contract) return err(400, 'Bitte gib an, welchen Vertrag du widerrufen möchtest (z. B. die Angebotsnummer).');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err(400, 'Bitte gib eine E-Mail-Adresse an, an die ich die Eingangsbestätigung schicken kann.');
    const at = Date.now();
    if (r && r.status === 'angenommen') this.sql.exec("UPDATE offers SET status='widerrufen', withdrawn=?, withdrawn_name=?, withdrawn_email=?, updated=? WHERE id=?", at, name, email, at, r.id);
    this.sql.exec(
      'INSERT INTO inquiries (id, created, status, name, email, topic, offer, message) VALUES (?,?,?,?,?,?,?,?)',
      rand(8), at, 'neu', name, email, 'Widerruf', r?.id ?? null, `WIDERRUF eingegangen am ${fmtDateTime(at)}\nVertrag: ${contract}${r ? '' : ' (nicht automatisch zugeordnet)'}${note ? '\n\n' + note : ''}`,
    );
    const conf = withdrawalMail(name, contract, at, note);
    const sent = await sendMail(this.env, { to: [email], reply_to: this.env.CONTACT_TO?.split(',')[0]?.trim(), ...conf });
    if (this.env.CONTACT_TO) {
      await sendMail(this.env, {
        to: this.env.CONTACT_TO.split(',').map((x) => x.trim()),
        subject: `Widerruf eingegangen: ${contract}`.slice(0, 200),
        text: `${name} (${email}) hat am ${fmtDateTime(at)} den Widerruf erklärt.\nVertrag: ${contract}${note ? '\n\nNachricht:\n' + note : ''}\n\nDer Kunde hat ${sent.ok ? 'automatisch' : 'NICHT automatisch (Mailversand fehlgeschlagen)'} eine Eingangsbestätigung bekommen.`,
      });
    }
    return json({ ok: true, at, contract, mailed: sent.ok });
  }

  async publicOffer(req: Request, parts: string[]) {
    const [code, sub] = parts;
    const r = code ? this.one("SELECT * FROM offers WHERE code=? AND status != 'entwurf'", code) : undefined;
    if (!r) return err(404, 'Dieses Angebot gibt es nicht (mehr).');
    if (!sub && req.method === 'GET') {
      if (!r.viewed) this.sql.exec('UPDATE offers SET viewed=? WHERE id=?', Date.now(), r.id);
      const o = this.offerOut(r);
      const { id, inquiry, project, emailed, viewed, withdrawn_email, replaces, ...pub } = o as Row;
      void id; void inquiry; void project; void emailed; void viewed; void withdrawn_email; void replaces;
      return json({ ...pub, vatRate: VAT_RATE, smallBusiness: SMALL_BUSINESS, expired: validUntil(o) < Date.now() && OPEN.includes(r.status), withdrawable: this.withdrawable(r), portal: r.status === 'angenommen' && r.project ? '/k/' + (this.one('SELECT code FROM projects WHERE id=?', r.project)?.code ?? '') : null });
    }
    if (sub === 'pdf' && req.method === 'GET') return this.pdfResponse(r);
    if (sub === 'accept' && req.method === 'POST') {
      if (!OPEN.includes(r.status)) return err(400, r.status === 'angenommen' ? 'Das Angebot ist schon angenommen.' : 'Das Angebot kann nicht mehr angenommen werden.');
      if (validUntil(this.offerRow(r)) < Date.now()) return err(400, 'Das Angebot ist abgelaufen. Schreib mir kurz, dann schicke ich dir ein neues.');
      const b = (await req.json().catch(() => ({}))) as Row;
      const name = clean(b.name, 120);
      if (!name) return err(400, 'Bitte trag deinen Namen ein.');
      if (b.confirm !== true) return err(400, 'Bitte bestätige, dass du das Angebot annimmst.');
      const early = !r.b2b && b.early === true ? 1 : 0;
      this.sql.exec("UPDATE offers SET status='angenommen', accepted=?, accepted_name=?, early_start=?, updated=? WHERE id=?", Date.now(), name, early, Date.now(), r.id);
      const origin = new URL(req.url).origin;
      // Projekt im Kundenportal gleich anlegen, damit der Kunde den Link in der Bestätigung hat
      let portal: Row | undefined;
      try { portal = this.projectFromOffer(this.one('SELECT * FROM offers WHERE id=?', r.id)!); } catch (e) { console.error(e); }
      const fresh = this.offerRow(this.one('SELECT * FROM offers WHERE id=?', r.id)!);
      if (this.env.CONTACT_TO) {
        await sendMail(this.env, {
          to: this.env.CONTACT_TO.split(',').map((x) => x.trim()),
          subject: `Angebot ${r.number} angenommen: ${r.title}`,
          text: `${name} hat das Angebot ${r.number} („${r.title}“) für ${r.company || r.client} angenommen.${r.b2b ? '' : '\n\nPrivatkunde: 14 Tage Widerrufsrecht ab heute.'}\n\nIm Studio: ${origin}/studio`,
        });
      }
      // Vertragsbestätigung an den Kunden, mit PDF (darin bei Privatkunden auch die Widerrufsbelehrung)
      if (fresh.email) {
        await sendMail(this.env, {
          to: [fresh.email],
          reply_to: this.env.CONTACT_TO?.split(',')[0]?.trim(),
          ...acceptMail(fresh, `${origin}/angebot/${fresh.code}`, portal ? `${origin}/k/${portal.code}` : ''),
          attachments: [{ filename: `Angebot-${fresh.number}.pdf`, content: base64(offerPdf(fresh)) }],
        });
      }
      return json({ ok: true });
    }
    if (sub === 'aenderung' && req.method === 'POST') {
      if (!OPEN.includes(r.status)) return err(400, 'Zu diesem Angebot kannst du keine Änderung mehr anfragen. Schreib mir einfach eine Mail.');
      if ((r.change_count || 0) >= 10) return err(429, 'Du hast schon einige Wünsche geschickt. Schreib mir bitte direkt per Mail.');
      const b = (await req.json().catch(() => ({}))) as Row;
      if (clean(b.fax)) return json({ ok: true });
      const name = clean(b.name, 120);
      const msg = clean(b.message, 3000);
      if (msg.length < 3) return err(400, 'Schreib kurz, was ich ändern soll.');
      const at = Date.now();
      this.sql.exec("UPDATE offers SET status='aenderung', change_note=?, change_at=?, change_count=COALESCE(change_count,0)+1, updated=? WHERE id=?", msg, at, at, r.id);
      this.sql.exec(
        'INSERT INTO inquiries (id, created, status, name, email, topic, offer, message) VALUES (?,?,?,?,?,?,?,?)',
        rand(8), at, 'neu', name || r.client || r.company || '', r.email || '', 'Änderungswunsch', r.id, `Änderungswunsch zu Angebot ${r.number} („${r.title}“):\n\n${msg}`,
      );
      if (this.env.CONTACT_TO) {
        await sendMail(this.env, {
          to: this.env.CONTACT_TO.split(',').map((x) => x.trim()),
          reply_to: r.email || undefined,
          subject: `Änderungswunsch zu Angebot ${r.number}: ${r.title}`.slice(0, 200),
          text: `${name || r.client || r.company} wünscht sich Änderungen am Angebot ${r.number} („${r.title}“):\n\n${msg}\n\nIm Studio kannst du mit „Neue Version erstellen“ eine überarbeitete Fassung schicken:\n${new URL(req.url).origin}/studio`,
        });
      }
      return json({ ok: true, at });
    }
    if (sub === 'widerruf' && req.method === 'POST') {
      const b = (await req.json().catch(() => ({}))) as Row;
      return this.storeWithdrawal(req, b, r);
    }
    return err(404, 'Unbekannt');
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const parts = url.pathname.split('/').filter(Boolean); // api, studio|k, ...
    try {
      if (parts[1] === 'studio') return await this.studio(req, parts.slice(2));
      if (parts[1] === 'k') return await this.client(req, parts.slice(2));
      if (parts[1] === 'angebot') return await this.publicOffer(req, parts.slice(2));
      if (parts[1] === 'internal' && parts[2] === 'inquiry' && req.method === 'POST') return await this.storeInquiry(req);
      if (parts[1] === 'widerruf' && !parts[2] && req.method === 'POST') {
        const b = (await req.json().catch(() => ({}))) as Row;
        const nr = clean(b.contract, 200);
        const m = /AN-\d{4}-\d{3,}/i.exec(nr);
        const r = m ? this.one("SELECT * FROM offers WHERE upper(number)=? AND status IN ('angenommen','widerrufen')", m[0].toUpperCase()) : undefined;
        return await this.storeWithdrawal(req, b, r);
      }
    } catch (e) {
      console.error(e);
      return err(500, 'Da ist etwas schiefgelaufen.');
    }
    return err(404, 'Unbekannt');
  }
}
