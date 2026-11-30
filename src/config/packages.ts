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

export const packagesPage = {
  title: 'Pakete',
  intro:
    'Feste Pakete mit klarem Umfang und Zeitraum. Du weißt vorher genau, was drin ist. Passt keins genau? Dann bauen wir eins, das passt.',
};

export const packages: Package[] = [
  {
    slug: 'social-media-3-monate',
    title: 'Social Media',
    duration: '3 Monate',
    forWhom: 'Platzhalter: Für wen das Paket gedacht ist, aus dem A4-Angebot übernehmen.',
    includes: [
      'Platzhalter: Leistung aus dem Angebot',
      'Platzhalter: Leistung aus dem Angebot',
      'Platzhalter: Leistung aus dem Angebot',
      'Platzhalter: Leistung aus dem Angebot',
    ],
    steps: ['Kennenlernen', 'Strategie und Plan', 'Umsetzung', 'Auswertung'],
    price: '',
    placeholder: true,
  },
  {
    slug: 'paket-2',
    title: 'Weiteres Paket',
    duration: 'Zeitraum folgt',
    forWhom: 'Platzhalter: Hier steht das nächste Angebot aus deinen A4-Blättern.',
    includes: [
      'Platzhalter: Leistung aus dem Angebot',
      'Platzhalter: Leistung aus dem Angebot',
      'Platzhalter: Leistung aus dem Angebot',
    ],
    price: '',
    placeholder: true,
  },
  {
    slug: 'paket-3',
    title: 'Weiteres Paket',
    duration: 'Zeitraum folgt',
    forWhom: 'Platzhalter: Hier steht das nächste Angebot aus deinen A4-Blättern.',
    includes: [
      'Platzhalter: Leistung aus dem Angebot',
      'Platzhalter: Leistung aus dem Angebot',
      'Platzhalter: Leistung aus dem Angebot',
    ],
    price: '',
    placeholder: true,
  },
];
