/**
 * Texte für „Über mich“ (Startseite und Über-Seite).
 * Persönlich, direkt, ohne Floskeln. Platzhalter sind markiert.
 */
import { brand, person } from './site';

export const about = {
  /** Porträt: Bild in src/assets/ ablegen und hier importieren, z. B.
   *  import portrait from '@/assets/portrait.jpg';  →  portrait: portrait
   *  Solange leer, erscheint ein Platzhalter. */
  portrait: undefined as ImageMetadata | undefined,
  portraitAlt: `Porträt von ${person.name}`,

  heading: 'Hallo, ich bin Damian.',

  lead: `Ich bin staatlich geprüfter Grafikdesigner und arbeite zwischen Gestaltung, Fotografie, Marketing und Web. Wer mit ${brand.name} arbeitet, arbeitet mit mir. Vom ersten Gespräch bis zur letzten Datei.`,

  body: [
    'Mich interessiert, warum etwas so aussieht, wie es aussieht. Bevor ich gestalte, will ich verstehen, was ein Unternehmen ausmacht und wen es erreichen soll. Danach wird es genau: Raster, Schrift, Bild, Text. So lange, bis alles zusammenpasst und im Alltag funktioniert.',
    'Weil ich gestalte, fotografiere und programmiere, muss nichts zwischen verschiedenen Dienstleistern hin- und hergereicht werden. Das spart Abstimmung und hält das Ergebnis aus einem Guss.',
  ],

  principles: [
    {
      title: 'Erst verstehen, dann gestalten.',
      text: 'Ich stelle viele Fragen, bevor ich den ersten Entwurf zeige. Die Antworten sind die halbe Arbeit.',
    },
    {
      title: 'Wenige Dinge, richtig gemacht.',
      text: 'Lieber ein klares System, das lange trägt, als viele Ideen ohne Zusammenhang.',
    },
    {
      title: 'Direkt und auf Augenhöhe.',
      text: 'Du sprichst immer mit der Person, die auch gestaltet. Ehrliche Einschätzung inklusive, auch wenn sie mal unbequem ist.',
    },
  ],

  /** Weitere Absätze für die Über-Seite. */
  background: {
    heading: 'Werdegang',
    /** TODO: Ausbildung, Stationen und Schwerpunkte ergänzen. */
    placeholder: true,
    text: 'Platzhalter: Hier kurz und sachlich den eigenen Weg beschreiben. Ausbildung zum staatlich geprüften Grafikdesigner, wichtige Stationen, Schwerpunkte und was dich heute antreibt. Drei bis fünf Sätze genügen.',
  },

  /** Ausblick, ehrlich formuliert: heute eine Person, später vielleicht mehr. */
  studio: {
    heading: 'Studio heißt hier: eine Person.',
    text: `${brand.name} ist keine Agentur mit Abteilungen. Hinter dem Namen stehe ich, und du weißt immer, wer an deinem Projekt arbeitet. Wenn das Studio wächst, steht es hier.`,
  },
};
