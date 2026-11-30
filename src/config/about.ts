/**
 * Texte für „Über mich“ (Startseite und Über-Seite).
 * Inhalte: src/data/about.json (im Admin-Panel unter „Über mich“).
 */
import { person } from './site';
import data from '@/data/about.json';
import portrait from '@/assets/portrait.jpg';

export const about = {
  /** Porträt: Bild in src/assets/ ablegen und hier importieren. */
  portrait: portrait as ImageMetadata | undefined,
  portraitAlt: `Porträt von ${person.name}`,
  ...data,
};
