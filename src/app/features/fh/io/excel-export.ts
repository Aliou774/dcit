import { PRIORITY_LABEL } from '../ai/priority';
import * as XLSX from 'xlsx-js-style';
import { FH_STATUS_META, FhAnalysis, FhResult, FhStatus } from '../models/fh.models';
import { audit } from '../../../core/audit.service';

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
  font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: 'FFFFFF' } },
  fill: { patternType: 'solid', fgColor: { rgb: NAVY } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border,
};

/** Corps : écriture centrée (horizontalement et verticalement), police compacte. */
const BODY: Style = {
  font: { name: 'Calibri', sz: 10 },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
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
  status?: boolean;
  /** Colonnes longues (équipement, antenne) : alignées en haut à gauche. */
  topLeft?: boolean;
}

const yesNo = (ok: boolean | null) => (ok === null ? '' : ok ? 'Conforme' : 'Écart');
const quality = (r: FhResult) =>
  ({ exact: 'Identique', corrige: 'Corrigé', approche: 'Approché', inconnu: 'Inconnu' })[r.idQuality];

const COMPARE_COLUMNS: Column[] = [
  { header: 'N°', width: 5, value: (_r, i) => i + 1 },
  { header: 'Région', width: 12, value: (r) => r.region },
  { header: 'Id Liaison (base)', width: 11, value: (r) => r.baseId || null },
  { header: 'Site_ID A', width: 12, value: (r) => r.siteIdA },
  { header: 'Site émission', width: 17, value: (r) => r.nomA },
  { header: 'Site_ID B', width: 12, value: (r) => r.siteIdB },
  { header: 'Site réception', width: 17, value: (r) => r.nomB },
  { header: 'Tx terrain (MHz)', width: 10, value: (r) => numeric(r.tx) },
  { header: 'Rx terrain (MHz)', width: 10, value: (r) => numeric(r.rx) },
  { header: 'LB terrain (MHz)', width: 9, value: (r) => numeric(r.lb) },
  { header: 'Tx ARTP (MHz)', width: 11, value: (r) => numeric(r.baseTx) },
  { header: 'Rx ARTP (MHz)', width: 11, value: (r) => numeric(r.baseRx) },
  { header: 'LB ARTP (MHz)', width: 9, value: (r) => numeric(r.baseLb) },
  { header: 'Résultat', width: 27, value: (r) => FH_STATUS_META[r.status].label, status: true },
  { header: 'Fréquences', width: 9, value: (r) => yesNo(r.freqOk) },
  { header: 'Largeur de bande', width: 11, value: (r) => yesNo(r.lbOk) },
  { header: 'Qualité Site_ID', width: 10, value: (r) => quality(r) },
  { header: 'Score IA (0-100)', width: 10, value: (r) => r.iaScore ?? null },
  { header: 'Priorité IA', width: 9, value: (r) => (r.iaPriorite ? PRIORITY_LABEL[r.iaPriorite] : null) },
  { header: 'Détail', width: 52, value: (r) => r.detail },
];

/** New Link : mesurée sur le terrain, absente de la base ARTP (mise en page du classeur de référence). */
const NEWLINK_COLUMNS: Column[] = [
  { header: 'N°', width: 5, value: (_r, i) => i + 1 },
  { header: 'Régions', width: 12, value: (r) => r.region },
  { header: 'Id Site A', width: 12, value: (r) => r.siteIdA },
  { header: 'Site_Emission A', width: 18, value: (r) => r.nomA },
  { header: 'Site_ID B', width: 12, value: (r) => r.siteIdB },
  { header: 'Site_Réception B', width: 18, value: (r) => r.nomB },
  { header: 'Tx (MHz)', width: 10, value: (r) => numeric(r.tx) },
  { header: 'Rx (MHz)', width: 10, value: (r) => numeric(r.rx) },
  { header: 'LB (MHz)', width: 9, value: (r) => numeric(r.lb) },
  { header: 'Date de Contrôle', width: 12, value: (r) => r.date || null },
];

