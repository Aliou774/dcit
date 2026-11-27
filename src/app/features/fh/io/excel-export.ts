import { PRIORITY_LABEL } from '../ai/priority';
import * as XLSX from 'xlsx-js-style';
import { FH_STATUS_META, FhAnalysis, FhResult, FhStatus } from '../models/fh.models';

type Cell = string | number | null;
type Style = NonNullable<XLSX.CellObject['s']>;

const NAVY = '0D2D61';
const BLUE_LIGHT = 'E2EEFC';

const TONES: Record<string, { fg: string; bg: string }> = {
  ok: { fg: '1B8A5A', bg: 'DFF4EA' },
  freq: { fg: 'D9731A', bg: 'FDEBD9' },
  lb: { fg: '8A6A00', bg: 'FBF1CC' },
  both: { fg: 'C8323A', bg: 'FBE0E1' },
  missing: { fg: '55657F', bg: 'E3E9F3' },
  neutral: { fg: '7A89A3', bg: 'EEF1F6' },
};

const border = {
  top: { style: 'thin', color: { rgb: 'D9E4F3' } },
  bottom: { style: 'thin', color: { rgb: 'D9E4F3' } },
  left: { style: 'thin', color: { rgb: 'D9E4F3' } },
  right: { style: 'thin', color: { rgb: 'D9E4F3' } },
} as const;

const HEADER: Style = {
  font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: 'FFFFFF' } },
  fill: { patternType: 'solid', fgColor: { rgb: NAVY } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border,
};

const BODY: Style = {
  font: { name: 'Calibri', sz: 11 },
  alignment: { vertical: 'center' },
  border,
};

function numeric(text: string): Cell {
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
  return text || null;
}

interface Column {
  header: string;
  width: number;
  value: (r: FhResult, index: number) => Cell;
  center?: boolean;
  status?: boolean;
}

const yesNo = (ok: boolean | null) => (ok === null ? '' : ok ? 'Conforme' : 'Écart');
const quality = (r: FhResult) =>
  ({ exact: 'Identique', corrige: 'Corrigé', approche: 'Approché', inconnu: 'Inconnu' })[r.idQuality];

const COMPARE_COLUMNS: Column[] = [
  { header: 'N°', width: 6, value: (_r, i) => i + 1, center: true },
  { header: 'Région', width: 16, value: (r) => r.region },
  { header: 'Id Liaison (base)', width: 14, value: (r) => r.baseId || null, center: true },
  { header: 'Site_ID A', width: 15, value: (r) => r.siteIdA },
  { header: 'Site émission', width: 22, value: (r) => r.nomA },
  { header: 'Site_ID B', width: 15, value: (r) => r.siteIdB },
  { header: 'Site réception', width: 22, value: (r) => r.nomB },
  { header: 'Tx terrain (MHz)', width: 13, value: (r) => numeric(r.tx), center: true },
  { header: 'Rx terrain (MHz)', width: 13, value: (r) => numeric(r.rx), center: true },
  { header: 'LB terrain (MHz)', width: 12, value: (r) => numeric(r.lb), center: true },
  { header: 'Tx ARTP (MHz)', width: 14, value: (r) => numeric(r.baseTx), center: true },
  { header: 'Rx ARTP (MHz)', width: 14, value: (r) => numeric(r.baseRx), center: true },
  { header: 'LB ARTP (MHz)', width: 12, value: (r) => numeric(r.baseLb), center: true },
  { header: 'Résultat', width: 34, value: (r) => FH_STATUS_META[r.status].label, status: true },
  { header: 'Fréquences', width: 12, value: (r) => yesNo(r.freqOk), center: true },
  { header: 'Largeur de bande', width: 14, value: (r) => yesNo(r.lbOk), center: true },
  { header: 'Qualité Site_ID', width: 13, value: (r) => quality(r), center: true },
  { header: 'Score IA (0-100)', width: 13, value: (r) => r.iaScore ?? null, center: true },
  { header: 'Priorité IA', width: 12, value: (r) => (r.iaPriorite ? PRIORITY_LABEL[r.iaPriorite] : null), center: true },
  { header: 'Détail', width: 80, value: (r) => r.detail },
];

