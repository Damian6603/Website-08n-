/**
 * Cloudflare Pages Function: POST /api/contact
 *
 * Nimmt das Kontaktformular entgegen, prüft die Eingaben und versendet die
 * Nachricht per E-Mail über die API von Resend (kostenloser Tarif genügt).
 *
 * Benötigte Umgebungsvariablen (Cloudflare Dashboard → Pages-Projekt →
 * Einstellungen → Variablen und Geheimnisse):
 *
 *   RESEND_API_KEY    API-Schlüssel von resend.com            (Geheimnis)
 *   CONTACT_TO        Empfängeradresse, z. B. hallo@deine-domain.de
 *   CONTACT_FROM      Absender auf einer bei Resend verifizierten Domain,
 *                     z. B. "Website <formular@deine-domain.de>"
 *   TURNSTILE_SECRET  optional: geheimer Schlüssel für Cloudflare Turnstile
 *
 * Ist der Versand nicht eingerichtet, antwortet die Funktion ehrlich mit
 * einem Fehler (503). Es wird nie ein Erfolg vorgetäuscht.
 */

interface Env {
  /** Kundenportal (Studio): speichert jede Anfrage zusätzlich als Nachricht. */
  PORTAL?: { fetch: (input: string, init?: RequestInit) => Promise<Response> };
  RESEND_API_KEY?: string;
  CONTACT_TO?: string;
  CONTACT_FROM?: string;
  TURNSTILE_SECRET?: string;
}

interface Context {
  request: Request;
  env: Env;
}

import packages from '../../src/data/packages.json';

const TOPICS: Record<string, string> = {
  projekt: 'Einzelprojekt',
  zusammenarbeit: 'Laufende Zusammenarbeit',
  unsicher: 'Noch unsicher',
  anderes: 'Noch unsicher',
};

