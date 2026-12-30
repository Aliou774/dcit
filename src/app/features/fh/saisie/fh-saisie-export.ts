import * as XLSX from 'xlsx-js-style';
import { Fiche, SAISIE_COLS, countLiaisons, fichesToRows } from './fh-saisie.models';
import { audit } from '../../../core/audit.service';

/** Export au format du fichier de compilation : feuille « FH CONTROLEES » (chaque ligne relie le site A à un site B) et feuille « BILAN ». */
export function exportSaisie(fiches: Fiche[], nom = 'FH_saisie'): void {
  const data = fichesToRows(fiches);
  const head = SAISIE_COLS.map((c) => c.header);
  const aoa: (string | number | Date | null)[][] = [head];
  data.forEach((r, i) => aoa.push(SAISIE_COLS.map((c) => {
    const v = (r[c.key] as string | number);
    if (v === '' || v === null || v === undefined || (c.key === 'n' && !v)) return null;
    if (c.type === 'number') { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : String(v); }
    if (c.type === 'date') { const d = new Date(`${v}T00:00:00`); return Number.isNaN(d.getTime()) ? String(v) : d; }
    return v;
  })));
  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
  ws['!cols'] = SAISIE_COLS.map((c) => ({ wch: Math.max(5, Math.round(c.width * 0.8)) }));
  const border = { top: { style: 'thin', color: { rgb: 'B7C4D8' } }, bottom: { style: 'thin', color: { rgb: 'B7C4D8' } }, left: { style: 'thin', color: { rgb: 'B7C4D8' } }, right: { style: 'thin', color: { rgb: 'B7C4D8' } } };
  const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1');
  for (let R = range.s.r; R <= range.e.r; R++) for (let C = range.s.c; C <= range.e.c; C++) {
    const addr = XLSX.utils.encode_cell({ r: R, c: C });
    const cell = ws[addr] ?? (ws[addr] = { t: 's', v: '' });
    const long = SAISIE_COLS[C].key === 'equipement' || SAISIE_COLS[C].key === 'antenne'; // en haut à gauche ; le reste centré
    cell.s = R === 0
      ? { font: { bold: true, color: { rgb: 'FFFFFF' }, name: 'Calibri', sz: 10 }, fill: { fgColor: { rgb: '0D2D61' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, border }
      : { font: { name: 'Calibri', sz: 10 }, alignment: long ? { horizontal: 'left', vertical: 'top', wrapText: true } : { horizontal: 'center', vertical: 'center', wrapText: true }, border, ...(cell.t === 'd' ? { numFmt: 'dd/mm/yyyy' } : {}) };
    if (R > 0 && cell.t === 'd') cell.z = 'dd/mm/yyyy';
  }
  ws['!rows'] = [{ hpt: 30 }];
  ws['!autofilter'] = { ref: ws['!ref'] ?? 'A1' };
  const wb = XLSX.utils.book_new();
  const bilan = XLSX.utils.aoa_to_sheet([
    [], ['', 'NOMBRE DE SITES A CONTROLES', new Set(fiches.map((f) => `${f.siteIdA}|${f.nomA}`)).size],
    ['', 'NOMBRE DE LIAISONS CONTROLEES', countLiaisons(fiches)],
    ['', 'NOMBRE DE LIGNES (FREQUENCES) SAISIES', data.length],
  ]);
  bilan['!cols'] = [{ wch: 3 }, { wch: 42 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, bilan, 'BILAN');
  XLSX.utils.book_append_sheet(wb, ws, 'FH CONTROLEES');
  const fileName = `${nom}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  audit('EXPORT', fileName);
  XLSX.writeFile(wb, fileName);
}
