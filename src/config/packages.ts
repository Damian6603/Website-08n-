/**
 * Pakete (Seite /pakete): ein Blatt pro Bereich, Stufen nebeneinander.
 * Inhalte: src/data/packages.json (im Admin-Panel unter „Pakete“).
 * Preise als Text, z. B. „690 €“. Leer = „Preis auf Anfrage“.
 */
import data from '@/data/packages.json';

export interface Package {
  slug: string;
  title: string;
  price: string;
  /** z. B. „/ Monat“ oder „einmalig“ */
  unit?: string;
  /** z. B. „Alles aus Essential, zusätzlich:“ */
  base?: string;
  includes: string[];
  /** Nicht enthalten, erscheint durchgestrichen. */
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
}

export interface PackageGroup {
  slug: string;
  title: string;
  items: Package[];
  extras?: PackageExtra[];
}

export const packagesPage: { title: string; intro: string; note?: string } = data.page;
export const packageGroups: PackageGroup[] = data.groups as PackageGroup[];
/** Alle Pakete flach, z. B. für Zähler. */
export const packages: Package[] = packageGroups.flatMap((g) => g.items);

/** Umsatzsteuersatz für die Bruttoangabe (Preisangabenverordnung). */
export const VAT_RATE = 0.19;
const PRICE_RE = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?\s*€/g;

/** „390 €“ (netto) → „464,10 €“ (brutto). Leer, wenn kein Betrag erkannt wird. */
export function gross(price?: string): string {
  if (!price) return '';
  const m = new RegExp(PRICE_RE.source).exec(price);
  if (!m) return '';
  const net = Number(m[1].replace(/\./g, '') + '.' + (m[2] ?? '0'));
  const g = Math.round(net * (1 + VAT_RATE) * 100) / 100;
  const digits = Number.isInteger(g) ? 0 : 2;
  return g.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: 2 }) + ' €';
}

/** Ergänzt Beträge im Fließtext um den Bruttopreis: „12 €“ → „12 € (14,28 € brutto)“. */
export function withGross(text: string): string {
  return text.replace(PRICE_RE, (m) => `${m} (${gross(m)} brutto)`);
}