/** FH non trouvées : lignes du terrain sans Tx/Rx. */
const NOTFOUND_COLUMNS: Column[] = [
  { header: 'N°', width: 5, value: (_r, i) => i + 1 },
  { header: 'Régions', width: 12, value: (r) => r.region },
  { header: 'Site_ID A', width: 12, value: (r) => r.siteIdA },
  { header: 'Nom_Site Emission', width: 18, value: (r) => r.nomA },
  { header: 'Site_ID B', width: 12, value: (r) => r.siteIdB },
  { header: 'Nom_Site Réception', width: 18, value: (r) => r.nomB },
  { header: 'Date du Contrôle', width: 12, value: (r) => r.date || null },
  { header: 'Commentaires', width: 50, value: (r) => r.fieldComment || r.detail },
];

/** Résiliations : Tx/Rx marqués « R » sur le terrain. */
const RESIL_COLUMNS: Column[] = [
  { header: 'N°', width: 5, value: (_r, i) => i + 1 },
  { header: 'Régions', width: 12, value: (r) => r.region },
  { header: 'Site_ID A', width: 12, value: (r) => r.siteIdA },
  { header: 'Nom_Site Emission', width: 18, value: (r) => r.nomA },
  { header: 'Site_ID B', width: 12, value: (r) => r.siteIdB },
  { header: 'Nom_Site Réception', width: 18, value: (r) => r.nomB },
  { header: 'Tx (MHz)', width: 9, value: (r) => r.tx || null },
  { header: 'Rx (MHz)', width: 9, value: (r) => r.rx || null },
  { header: 'Date du Contrôle', width: 12, value: (r) => r.date || null },
  { header: 'Commentaires', width: 30, value: (r) => r.fieldComment || 'Résiliée' },
];

/** Couple de fréquences additionnel illicite : couple Tx/Rx relevé, non attribué, et informations du site. */
const ILLICIT_COLUMNS: Column[] = [
  { header: 'N°', width: 5, value: (_r, i) => i + 1 },
  { header: 'Régions', width: 12, value: (r) => r.region },
  { header: 'Id Liaison (base)', width: 11, value: (r) => r.baseId || null },
  { header: 'Id Site A', width: 12, value: (r) => r.siteIdA },
  { header: 'Site_Emission A', width: 18, value: (r) => r.nomA },
  { header: 'Site_ID B', width: 12, value: (r) => r.siteIdB },
  { header: 'Site_Réception B', width: 18, value: (r) => r.nomB },
  { header: 'Tx illicite (MHz)', width: 11, value: (r) => numeric(r.tx) },
  { header: 'Rx illicite (MHz)', width: 11, value: (r) => numeric(r.rx) },
  { header: 'LB (MHz)', width: 9, value: (r) => numeric(r.lb) },
  { header: 'Date de Contrôle', width: 12, value: (r) => r.date || null },
  { header: 'Commentaires', width: 44, value: (r) => r.fieldComment || r.detail },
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
        alignment: col.topLeft
          ? { vertical: 'top', horizontal: 'left', wrapText: true }
          : { vertical: 'center', horizontal: 'center', wrapText: true },
      };
      if (col.status) {
        const tone = TONES[FH_STATUS_META[row.status].tone];
        style.font = { name: 'Calibri', sz: 10, bold: true, color: { rgb: tone.fg } };
        style.fill = { patternType: 'solid', fgColor: { rgb: tone.bg } };
      } else if (col.header === 'Fréquences' || col.header === 'Largeur de bande') {
        const bad = cell.v === 'Écart';
        style.font = { name: 'Calibri', sz: 10, bold: bad, color: { rgb: bad ? 'C8323A' : '1B8A5A' } };
      }
      cell.s = style;
    });
  });

  ws['!cols'] = columns.map((c) => ({ wch: c.width }));
  ws['!rows'] = [{ hpt: 28 }];
  ws['!autofilter'] = { ref: `A1:${XLSX.utils.encode_col(columns.length - 1)}${Math.max(rows.length + 1, 2)}` };
  return ws;
}