const MISSING_COLUMNS: Column[] = [
  { header: 'N°', width: 6, value: (_r, i) => i + 1, center: true },
  { header: 'Région', width: 16, value: (r) => r.region },
  { header: 'Site_ID A', width: 15, value: (r) => r.siteIdA },
  { header: 'Site émission', width: 22, value: (r) => r.nomA },
  { header: 'Site_ID B', width: 15, value: (r) => r.siteIdB },
  { header: 'Site réception', width: 22, value: (r) => r.nomB },
  { header: 'Tx terrain (MHz)', width: 13, value: (r) => numeric(r.tx), center: true },
  { header: 'Rx terrain (MHz)', width: 13, value: (r) => numeric(r.rx), center: true },
  { header: 'LB terrain (MHz)', width: 12, value: (r) => numeric(r.lb), center: true },
  { header: 'Date du contrôle', width: 14, value: (r) => r.date || null, center: true },
  { header: 'Motif', width: 70, value: (r) => r.detail },
];

function buildSheet(rows: FhResult[], columns: Column[], emptyText: string): XLSX.WorkSheet {
  const aoa: Cell[][] = [columns.map((c) => c.header)];
  rows.forEach((r, i) => aoa.push(columns.map((c) => c.value(r, i))));
  if (!rows.length) aoa.push([emptyText]);
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  columns.forEach((_c, c) => {
    const addr = XLSX.utils.encode_cell({ r: 0, c });
    if (ws[addr]) ws[addr].s = HEADER;
  });
  rows.forEach((row, i) => {
    columns.forEach((col, c) => {
      const addr = XLSX.utils.encode_cell({ r: i + 1, c });
      const cell = ws[addr];
      if (!cell) return;
      const style: Style = {
        ...BODY,
        alignment: { vertical: 'center', horizontal: col.center ? 'center' : 'left', wrapText: col.header === 'Détail' || col.header === 'Motif' },
      };
      if (col.status) {
        const tone = TONES[FH_STATUS_META[row.status].tone];
        style.font = { name: 'Calibri', sz: 11, bold: true, color: { rgb: tone.fg } };
        style.fill = { patternType: 'solid', fgColor: { rgb: tone.bg } };
      } else if (col.header === 'Fréquences' || col.header === 'Largeur de bande') {
        const bad = cell.v === 'Écart';
        style.font = { name: 'Calibri', sz: 11, bold: bad, color: { rgb: bad ? 'C8323A' : '1B8A5A' } };
      }
      cell.s = style;
    });
  });

  ws['!cols'] = columns.map((c) => ({ wch: c.width }));
  ws['!rows'] = [{ hpt: 34 }];
  ws['!autofilter'] = { ref: `A1:${XLSX.utils.encode_col(columns.length - 1)}${Math.max(rows.length + 1, 2)}` };
  return ws;
}

function buildSummarySheet(a: FhAnalysis): XLSX.WorkSheet {
  const s = a.summary;
  const pct = (n: number, d: number) => (d ? n / d : 0);
  const aoa: Cell[][] = [
    ['CONTRÔLE DES FAISCEAUX HERTZIENS : BILAN', null, null],
    [`Base ARTP : ${a.baseFileName}`, null, null],
    [`Mesures terrain : ${a.fieldFileName}`, null, null],
    [`Analyse du ${new Date(a.createdAt).toLocaleString('fr-FR')}`, null, null],
    [null, null, null],
    ['Indicateur', 'Nombre', 'Part'],
    ['Liaisons planifiées (base ARTP)', s.planifiees, null],
    ['Liaisons résiliées (base ARTP)', s.resiliees, pct(s.resiliees, s.planifiees)],
    ['Liaisons contrôlées (mesures terrain)', s.controlees, null],
    ['Liaisons non trouvées dans la base', s.nonTrouvees, pct(s.nonTrouvees, s.controlees)],
    ['Liaisons présentes sans fréquence relevée', s.nonMesurees, pct(s.nonMesurees, s.controlees)],
    ['Liaisons fonctionnelles (dans la base et mesurées)', s.fonctionnelles, pct(s.fonctionnelles, s.controlees)],
    ['Liaisons conformes', s.conformes, pct(s.conformes, s.fonctionnelles)],
    ['Liaisons non conformes', s.nonConformes, pct(s.nonConformes, s.fonctionnelles)],
    ['   dont fréquences différentes', s.ncFrequence, pct(s.ncFrequence, s.fonctionnelles)],
    ['   dont largeurs de bande différentes', s.ncLb, pct(s.ncLb, s.fonctionnelles)],
    ['   dont fréquences et largeurs de bande différentes', s.ncFrequenceLb, pct(s.ncFrequenceLb, s.fonctionnelles)],
    ['Liaisons de la base non contrôlées', s.baseNonControlees, pct(s.baseNonControlees, s.planifiees)],
    [null, null, null],
    ['Par région', null, null],
    ['Région', 'Contrôlées', 'Conformes'],
  ];
  const regionHeaderRow = aoa.length - 1;
  const regionCols = ['NC fréquence', 'NC largeur de bande', 'NC fréquence + LB', 'Non trouvées', 'Non mesurées'];
  aoa[regionHeaderRow] = ['Région', 'Contrôlées', 'Conformes', ...regionCols];
  for (const r of s.parRegion) {
    aoa.push([r.region, r.controlees, r.conformes, r.ncFrequence, r.ncLb, r.ncFrequenceLb, r.nonTrouvees, r.nonMesurees]);
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  ws['!merges'] = [XLSX.utils.decode_range('A1:H1')];
  ws['A1'].s = { font: { name: 'Calibri', sz: 16, bold: true, color: { rgb: NAVY } } };
  for (const r of [2, 3, 4]) ws[`A${r}`].s = { font: { name: 'Calibri', sz: 10, color: { rgb: '55657F' } } };
  for (const c of ['A', 'B', 'C']) ws[`${c}6`].s = HEADER;
  for (let r = 7; r <= 18; r++) {
    const bold = [12, 13, 14].includes(r);
    for (const c of ['A', 'B', 'C']) {
      const cell = ws[`${c}${r}`];
      if (!cell) continue;
      cell.s = {
        ...BODY,
        font: { name: 'Calibri', sz: 11, bold },
        fill: bold ? { patternType: 'solid', fgColor: { rgb: BLUE_LIGHT } } : undefined,
        alignment: { horizontal: c === 'A' ? 'left' : 'center' },
        numFmt: c === 'C' ? '0.0%' : undefined,
      };
    }
  }
  ws['A20'].s = { font: { name: 'Calibri', sz: 13, bold: true, color: { rgb: NAVY } } };
  for (let c = 0; c < 8; c++) {
    const cell = ws[XLSX.utils.encode_cell({ r: regionHeaderRow, c })];
    if (cell) cell.s = HEADER;
  }
  for (let r = regionHeaderRow + 1; r < aoa.length; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell) cell.s = { ...BODY, alignment: { horizontal: c === 0 ? 'left' : 'center' } };
    }
  }
  ws['!cols'] = [{ wch: 52 }, { wch: 13 }, { wch: 13 }, { wch: 15 }, { wch: 20 }, { wch: 19 }, { wch: 14 }, { wch: 14 }];
  return ws;
}

