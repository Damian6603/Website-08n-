// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Die endgültige Domain hier eintragen (wird für Sitemap, Canonical-URLs und
// Open-Graph-Metadaten benötigt). Siehe auch src/config/site.ts → seo.siteUrl.
const SITE_URL = process.env.SITE_URL ?? 'https://damian-demsky.de';

export default defineConfig({
  site: SITE_URL,
  trailingSlash: 'never',
  build: { format: 'file' },
  integrations: [
    sitemap({
      filter: (page) => !/\/(404|kontakt\/danke|kontakt\/fehler|studio|kunde|angebot)/.test(page),
    }),
  ],
  image: {
    // Bilder werden beim Build mit sharp in moderne Formate umgerechnet.
    responsiveStyles: false,
  },
});
