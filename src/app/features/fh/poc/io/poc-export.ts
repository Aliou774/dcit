import { PRIORITY_LABEL } from '../../ai/priority';
import * as XLSX from 'xlsx-js-style';
import { PocAnalysis, PocResult, PocStatusMeta, COMMENT_CATEGORY_LABEL, ImportIssue } from '../poc.models';
import { TEMPLATE_HEADERS, templateMatrix } from '../engine/sample-data';
import { audit } from '../../../../core/audit.service';

type Cell = string | number | null;
type Style = NonNullable<XLSX.CellObject['s']>;

const NAVY = '0D2D61';
const line = { style: 'thin', color: { rgb: 'D9E4F3' } } as const;
const border = { top: line, bottom: line, left: line, right: line } as const;
const HEADER: Style = {
  font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: 'FFFFFF' } },
  fill: { patternType: 'solid', fgColor: { rgb: NAVY } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border,
};
const BODY: Style = { font: { name: 'Calibri', sz: 11 }, alignment: { vertical: 'center' }, border };
const TONE: Record<string, { fg: string; bg: string }> = {
  ok: { fg: '1B8A5A', bg: 'DFF4EA' },
  lb: { fg: '8A6A00', bg: 'FBF1CC' },
  freq: { fg: 'D9731A', bg: 'FDEBD9' },
  both: { fg: 'C8323A', bg: 'FBE0E1' },
};

interface Col<T> {
  header: string;
  width: number;
  value: (r: T) => Cell;
  tone?: (r: T) => string | undefined;
}

function sheet<T>(rows: T[], cols: Col<T>[], empty: string): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  cols.forEach((c, x) => (ws[XLSX.utils.encode_cell({ r: 0, c: x })] = { t: 's', v: c.header, s: HEADER }));
  rows.forEach((row, y) =>
    cols.forEach((c, x) => {
      const v = c.value(row);
      const tone = c.tone?.(row);
      const s: Style = tone && TONE[tone]
        ? { ...BODY, font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: TONE[tone].fg } }, fill: { patternType: 'solid', fgColor: { rgb: TONE[tone].bg } } }
        : BODY;
      ws[XLSX.utils.encode_cell({ r: y + 1, c: x })] = typeof v === 'number' ? { t: 'n', v, s } : { t: 's', v: v ?? '', s };
    }),
  );
  if (!rows.length) ws[XLSX.utils.encode_cell({ r: 1, c: 0 })] = { t: 's', v: empty, s: { font: { italic: true, color: { rgb: '55657F' } } } };
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(rows.length, 1), c: cols.length - 1 } });
  ws['!cols'] = cols.map((c) => ({ wch: c.width }));
  ws['!rows'] = [{ hpt: 30 }];
  ws['!freeze'] = { xSplit: 0, ySplit: 1 } as never;
  if (rows.length) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: cols.length - 1 } }) };
  return ws;
}

const base: Col<PocResult>[] = [
  { header: 'Id', width: 11, value: (r) => r.id },
  { header: 'Opérateur', width: 18, value: (r) => r.operator },
  { header: 'Région', width: 14, value: (r) => r.region },
  { header: 'Site A', width: 14, value: (r) => r.siteIdA },
  { header: 'Site B', width: 14, value: (r) => r.siteIdB },
];

const scoreTone = (r: PocResult) => PocStatusMeta[r.status].tone;

