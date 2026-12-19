import { zlibSync } from 'fflate';
import { audit } from '../audit.service';

/** Petit générateur de PDF (A4, polices Helvetica standard, images RVB) sans dépendance externe. Coordonnées en points, origine en haut à gauche. */

const CP1252: Record<number, number> = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
const ASCII_FALLBACK: Record<string, string> = { '→': '->', '←': '<-', '≥': '>=', '≤': '<=', '×': 'x', '≈': '~', '✓': 'x', '₁': '1', '₂': '2', ' ': ' ', ' ': ' ' };

export function toWinAnsi(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0) as number;
    if (c === 0xa0 || c === 0x202f) out.push(0x20);
    else if (c < 0x100 && !(c >= 0x80 && c < 0xa0)) out.push(c);
    else if (CP1252[c] !== undefined) out.push(CP1252[c]);
    else for (const f of ASCII_FALLBACK[ch] ?? '?') out.push(f.charCodeAt(0));
  }
  return Uint8Array.from(out);
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const num = (n: number) => (Math.round(n * 100) / 100).toString();
const rgb = (c: string) => {
  const h = c.replace('#', '');
  return [0, 2, 4].map((i) => num(parseInt(h.slice(i, i + 2), 16) / 255)).join(' ');
};

export type FontKey = 'F1' | 'F2' | 'F3';
export interface TextOpts { size?: number; bold?: boolean; italic?: boolean; color?: string; align?: 'left' | 'center' | 'right'; width?: number }
export interface PdfImage { width: number; height: number; rgb: Uint8Array; alpha?: Uint8Array }

