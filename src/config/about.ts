/**
 * Texte für „Über mich“ (Startseite und Über-Seite).
 * Persönlich, direkt, ohne Floskeln. Platzhalter sind markiert.
 */
import { brand, person } from './site';
import portrait from '@/assets/portrait.jpg';

export const about = {
  /** Porträt: Bild in src/assets/ ablegen und hier importieren, z. B.
   *  import portrait from '@/assets/portrait.jpg';  →  portrait: portrait
   *  Solange leer, erscheint ein Platzhalter. */
  portrait: portrait as ImageMetadata | undefined,
  portraitAlt: `Porträt von ${person.name}`,

  heading: 'Hallo, ich bin Damian.',

  lead: `Ich bin staatlich geprüfter Grafikdesigner und arbeite zwischen Gestaltung, Fotografie, Marketing und Web. Wer mit ${brand.name} arbeitet, arbeitet mit mir. Vom ersten Gespräch bis zur letzten Datei.`,

  body: [
    'Mich interessiert, warum etwas so aussieht, wie es aussieht. Bevor ich gestalte, will ich verstehen, was ein Unternehmen ausmacht und wen es erreichen soll. Danach wird es genau: Raster, Schrift, Bild, Text. So lange, bis alles zusammenpasst und im Alltag funktioniert.',
    'Weil ich gestalte, fotografiere und programmiere, muss nichts zwischen verschiedenen Dienstleistern hin- und hergereicht werden. Das spart Abstimmung und hält das Ergebnis aus einem Guss.',
  ],

  /** Haltung in eigenen Worten (aus dem Portfolio). */
  quote:
    'Ich glaube nicht an Gestaltung ohne Sinn. Gute Ideen entstehen dort, wo Strategie, Ästhetik und echte Geschichten aufeinandertreffen.',

  /** Arbeitsweise (aus dem Portfolio). */
  principles: [
    {
      title: 'Strategisch',
      text: 'Ich denke Gestaltung nicht nur visuell, sondern ganzheitlich. Jede Entscheidung folgt einem Ziel: klar, nachvollziehbar und mit Blick auf Wirkung, Zielgruppe und Marke.',
    },
    {
      title: 'Kreativ',
      text: 'Ich denke anders, stelle Fragen und suche Wege abseits von Standards. So entstehen Ideen, die überraschen, Charakter haben und im Kopf bleiben.',
    },
    {
      title: 'Wirksam',
      text: 'Design muss funktionieren. Mein Anspruch ist es, Lösungen zu schaffen, die nicht nur gut aussehen, sondern sichtbar etwas bewegen.',
    },
    {
      title: 'Durchdacht',
      text: 'Gute Gestaltung steckt im Detail. Von der ersten Idee bis zur Umsetzung hat jedes Element einen Zweck. Nichts ist zufällig.',
    },
  ],

  /** Haltung zu KI (aus dem Portfolio). */
  ai: {
    heading: 'Und KI?',
    text: [
      'Künstliche Intelligenz nutze ich gezielt, um zeitintensive Fleißarbeiten effizienter umzusetzen und Prozesse für Kundinnen und Kunden wirtschaftlicher zu gestalten. Dadurch lassen sich Zeit und Kosten reduzieren, ohne Kompromisse bei Qualität und Individualität.',
      'Der kreative Kern meiner Arbeit bleibt dabei unverändert: Konzepte, Ideen, Gestaltungssysteme und gestalterische Entscheidungen entstehen vollständig aus meinem eigenen kreativen Prozess. KI dient ausschließlich als unterstützendes Werkzeug, nicht als kreative Instanz.',
    ],
  },

  /** Werkzeuge (aus dem Portfolio). */
  tools: [
    'Adobe Illustrator',
    'Adobe Photoshop',
    'Adobe InDesign',
    'Adobe Lightroom',
    'Affinity Publisher',
    'Affinity Designer',
    'Figma',
    'Shopify',
    'DaVinci Resolve',
    'Microsoft Office',
    'Meta Business Suite',
  ],

  /** Rollen, wie im Portfolio genannt. */
  roles: ['Grafikdesigner', 'Fotograf', 'Marketingmanager'],

  /** Weitere Absätze für die Über-Seite. */
  background: {
    heading: 'Werdegang',
    text: 'Gelernt habe ich Gestaltung an der Akademie für Kommunikation, parallel dazu habe ich schon selbstständig für Kunden gearbeitet. Heute verbinde ich Grafik, Fotografie und Marketing, im Studio und direkt in Unternehmen.',
    /** Stationen aus dem Lebenslauf, neueste zuerst. */
    stations: [
      { period: 'seit 10/2026', place: 'Förderverein für krebskranke Kinder e. V. Freiburg', role: 'Social Media Manager' },
      { period: 'seit 2025', place: 'Edelpink & Goldgrün', role: 'Marketingmanager (B2B)' },
      { period: '2025 – 2026', place: 'Foto Raabe GmbH', role: 'Fotograf im Außendienst' },
      { period: '2022 – 2025', place: 'Akademie für Kommunikation', role: 'Ausbildung zum staatlich geprüften Grafikdesigner' },
      { period: '2022 – 2025', place: 'IMATE', role: 'Selbstständiger Grafiker und Marketingmanager' },
      { period: 'seit 2022', place: 'DPSG Bühl', role: 'Vorstandschaft, ehrenamtlich' },
    ],
  },

  /** Ausblick, ehrlich formuliert: heute eine Person, später vielleicht mehr. */
  studio: {
    heading: 'Studio heißt hier: eine Person.',
    text: `${brand.name} ist keine Agentur mit Abteilungen. Hinter dem Namen stehe ich, und du weißt immer, wer an deinem Projekt arbeitet. Wenn das Studio wächst, steht es hier.`,
  },
};
