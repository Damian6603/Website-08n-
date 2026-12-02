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

export interface PortalEnv {
  SETUP_CODE_SHA256?: string;
}

type Row = Record<string, any>;
const CHUNK = 1_500_000;
const MAX_FILE = 30 * 1024 * 1024;
const SESSION_DAYS = 180;
const LINK_DAYS = 120;
const DAY = 86_400_000;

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
      'INSERT INTO files VALUES (?,?,?,?,?,?,?,?,?)',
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
        projects: rows.map((r) => ({ ...this.project(r), waiting: this.waiting(r) })),
      });
    }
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
        return json({ ok: true });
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
      });
    }
    if (sub === 'files' && sid && m === 'GET') {
      const f = files.find((x) => x.id === sid);
      if (!f || f.kind === 'link' || (f.kind === 'file' && !finalsOpen)) return err(404, 'Nicht gefunden');
      const full = this.one('SELECT * FROM files WHERE id=?', sid)!;
      return this.serveFile(full, new URL(req.url).searchParams.has('dl'));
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

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const parts = url.pathname.split('/').filter(Boolean); // api, studio|k, ...
    try {
      if (parts[1] === 'studio') return await this.studio(req, parts.slice(2));
      if (parts[1] === 'k') return await this.client(req, parts.slice(2));
    } catch (e) {
      console.error(e);
      return err(500, 'Da ist etwas schiefgelaufen.');
    }
    return err(404, 'Unbekannt');
  }
}
