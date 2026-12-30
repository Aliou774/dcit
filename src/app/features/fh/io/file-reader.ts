import { unzipSync, strFromU8 } from 'fflate';
import * as XLSX from 'xlsx-js-style';
import { audit } from '../../../core/audit.service';

export const ACCEPTED_EXT = '.xlsx,.xlsm,.xls,.csv,.txt,.docx,.pptx';
export const ACCEPTED_LABEL = 'Excel, CSV, Word ou PowerPoint';
const EXT = /\.(xlsx|xlsm|xls|csv|txt|docx|pptx)$/i;

export function isSupported(name: string): boolean {
  return EXT.test(name);
}

const decodeXml = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Texte d'une cellule Word (w:tc) ou PowerPoint (a:tc) : paragraphes séparés par un retour à la ligne. */
function cellText(xml: string, para: string, text: string): string {
  const paras = xml.match(new RegExp(`<${para}[ >][\\s\\S]*?</${para}>`, 'g')) ?? [];
  const lines = (paras.length ? paras : [xml]).map((p) =>
    (p.match(new RegExp(`<${text}(?: [^>]*)?>[\\s\\S]*?</${text}>`, 'g')) ?? [])
      .map((t) => decodeXml(t.replace(/<[^>]+>/g, '')))
      .join(''),
  );
  return lines.join('\n').trim();
}

function tablesOf(xml: string, tbl: string, row: string, cell: string, para: string, text: string): string[][][] {
  const out: string[][][] = [];
  const tables = xml.match(new RegExp(`<${tbl}[ >][\\s\\S]*?</${tbl}>`, 'g')) ?? [];
  for (const t of tables) {
    const rows = (t.match(new RegExp(`<${row}[ >][\\s\\S]*?</${row}>`, 'g')) ?? []).map((r) =>
      (r.match(new RegExp(`<${cell}[ >][\\s\\S]*?</${cell}>`, 'g')) ?? []).map((c) => cellText(c, para, text)),
    );
    if (rows.some((r) => r.some((c) => c))) out.push(rows);
  }
  return out;
}

/** Texte lu en UTF-8, ou en Windows-1252 si le fichier n'est pas de l'UTF-8 valide. */
function decodeText(data: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(data);
  }
}

function workbookBytes(sheets: { name: string; rows: unknown[][] }[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  sheets.forEach((s, i) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows), s.name.slice(0, 31) || `Tableau ${i + 1}`));
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
}

/**
 * Convertit n'importe quel fichier pris en charge en classeur Excel (octets .xlsx) :
 * CSV/TXT → une feuille ; Word → une feuille par tableau ; PowerPoint → une feuille par tableau de diapositive.
 * Les fichiers Excel passent tels quels.
 */
export async function toWorkbookBytes(file: File): Promise<Uint8Array> {
  audit('IMPORT', file.name);
  const data = new Uint8Array(await file.arrayBuffer());
  const name = file.name.toLowerCase();

  if (/\.(csv|txt)$/.test(name)) {
    const text = decodeText(data);
    const first = text.split(/\r?\n/, 5).join('\n');
    const sep = [';', '\t', ',', '|'].map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
    const wb = XLSX.read(text, { type: 'string', raw: true, FS: sep } as XLSX.ParsingOptions);
    return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  }

  if (name.endsWith('.docx')) {
    const files = unzipSync(data);
    const doc = files['word/document.xml'];
    if (!doc) throw new Error('Document Word illisible.');
    const tables = tablesOf(strFromU8(doc), 'w:tbl', 'w:tr', 'w:tc', 'w:p', 'w:t');
    if (!tables.length) throw new Error('Aucun tableau trouvé dans ce document Word. Les liaisons doivent figurer dans un tableau.');
    return workbookBytes(tables.map((rows, i) => ({ name: `Tableau ${i + 1}`, rows })));
  }

  if (name.endsWith('.pptx')) {
    const files = unzipSync(data);
    const slides = Object.keys(files)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
      .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1]));
    const sheets: { name: string; rows: unknown[][] }[] = [];
    slides.forEach((k) => {
      const n = /(\d+)\.xml$/.exec(k)![1];
      tablesOf(strFromU8(files[k]), 'a:tbl', 'a:tr', 'a:tc', 'a:p', 'a:t').forEach((rows, j, all) =>
        sheets.push({ name: all.length > 1 ? `Diapo ${n} - ${j + 1}` : `Diapo ${n}`, rows }),
      );
    });
    if (!sheets.length) throw new Error('Aucun tableau trouvé dans cette présentation. Les liaisons doivent figurer dans un tableau.');
    return workbookBytes(sheets);
  }

  return data;
}
