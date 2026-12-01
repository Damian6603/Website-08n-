/**
 * Cloudflare Worker: liefert die fertig gebaute Seite aus (Ordner dist,
 * siehe wrangler.toml → [assets]) und beantwortet das Kontaktformular unter
 * POST /api/contact. Die Formularlogik liegt in functions/api/contact.ts.
 */
import { onRequestPost } from '../functions/api/contact';

interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  RESEND_API_KEY?: string;
  CONTACT_TO?: string;
  CONTACT_FROM?: string;
  TURNSTILE_SECRET?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/contact') {
      if (request.method === 'POST') return onRequestPost({ request, env });
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
    }
    if (pathname.startsWith('/api/')) return new Response('Not Found', { status: 404 });
    return env.ASSETS.fetch(request);
  },
};