export function buildPocWorkbook(a: PocAnalysis): XLSX.WorkBook {
  const s = a.summary;
  const wb = XLSX.utils.book_new();

  const rows: [string, Cell][] = [
    ['Liaisons analysées', s.liaisons],
    ['Opérateurs', s.operateurs],
    ['Sites distincts', s.sites],
    ['Score moyen (/100)', s.scoreMoyen],
    ['Taux de conformité (score ≥ ' + a.config.bands.conforme + ') %', s.tauxConformite],
    ['Liaisons avec au moins une anomalie', s.anomalies],
    ['Liaisons atypiques (IA) / priorité critique', `${s.atypiques} / ${s.prioritesCritiques}`],
    ['Alertes (dont critiques)', `${s.alertes} (${s.alertesCritiques})`],
    ['Doublons confirmés / probables', `${s.doublonsConfirmes} / ${s.doublonsProbables}`],
    ['Commentaires analysés (critiques)', `${s.commentairesAnalyses} (${s.commentairesCritiques})`],
    ['Champs absents de tout le fichier', a.systemicMissing.join(', ') || '—'],
    ['Fichiers', a.files.map((f) => `${f.fileName} (${f.rows})`).join(' ; ')],
    ['Date de l’analyse', new Date(a.createdAt).toLocaleString('fr-FR')],
  ];
  const sum = sheet(rows, [
    { header: 'Indicateur', width: 58, value: (r) => r[0] },
    { header: 'Valeur', width: 40, value: (r) => r[1] },
  ], '');
  XLSX.utils.book_append_sheet(wb, sum, 'Synthèse');

  const statusRows = (Object.keys(PocStatusMeta) as (keyof typeof PocStatusMeta)[]).map((k) => ({ k, n: s.parStatut[k] }));
  XLSX.utils.book_append_sheet(wb, sheet(statusRows, [
    { header: 'Statut', width: 22, value: (r) => PocStatusMeta[r.k].label, tone: (r) => PocStatusMeta[r.k].tone },
    { header: 'Liaisons', width: 12, value: (r) => r.n },
    { header: '%', width: 10, value: (r) => (s.liaisons ? Math.round((r.n / s.liaisons) * 1000) / 10 : 0) },
  ], ''), 'Répartition');

  XLSX.utils.book_append_sheet(wb, sheet(a.results, [
    ...base,
    { header: 'Score', width: 9, value: (r) => r.score, tone: scoreTone },
    { header: 'Statut', width: 15, value: (r) => PocStatusMeta[r.status].label, tone: scoreTone },
    { header: 'Score IA (0-100)', width: 13, value: (r) => r.iaScore },
    { header: 'Priorité IA', width: 12, value: (r) => PRIORITY_LABEL[r.iaPriorite] },
    { header: 'Pénalités', width: 70, value: (r) => r.penalties.map((p) => `${p.label} −${p.points}`).join(' ; ') },
    { header: 'Alertes', width: 90, value: (r) => r.alerts.map((x) => x.message).join(' ; ') },
  ], 'Aucune liaison.'), 'Scores');

  const dup = a.results.filter((r) => r.duplicate !== 'AUCUN');
  XLSX.utils.book_append_sheet(wb, sheet(dup, [
    ...base,
    { header: 'Doublon', width: 12, value: (r) => (r.duplicate === 'CONFIRME' ? 'Confirmé' : 'Probable'), tone: (r) => (r.duplicate === 'CONFIRME' ? 'both' : 'freq') },
    { header: 'Groupe', width: 9, value: (r) => r.duplicateGroup },
    { header: 'Avec', width: 28, value: (r) => r.duplicateWith.join(', ') },
    { header: 'Tx (MHz)', width: 11, value: (r) => r.tx },
    { header: 'Rx (MHz)', width: 11, value: (r) => r.rx },
    { header: 'Motif', width: 80, value: (r) => r.duplicateReason },
  ], 'Aucun doublon détecté.'), 'Doublons');

  XLSX.utils.book_append_sheet(wb, sheet(a.results, [
    ...base,
    { header: 'Lat A', width: 11, value: (r) => r.latA },
    { header: 'Lon A', width: 11, value: (r) => r.lonA },
    { header: 'Lat B', width: 11, value: (r) => r.latB },
    { header: 'Lon B', width: 11, value: (r) => r.lonB },
    { header: 'Distance (km)', width: 13, value: (r) => r.distanceKm },
  ], 'Aucune liaison.'), 'Géographie');

  XLSX.utils.book_append_sheet(wb, sheet(a.results.filter((r) => r.comment), [
    ...base,
    { header: 'Commentaire', width: 60, value: (r) => r.comment!.text },
    { header: 'Catégorie', width: 24, value: (r) => COMMENT_CATEGORY_LABEL[r.comment!.category] },
    { header: 'Confiance (%)', width: 13, value: (r) => Math.round(r.comment!.confidence * 100) },
    { header: 'Critique', width: 10, value: (r) => (r.comment!.critical ? 'Oui' : 'Non'), tone: (r) => (r.comment!.critical ? 'both' : undefined) },
    { header: 'Méthode', width: 16, value: (r) => r.comment!.method },
  ], 'Aucun commentaire.'), 'Commentaires IA');

  XLSX.utils.book_append_sheet(wb, sheet(a.results.filter((r) => r.alerts.length), [
    ...base,
    { header: 'Sévérité max.', width: 13, value: (r) => (r.alerts.some((x) => x.severity === 'critique') ? 'Critique' : 'Moyenne'), tone: (r) => (r.alerts.some((x) => x.severity === 'critique') ? 'both' : 'freq') },
    { header: 'Alertes', width: 120, value: (r) => r.alerts.map((x) => `[${x.type}] ${x.message}`).join(' ; ') },
  ], 'Aucune alerte.'), 'Alertes');
  return wb;
}

export function issuesWorkbook(issues: ImportIssue[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet(issues, [
    { header: 'Fichier', width: 30, value: (i) => i.fileName },
    { header: 'Ligne Excel', width: 11, value: (i) => i.row || null },
    { header: 'Liaison', width: 16, value: (i) => i.id },
    { header: 'Champ', width: 26, value: (i) => i.field },
    { header: 'Gravité', width: 14, value: (i) => i.severity, tone: (i) => (i.severity === 'erreur' ? 'both' : i.severity === 'avertissement' ? 'freq' : undefined) },
    { header: 'Message', width: 90, value: (i) => i.message },
  ], 'Aucune erreur.'), 'Erreurs d’import');
  return wb;
}

export function downloadPocReport(a: PocAnalysis): void {
  const fileName = `Rapport_FH_${a.createdAt.slice(0, 10)}.xlsx`;
  audit('EXPORT', fileName);
  XLSX.writeFile(buildPocWorkbook(a), fileName, { compression: true });
}
export function downloadIssues(issues: ImportIssue[]): void {
  audit('EXPORT', 'Erreurs_import_FH.xlsx');
  XLSX.writeFile(issuesWorkbook(issues), `Erreurs_import_FH.xlsx`, { compression: true });
}
export function downloadTemplate(): void {
  const ws = XLSX.utils.aoa_to_sheet(templateMatrix());
  ws['!cols'] = TEMPLATE_HEADERS.map(() => ({ wch: 18 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Liaisons FH');
  XLSX.writeFile(wb, 'Modele_import_FH.xlsx');
}
