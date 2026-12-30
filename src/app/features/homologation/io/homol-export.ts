import * as XLSX from 'xlsx-js-style';
import { DOC_KIND_LABEL, DossierResult, FIELD_KEYS, FIELD_LABEL, HomolAnalysis, RISK_LABEL, RISK_TONE, SEVERITY_LABEL, SEVERITY_TONE } from '../models';
import { audit } from '../../../core/audit.service';

type Cell = string | number | null;
type Style = NonNullable<XLSX.CellObject['s']>;
const NAVY = '0D2D61';
const line = { style: 'thin', color: { rgb: 'D9E4F3' } } as const;
const border = { top: line, bottom: line, left: line, right: line } as const;
const HEADER: Style = { font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: 'FFFFFF' } }, fill: { patternType: 'solid', fgColor: { rgb: NAVY } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, border };
const BODY: Style = { font: { name: 'Calibri', sz: 11 }, alignment: { vertical: 'center', wrapText: true }, border };
const TONE: Record<string, { fg: string; bg: string }> = {
  ok: { fg: '1B8A5A', bg: 'DFF4EA' }, lb: { fg: '8A6A00', bg: 'FBF1CC' }, freq: { fg: 'D9731A', bg: 'FDEBD9' }, both: { fg: 'C8323A', bg: 'FBE0E1' },
};

interface Col<T> { header: string; width: number; value: (r: T) => Cell; tone?: (r: T) => string | undefined }

function sheet<T>(rows: T[], cols: Col<T>[], empty: string): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  cols.forEach((c, x) => (ws[XLSX.utils.encode_cell({ r: 0, c: x })] = { t: 's', v: c.header, s: HEADER }));
  rows.forEach((row, y) =>
    cols.forEach((c, x) => {
      const v = c.value(row);
      const tone = c.tone?.(row);
      const s: Style = tone && TONE[tone] ? { ...BODY, font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: TONE[tone].fg } }, fill: { patternType: 'solid', fgColor: { rgb: TONE[tone].bg } } } : BODY;
      ws[XLSX.utils.encode_cell({ r: y + 1, c: x })] = typeof v === 'number' ? { t: 'n', v, s } : { t: 's', v: v ?? '', s };
    }),
  );
  if (!rows.length) ws[XLSX.utils.encode_cell({ r: 1, c: 0 })] = { t: 's', v: empty, s: { font: { italic: true, color: { rgb: '55657F' } } } };
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(rows.length, 1), c: cols.length - 1 } });
  ws['!cols'] = cols.map((c) => ({ wch: c.width }));
  ws['!rows'] = [{ hpt: 30 }];
  if (rows.length) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: cols.length - 1 } }) };
  return ws;
}

