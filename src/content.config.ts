/**
 * Content Collections
 *
 * Jedes Projekt ist eine Markdown-Datei in src/content/projekte/.
 * Der Markdown-Text (unterhalb der Kopfdaten) ist die Projektbeschreibung.
 * Bilder, Galerien, Videos und Textabschnitte werden in `blocks` frei
 * kombiniert. So entsteht für jedes Projekt eine eigene Bildkomposition,
 * ohne dass am Layout programmiert werden muss.
 *
 * Eine vollständige Vorlage mit allen Möglichkeiten: src/content/projekte/_vorlage.md.example
 */
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const projekte = defineCollection({
  loader: glob({ pattern: '**/[^_]*.md', base: './src/content/projekte' }),
  schema: ({ image }) => {
    /** Ein Bild oder ein Platzhalter, falls `src` fehlt. */
    const media = z.object({
      /** Pfad relativ zur Markdown-Datei, z. B. ../../assets/projekte/name/01.jpg */
      src: image().optional(),
      /** Beschreibender Alternativtext. Pflicht, auch für Platzhalter. */
      alt: z.string(),
      /** Seitenverhältnis als „Breite/Höhe“, z. B. „4/5“, „16/9“, „1/1“. */
      ratio: z.string().regex(/^\d+(\.\d+)?\/\d+(\.\d+)?$/).optional(),
      /** Optionale Bildunterschrift. */
      caption: z.string().optional(),
    });

    const size = z.enum(['full', 'wide', 'medium', 'small']);
    const align = z.enum(['left', 'center', 'right']);

    const block = z.discriminatedUnion('type', [
      /** Textabschnitt mit kleiner Überschrift (z. B. „Ausgangssituation“). */
      z.object({
        type: z.literal('text'),
        label: z.string(),
        heading: z.string().optional(),
        /** Absätze durch Leerzeile trennen. */
        text: z.string(),
      }),
      /** Ein einzelnes Bild in wählbarer Größe und Position. */
      z.object({
        type: z.literal('image'),
        media,
        size: size.default('wide'),
        align: align.default('center'),
      }),
      /** Zwei Bilder nebeneinander, optional versetzt. */
      z.object({
        type: z.literal('pair'),
        items: z.tuple([media, media]),
        offset: z.boolean().default(false),
      }),
      /** Bildergalerie mit 2 bis 4 Spalten. */
      z.object({
        type: z.literal('gallery'),
        items: z.array(media).min(2),
        columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
      }),
      /** Video: eigene Datei (in /public) oder Einbettung (YouTube/Vimeo). */
      z.object({
        type: z.literal('video'),
        /** Pfad zu einer Datei in /public, z. B. /videos/projekt.mp4 */
        src: z.string().optional(),
        /** Alternativ: YouTube- oder Vimeo-Link. Wird erst nach Klick geladen. */
        embed: z.url().optional(),
        poster: image().optional(),
        title: z.string(),
        ratio: z.string().default('16/9'),
        caption: z.string().optional(),
      }),
      /** Großer typografischer Satz, z. B. die Kernidee des Konzepts. */
      z.object({
        type: z.literal('statement'),
        text: z.string(),
      }),
      /** Optionale Ergebnisse. Nur echte, belegbare Angaben eintragen. */
      z.object({
        type: z.literal('results'),
        label: z.string().default('Ergebnis'),
        items: z.array(z.string()).min(1),
      }),
    ]);

    return z.object({
      title: z.string(),
      client: z.string(),
      /** Jahr. Optional: ohne Angabe wird kein Jahr angezeigt. */
      year: z.union([z.string(), z.number()]).transform(String).optional(),
      /** Leistungen als Slugs aus src/config/services.ts */
      services: z.array(z.string()).default([]),
      /** Kurzbeschreibung für Übersichten und Metadaten. */
      summary: z.string(),
      /** Sortierung: kleinere Zahl = weiter vorn. */
      order: z.number().default(100),
      /** Auf der Startseite unter „Ausgewählte Arbeiten“ zeigen. */
      featured: z.boolean().default(false),
      /** Ausblenden, ohne die Datei zu löschen. */
      hidden: z.boolean().default(false),
      /** Markiert vorläufige Inhalte sichtbar als Platzhalter. */
      placeholder: z.boolean().default(false),
      /** Projektfarbe (dunkler Ton aus dem Projekt) für Kopf, Bühnen und Übergänge, z. B. "#24493c". */
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      /** Titelbild für Übersichten und Projektkopf. */
      cover: media,
      /** Darstellung in Übersichten. Ohne Angabe wird ein Rhythmus gewählt. */
      teaser: z
        .object({
          size: z.enum(['large', 'medium', 'small']).optional(),
          align: align.optional(),
        })
        .default({}),
      /** Weitere Beteiligte, z. B. „Text: Name“. */
      credits: z.array(z.string()).default([]),
      /** Externer Link zum Projekt (Website o. Ä.). */
      link: z.url().optional(),
      blocks: z.array(block).default([]),
      /** Eigener Seitentitel/Beschreibung für Suchmaschinen (optional). */
      seo: z
        .object({
          title: z.string().optional(),
          description: z.string().optional(),
        })
        .default({}),
    });
  },
});

export const collections = { projekte };
