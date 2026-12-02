/**
 * Cloudflare Worker: liefert die fertig gebaute Seite aus (Ordner dist,
 * siehe wrangler.toml → [assets]) und beantwortet das Kontaktformular unter
 * POST /api/contact. Die Formularlogik liegt in functions/api/contact.ts.
 */
import { onRequestPost } from '../functions/api/contact';
import { Portal } from './portal';

export { Portal };

interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  RESEND_API_KEY?: string;
  CONTACT_TO?: string;
  CONTACT_FROM?: string;
  TURNSTILE_SECRET?: string;
  SETUP_CODE_SHA256?: string;
  PORTAL: DurableObjectNamespace<Portal>;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/contact') {
      if (request.method === 'POST') return onRequestPost({ request, env });
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
    }
    // Kundenportal: Studio und Kundenlinks laufen über das Durable Object
    if (pathname.startsWith('/api/studio/') || pathname.startsWith('/api/k/')) {
      return env.PORTAL.get(env.PORTAL.idFromName('main')).fetch(request);
    }
    // Kundenlink damian-demsky.de/k/abcd-… zeigt die Kundenseite
    if (pathname.startsWith('/k/')) {
      const res = await env.ASSETS.fetch(new Request(new URL('/kunde', request.url), request));
      const out = new Response(res.body, res);
      out.headers.set('X-Robots-Tag', 'noindex, nofollow');
      out.headers.set('Referrer-Policy', 'no-referrer');
      out.headers.set('Cache-Control', 'no-store');
      return out;
    }
    if (pathname.startsWith('/api/')) return new Response('Not Found', { status: 404 });
    return env.ASSETS.fetch(request);
  },
};