export function buildHomolWorkbook(a: HomolAnalysis): XLSX.WorkBook {
  const s = a.summary;
  const wb = XLSX.utils.book_new();
  const rows: [string, Cell][] = [
    ['Dossiers analysés', s.dossiers], ['Documents lus', s.documents],
    ['Risque critique / élevé / moyen / faible', `${s.parRisque.CRITIQUE} / ${s.parRisque.ELEVE} / ${s.parRisque.MOYEN} / ${s.parRisque.FAIBLE}`],
    ['Dossiers incomplets', s.dossiersIncomplets], ['Pièces manquantes', s.piecesManquantes],
    ['Doublons détectés', s.doublons], ['Anomalies', s.anomalies], ['Taux d’extraction des champs (%)', s.tauxExtraction],
    ['Temps moyen par dossier (ms)', s.msMoyen], ['Date de l’analyse', new Date(a.createdAt).toLocaleString('fr-FR')],
  ];
  XLSX.utils.book_append_sheet(wb, sheet(rows, [{ header: 'Indicateur', width: 48, value: (r) => r[0] }, { header: 'Valeur', width: 30, value: (r) => r[1] }], ''), 'Synthèse');

  const base: Col<DossierResult>[] = [{ header: 'Dossier', width: 9, value: (r) => r.id }, { header: 'Équipement', width: 30, value: (r) => r.name }];
  XLSX.utils.book_append_sheet(wb, sheet(a.results, [
    ...base,
    { header: 'Risque', width: 11, value: (r) => RISK_LABEL[r.risk], tone: (r) => RISK_TONE[r.risk] },
    { header: 'Score', width: 8, value: (r) => r.riskScore },
    { header: 'Champs extraits /7', width: 11, value: (r) => r.extracted },
    { header: 'Anomalies', width: 10, value: (r) => r.anomalies.length },
    { header: 'Doublons', width: 10, value: (r) => r.duplicates.length },
    { header: 'Résumé', width: 90, value: (r) => r.summary },
    { header: 'Recommandations', width: 90, value: (r) => r.recommendations.join(' ; ') },
  ], 'Aucun dossier.'), 'Dossiers');

  XLSX.utils.book_append_sheet(wb, sheet(a.results, [
    ...base, ...FIELD_KEYS.map((k) => ({ header: FIELD_LABEL[k], width: 24, value: (r: DossierResult) => (r.fields[k].found ? r.fields[k].value : ''), tone: (r: DossierResult) => (r.fields[k].conflict ? 'freq' : !r.fields[k].found ? 'both' : undefined) })),
  ], ''), 'Extraction');

  const flat = a.results.flatMap((r) => r.anomalies.map((x) => ({ r, x })));
  XLSX.utils.book_append_sheet(wb, sheet(flat, [
    { header: 'Dossier', width: 9, value: (f) => f.r.id }, { header: 'Équipement', width: 26, value: (f) => f.r.name },
    { header: 'Gravité', width: 15, value: (f) => SEVERITY_LABEL[f.x.severity], tone: (f) => SEVERITY_TONE[f.x.severity] },
    { header: 'Anomalie', width: 34, value: (f) => f.x.title }, { header: 'Détail', width: 80, value: (f) => f.x.message },
    { header: 'Documents', width: 30, value: (f) => f.x.docs.join(', ') }, { header: 'Recommandation', width: 60, value: (f) => f.x.recommendation },
  ], 'Aucune anomalie.'), 'Anomalies');

  const pieces = a.results.flatMap((r) => r.pieces.map((p) => ({ r, p })));
  XLSX.utils.book_append_sheet(wb, sheet(pieces, [
    { header: 'Dossier', width: 9, value: (f) => f.r.id }, { header: 'Équipement', width: 26, value: (f) => f.r.name },
    { header: 'Pièce', width: 28, value: (f) => DOC_KIND_LABEL[f.p.kind] },
    { header: 'État', width: 14, value: (f) => (f.p.present ? 'Reçue' : f.p.required ? 'Manquante' : 'Non fournie'), tone: (f) => (f.p.present ? 'ok' : f.p.required ? 'both' : 'freq') },
    { header: 'Document(s)', width: 50, value: (f) => f.p.docs.join(', ') },
  ], ''), 'Pièces');

  const dups = a.results.flatMap((r) => r.duplicates.map((d) => ({ r, d })));
  XLSX.utils.book_append_sheet(wb, sheet(dups, [
    { header: 'Dossier', width: 9, value: (f) => f.r.id }, { header: 'Équipement', width: 26, value: (f) => f.r.name },
    { header: 'Type', width: 18, value: (f) => (f.d.type === 'HOMOLOGUE' ? 'Déjà homologué' : f.d.type === 'DEMANDE' ? 'Déjà demandé' : 'Référence proche'), tone: (f) => (f.d.type === 'PROCHE' ? 'freq' : 'lb') },
    { header: 'Avec', width: 34, value: (f) => f.d.with }, { header: 'Détail', width: 80, value: (f) => f.d.detail },
  ], 'Aucun doublon détecté.'), 'Doublons');
  return wb;
}

export function downloadHomolExcel(a: HomolAnalysis) {
  const fileName = `Analyse_homologation_${new Date().toISOString().slice(0, 10)}.xlsx`;
  audit('EXPORT', fileName);
  XLSX.writeFile(buildHomolWorkbook(a), fileName);
}
