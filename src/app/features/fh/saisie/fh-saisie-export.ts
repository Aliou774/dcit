import * as XLSX from 'xlsx-js-style';
import { SAISIE_COLS, SaisieRow, isBlank } from './fh-saisie.models';

/** Export au format du fichier de référence : feuille « FH CONTROLEES », mêmes colonnes dans le même ordre. */
export function exportSaisie(rows: SaisieRow[]): void {
  const data = rows.filter((r) => !isBlank(r));
  const head = SAISIE_COLS.map((c) => c.header);
  const aoa: (string | number | Date | null)[][] = [head];
  data.forEach((r, i) => aoa.push(SAISIE_COLS.map((c) => {
    const v = c.key === 'n' ? i + 1 : (r[c.key] as string | number);
    if (v === '' || v === null || v === undefined) return null;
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
  XLSX.utils.book_append_sheet(wb, ws, 'FH CONTROLEES');
  XLSX.writeFile(wb, `FH_saisie_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
