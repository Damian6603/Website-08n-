import data from '@/data/site.json';

/**
 * Zentrale Konfiguration der Website.
 *
 * Texte, Kontakt, Navigation und „Gerade“ stehen in src/data/site.json und
 * lassen sich im Admin-Panel (/admin) ändern. Hier liegt nur, was technisch ist.
 *
 * Alles, was sich an Marke, Kontakt, Navigation und SEO ändern kann, steht hier.
 * Farben und Schriften liegen in src/styles/tokens.css, die Leistungen in
 * src/config/services.ts.
 *
 * Werte, die vor der Veröffentlichung noch geprüft oder ergänzt werden müssen,
 * sind mit  TODO  markiert.
 */

/* -------------------------------------------------------------------------- */
/* Marke                                                                       */
/* -------------------------------------------------------------------------- */

export type BrandKey = 'nullachtnoe' | 'demsky';

/**
 * Aktive Markenidentität. Umschalten zwischen dem Studionamen und dem
 * Personennamen: einfach den Wert ändern und neu bauen.
 */
export const ACTIVE_BRAND: BrandKey = 'nullachtnoe';

interface BrandProfile {
  /** Voller Name, wie er in Titeln, Metadaten und im Impressum erscheint. */
  name: string;
  /** Kurzform für sehr knappe Stellen (z. B. Browser-Tab). */
  short: string;
  /** Wortmarke im Header. Zwei Teile erlauben einen typografischen Wechsel. */
  wordmark: [string, string];
  /** Beschreibende Zeile unter dem Namen. */
  descriptor: string;
  /** Startseite: Headline in Zeilen. Die letzte Zeile wird hervorgehoben. */
  heroLines: string[];
  /** Startseite: kurzer Einleitungstext neben der Headline. */
  heroIntro: string;
  /**
   * Optional: Korrekturzeichen in der letzten Headline-Zeile, wie im
   * Korrekturabzug. `mark` wird durchgestrichen, `note` darüber notiert.
   */
  heroCorrection?: { mark: string; note: string };
}

export const brands: Record<BrandKey, BrandProfile> = {
  nullachtnoe: {
    name: 'NullAchtNö',
    short: '08/nö',
    wordmark: ['NullAcht', 'Nö'],
    descriptor: data.descriptor,
    heroLines: data.hero.lines,
    heroCorrection: data.hero.correction?.mark ? data.hero.correction : undefined,
    heroIntro: data.hero.intro,
  },
  demsky: {
    name: 'Damian Demsky',
    short: 'D. Demsky',
    wordmark: ['Damian', 'Demsky'],
    descriptor: 'Grafikdesign, Fotografie und digitale Kommunikation',
    heroLines: ['Gestaltung', 'mit Haltung.'],
    heroIntro:
      'Staatlich geprüfter Grafikdesigner. Ich entwickle Marken, Drucksachen, Bilder und digitale Auftritte, vom ersten Gedanken bis zur fertigen Datei.',
  },
};

export const brand = brands[ACTIVE_BRAND];

/* -------------------------------------------------------------------------- */
/* Person und Kontakt                                                         */
/* -------------------------------------------------------------------------- */

export const person = data.person;

export const contact = data.contact;

/**
 * Social-Media-Profile. Einträge mit leerer URL werden nicht angezeigt.
 * TODO: echte Profile eintragen.
 */
export const social: { label: string; url: string }[] = data.social;

/* -------------------------------------------------------------------------- */
/* Navigation                                                                 */
/* -------------------------------------------------------------------------- */

/** `small`: kleiner, ruhiger Menüpunkt (z. B. „Kein Budget?“). */
export const navigation: { label: string; href: string; small?: boolean }[] = data.navigation;

/** Fußzeile: eigene Projekte und freie Tools (z. B. „Kein Budget?“), nicht im Hauptmenü. */
export const footerLinks: { title: string; items: { label: string; href: string }[] } = data.footerLinks ?? {
  title: '',
  items: [],
};

export const legalNavigation: { label: string; href: string }[] = [
  { label: 'Impressum', href: '/impressum' },
  { label: 'Datenschutz', href: '/datenschutz' },
  { label: 'Vertrag widerrufen', href: '/widerruf' },
];

/* -------------------------------------------------------------------------- */
/* SEO                                                                        */
/* -------------------------------------------------------------------------- */

export const seo = {
  /** Sprache des Dokuments. */
  lang: 'de',
  locale: 'de_DE',
  /** Standardbeschreibung, wenn eine Seite keine eigene hat. */
  description: `${brand.name}: ${brand.descriptor}. Branding, Grafikdesign, Fotografie, Content, Social Media und Webentwicklung.`,
  /** Titelvorlage. %s wird durch den Seitentitel ersetzt. */
  titleTemplate: `%s · ${brand.name}`,
  /** Standard-Vorschaubild für Open Graph (liegt in /public). */
  ogImage: '/og-default.png',
};

/* -------------------------------------------------------------------------- */
/* Kontaktformular                                                            */
/* -------------------------------------------------------------------------- */

export const contactForm = {
  /** Endpunkt der Cloudflare Pages Function (functions/api/contact.ts). */
  endpoint: '/api/contact',
  /**
   * Öffentlicher Cloudflare-Turnstile-Schlüssel (kostenlos). Leer lassen,
   * solange Turnstile nicht eingerichtet ist. Siehe README → Kontaktformular.
   */
  turnstileSiteKey: '',
  // Auswahlfelder (Art, Leistungen, Pakete, Budget) kommen aus src/data/packages.json
};
