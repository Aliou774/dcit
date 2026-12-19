import { unzipSync, strFromU8 } from 'fflate';
import { RawDocument, RawDossier } from '../models';
import { audit } from '../../../core/audit.service';

/** Lecture des fichiers déposés : PDF, Word (.docx), texte, et archives ZIP de dossiers. */

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let pdfjsPromise: Promise<PdfJs> | null = null;

function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= import('pdfjs-dist/legacy/build/pdf.mjs').then((m) => {
    m.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs';
    return m;
  });
  return pdfjsPromise;
}

const baseName = (p: string) => p.split('/').pop() ?? p;
const ext = (p: string) => (baseName(p).split('.').pop() ?? '').toLowerCase();

function emptyDoc(name: string, path: string, size: number, format: RawDocument['format']): RawDocument {
  return { name, path, format, size, text: '', pages: 0, signatureFields: 0, images: 0, scanned: false };
}

export async function readPdf(bytes: Uint8Array, name: string, path = name): Promise<RawDocument> {
  const doc = emptyDoc(name, path, bytes.length, 'pdf');
  try {
    const pdfjs = await loadPdfJs();
    const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true, isEvalSupported: false });
    const pdf = await task.promise;
    doc.pages = pdf.numPages;
    const out: string[] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      // regroupe les fragments par ligne (coordonnée Y)
      const rows = new Map<number, { x: number; w: number; s: string }[]>();
      for (const it of content.items as any[]) {
        if (!('str' in it) || !it.str) continue;
        const y = Math.round(it.transform[5] / 3);
        const list = rows.get(y) ?? [];
        list.push({ x: it.transform[4], w: it.width ?? it.str.length * 4.5, s: it.str });
        rows.set(y, list);
      }
      // Texte « en colonnes » : chaque morceau est replacé à sa position horizontale (comme pdftotext -layout),
      // ce qui permet de relire les tableaux de caractéristiques (libellé | valeur) et leurs lignes de suite.
      const lines = [...rows.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([, items]) => {
          items.sort((a, b) => a.x - b.x);
          let line = '';
          let lastEnd: number | null = null;
          for (const i of items) {
            const target = Math.max(0, Math.round(i.x / 4.4));
            if (lastEnd === null) line = ' '.repeat(target);
            else {
              const gap = i.x - lastEnd;
              if (gap > 9) line += ' '.repeat(Math.max(2, target - line.length));
              else if (gap > 1 && !line.endsWith(' ') && !i.s.startsWith(' ')) line += ' ';
            }
            line += i.s;
            lastEnd = i.x + i.w;
          }
          return line.replace(/\s+$/, '');
        });
      out.push(lines.join('\n'));
      try {
        const annots = await page.getAnnotations();
        doc.signatureFields += annots.filter((a: any) => a.fieldType === 'Sig').length;
      } catch {
        /* annotations illisibles : ignoré */
      }
    }
    doc.text = out.join('\n\n');
    doc.scanned = doc.text.replace(/\s/g, '').length < 20;
    await pdf.destroy();
  } catch (e) {
    doc.error = e instanceof Error ? e.message : 'PDF illisible';
    doc.scanned = true;
  }
  return doc;
}

