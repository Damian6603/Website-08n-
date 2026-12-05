/**
 * Zusammenarbeit & Preise (Seite /zusammenarbeit, früher /pakete).
 *
 * Die einzige Quelle für Preise, Pakete, Leistungsumfang und Konditionen ist
 * src/data/packages.json (im Admin-Panel unter „Zusammenarbeit & Preise“).
 * Seite, Anfrageformular, Startseite und Formular-Backend lesen nur von hier.
 *
 * Preise stehen als Text im Feld `price`, z. B. „690 €“ (netto). Leer = auf Anfrage.
 */
import data from '@/data/packages.json';

export type ModeSlug = 'projekt' | 'zusammenarbeit';

export interface Package {
  slug: string;
  title: string;
  /** Für wen das Paket gedacht ist (ein Satz). */
  for?: string;
  price: string;
  /** z. B. „/ Monat“ oder „einmalig“ */
  unit?: string;
  /** z. B. „Alles aus Essential, zusätzlich:“ */
  base?: string;
  includes: string[];
  /** Nicht enthalten. Steht nur in den Details, nicht in der Übersicht. */
  excludes?: string[];
  /** z. B. „Mindestlaufzeit: 3 Monate“ */
  footnote?: string;
  placeholder?: boolean;
}

export interface PackageExtra {
  title: string;
  price?: string;
  unit?: string;
  text?: string;
  items: string[];
  /** check = Haken, steps = nummeriert, info = Hinweise */
  style?: 'check' | 'steps' | 'info';
  /** Eigenständig buchbar (z. B. Mini-Shooting), zählt für „ab …“ mit. */
  standalone?: boolean;
}

export interface PackageGroup {
  slug: string;
  title: string;
  /** Verknüpfte Leistung aus services.json (Link auf /leistungen#…). */
  service?: string;
  /** Kurz: was und für wen. */
  summary: string;
  /** Text statt Preis, wenn es keine Pakete gibt. */
  priceNote?: string;
  items: Package[];
  extras?: PackageExtra[];
}

export const packagesPage: {
  /** 'einfach' = aktuelle Seite, 'vorher' = vorherige Paketseite */
  version?: 'einfach' | 'vorher';
  title: string;
  seoTitle?: string;
  description?: string;
  headline: string;
  mark?: string;
  intro: string;
  note?: string;
} = data.page;

export const packageGroups: PackageGroup[] = data.groups as PackageGroup[];
/** Alle Pakete flach. */
export const packages: Package[] = packageGroups.flatMap((g) => g.items);

export const groupBySlug = (slug: string) => packageGroups.find((g) => g.slug === slug);
export const findPackage = (slug: string) => {
  for (const g of packageGroups) {
    const p = g.items.find((i) => i.slug === slug);
    if (p) return { group: g, pkg: p };
  }
  return undefined;
};

/** Monatlich abgerechnet = laufende Zusammenarbeit, sonst Einzelprojekt. */
export const isMonthly = (unit?: string) => /monat/i.test(unit ?? '');
export const modeOf = (pkg: Package): ModeSlug => (isMonthly(pkg.unit) ? 'zusammenarbeit' : 'projekt');

/* -------------------------------------------------------------------------- */
/* Umsatzsteuer und Preisangaben (PAngV)                                       */
/* -------------------------------------------------------------------------- */

/**
 * `regelbesteuert`: Preise netto, Bruttopreis inkl. USt steht immer daneben.
 * `kleinunternehmer`: ein Preis ohne Umsatzsteuer, Hinweis nach § 19 UStG.
 */
export const vat: { mode: 'regelbesteuert' | 'kleinunternehmer'; rate: number } =
  data.vat as never;
export const VAT_RATE = vat.mode === 'kleinunternehmer' ? 0 : vat.rate / 100;
export const isSmallBusiness = vat.mode === 'kleinunternehmer';

const PRICE_RE = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?\s*€/g;

/** „1.290 €“ → 1290. NaN, wenn kein Betrag erkannt wird. */
export function amount(price?: string): number {
  if (!price) return NaN;
  const m = new RegExp(PRICE_RE.source).exec(price);
  if (!m) return NaN;
  return Number(m[1].replace(/\./g, '') + '.' + (m[2] ?? '0'));
}

export function euro(n: number): string {
  const digits = Number.isInteger(n) ? 0 : 2;
  return n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: 2 }) + ' €';
}

/** „390 €“ (netto) → „464,10 €“ (brutto). Leer ohne Betrag oder als Kleinunternehmer. */
export function gross(price?: string): string {
  const net = amount(price);
  if (Number.isNaN(net) || isSmallBusiness) return '';
  return euro(Math.round(net * (1 + VAT_RATE) * 100) / 100);
}

/** Ergänzt Beträge im Fließtext um den Bruttopreis: „12 €“ → „12 € netto (14,28 € brutto)“. */
export function withGross(text: string): string {
  if (isSmallBusiness) return text;
  return text.replace(PRICE_RE, (m) => `${m} netto (${gross(m)} brutto)`);
}

/** Kurzer Hinweis zur Steuer, z. B. unter Preisen. */
export const vatNote = isSmallBusiness
  ? 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.'
  : `Preise netto zzgl. ${vat.rate} % USt. Der Preis inkl. USt steht jeweils dabei.`;

/** Niedrigster Preis eines Bereichs (Pakete und eigenständige Extras), für „ab …“. */
export function startingPrice(g: PackageGroup): { price: string; unit?: string } | undefined {
  const candidates = [
    ...g.items.map((i) => ({ price: i.price, unit: i.unit })),
    ...(g.extras ?? []).filter((x) => x.standalone && x.price).map((x) => ({ price: x.price!, unit: x.unit })),
  ].filter((c) => !Number.isNaN(amount(c.price)));
  candidates.sort((a, b) => amount(a.price) - amount(b.price));
  return candidates[0];
}

/** Daten fürs Anfrageformular (wird als JSON in die Seite geschrieben). */
export const formData = {
  groups: packageGroups.map((g) => ({
    slug: g.slug,
    title: g.title,
    items: [
      ...g.items.map((i) => ({ slug: i.slug, title: i.title, price: i.price, unit: i.unit ?? '', mode: modeOf(i) })),
      ...(g.extras ?? [])
        .filter((x) => x.standalone && x.price)
        .map((x) => ({
          slug: `${g.slug}-${x.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          title: x.title,
          price: x.price!,
          unit: x.unit ?? '',
          mode: modeOf({ unit: x.unit } as Package),
        })),
    ],
  })),
};

/** Alle wählbaren Pakete (inkl. eigenständiger Extras) mit Bereich, für Formular und Backend. */
export const selectablePackages = formData.groups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.slug, groupTitle: g.title })));
