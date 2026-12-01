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
