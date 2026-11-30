/**
 * Blätter der Startseite: Reihenfolge, Reiter-Beschriftung, Papiersorte und
 * Sichtbarkeit. Inhalte: src/data/home.json (im Admin-Panel unter „Startseite“).
 */
import data from '@/data/home.json';

export type SheetType = 'hero' | 'noes' | 'services' | 'work' | 'about' | 'contact';
export type Paper = 'paper' | 'dotted' | 'dark' | 'white' | 'stone';

export interface HomeSection {
  type: SheetType;
  id: string;
  tab: string;
  paper: Paper;
  visible?: boolean;
  title?: string;
  mark?: string;
  markType?: 'circle' | 'underline';
  linkLabel?: string;
  count?: number;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Sichtbare Blätter in Reihenfolge. Fehlt eine id, entsteht sie aus dem Reiter. */
export const homeSections: HomeSection[] = (data.sections as HomeSection[])
  .filter((s) => s.visible !== false)
  .map((s, i) => ({ ...s, id: s.id || slug(s.tab) || `blatt-${i + 1}` }));

/** Für Reiterleiste und Register: id, Beschriftung, Papier des Reiters. */
export const homeSheets = homeSections.map((s) => ({
  id: s.id,
  label: s.tab,
  paper: (s.paper === 'dotted' ? 'paper' : s.paper) as 'paper' | 'dark' | 'white' | 'stone',
}));
