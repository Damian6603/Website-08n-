import data from '@/data/services.json';

/**
 * Leistungen (Inhalte: src/data/services.json). Reihenfolge = Reihenfolge auf der Website.
 * Die Nummerierung wird automatisch vergeben.
 *
 * `slug` verbindet Leistungen mit Projekten (Feld `services` in den
 * Projektdateien) und dient als Sprungmarke auf /leistungen.
 */

export interface Service {
  slug: string;
  title: string;
  /** Ein bis zwei Sätze für die Übersicht. */
  summary: string;
  /** Ausführlicher Text für die Leistungsseite. */
  description: string;
  /** Konkrete Bestandteile, als kurze Liste. */
  items: string[];
}

export const services: Service[] = data.services;

export const serviceBySlug = (slug: string) => services.find((s) => s.slug === slug);

/**
 * Zwei Arten der Zusammenarbeit, auf Startseite und Leistungsseite.
 * `topic` wählt im Kontaktformular die passende Option vor.
 */
export const engagementModels: { topic: string; label: string; text: string; cta: string; href?: string }[] =
  data.engagement;
