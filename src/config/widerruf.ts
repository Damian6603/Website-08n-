/**
 * Widerrufsbelehrung für Dienstleistungen nach dem gesetzlichen Muster
 * (Anlage 1 zu Art. 246a § 1 Abs. 2 Satz 2 EGBGB), ergänzt um den Hinweis
 * auf die Widerrufsfunktion nach § 356a BGB (seit 19.06.2026).
 * Wird auf /widerruf, auf der Angebotsseite und im Angebots-PDF verwendet.
 * Gilt nur für Verbraucher (Privatkunden), nicht für Geschäftskunden.
 * Bewusst in der „Sie“-Form, weil das gesetzliche Muster so formuliert ist.
 */
import site from '../data/site.json';

const p = (site as any).person;
const c = (site as any).contact;
export const ANBIETER = `${p.name}, ${p.address.street}, ${p.address.zip} ${p.address.city}, E-Mail: ${c.email}`;
export const WIDERRUF_URL = 'damian-demsky.de/widerruf';

export const BELEHRUNG: { h: string; p: string[] }[] = [
  {
    h: 'Widerrufsrecht',
    p: [
      'Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen.',
      'Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag des Vertragsabschlusses.',
      `Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (${ANBIETER}) mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder E-Mail) über Ihren Entschluss, diesen Vertrag zu widerrufen, informieren. Sie können dafür das beigefügte Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist.`,
      `Sie können Ihren Widerruf auch online über die Schaltfläche „Vertrag widerrufen“ auf Ihrer Angebotsseite oder unter ${WIDERRUF_URL} erklären. In diesem Fall senden wir Ihnen unverzüglich eine Bestätigung über den Eingang Ihres Widerrufs auf einem dauerhaften Datenträger (z. B. per E-Mail).`,
      'Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden.',
    ],
  },
  {
    h: 'Folgen des Widerrufs',
    p: [
      'Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen, die wir von Ihnen erhalten haben, einschließlich der Lieferkosten (mit Ausnahme der zusätzlichen Kosten, die sich daraus ergeben, dass Sie eine andere Art der Lieferung als die von uns angebotene, günstigste Standardlieferung gewählt haben), unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses Vertrags bei uns eingegangen ist. Für diese Rückzahlung verwenden wir dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben, es sei denn, mit Ihnen wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet.',
      'Haben Sie verlangt, dass die Dienstleistungen während der Widerrufsfrist beginnen sollen, so haben Sie uns einen angemessenen Betrag zu zahlen, der dem Anteil der bis zu dem Zeitpunkt, zu dem Sie uns von der Ausübung des Widerrufsrechts hinsichtlich dieses Vertrags unterrichten, bereits erbrachten Dienstleistungen im Vergleich zum Gesamtumfang der im Vertrag vorgesehenen Dienstleistungen entspricht.',
    ],
  },
];

export const FORMULAR: string[] = [
  '(Wenn Sie den Vertrag widerrufen wollen, dann füllen Sie bitte dieses Formular aus und senden Sie es zurück.)',
  `An ${ANBIETER}:`,
  'Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über die Erbringung der folgenden Dienstleistung (*)',
  'Bestellt am (*) / erhalten am (*)',
  'Name des/der Verbraucher(s)',
  'Anschrift des/der Verbraucher(s)',
  'Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier)',
  'Datum',
  '(*) Unzutreffendes streichen.',
];

/** Ausdrückliches Verlangen, vor Ablauf der Widerrufsfrist zu beginnen (§ 356 Abs. 4, § 357a Abs. 2 BGB). */
export const FRUEHSTART =
  'Ich verlange ausdrücklich, dass du vor Ablauf der Widerrufsfrist mit der Leistung beginnst. Mir ist bekannt, dass ich bei Widerruf einen Wertersatz für bereits erbrachte Leistungen zahle und mein Widerrufsrecht erlischt, wenn der Vertrag vollständig erfüllt ist.';
