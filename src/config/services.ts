/**
 * Leistungen. Reihenfolge = Reihenfolge auf der Website.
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

export const services: Service[] = [
  {
    slug: 'branding',
    title: 'Branding & Identity',
    summary:
      'Name, Zeichen, Schrift, Farbe und die Regeln, nach denen alles zusammenspielt.',
    description:
      'Ein Erscheinungsbild ist mehr als ein Logo. Ich frage zuerst, wofür ein Unternehmen steht und mit wem es spricht. Daraus entsteht ein System, das im Alltag funktioniert: auf der Visitenkarte, am Schaufenster, im Social-Media-Profil und auf der Website.',
    items: [
      'Markenpositionierung und Konzept',
      'Logo und Wortmarke',
      'Typografie und Farbsystem',
      'Gestaltungsrichtlinien',
      'Überarbeitung bestehender Marken',
    ],
  },
  {
    slug: 'grafikdesign',
    title: 'Grafikdesign',
    summary:
      'Drucksachen und Medien, die gelesen werden wollen. Sorgfältig gesetzt und produktionsreif.',
    description:
      'Von der Geschäftsausstattung bis zum Katalog: Ich gestalte Medien mit klarer Hierarchie und sauberem Satz. Die Dateien kommen druckfertig, und auf Wunsch kümmere ich mich auch um die Abstimmung mit der Druckerei.',
    items: [
      'Geschäftsausstattung',
      'Broschüren, Kataloge, Magazine',
      'Plakate und Flyer',
      'Verpackung und Etiketten',
      'Präsentationen',
    ],
  },
  {
    slug: 'fotografie',
    title: 'Fotografie & Content',
    summary:
      'Eigene Bilder statt Stockfotos. Produkte, Räume, Menschen und Material für Kanäle aller Art.',
    description:
      'Gutes Bildmaterial ist der Unterschied zwischen austauschbar und erkennbar. Weil ich gestalte und fotografiere, entstehen Bilder, die vom ersten Moment an zum Erscheinungsbild passen.',
    items: [
      'Produkt- und Sachfotografie',
      'Porträt und Team',
      'Räume und Architektur',
      'Content für Social Media',
      'Bildbearbeitung',
    ],
  },
  {
    slug: 'social-media',
    title: 'Social Media & Marketing',
    summary:
      'Ein Auftritt mit Plan: Strategie, Gestaltung und Inhalte, die zur Marke passen.',
    description:
      'Ich helfe dabei, Kanäle sinnvoll auszuwählen, einen realistischen Rhythmus zu finden und Inhalte zu gestalten, die zur Marke gehören. Als einzelnes Projekt oder als laufende Betreuung.',
    items: [
      'Kommunikationsstrategie',
      'Vorlagen und Gestaltungsraster',
      'Redaktionsplanung',
      'Kampagnen',
      'Laufende Betreuung',
    ],
  },
  {
    slug: 'web',
    title: 'Web & Digital',
    summary:
      'Websites, die schnell laden, leicht zu pflegen sind und gestalterisch zur Marke gehören.',
    description:
      'Ich gestalte und programmiere Websites selbst. Das heißt: keine Brüche zwischen Entwurf und Umsetzung, schlanker Code und Seiten, die du später selbst pflegen kannst.',
    items: [
      'Webdesign',
      'Entwicklung und Umsetzung',
      'Landingpages',
      'Pflege und Weiterentwicklung',
      'Digitale Werkzeuge und Vorlagen',
    ],
  },
];

export const serviceBySlug = (slug: string) => services.find((s) => s.slug === slug);

/**
 * Zwei Arten der Zusammenarbeit, auf Startseite und Leistungsseite.
 * `topic` wählt im Kontaktformular die passende Option vor.
 */
export const engagementModels = [
  {
    topic: 'projekt',
    label: 'Einzelprojekt',
    text: 'Ein klar umrissenes Vorhaben mit Anfang und Ende. Zum Beispiel ein neues Logo, eine Broschüre oder eine Website. Du bekommst vorab ein Angebot mit festem Umfang.',
    cta: 'Projekt anfragen',
  },
  {
    topic: 'zusammenarbeit',
    label: 'Laufende Zusammenarbeit',
    text: 'Für alle, die regelmäßig gestalterische Unterstützung brauchen. Wir legen einen Rahmen fest, und ich arbeite mich einmal richtig ein, statt jedes Mal neu anzufangen.',
    cta: 'Zusammenarbeit anfragen',
  },
  {
    topic: 'projekt',
    label: 'Pakete',
    text: 'Feste Pakete mit klarem Umfang und Zeitraum, zum Beispiel drei Monate Social Media. Du weißt vorher genau, was du bekommst.',
    cta: 'Pakete ansehen',
    href: '/pakete',
  },
];
