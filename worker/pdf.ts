/**
 * Sehr kleiner PDF-Schreiber für Angebote: A4, Standardschriften Helvetica
 * und Helvetica-Bold (WinAnsi, also mit Umlauten, ß, €, Anführungszeichen),
 * Text, Linien und Flächen. Keine externen Bibliotheken.
 */

const W_REG: Record<string, number> = {};
const W_BOLD: Record<string, number> = {};
(() => {
  const chars = ` !"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_\`abcdefghijklmnopqrstuvwxyz{|}~`;
  const reg = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const bold = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
  [...chars].forEach((c, i) => { W_REG[c] = reg[i]; W_BOLD[c] = bold[i]; });
  const extra: [string, number, number][] = [
    ['€', 556, 556], ['–', 556, 556], ['—', 1000, 1000], ['„', 333, 500], ['“', 333, 500], ['”', 333, 500],
    ['‚', 222, 278], ['‘', 222, 278], ['’', 222, 278], ['•', 350, 350], ['…', 1000, 1000], ['×', 584, 584],
    ['·', 278, 278], ['°', 400, 400], ['§', 556, 556], ['©', 737, 737], [' ', 278, 278], ['ß', 611, 611],
  ];
  for (const [c, r, b] of extra) { W_REG[c] = r; W_BOLD[c] = b; }
})();

const WIN: Record<string, number> = {
  '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97,
};

function encode(s: string): string {
  let out = '';
  for (const ch of s) {
    let code = WIN[ch] ?? ch.codePointAt(0)!;
    if (code > 255 || (code >= 0x7f && code < 0xa0 && !(ch in WIN))) code = 0x3f;
    if (code === 0x28 || code === 0x29 || code === 0x5c) out += '\\' + String.fromCharCode(code);
    else if (code < 0x20) out += ' ';
    else if (code > 0x7e) out += '\\' + code.toString(8).padStart(3, '0');
    else out += String.fromCharCode(code);
  }
  return out;
}

export function textWidth(s: string, size: number, bold = false): number {
  const t = bold ? W_BOLD : W_REG;
  let w = 0;
  for (const ch of s) {
    let v = t[ch];
    if (v === undefined) {
      const base = ch.normalize('NFD')[0];
      v = t[base] ?? 556;
    }
    w += v;
  }
  return (w * size) / 1000;
}

export function wrap(s: string, size: number, maxW: number, bold = false): string[] {
  const lines: string[] = [];
  for (const para of String(s ?? '').split(/\r?\n/)) {
    let cur = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? cur + ' ' + word : word;
      if (textWidth(next, size, bold) <= maxW || !cur) cur = next;
      else { lines.push(cur); cur = word; }
    }
    lines.push(cur);
  }
  return lines;
}

type RGB = [number, number, number];
const rgb = (c: RGB) => c.map((v) => (v / 255).toFixed(3)).join(' ');

export class Pdf {
  readonly width = 595.28;
  readonly height = 841.89;
  pages: string[][] = [];
  cur: string[] = [];

  constructor() { this.addPage(); }
  addPage() { this.cur = []; this.pages.push(this.cur); }
  text(x: number, y: number, s: string, size = 10, opts: { bold?: boolean; color?: RGB; align?: 'left' | 'right' } = {}) {
    const w = textWidth(s, size, opts.bold);
    const tx = opts.align === 'right' ? x - w : x;
    this.cur.push(`BT /${opts.bold ? 'F2' : 'F1'} ${size} Tf ${rgb(opts.color ?? [23, 23, 23])} rg ${tx.toFixed(2)} ${(this.height - y).toFixed(2)} Td (${encode(s)}) Tj ET`);
  }
  line(x1: number, y1: number, x2: number, y2: number, width = 0.5, color: RGB = [212, 209, 201]) {
    this.cur.push(`${rgb(color)} RG ${width} w ${x1.toFixed(2)} ${(this.height - y1).toFixed(2)} m ${x2.toFixed(2)} ${(this.height - y2).toFixed(2)} l S`);
  }
  rect(x: number, y: number, w: number, h: number, color: RGB) {
    this.cur.push(`${rgb(color)} rg ${x.toFixed(2)} ${(this.height - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }

  build(title = 'Dokument'): Uint8Array {
    const objs: string[] = [];
    const add = (s: string) => { objs.push(s); return objs.length; };
    const catalog = add('');
    const pagesObj = add('');
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids: number[] = [];
    for (const ops of this.pages) {
      const stream = ops.join('\n');
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${this.width} ${this.height}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`));
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    const info = add(`<< /Title (${encode(title)}) /Producer (NullAchtNoe Studio) >>`);
    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const offsets: number[] = [];
    objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
}