/** Classeur d'export : bilan, puis une feuille par catégorie. */
export function buildAnalysisWorkbook(a: FhAnalysis): XLSX.WorkBook {
  const by = (...statuses: FhStatus[]) => a.results.filter((r) => statuses.includes(r.status));
  const fonctionnelles = by('CONFORME', 'NC_FREQUENCE', 'NC_LB', 'NC_FREQUENCE_LB');
  const nonConformes = by('NC_FREQUENCE', 'NC_LB', 'NC_FREQUENCE_LB');

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildSummarySheet(a), 'BILAN');
  const sheets: [string, FhResult[], Column[], string][] = [
    ['Conf & Non Conf', fonctionnelles, COMPARE_COLUMNS, 'Aucune liaison.'],
    ['FH Fonctionnelles', fonctionnelles, COMPARE_COLUMNS, 'Aucune liaison fonctionnelle.'],
    ['FH Non trouvées', by('NON_TROUVEE'), MISSING_COLUMNS, 'Toutes les liaisons du terrain figurent dans la base.'],
    ['FH Conformes', by('CONFORME'), COMPARE_COLUMNS, 'Aucune liaison conforme.'],
    ['FH Non conformes', nonConformes, COMPARE_COLUMNS, 'Aucune liaison non conforme.'],
    ['NC Fréquence', by('NC_FREQUENCE'), COMPARE_COLUMNS, 'Aucune liaison non conforme en fréquence.'],
    ['NC Largeur de bande', by('NC_LB'), COMPARE_COLUMNS, 'Aucune liaison non conforme en largeur de bande.'],
    ['NC Fréquence & LB', by('NC_FREQUENCE_LB'), COMPARE_COLUMNS, 'Aucune liaison non conforme en fréquence et largeur de bande.'],
    ['Non mesurées', by('NON_MESUREE'), COMPARE_COLUMNS, 'Toutes les liaisons du terrain ont une mesure.'],
  ];
  for (const [name, rows, cols, empty] of sheets) {
    XLSX.utils.book_append_sheet(wb, buildSheet(rows, cols, empty), name);
  }
  return wb;
}

export function downloadAnalysisWorkbook(a: FhAnalysis): void {
  const stamp = new Date(a.createdAt).toISOString().slice(0, 10);
  XLSX.writeFile(buildAnalysisWorkbook(a), `Controle_FH_${stamp}.xlsx`, { compression: true });
}
