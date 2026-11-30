/**
 * Zentrale Konfiguration der Website.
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
    descriptor: 'Unabhängiges Kreativstudio von Damian Demsky',
    heroLines: ['Nicht ganz', '08/15.'],
    heroCorrection: { mark: '15', note: 'nö' },
    heroIntro:
      'Grafikdesigner aus Bühl. Ich gestalte Marken, Plakate und Verpackungen, fotografiere, schneide Videos und kümmere mich um Social Media. Kurz gesagt: Ich kreiere mit allen Mitteln.',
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

export const person = {
  name: 'Damian Demsky',
  title: 'Staatlich geprüfter Grafikdesigner',
  /** Wohnort, erscheint am Porträt auf der Startseite. Leer = ausgeblendet. */
  place: 'Bühl, Baden',
  /**
   * „Gerade“: woran du im Moment arbeitest. Erscheint im Einstieg der
   * Startseite. Leere Liste = ausgeblendet.
   */
  now: [
    'Offen für neue Projekte',
    'Social Media für den Förderverein für krebskranke Kinder Freiburg',
  ],
};

export const contact = {
  /** Adresse aus dem Portfolio. */
  email: 'hello@damian-demsky.de',
  /** Optional. Leer lassen, um die Telefonnummer auszublenden. */
  phone: '',
  /** Optional, z. B. „Region XY“ oder „Remote und vor Ort“. Leer = ausgeblendet. */
  location: '',
  /** Hinweis neben der E-Mail-Adresse. */
  responseNote: 'Ich antworte in der Regel innerhalb von zwei Werktagen.',
};

/**
 * Social-Media-Profile. Einträge mit leerer URL werden nicht angezeigt.
 * TODO: echte Profile eintragen.
 */
export const social: { label: string; url: string }[] = [
  { label: 'Instagram', url: '' },
  { label: 'Behance', url: '' },
  { label: 'LinkedIn', url: '' },
];

/* -------------------------------------------------------------------------- */
/* Navigation                                                                 */
/* -------------------------------------------------------------------------- */

export const navigation: { label: string; href: string }[] = [
  { label: 'Start', href: '/' },
  { label: 'Portfolio', href: '/arbeiten' },
  { label: 'Leistungen', href: '/leistungen' },
  { label: 'Pakete', href: '/pakete' },
  { label: 'Über', href: '/ueber' },
  { label: 'Kontakt', href: '/kontakt' },
];

export const legalNavigation: { label: string; href: string }[] = [
  { label: 'Impressum', href: '/impressum' },
  { label: 'Datenschutz', href: '/datenschutz' },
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
  /** Auswahl „Worum geht es?“ im Formular. */
  topics: [
    { value: 'projekt', label: 'Ein einzelnes Projekt' },
    { value: 'zusammenarbeit', label: 'Eine laufende Zusammenarbeit' },
    { value: 'anderes', label: 'Etwas anderes' },
  ],
};
