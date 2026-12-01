# Admin-Panel: Website selbst bearbeiten

Unter **/admin** (z. B. `https://damian-demsky.de/admin`) bearbeitest du Texte, Blätter, Pakete und Projekte, ohne Code anzufassen. Das Panel ist [Sveltia CMS](https://github.com/sveltia/sveltia-cms). Es ist kostenlos und braucht keinen eigenen Server.

## So funktioniert es

1. Du änderst etwas im Panel und klickst auf **Speichern**.
2. Das Panel speichert die Änderung als Commit im GitHub-Repository `Damian6603/Website-08n-`.
3. Cloudflare merkt den Commit und baut die Seite neu. Nach etwa einer Minute ist die Änderung online.

Wenn eine Eingabe nicht passt, zum Beispiel weil ein Pflichtfeld leer ist, bricht der Bau ab. Die alte Version bleibt dann online, es geht also nichts kaputt. Den Fehler siehst du in Cloudflare unter *Workers & Pages → Projekt → Deployments*.

## Einmal einrichten

**1. Cloudflare mit GitHub verbinden** (falls noch nicht geschehen)

Gehe zu *Workers & Pages → Create application → From Git repository* und wähle das Repository aus. Trage dann diese Werte ein:

- Projektname: `website-08n` (muss zu `name` in `wrangler.toml` passen)
- Build-Befehl: `npm run build`
- Deploy-Befehl: `npx wrangler deploy`
- Unter *Advanced settings → Build variables*: `NODE_VERSION` = `22`

Ab dann löst jeder Commit automatisch einen neuen Bau aus.

**2. Zugriffstoken für das Panel erstellen**

1. Öffne auf GitHub [Fine-grained token erstellen](https://github.com/settings/personal-access-tokens/new).
2. Name: zum Beispiel „Website-Admin“. Ablauf: zum Beispiel 1 Jahr.
3. Unter *Repository access* wählst du **Only select repositories** und dann `Website-08n-`.
4. Unter *Permissions → Repository permissions* setzt du **Contents** auf **Read and write**.
5. Klick auf *Generate token* und kopiere den Token.

**3. Anmelden**

Öffne `/admin`, wähle **Mit Zugriffstoken anmelden** und füge den Token ein. Er bleibt nur in deinem Browser gespeichert. Gib ihn niemandem und schick ihn nicht per Chat.

## Was du wo findest

| Bereich | Was du dort machst |
|---|---|
| **Startseite → Blätter** | Blätter per Ziehen verschieben, Reiter umbenennen, Überschrift und markiertes Wort ändern, Papier wählen, mit „Sichtbar“ ausblenden, mit „Duplizieren“ kopieren, neues **Freies Blatt** (Text und Button) hinzufügen. |
| **Texte → Allgemein** | Headline und Text im Einstieg, „Gerade“, Kontaktdaten, Social Media, Menü (Reihenfolge und Beschriftung). |
| **Texte → „Was du nicht bekommst“** | Zeilen der Durchstreich-Liste hinzufügen, ändern, sortieren. |
| **Texte → Über mich** | Einleitung, Arbeitsweise, Werdegang, Werkzeuge, KI-Haltung. |
| **Texte → Leistungen** | Leistungen und Arten der Zusammenarbeit. |
| **Pakete** | Pakete hinzufügen, duplizieren, sortieren. Die Reihenfolge ist die Reihenfolge im Stapel. Ein leerer Preis wird als „Preis auf Anfrage“ angezeigt. „Als Platzhalter markieren“ ausschalten, sobald der Inhalt echt ist. |
| **Portfolio** | Projekte anlegen, duplizieren, Bilder hochladen, Bausteine der Projektseite (Text, Bild, zwei Bilder, Galerie, Video, großer Satz) zusammenstellen. „Auf der Startseite zeigen“ holt ein Projekt auf die Startseite. |

## Gut zu wissen

- **Kurz-IDs** (bei Blättern, Paketen und Leistungen) bestehen nur aus Kleinbuchstaben, Zahlen und Bindestrichen. Die Kurz-ID einer Leistung verbindet sie mit den Projekten, also nicht ändern, wenn Projekte sie schon nutzen.
- **Bilder** sollten als JPG mit etwa 2000 px an der langen Seite hochgeladen werden. Die Website erzeugt daraus selbst kleinere und moderne Formate.
- **Alles ist rückgängig zu machen.** Jede Änderung ist ein Commit auf GitHub und kann dort wiederhergestellt werden.
- **Ohne Internet testen:** In Chrome oder Edge kannst du unter `/admin` im lokal laufenden Projekt (`npm run dev`, dann `http://localhost:4321/admin`) **Mit lokalem Repository arbeiten** wählen und den Projektordner öffnen. Dann landen die Änderungen direkt in den Dateien auf deinem Rechner.

## Für Entwickler

- Einstellungen des Panels: `public/admin/config.yml`. Version von Sveltia CMS: `public/admin/index.html`.
- Die Inhalte liegen in `src/data/*.json` (Blätter, Texte, Pakete, Leistungen) und in `src/content/projekte/*.md` (Projekte). Die Dateien in `src/config/` lesen diese Daten nur ein.
- Neue Blatt-Typen der Startseite: Typ in `src/config/sheets.ts` ergänzen, Darstellung in `src/pages/index.astro`, Felder in `public/admin/config.yml`.