let measureCtx: CanvasRenderingContext2D | null | undefined;
function ctx(): CanvasRenderingContext2D | null {
  if (measureCtx === undefined) {
    try { measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null; } catch { measureCtx = null; }
  }
  return measureCtx ?? null;
}
/** Largeur d'un texte en points (métriques Arial = Helvetica dans le navigateur ; estimation ailleurs). */
export function textWidth(s: string, size: number, bold = false, italic = false): number {
  const c = ctx();
  if (c) {
    c.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}100px Helvetica, Arial, sans-serif`;
    return (c.measureText(s).width / 100) * size;
  }
  let w = 0;
  for (const ch of s) w += /[A-Z0-9]/.test(ch) ? 0.64 : /[ilj.,:;'|!]/.test(ch) ? 0.26 : /[mwMW]/.test(ch) ? 0.86 : 0.52;
  return w * size * (bold ? 1.06 : 1);
}

export function wrap(s: string, width: number, size: number, bold = false): string[] {
  const lines: string[] = [];
  for (const para of s.split('\n')) {
    let cur = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const t = cur ? `${cur} ${word}` : word;
      if (textWidth(t, size, bold) <= width || !cur) cur = t; else { lines.push(cur); cur = word; }
    }
    lines.push(cur);
  }
  return lines;
}

export class PdfDoc {
  readonly W: number;
  readonly H: number;
  private pages: string[][] = [];
  private images: PdfImage[] = [];
  private imgNames: Map<PdfImage, string> = new Map();
  private ops: string[] = [];

  constructor(landscape = false) { this.W = landscape ? 841.89 : 595.28; this.H = landscape ? 595.28 : 841.89; this.addPage(); }

  addPage(): void {
    this.ops = [];
    this.pages.push(this.ops);
  }
  get pageCount(): number { return this.pages.length; }
  /** Revient sur une page déjà créée (pour numéroter « page x sur y » en fin de document). */
  usePage(i: number): void { this.ops = this.pages[i]; }

  private y(y: number) { return this.H - y; }
  fill(c: string) { this.ops.push(`${rgb(c)} rg`); }

  rect(x: number, y: number, w: number, h: number, o: { fill?: string; stroke?: string; lw?: number } = {}): void {
    const parts: string[] = [];
    if (o.fill) parts.push(`${rgb(o.fill)} rg`);
    if (o.stroke) parts.push(`${rgb(o.stroke)} RG ${num(o.lw ?? 0.8)} w`);
    parts.push(`${num(x)} ${num(this.y(y + h))} ${num(w)} ${num(h)} re ${o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S'}`);
    this.ops.push(`q ${parts.join(' ')} Q`);
  }
  line(x1: number, y1: number, x2: number, y2: number, o: { color?: string; lw?: number; dash?: number[] } = {}): void {
    this.ops.push(`q ${rgb(o.color ?? '#000000')} RG ${num(o.lw ?? 0.6)} w ${o.dash ? `[${o.dash.join(' ')}] 0 d ` : ''}${num(x1)} ${num(this.y(y1))} m ${num(x2)} ${num(this.y(y2))} l S Q`);
  }
  text(x: number, y: number, s: string, o: TextOpts = {}): void {
    if (!s) return;
    const size = o.size ?? 10;
    const w = textWidth(s, size, o.bold, o.italic);
    const bx = o.align === 'center' ? x + ((o.width ?? 0) - w) / 2 : o.align === 'right' ? x + (o.width ?? 0) - w : x;
    const f: FontKey = o.bold ? 'F2' : o.italic ? 'F3' : 'F1';
    this.ops.push(`BT ${rgb(o.color ?? '#111111')} rg /${f} ${num(size)} Tf ${num(bx)} ${num(this.y(y + size * 0.82))} Td <${hex(toWinAnsi(s))}> Tj ET`);
  }
  /** Paragraphe : retourne la hauteur occupée. */
  para(x: number, y: number, width: number, s: string, o: TextOpts & { leading?: number } = {}): number {
    const size = o.size ?? 10;
    const lead = o.leading ?? size * 1.3;
    const lines = wrap(s, width, size, o.bold);
    lines.forEach((l, i) => this.text(x, y + i * lead, l, { ...o, width }));
    return lines.length * lead;
  }
  checkbox(x: number, y: number, checked: boolean, size = 9): void {
    this.rect(x, y, size, size, { stroke: '#222222', lw: 0.8 });
    if (checked) {
      this.line(x + 1.6, y + size * 0.55, x + size * 0.42, y + size - 1.8, { lw: 1.4, color: '#0d2d61' });
      this.line(x + size * 0.42, y + size - 1.8, x + size - 1.4, y + 1.6, { lw: 1.4, color: '#0d2d61' });
    }
  }
  image(img: PdfImage, x: number, y: number, w: number, h: number): void {
    if (!this.imgNames.has(img)) { this.images.push(img); this.imgNames.set(img, `Im${this.images.length}`); }
    this.ops.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(this.y(y + h))} cm /${this.imgNames.get(img)} Do Q`);
  }

  build(info: { title: string; author?: string }): Uint8Array {
    const chunks: Uint8Array[] = [];
    const enc = new TextEncoder();
    let len = 0;
    const offsets: number[] = [];
    const put = (b: Uint8Array | string) => { const u = typeof b === 'string' ? enc.encode(b) : b; chunks.push(u); len += u.length; };
    const obj = (id: number, body: string | (Uint8Array | string)[]) => {
      offsets[id] = len;
      put(`${id} 0 obj\n`);
      for (const p of Array.isArray(body) ? body : [body]) put(p);
      put('\nendobj\n');
    };
    // numérotation : 1 catalogue, 2 pages, 3-5 polices, puis images (2 objets chacune), puis pages (page + contenu)
    const imgBase = 6;
    const pageBase = imgBase + this.images.length * 2;
    const nPages = this.pages.length;
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${this.pages.map((_, i) => `${pageBase + i * 2} 0 R`).join(' ')}] /Count ${nPages} >>`);
    const font = (id: number, name: string) => obj(id, `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`);
    font(3, 'Helvetica'); font(4, 'Helvetica-Bold'); font(5, 'Helvetica-Oblique');
    this.images.forEach((im, i) => {
      const id = imgBase + i * 2;
      const data = zlibSync(im.rgb);
      const sm = im.alpha ? zlibSync(im.alpha) : null;
      obj(id, [`<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode ${sm ? `/SMask ${id + 1} 0 R ` : ''}/Length ${data.length} >>\nstream\n`, data, '\nendstream']);
      if (sm) obj(id + 1, [`<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${sm.length} >>\nstream\n`, sm, '\nendstream']);
      else obj(id + 1, '<< >>');
    });
    const xobjects = this.images.length ? `/XObject << ${this.images.map((im, i) => `/${this.imgNames.get(im)} ${imgBase + i * 2} 0 R`).join(' ')} >>` : '';
    this.pages.forEach((ops, i) => {
      const id = pageBase + i * 2;
      obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(this.W)} ${num(this.H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> ${xobjects} >> /Contents ${id + 1} 0 R >>`);
      const content = enc.encode(ops.join('\n'));
      obj(id + 1, [`<< /Length ${content.length} >>\nstream\n`, content, '\nendstream']);
    });
    const infoId = pageBase + nPages * 2;
    obj(infoId, `<< /Title <FEFF${hex(Uint8Array.from([...info.title].flatMap((c) => [(c.charCodeAt(0) >> 8) & 255, c.charCodeAt(0) & 255])))}> /Producer (Plateforme ARTP) /Author <FEFF${hex(Uint8Array.from([...(info.author ?? 'ARTP')].flatMap((c) => [(c.charCodeAt(0) >> 8) & 255, c.charCodeAt(0) & 255])))}> >>`);
    const xref = len;
    const total = infoId + 1;
    put(`xref\n0 ${total}\n0000000000 65535 f \n`);
    for (let i = 1; i < total; i++) put(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    put(`trailer\n<< /Size ${total} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF`);
    const out = new Uint8Array(len);
    let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    return out;
  }
}

let logoPromise: Promise<PdfImage | null> | null = null;
/** Logo de l'ARTP (public/logo-artp.png) converti en image PDF avec transparence ; null hors navigateur. */
export function loadPdfLogo(): Promise<PdfImage | null> {
  logoPromise ??= (async () => {
    try {
      if (typeof document === 'undefined') return null;
      const r = await fetch('logo-artp.png');
      if (!r.ok) return null;
      const bmp = await createImageBitmap(await r.blob());
      const S = 220;
      const c = document.createElement('canvas');
      c.width = S; c.height = S;
      const g = c.getContext('2d');
      if (!g) return null;
      g.drawImage(bmp, 0, 0, S, S);
      const d = g.getImageData(0, 0, S, S).data;
      const rgbA = new Uint8Array(S * S * 3);
      const al = new Uint8Array(S * S);
      for (let i = 0; i < S * S; i++) { rgbA[i * 3] = d[i * 4]; rgbA[i * 3 + 1] = d[i * 4 + 1]; rgbA[i * 3 + 2] = d[i * 4 + 2]; al[i] = d[i * 4 + 3]; }
      return { width: S, height: S, rgb: rgbA, alpha: al };
    } catch { return null; }
  })();
  return logoPromise;
}

/** Image PNG (data-URL, fond transparent) → image PDF avec transparence ; null si illisible. */
export async function dataUrlToPdfImage(dataUrl: string, maxW = 420): Promise<PdfImage | null> {
  try {
    if (typeof document === 'undefined' || !dataUrl.startsWith('data:image')) return null;
    const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const sc = Math.min(1, maxW / bmp.width);
    const w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (!g) return null;
    g.drawImage(bmp, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const rgbA = new Uint8Array(w * h * 3), al = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) { rgbA[i * 3] = d[i * 4]; rgbA[i * 3 + 1] = d[i * 4 + 1]; rgbA[i * 3 + 2] = d[i * 4 + 2]; al[i] = d[i * 4 + 3]; }
    return { width: w, height: h, rgb: rgbA, alpha: al };
  } catch { return null; }
}

export function savePdf(bytes: Uint8Array, filename: string): void {
  audit('EXPORT', filename);
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