/** Bereiche und Pakete aus derselben Datei wie die Website (src/data/packages.json). */
type Group = { slug: string; title: string; items: { slug: string; title: string; price: string; unit?: string }[]; extras?: { title: string; price?: string; unit?: string; standalone?: boolean }[] };
const GROUPS = (packages as { groups: Group[] }).groups;
const AREAS = new Map(GROUPS.map((g) => [g.slug, g.title]));
const PACKAGES = new Map<string, string>();
for (const g of GROUPS) {
  for (const i of g.items) PACKAGES.set(i.slug, `${g.title} · ${i.title} (${i.price} ${i.unit ?? ''} netto)`.replace(/\s+\)/, ')'));
  for (const x of g.extras ?? []) {
    if (!x.standalone || !x.price) continue;
    const slug = `${g.slug}-${x.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    PACKAGES.set(slug, `${g.title} · ${x.title} (${x.price} ${x.unit ?? ''} netto)`.replace(/\s+\)/, ')'));
  }
}
/** Ausgefüllt in weniger als dieser Zeit = sehr wahrscheinlich ein Bot. */
const MIN_FILL_MS = 2500;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function respond(request: Request, status: number, ok: boolean, message: string): Response {
  const wantsJson = (request.headers.get('Accept') ?? '').includes('application/json');
  if (wantsJson) {
    return new Response(JSON.stringify({ ok, message }), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  // Ohne JavaScript: auf eine statische Statusseite weiterleiten.
  const target = new URL(ok ? '/kontakt/danke' : '/kontakt/fehler', request.url);
  return Response.redirect(target.toString(), 303);
}

async function verifyTurnstile(token: string, secret: string, ip: string | null): Promise<boolean> {
  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const data = (await res.json().catch(() => ({}))) as { success?: boolean };
  return data.success === true;
}

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  // Nur Anfragen von der eigenen Website annehmen (Schutz vor fremden Formularen)
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) {
    return respond(request, 403, false, 'Die Anfrage wurde abgelehnt.');
  }
  // Übergroße Anfragen gar nicht erst lesen
  if (Number(request.headers.get('Content-Length') ?? 0) > 32_000) {
    return respond(request, 413, false, 'Die Nachricht ist zu lang.');
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return respond(request, 400, false, 'Die Anfrage konnte nicht gelesen werden.');
  }

  const field = (name: string) => String(form.get(name) ?? '').trim();
  // Zeilenumbrüche aus einzeiligen Feldern entfernen (Betreffzeile bleibt sauber)
  const line = (name: string) => field(name).replace(/[\r\n\t]+/g, ' ');
  const name = line('name').slice(0, 120);
  const email = line('email').slice(0, 200);
  const message = field('message').slice(0, 5000);
  const topic = TOPICS[field('topic')] ?? '';
  const paketRaw = line('paket').slice(0, 120);
  // Neue Links schicken die Paket-ID, alte Links den Text „Bereich: Paket“
  const paket = PACKAGES.get(paketRaw) ?? paketRaw;
  const areas = form
    .getAll('leistung')
    .map((v) => AREAS.get(String(v)))
    .filter(Boolean) as string[];
  const budget = line('budget').slice(0, 80);
  const start = line('start').slice(0, 120);
  const company = line('firma').slice(0, 160);
  // „Straße 1, 77815 Ort“ → zweizeilig fürs Angebot
  const address = line('anschrift').slice(0, 300).replace(/,\s*(?=\d{4,5}\s)/, '\n');
  const site = line('webseite').slice(0, 200);

  // Honeypot: Bots füllen das versteckte Feld aus. Still verwerfen,
  // aber nicht als Erfolg melden.
  if (field('fax')) {
    return respond(request, 400, false, 'Die Anfrage wurde abgelehnt.');
  }
  // Zeitfalle: Das Formular setzt beim Laden einen Zeitstempel (nur mit JavaScript)
  const t = Number(field('t'));
  if (t && Date.now() - t < MIN_FILL_MS) {
    return respond(request, 429, false, 'Das ging sehr schnell. Bitte warte einen Moment und sende dann noch einmal.');
  }

  if (!name || !email || !message) {
    return respond(request, 422, false, 'Bitte fülle Name, E-Mail und die kurze Beschreibung aus.');
  }
  if (!EMAIL_RE.test(email)) {
    return respond(request, 422, false, 'Die E-Mail-Adresse scheint nicht zu stimmen.');
  }

  if (env.TURNSTILE_SECRET) {
    const token = field('cf-turnstile-response');
    const valid = token && (await verifyTurnstile(token, env.TURNSTILE_SECRET, request.headers.get('CF-Connecting-IP')));
    if (!valid) {
      return respond(request, 403, false, 'Die Spam-Prüfung ist fehlgeschlagen. Bitte versuche es erneut.');
    }
  }

  const mailReady = !!(env.RESEND_API_KEY && env.CONTACT_TO && env.CONTACT_FROM);
  // Anfrage im Studio speichern (zusätzlich zur Mail). Klappt das, ist sie angekommen,
  // auch wenn der Mailversand gerade nicht funktioniert.
  let stored = false;
  if (env.PORTAL) {
    try {
      const r = await env.PORTAL.fetch('https://portal/api/internal/inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, company, address, site, topic, areas: areas.join(', '), paket, paketSlug: PACKAGES.has(paketRaw) ? paketRaw : '', budget, start, message, mailed: mailReady }),
      });
      stored = r.ok;
    } catch (e) {
      console.error('Studio-Speicherung fehlgeschlagen', e);
    }
  }
  if (!mailReady) {
    return stored
      ? respond(request, 200, true, 'Danke, deine Anfrage ist angekommen.')
      : respond(request, 503, false, 'Der Formularversand ist noch nicht eingerichtet.');
  }

  const row = (label: string, value: string) => (value ? [`${(label + ':').padEnd(13)}${value}`] : []);
  const text = [
    `Neue Anfrage über die Website`,
    ``,
    ...row('Name', name),
    ...row('E-Mail', email),
    ...row('Unternehmen', company),
    ...row('Anschrift', address.replace(/\s*\n\s*/g, ', ')),
    ...row('Website', site),
    ``,
    ...row('Art', topic),
    ...row('Leistungen', areas.join(', ')),
    ...row('Paket', paket),
    ...row('Budget', budget),
    ...row('Start', start),
    ``,
    message,
  ].join('\n');
  const subjectTopic = paket || areas.join(', ') || topic || 'Allgemein';

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.CONTACT_FROM,
        to: env.CONTACT_TO.split(',').map((s) => s.trim()),
        reply_to: email,
        subject: `Anfrage: ${subjectTopic} – ${name}${company ? ` (${company})` : ''}`.slice(0, 200),
        text,
      }),
    });

    if (!res.ok) {
      console.error('Resend error', res.status, await res.text().catch(() => ''));
      if (!stored) return respond(request, 502, false, 'Der Versand ist fehlgeschlagen.');
    }
  } catch (error) {
    console.error('Resend request failed', error);
    if (!stored) return respond(request, 502, false, 'Der Versand ist fehlgeschlagen.');
  }

  return respond(request, 200, true, 'Danke, deine Anfrage ist angekommen.');
}

/** Andere Methoden ablehnen. */
export async function onRequest(): Promise<Response> {
  return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
}