const unxml = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function xmlToText(xml: string): string {
  return unxml(
    xml
      .replace(/<\/w:p><\/w:tc>/g, '</w:tc>')
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<w:br\/>/g, '\n')
      .replace(/<\/w:tc>/g, ' | ')
      .replace(/<\/w:tr>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/ \| \n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function readDocx(bytes: Uint8Array, name: string, path = name): RawDocument {
  const doc = emptyDoc(name, path, bytes.length, 'docx');
  try {
    const files = unzipSync(bytes);
    const parts = Object.keys(files)
      .filter((k) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(k))
      .sort((a, b) => (a.includes('document') ? -1 : b.includes('document') ? 1 : a.localeCompare(b)));
    doc.text = parts.map((k) => xmlToText(strFromU8(files[k]))).join('\n');
    doc.images = Object.keys(files).filter((k) => /^word\/media\//.test(k)).length;
    doc.pages = 1;
    doc.scanned = doc.text.replace(/\s/g, '').length < 20 && doc.images > 0;
  } catch (e) {
    doc.error = e instanceof Error ? e.message : 'Word illisible';
  }
  return doc;
}

export function readTxt(bytes: Uint8Array, name: string, path = name): RawDocument {
  const doc = emptyDoc(name, path, bytes.length, 'txt');
  doc.text = new TextDecoder('utf-8').decode(bytes);
  doc.pages = 1;
  return doc;
}

async function readAny(bytes: Uint8Array, path: string): Promise<RawDocument | null> {
  const name = baseName(path);
  switch (ext(path)) {
    case 'pdf':
      return readPdf(bytes, name, path);
    case 'docx':
      return readDocx(bytes, name, path);
    case 'txt':
    case 'md':
      return readTxt(bytes, name, path);
    default:
      return null;
  }
}

/** Variantes d'un dossier : codes modèle (ex. « VCS40ZZZXX ») portés par les NOMS des formulaires (demande, fiche générale, annexe). */
const FORM_NAME = /formulaire|general[_ -]?form|demande|application|annexe/i;
const codesOf = (n: string) => [...new Set(n.split(/[_\s.()+-]+/).filter((t) => /^[A-Z0-9]{6,16}$/.test(t) && /[A-Z]/.test(t) && /\d/.test(t)))];
export function splitVariants(documents: RawDocument[]): Map<string, RawDocument[]> {
  const byCode = new Map<string, RawDocument[]>();
  const shared: RawDocument[] = [];
  for (const d of documents) {
    const code = FORM_NAME.test(d.name) ? codesOf(d.name)[0] : undefined;
    if (code) byCode.set(code, [...(byCode.get(code) ?? []), d]);
    else shared.push(d);
  }
  if (byCode.size < 2) return new Map();
  return new Map([...byCode.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([c, l]) => [c, [...l, ...shared]]));
}

let seq = 0;
const newId = () => `D-${String(++seq).padStart(3, '0')}`;

export interface IngestResult {
  dossiers: RawDossier[];
  ignored: string[];
}

/**
 * Un import = UN dossier d'homologation : tous les fichiers déposés (PDF, Word, texte, et contenu des ZIP, sous-dossiers compris)
 * sont les pièces d'un même équipement ; l'annexe en est la synthèse.
 */
export async function ingestFiles(files: File[], startIndex = 0): Promise<IngestResult> {
  seq = startIndex;
  const t0 = performance.now();
  const ignored: string[] = [];
  const documents: RawDocument[] = [];
  const seen = new Set<string>();
  const add = (d: RawDocument) => {
    let name = d.name, n = 2;
    while (seen.has(name)) name = d.name.replace(/(\.[^.]+)?$/, ` (${n++})$1`);
    seen.add(name);
    documents.push({ ...d, name });
  };
  for (const f of files) {
    audit('IMPORT', f.name);
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (ext(f.name) === 'zip') {
      const entries = unzipSync(bytes);
      for (const [path, data] of Object.entries(entries).sort(([a], [b]) => a.localeCompare(b))) {
        if (path.endsWith('/') || path.startsWith('__MACOSX') || baseName(path).startsWith('.')) continue;
        const d = await readAny(data, path);
        if (d) add(d);
        else ignored.push(path);
      }
    } else {
      const d = await readAny(bytes, f.name);
      if (d) add(d);
      else ignored.push(f.name);
    }
  }
  const dossiers: RawDossier[] = [];
  if (documents.length) {
    const ms = Math.round(performance.now() - t0);
    const variants = splitVariants(documents);
    if (variants.size >= 2) {
      // plusieurs variantes d'un même dossier (ex. VCS40ZZZXX, VCS60ZZZXX…) : une fiche par variante, les pièces communes sont jointes à chacune
      for (const [code, docs] of variants) dossiers.push({ id: newId(), name: code, origin: `${files.length === 1 ? files[0].name : `${files.length} fichiers`} · variante ${code}`, documents: docs, ingestMs: ms });
    } else {
      const only = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : '';
      const name = documents.length === 1 ? documents[0].name.replace(/\.[^.]+$/, '') : only || `Dépôt de ${documents.length} documents`;
      const origin = files.length === 1 ? files[0].name : `${files.length} fichiers`;
      dossiers.push({ id: newId(), name, origin, documents, ingestMs: ms });
    }
  }
  return { dossiers, ignored };
}
