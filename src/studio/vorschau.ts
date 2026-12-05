/**
 * Vorschauen für Kunden: verkleinert und mit Wasserzeichen, im Browser erzeugt.
 * Bilder direkt, PDFs werden Seite für Seite zu einem langen Bild (pdf.js).
 */
const MARK = '© Damian Demsky · Vorschau';

export function watermark(c: HTMLCanvasElement) {
  const w = c.width, h = c.height;
  const g = c.getContext('2d')!;
  g.save();
  g.translate(w / 2, h / 2);
  g.rotate(-Math.PI / 7);
  const size = Math.round(Math.min(w, 1600) / 22);
  g.font = `700 ${size}px Archivo, Arial, sans-serif`;
  g.textAlign = 'center';
  g.fillStyle = 'rgba(255,255,255,0.32)';
  g.strokeStyle = 'rgba(0,0,0,0.14)';
  g.lineWidth = 1;
  const stepY = size * 3.6, stepX = g.measureText(MARK).width + size * 2.5;
  const R = Math.hypot(w, h);
  for (let y = -R; y <= R; y += stepY) {
    const off = (Math.round(y / stepY) % 2) * (stepX / 2);
    for (let x = -R; x <= R; x += stepX) { g.fillText(MARK, x + off, y); g.strokeText(MARK, x + off, y); }
  }
  g.restore();
}

const toFile = async (c: HTMLCanvasElement, name: string) => {
  const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.82));
  return new File([blob], name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
};

export async function imagePreview(file: File, max = 1600): Promise<File> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  watermark(c);
  return toFile(c, file.name);
}

/** PDF → ein Bild mit allen Seiten untereinander (max. 12 Seiten, Handy-taugliche Größe). */
export async function pdfPreview(file: File, onPage?: (n: number, total: number) => void): Promise<File> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const W = 1200, GAP = 24, MAX_AREA = 15_000_000;
  const pages: HTMLCanvasElement[] = [];
  let height = 0;
  for (let i = 1; i <= Math.min(doc.numPages, 12); i++) {
    const page = await doc.getPage(i);
    const v0 = page.getViewport({ scale: 1 });
    const v = page.getViewport({ scale: W / v0.width });
    if ((height + v.height + GAP) * W > MAX_AREA) break;
    const c = document.createElement('canvas');
    c.width = Math.round(v.width); c.height = Math.round(v.height);
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: v } as any).promise;
    pages.push(c);
    height += c.height + (pages.length > 1 ? GAP : 0);
    onPage?.(i, doc.numPages);
  }
  const out = document.createElement('canvas');
  out.width = W; out.height = Math.max(1, height);
  const g = out.getContext('2d')!;
  g.fillStyle = '#d9d6cf'; g.fillRect(0, 0, out.width, out.height);
  let y = 0;
  for (const p of pages) { g.drawImage(p, 0, y); y += p.height + GAP; }
  watermark(out);
  return toFile(out, file.name);
}

export async function clientPreview(file: File, onPage?: (n: number, total: number) => void) {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return pdfPreview(file, onPage);
  if (file.type.startsWith('image/')) return imagePreview(file);
  throw new Error('Bitte ein Bild oder eine PDF wählen.');
}
