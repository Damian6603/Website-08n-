# NullAchtNö / Damian Demsky – Website

Portfolio und Studio-Website. Gebaut mit [Astro](https://astro.build) und TypeScript, ohne UI-Bibliothek, mit fast keinem clientseitigen JavaScript. Läuft kostenlos auf Cloudflare Workers (statische Dateien plus ein kleiner Worker fürs Kontaktformular).

---

## 1. Projektstruktur

```
.
├── astro.config.mjs          Astro-Konfiguration (Domain, Sitemap)
├── wrangler.toml             Cloudflare-Konfiguration (Worker + statische Dateien aus dist)
├── worker/index.ts           Worker: liefert dist aus, leitet POST /api/contact an das Formular
├── functions/
│   └── api/contact.ts        Kontaktformular: Prüfung und Versand über Resend
├── public/                   Dateien, die unverändert ausgeliefert werden
│   ├── favicon.svg
│   ├── og-default.png        Vorschaubild für Social Media / Messenger
│   └── _headers              HTTP-Header für Cloudflare
└── src/
    ├── config/
    │   ├── site.ts           ★ Marke, Kontakt, Social Media, Navigation, SEO, Formular
    │   ├── services.ts       ★ Leistungen und Formen der Zusammenarbeit
    │   └── about.ts          ★ Texte und Porträt für „Über mich“
    ├── styles/
    │   ├── tokens.css        ★ Farben, Schriften, Größen, Abstände, Raster
    │   └── global.css        Basis-Stile und typografische Rollen
    ├── content.config.ts     Aufbau (Schema) der Projektdateien
    ├── content/projekte/     ★ Ein Projekt = eine Markdown-Datei
    │   └── _vorlage.md.example   Vorlage mit allen Möglichkeiten
    ├── assets/projekte/      ★ Projektbilder (werden automatisch optimiert)
    ├── components/           Wiederverwendbare Bausteine
    │   └── case/             Bausteine der Projektseiten (Blöcke, Video)
    ├── layouts/              Seitengerüst und Layout für Rechtstexte
    ├── lib/                  Hilfsfunktionen
    └── pages/                Seiten (Dateiname = Adresse)
        ├── index.astro           Startseite
        ├── arbeiten/index.astro  Projektübersicht
        ├── arbeiten/[id].astro   Projektseite (für jedes Projekt automatisch)
        ├── leistungen.astro
        ├── ueber.astro
        ├── kontakt/              Kontakt + Statusseiten nach dem Versand
        ├── impressum.astro
        ├── datenschutz.astro
        ├── 404.astro
        └── robots.txt.ts
```

Mit ★ markierte Stellen sind die, an denen man im Alltag Inhalte ändert.

---

## Admin-Panel

Texte, Blätter der Startseite, Pakete und Projekte lassen sich unter `/admin` ohne Code bearbeiten (Sveltia CMS, Anmeldung mit GitHub-Token). Einrichtung und Bedienung: [ADMIN.md](ADMIN.md). Die Inhalte liegen in `src/data/*.json` und `src/content/projekte/`.

## 2. Lokale Installation

Voraussetzung: [Node.js](https://nodejs.org) ab Version 22.

```bash
npm install
```

## 3. Entwicklungsumgebung starten

```bash
npm run dev          # Vorschau mit automatischem Neuladen: http://localhost:4321
npm run build        # fertige Website nach dist/ bauen
npm run preview      # gebaute Website ansehen
npm run check        # TypeScript und Inhalte prüfen
```

Das Kontaktformular braucht die Serverfunktion. Lokal testen:

```bash
cp .dev.vars.example .dev.vars    # Schlüssel eintragen (siehe Abschnitt 9)
npm run build
npx wrangler dev                  # http://localhost:8787
```

Ohne eingetragene Schlüssel meldet das Formular ehrlich: „Der Formularversand ist noch nicht eingerichtet.“ Es wird nie ein Erfolg vorgetäuscht.

---

## 4. Inhalte bearbeiten

| Was                                   | Wo                                    |
| ------------------------------------- | ------------------------------------- |
| Markenname (NullAchtNö ↔ Damian Demsky) | `src/config/site.ts` → `ACTIVE_BRAND` |
| Headline und Einleitung der Startseite | `src/config/site.ts` → `brands`       |
| E-Mail, Telefon, Ort                  | `src/config/site.ts` → `contact`      |
| Social-Media-Links                    | `src/config/site.ts` → `social` (leere URL = ausgeblendet) |
| Navigation                            | `src/config/site.ts` → `navigation`   |
| SEO-Beschreibung, Titelvorlage        | `src/config/site.ts` → `seo`          |
| Leistungen                            | `src/config/services.ts`              |
| „Über mich“, Arbeitsweise, Porträt    | `src/config/about.ts`                 |
| Ablauf der Zusammenarbeit             | `src/pages/leistungen.astro`          |
| Impressum, Datenschutz                | `src/pages/impressum.astro`, `src/pages/datenschutz.astro` |

**Marke wechseln:** In `src/config/site.ts` `ACTIVE_BRAND` auf `'demsky'` oder `'nullachtnoe'` setzen. Wortmarke, Seitentitel, Metadaten, Hero-Text und Footer passen sich an. Das Vorschaubild `public/og-default.png` zeigt den Text von NullAchtNö und sollte bei einem Markenwechsel ersetzt werden.

**Anrede:** Die Texte duzen durchgängig. Wer lieber siezt, ändert die Texte in den drei Konfigurationsdateien und auf der Leistungsseite.

---

## 5. Neue Projekte hinzufügen

1. `src/content/projekte/_vorlage.md.example` kopieren und umbenennen, z. B. `kaffeeroesterei.md`. Der Dateiname wird zur Adresse: `/arbeiten/kaffeeroesterei`.
2. Bilder in einen eigenen Ordner legen: `src/assets/projekte/kaffeeroesterei/`.
3. Kopfdaten ausfüllen (Titel, Auftraggeber, Jahr, Leistungen, Kurzbeschreibung, Titelbild).
4. Unterhalb der Kopfdaten die Projektbeschreibung schreiben (normales Markdown).
5. Unter `blocks` die Seite zusammensetzen. Verfügbare Blöcke:

| Block       | Wofür                                                               |
| ----------- | ------------------------------------------------------------------- |
| `text`      | Abschnitt mit Bezeichnung (Ausgangssituation, Konzept, Umsetzung …) |
| `image`     | Einzelbild: `full` (randabfallend), `wide`, `medium`, `small`; Position `left`/`center`/`right` |
| `pair`      | Zwei Bilder nebeneinander, mit `offset: true` versetzt              |
| `gallery`   | Galerie mit 2, 3 oder 4 Spalten                                     |
| `video`     | Eigene Videodatei (in `public/videos/`) oder YouTube/Vimeo (lädt erst nach Klick) |
| `statement` | Großer Satz, z. B. die Kernidee                                     |
| `results`   | Optionale Ergebnisse, nur belegbare Angaben                         |

Die Blöcke lassen sich beliebig oft und in jeder Reihenfolge kombinieren. So bekommt jedes Projekt eine eigene Bildkomposition, ohne dass programmiert werden muss.

**Sortieren, hervorheben, ausblenden:**

- `order: 1` – kleinere Zahl steht weiter vorn
- `featured: true` – erscheint auf der Startseite
- `hidden: true` – ausgeblendet, Datei bleibt erhalten
- `placeholder: true` – sichtbar als Platzhalter markiert und nicht indexiert

Übersichten zeigen Projekte als gleichmäßiges Kartenraster (Startseite 2 Spalten mit `featured: true`, /arbeiten 3 Spalten mit Filter nach Leistungen). Titelbilder im Querformat füllen die Karte; sehr hohe oder sehr breite Bilder liegen vollständig auf einer Fläche in der Projektfarbe (`color`). Die Reihenfolge steuert `order`.

Der Bildstreifen im Einstieg der Startseite nimmt pro hervorgehobenem Projekt das erste Bild aus `blocks`. Das Korrekturzeichen in der Headline („15“ gestrichen, „nö“ notiert) steuert `heroCorrection` in src/config/site.ts; Feld entfernen, um es abzuschalten.

Der Werdegang auf der Über-Seite steht in src/config/about.ts unter `background.stations`.

### Skizzenblock

Die Seite ist ein Schreibtisch (`--color-desk`), die Inhalte liegen auf Blättern (Klasse `sheet`, Papiersorten `sheet--dark`, `sheet--stone`, `sheet--white`; gepunktet nur mit `dotted`, bewusst sparsam: Einstieg, Kontakt, Paket-Blätter). Jedes Blatt der Startseite hat einen Register-Reiter (`sheet-tab`, Position über `--tab-i`). Abstand und Stärke der Punkte: `--dot-gap` und `--dot` in src/styles/global.css.

- Startseite: Stapel aus sechs Blättern (`.stack`). Reihenfolge und Papiersorten stehen in src/config/sheets.ts. Auf dem Desktop hängt unter der Kopfzeile eine Reiterleiste (src/components/Header.astro, Prop `rail`): der Reiter des aktuellen Blatts liegt vorne in dessen Papierfarbe, die Blattreiter docken beim Scrollen genau dort an. Auf Handy und Tablet zeigt eine kleine Pille unten rechts das aktuelle Blatt (src/components/marker/SheetIndex.astro). Beides springt per Klick. Jedes Blatt bleibt beim Scrollen liegen, das nächste gleitet darüber; hohe Blätter laufen erst ganz durch. Script: src/components/marker/MarkerTrail.astro
- Unterseiten: ein Blatt für den ganzen Inhalt (BaseLayout, `sheet={false}` schaltet das ab).
- Stiftmarkierungen in Tintenfarbe: `Circle`, `Underline`, `Strike` (src/components/marker/). In Abschnittsköpfen genügt `mark="Wort"`, optional `markType="circle"`.
- „08/15? Nö.“: src/config/noes.ts. „Gerade“ im Einstieg: `person.now` in src/config/site.ts.
- Pakete: src/config/packages.ts (Seite /pakete, Pakete als Stapel A4-Blätter zum Durchwischen mit Pfeilen und Punkten; leerer Preis = „Preis auf Anfrage“).

- Gestaltungsraster: legt sich beim ersten Besuch der Startseite kurz über die Seite, Taste G blendet es jederzeit ein (src/components/marker/GridOverlay.astro).

Bei „Bewegung reduzieren“ bleibt nichts kleben und alles ist sofort gezeichnet.

**Die vier vorhandenen Projekte (Projekt A bis D) sind Platzhalter.** Sie zeigen, was das System kann, und werden durch echte Arbeiten ersetzt oder gelöscht.

---

## 6. Bildmaterial austauschen

- **Projektbilder:** Datei in `src/assets/projekte/<projekt>/` ablegen und in der Projektdatei bei `src:` eintragen, z. B. `src: ../../assets/projekte/kaffeeroesterei/cover.jpg`. Solange `src` fehlt, erscheint ein neutraler Platzhalter im angegebenen Seitenverhältnis.
- **Porträt:** Bild z. B. als `src/assets/portrait.jpg` ablegen, in `src/config/about.ts` oben `import portrait from '@/assets/portrait.jpg';` ergänzen und `portrait: portrait` setzen.
- **Format:** JPG oder PNG in hoher Auflösung (lange Seite mindestens 2400 px). Beim Build entstehen automatisch AVIF- und WebP-Versionen in mehreren Größen. Bilder unterhalb des ersten Bildschirms werden erst beim Scrollen geladen.
- **Alt-Texte:** Jedes Bild braucht einen `alt`-Text, der beschreibt, was zu sehen ist.
- **Seitenverhältnis:** `ratio: 4/5` schneidet das Bild auf dieses Format zu. Ohne Angabe gilt das Originalformat.
- **Vorschaubild für Social Media:** `public/og-default.png` (1200 × 630 px). Projektseiten mit Titelbild verwenden automatisch ihr eigenes.

---

## 7. Corporate Design ändern

Alles Gestalterische steht in **`src/styles/tokens.css`**:

- **Farben:** `--color-paper`, `--color-ink`, `--color-grey`, `--color-accent` sowie die davon abgeleiteten Töne direkt darunter. Bei hellerem Grau auf den Kontrast achten: Für kleine Texte ist `--color-ink-soft` gedacht.
- **Akzentfarbe Orange:** wird nur funktional eingesetzt: Link-Hover, Fokus-Rahmen, aktuelle Seite in der Navigation, Platzhalter-Markierung, Hover auf dem Sendeknopf und Fehlermeldungen. Bitte nicht als Dekoration ergänzen.
- **Schriften:** Archivo (Grotesk mit Breitenachse) und IBM Plex Mono (Metadaten), beide unter der SIL Open Font License und lokal eingebunden. Austausch:
  1. Neue Schrift installieren, z. B. `npm install @fontsource-variable/<schrift>`.
  2. Import in `src/layouts/BaseLayout.astro` anpassen.
  3. `--font-sans` bzw. `--font-mono` in `tokens.css` ändern.
- **Schriftgrößen, Zeilenabstände, Laufweiten, Abstände, Raster:** ebenfalls in `tokens.css`. Alle Größen sind fließend zwischen Smartphone und großem Bildschirm.
- **Wortmarke:** `src/components/Wordmark.astro`. Ein eigenes Logo kann dort als SVG eingesetzt werden.
- **Favicon:** `public/favicon.svg`.

---

## 8. Deployment auf Cloudflare (kostenlos)

### Variante A: über GitHub (empfohlen)

1. Projekt in ein GitHub-Repository hochladen.
2. Im [Cloudflare-Dashboard](https://dash.cloudflare.com) → **Workers & Pages** → **Create application** → **From Git repository**. Build-Befehl `npm run build`, Deploy-Befehl `npx wrangler deploy`, Build-Variable `NODE_VERSION=22`.
3. Repository auswählen und einstellen:
   - Framework-Voreinstellung: **Astro**
   - Build-Befehl: `npm run build`
   - Ausgabeverzeichnis: `dist`
   - Umgebungsvariable `NODE_VERSION` = `22`
4. Speichern. Jede Änderung im Repository wird ab jetzt automatisch veröffentlicht.

`wrangler.toml` sagt Cloudflare, dass `dist` ausgeliefert wird und nur `/api/*` durch den Worker läuft. Die Header aus `public/_headers` gelten auch hier.

### Variante B: direkt vom Rechner

```bash
npx wrangler login
npm run deploy
```

### Eigene Domain

Worker → **Settings → Domains & Routes** → **Add → Custom domain** → Domain hinzufügen. Danach die Domain in `astro.config.mjs` (`SITE_URL`) eintragen oder in Cloudflare die Umgebungsvariable `SITE_URL` setzen, z. B. `https://nullachtnoe.de`. Das ist wichtig für Sitemap, Canonical-URLs und Vorschaubilder.

Der kostenlose Tarif von Cloudflare Workers reicht für diese Website aus (statische Seiten unbegrenzt, Serverfunktionen mit großzügigem Tageskontingent).

---

## 9. Noch notwendige Konfigurationen vor dem Start

- [ ] **E-Mail-Adresse** in `src/config/site.ts` prüfen (`hallo@nullachtnoe.de` ist ein Vorschlag).
- [ ] **Domain** in `astro.config.mjs` bzw. als `SITE_URL` eintragen.
- [ ] **Social-Media-Links** in `src/config/site.ts` eintragen.
- [ ] **Echte Projekte** anlegen, Platzhalter-Projekte A bis D löschen.
- [ ] **Porträt** einsetzen (`src/config/about.ts`).
- [ ] **Werdegang** auf der Über-Seite schreiben (`src/config/about.ts` → `background`, danach `placeholder: false`).
- [ ] **Texte prüfen:** Alle Texte wurden auf Basis des Briefings formuliert. Aussagen zum Ablauf („schriftliches Angebot“, Antwortzeit „zwei Werktage“) bitte bestätigen oder anpassen.
- [ ] **Impressum** vervollständigen (`src/pages/impressum.astro`), dann `draft={false}`.
- [ ] **Datenschutzerklärung** vervollständigen und rechtlich prüfen lassen (`src/pages/datenschutz.astro`), dann `draft={false}`.
- [ ] **Kontaktformular einrichten** (siehe unten).

### Kontaktformular einrichten

Der Versand läuft über [Resend](https://resend.com). Zum Zeitpunkt der Erstellung enthält der kostenlose Tarif 3.000 E-Mails pro Monat (100 pro Tag), was für ein Kontaktformular mehr als genügt. Bitte die aktuellen Bedingungen auf der Website von Resend prüfen.

1. Konto bei Resend anlegen, eigene Domain hinzufügen und die angezeigten DNS-Einträge setzen (bei Cloudflare als DNS-Anbieter in wenigen Minuten erledigt).
2. API-Schlüssel erzeugen (Berechtigung „Sending access“ genügt).
3. In Cloudflare: Worker → **Settings → Variables and Secrets** anlegen (RESEND_API_KEY als *Secret*):

| Name               | Wert                                         |
| ------------------ | -------------------------------------------- |
| `RESEND_API_KEY`   | der API-Schlüssel (als Geheimnis/verschlüsselt) |
| `CONTACT_TO`       | Empfängeradresse, z. B. `hallo@nullachtnoe.de` |
| `CONTACT_FROM`     | Absender auf der verifizierten Domain, z. B. `Website <formular@nullachtnoe.de>` |

4. Neu deployen. Antworten auf eine Formular-Mail gehen direkt an die Person, die geschrieben hat.

**Optional: Spamschutz mit Cloudflare Turnstile (kostenlos).** Im Cloudflare-Dashboard unter **Turnstile** ein Widget anlegen. Den öffentlichen Schlüssel in `src/config/site.ts` → `contactForm.turnstileSiteKey` eintragen, den geheimen als Variable `TURNSTILE_SECRET`. Ohne Turnstile schützt bereits ein unsichtbares Fallenfeld vor einfachen Bots. Den Abschnitt in der Datenschutzerklärung blendet die Website automatisch ein, sobald Turnstile aktiv ist.

**So verhält sich das Formular:**

- Mit JavaScript wird im Hintergrund gesendet und das Ergebnis direkt unter dem Knopf angezeigt.
- Ohne JavaScript wird normal gesendet und auf `/kontakt/danke` oder `/kontakt/fehler` weitergeleitet.
- Eine Bestätigung erscheint nur, wenn der Versand tatsächlich geklappt hat. Bei einem Fehler wird die E-Mail-Adresse als Alternative angezeigt.
- Links mit `?anliegen=projekt` oder `?anliegen=zusammenarbeit` wählen die passende Option vor.

---

## 10. Technische Details

- **Seiten:** statisch erzeugt, schnelle Auslieferung über das Cloudflare-Netz.
- **JavaScript:** nur für das Kontaktformular (Versand im Hintergrund) und für eingebettete Videos (Laden erst nach Klick). Seitenübergänge und Animationen sind reines CSS.
- **Barrierearmut:** semantisches HTML, Sprunglink zum Inhalt, sichtbarer Fokus, ausreichende Kontraste, Alt-Texte, `prefers-reduced-motion` wird beachtet.
- **SEO:** individuelle Seitentitel und Beschreibungen, Open Graph, strukturierte Daten (JSON-LD), Canonical-URLs, `sitemap-index.xml`, `robots.txt`. Platzhalter-Projekte, Rechtstexte im Entwurf und Statusseiten sind auf `noindex` gesetzt.
- **Datenschutz:** kein Tracking, keine Cookies, keine externen Schriften. YouTube/Vimeo werden erst nach Klick geladen (YouTube im erweiterten Datenschutzmodus).

### Vorbereitet für spätere Erweiterungen

- **Blog / Journal:** weitere Collection in `src/content.config.ts` anlegen (gleiches Prinzip wie `projekte`), Seiten unter `src/pages/journal/`.
- **Weitere Mitarbeiter:** `person` in `site.ts` zu einer Liste erweitern oder eine Collection `team` anlegen. Die Über-Seite ist bereits in Bausteine aufgeteilt.
- **Pakete (Social Media, monatliche Betreuung):** `engagementModels` in `services.ts` ist der natürliche Ort; das Formular übernimmt neue Optionen aus `contactForm.topics`.
- **Projektanfragen / Buchung:** die Serverfunktion in `functions/api/` lässt sich um weitere Endpunkte erweitern (z. B. Speicherung in Cloudflare D1 oder KV, ebenfalls mit kostenlosem Kontingent).
- **Kundenbereich:** Cloudflare Access (kostenlos bis 50 Nutzer) kann einzelne Bereiche wie `/kunden/*` schützen, ohne eigenen Login zu programmieren.
- **Mehrsprachigkeit:** Astro unterstützt i18n-Routing; Texte liegen bereits gesammelt in den Konfigurationsdateien.
- **CMS:** Da Inhalte als Markdown und Konfigurationsdateien vorliegen, lässt sich ein Git-basiertes CMS wie Decap, Keystatic oder TinaCMS ergänzen, ohne das Layout anzufassen.

## Sicherheit

- Im Repository liegen keine Passwörter, Tokens oder API-Schlüssel. Geheimnisse (RESEND_API_KEY, TURNSTILE_SECRET) stehen nur in Cloudflare unter *Einstellungen → Variablen und Geheimnisse* und lokal in `.dev.vars` (per `.gitignore` ausgeschlossen).
- Die Seite ist statisch: keine Datenbank, kein Login auf der Website, nichts, was man „knacken“ könnte. Einzige Server-Funktion ist das Formular (`worker/index.ts` → `functions/api/contact.ts`). Sie nimmt nur Anfragen von der eigenen Domain an, begrenzt Länge und Felder, hat eine Spam-Falle und verschickt reinen Text.
- `public/_headers` setzt eine Content-Security-Policy, HSTS und weitere Schutz-Header. Neue externe Dienste (z. B. ein anderer Video-Anbieter) müssen dort freigegeben werden.
- Das Admin-Panel hat kein eigenes Passwort. Zugriff gibt es nur mit einem GitHub-Token, der auf dieses eine Repository begrenzt ist. Aktiviere auf GitHub die Zwei-Faktor-Anmeldung, gib Tokens ein Ablaufdatum und lösche sie, wenn du sie nicht mehr brauchst.
- Gegen Formular-Spam hilft Cloudflare Turnstile (kostenlos, siehe Kontaktformular).
