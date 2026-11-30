/**
 * Abschnitt „08/15? Nö.“ auf der Startseite: was du bei mir nicht bekommst
 * (wird durchgestrichen) und was stattdessen. Reihenfolge = Anzeige.
 * Inhalte: src/data/noes.json (im Admin-Panel unter „Nicht bekommst“).
 */
import data from '@/data/noes.json';

export const noes: { items: { no: string; instead: string }[] } = data;
