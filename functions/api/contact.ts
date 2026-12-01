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
  RESEND_API_KEY?: string;
  CONTACT_TO?: string;
  CONTACT_FROM?: string;
  TURNSTILE_SECRET?: string;
}

interface Context {
  request: Request;
  env: Env;
}

const TOPICS: Record<string, string> = {
  projekt: 'Einzelprojekt',
  zusammenarbeit: 'Laufende Zusammenarbeit',
  anderes: 'Anderes',
};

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
  const topic = TOPICS[field('topic')] ?? TOPICS.anderes;
  const paket = line('paket').slice(0, 120);

  // Honeypot: Bots füllen das versteckte Feld aus. Still verwerfen,
  // aber nicht als Erfolg melden.
  if (field('website')) {
    return respond(request, 400, false, 'Die Anfrage wurde abgelehnt.');
  }

  if (!name || !email || !message) {
    return respond(request, 422, false, 'Bitte fülle Name, E-Mail und Nachricht aus.');
  }
  if (!EMAIL_RE.test(email)) {
    return respond(request, 422, false, 'Die E-Mail-Adresse scheint nicht zu stimmen.');
  }
  if (field('consent') !== 'ja') {
    return respond(request, 422, false, 'Bitte bestätige den Hinweis zum Datenschutz.');
  }

  if (env.TURNSTILE_SECRET) {
    const token = field('cf-turnstile-response');
    const valid = token && (await verifyTurnstile(token, env.TURNSTILE_SECRET, request.headers.get('CF-Connecting-IP')));
    if (!valid) {
      return respond(request, 403, false, 'Die Spam-Prüfung ist fehlgeschlagen. Bitte versuche es erneut.');
    }
  }

  if (!env.RESEND_API_KEY || !env.CONTACT_TO || !env.CONTACT_FROM) {
    return respond(request, 503, false, 'Der Formularversand ist noch nicht eingerichtet.');
  }

  const text = [
    `Neue Anfrage über das Kontaktformular`,
    ``,
    `Name:    ${name}`,
    `E-Mail:  ${email}`,
    `Anliegen: ${topic}`,
    ...(paket ? [`Paket:   ${paket}`] : []),
    ``,
    message,
  ].join('\n');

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
        subject: `Anfrage: ${paket || topic} – ${name}`,
        text,
      }),
    });

    if (!res.ok) {
      console.error('Resend error', res.status, await res.text().catch(() => ''));
      return respond(request, 502, false, 'Der Versand ist fehlgeschlagen.');
    }
  } catch (error) {
    console.error('Resend request failed', error);
    return respond(request, 502, false, 'Der Versand ist fehlgeschlagen.');
  }

  return respond(request, 200, true, 'Danke, deine Nachricht ist angekommen.');
}

/** Andere Methoden ablehnen. */
export async function onRequest(): Promise<Response> {
  return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
}