function buildSummarySheet(a: FhAnalysis): XLSX.WorkSheet {
  const s = a.summary;
  const pct = (n: number, d: number) => (d ? n / d : 0);
  const ev = s.conformes + s.nonConformes; // base des parts de conformité
  const head: Cell[][] = [
    ['CONTRÔLE DES FAISCEAUX HERTZIENS : BILAN'],
    [`Base ARTP : ${a.baseFileName}`],
    [`Mesures terrain : ${a.fieldFileName}`],
    [`Analyse du ${new Date(a.createdAt).toLocaleString('fr-FR')}`],
    [],
  ];
  // [libellé, nombre, part, mis en évidence]
  const lines: [string, number, number | null, boolean][] = [
    ['Liaisons totales (base ARTP)', s.planifiees, null, false],
    ['Liaisons résiliées (base ARTP)', s.resiliees, pct(s.resiliees, s.planifiees), false],
    ['Liaisons contrôlées (mesures terrain)', s.controlees, null, false],
    ['New Link (mesurées, absentes de la base ARTP)', s.nonTrouvees, pct(s.nonTrouvees, s.controlees), false],
    ['FH non trouvées (Tx/Rx non relevés)', s.nonMesurees, pct(s.nonMesurees, s.controlees), false],
    ['Résiliations (Tx/Rx marqués « R »)', s.resiliationsTerrain ?? 0, pct(s.resiliationsTerrain ?? 0, s.controlees), false],
    ['Couples de fréquences additionnels illicites', s.couplesIllicites ?? 0, pct(s.couplesIllicites ?? 0, s.controlees), false],
    ['FH fonctionnelles (hors résiliations et FH non trouvées)', s.fonctionnelles, pct(s.fonctionnelles, s.controlees), true],
    ['Liaisons conformes', s.conformes, pct(s.conformes, ev), true],
    ['Liaisons non conformes', s.nonConformes, pct(s.nonConformes, ev), true],
    ['   dont fréquences différentes', s.ncFrequence, pct(s.ncFrequence, ev), false],
    ['   dont largeurs de bande différentes', s.ncLb, pct(s.ncLb, ev), false],
    ['   dont fréquences et largeurs de bande différentes', s.ncFrequenceLb, pct(s.ncFrequenceLb, ev), false],
    ['Liaisons de la base non contrôlées', s.baseNonControlees, pct(s.baseNonControlees, s.planifiees), false],
    ['Liaisons FH contrôlées / total base ARTP', s.planifiees - s.baseNonControlees, pct(s.planifiees - s.baseNonControlees, s.planifiees), false],
    ['Liaisons FH restantes à contrôler / total base ARTP', s.baseNonControlees, pct(s.baseNonControlees, s.planifiees), false],
  ];
  const aoa: Cell[][] = [...head, ['Indicateur', 'Nombre', 'Part'], ...lines.map(([l, n, p]) => [l, n, p])];
  const kpiHead = head.length; // ligne d'en-tête (0-indexé)
  aoa.push([]);
  const regionTitle = aoa.length;
  aoa.push(['Par région']);
  const regionHeader = aoa.length;
  const regionCols = ['Région', 'Contrôlées', 'Conformes', 'NC fréquence', 'NC largeur de bande', 'NC fréquence + LB', 'New Link', 'Couple Freq Add illicite', 'FH non trouvées', 'Résiliations'];
  aoa.push(regionCols);
  for (const r of s.parRegion) {
    aoa.push([r.region, r.controlees, r.conformes, r.ncFrequence, r.ncLb, r.ncFrequenceLb, r.nonTrouvees, r.couplesIllicites ?? 0, r.nonMesurees, r.resiliationsTerrain ?? 0]);
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const at = (r: number, c: number) => ws[XLSX.utils.encode_cell({ r, c })];

  ws['!merges'] = [XLSX.utils.decode_range(`A1:J1`)];
  at(0, 0).s = { font: { name: 'Calibri', sz: 15, bold: true, color: { rgb: NAVY } }, alignment: { horizontal: 'center', vertical: 'center' } };
  for (const r of [1, 2, 3]) at(r, 0).s = { font: { name: 'Calibri', sz: 10, color: { rgb: '55657F' } }, alignment: { horizontal: 'left' } };
  for (let c = 0; c < 3; c++) at(kpiHead, c).s = HEADER;
  lines.forEach(([, , , bold], i) => {
    for (let c = 0; c < 3; c++) {
      const cell = at(kpiHead + 1 + i, c);
      if (!cell) continue;
      cell.s = {
        ...BODY,
        font: { name: 'Calibri', sz: 10, bold },
        fill: bold ? { patternType: 'solid', fgColor: { rgb: BLUE_LIGHT } } : undefined,
        alignment: { horizontal: c === 0 ? 'left' : 'center', vertical: 'center' },
        numFmt: c === 2 ? '0.0%' : undefined,
      };
    }
  });
  at(regionTitle, 0).s = { font: { name: 'Calibri', sz: 12, bold: true, color: { rgb: NAVY } } };
  for (let c = 0; c < regionCols.length; c++) at(regionHeader, c).s = HEADER;
  for (let r = regionHeader + 1; r < aoa.length; r++) {
    for (let c = 0; c < regionCols.length; c++) {
      const cell = at(r, c);
      if (cell) cell.s = { ...BODY, alignment: { horizontal: c === 0 ? 'left' : 'center', vertical: 'center' } };
    }
  }
  ws['!cols'] = [{ wch: 44 }, { wch: 11 }, { wch: 10 }, { wch: 11 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 11 }, { wch: 11 }];
  ws['!rows'] = [{ hpt: 24 }];
  return ws;
}

/** Classeur d'export : bilan, puis une feuille par catégorie. */
export function buildAnalysisWorkbook(a: FhAnalysis): XLSX.WorkBook {
  const by = (...statuses: FhStatus[]) => a.results.filter((r) => statuses.includes(r.status));
  const comparees = by('CONFORME', 'NC_FREQUENCE', 'NC_LB', 'NC_FREQUENCE_LB');
  const fonctionnelles = a.results.filter((r) => r.status !== 'RESILIEE' && r.status !== 'NON_MESUREE');
  const nonConformes = by('NC_FREQUENCE', 'NC_LB', 'NC_FREQUENCE_LB');

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildSummarySheet(a), 'BILAN');
  const sheets: [string, FhResult[], Column[], string][] = [
    ['FH CONTROLEES', a.results, COMPARE_COLUMNS, 'Aucune liaison contrôlée.'],
    ['FH FONCTIONNELLES', fonctionnelles, COMPARE_COLUMNS, 'Aucune liaison fonctionnelle.'],
    ['Conf & Non Conf', comparees, COMPARE_COLUMNS, 'Aucune liaison.'],
    ['FH Conformes', by('CONFORME'), COMPARE_COLUMNS, 'Aucune liaison conforme.'],
    ['FH Non conformes', nonConformes, COMPARE_COLUMNS, 'Aucune liaison non conforme.'],
    ['NC Fréquence', by('NC_FREQUENCE'), COMPARE_COLUMNS, 'Aucune liaison non conforme en fréquence.'],
    ['NC Largeur de bande', by('NC_LB'), COMPARE_COLUMNS, 'Aucune liaison non conforme en largeur de bande.'],
    ['NC Fréquence & LB', by('NC_FREQUENCE_LB'), COMPARE_COLUMNS, 'Aucune liaison non conforme en fréquence et largeur de bande.'],
    ['Couple Freq Add Illicite', by('COUPLE_ILLICITE'), ILLICIT_COLUMNS, 'Aucun couple de fréquences additionnel illicite.'],
    ['New Link', by('NON_TROUVEE'), NEWLINK_COLUMNS, 'Toutes les liaisons mesurées figurent dans la base ARTP.'],
    ['FH NON TROUVEES', by('NON_MESUREE'), NOTFOUND_COLUMNS, 'Aucune liaison sans fréquence relevée.'],
    ['Résiliations', by('RESILIEE'), RESIL_COLUMNS, 'Aucune résiliation.'],
  ];
  for (const [name, rows, cols, empty] of sheets) {
    XLSX.utils.book_append_sheet(wb, buildSheet(rows, cols, empty), name);
  }
  return wb;
}

export function downloadAnalysisWorkbook(a: FhAnalysis): void {
  const stamp = new Date(a.createdAt).toISOString().slice(0, 10);
  audit('EXPORT', `Controle_FH_${stamp}.xlsx`);
  XLSX.writeFile(buildAnalysisWorkbook(a), `Controle_FH_${stamp}.xlsx`, { compression: true });
}
