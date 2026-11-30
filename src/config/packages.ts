/**
 * Pakete (Seite /pakete). Jedes Paket erscheint als A4-Blatt.
 *
 * TODO: Inhalte aus den A4-Angeboten übernehmen. Solange `placeholder: true`
 * gesetzt ist, wird das Paket sichtbar als Platzhalter markiert.
 * Preis leer lassen = „Preis auf Anfrage“.
 */
export interface Package {
  slug: string;
  title: string;
  /** Zeitraum oder Umfang, z. B. „3 Monate“. */
  duration: string;
  /** Für wen ist das Paket? Ein Satz. */
  forWhom: string;
  /** Was enthalten ist, eine Zeile pro Punkt. */
  includes: string[];
  /** Ablauf in kurzen Schritten (optional). */
  steps?: string[];
  /** z. B. „ab 990 €“. Leer = Preis auf Anfrage. */
  price: string;
  placeholder?: boolean;
}

import data from '@/data/packages.json';

/** Inhalte: src/data/packages.json (im Admin-Panel unter „Pakete“). */
export const packagesPage: { title: string; intro: string } = data.page;
export const packages: Package[] = data.items;
