import { parseNumbers } from '../../engine/frequency';
import { baseSiteKey } from '../../engine/site-id';
import { cellToText, normalizeRegion } from '../../engine/text-utils';
import { DEFAULT_POC_CONFIG, ImportColumn, ImportIssue, ImportedFile, PocConfig, PocRecord } from '../poc.models';
import { parseCoordinate } from './geo';
import { PocColumnMap, PocKey, detectPocColumns, normalizePolarisation, parseAntennaText } from './poc-columns';
import { resolveCoordinates } from './poc-sites';

const at = (row: unknown[], i: number): unknown => (i >= 0 ? row[i] : null);

export interface ImportOptions {
  fileName: string;
  size: number;
  sheet: string;
  sheets: string[];
  /** Opérateur saisi par l'utilisateur quand le fichier n'a pas de colonne « Opérateur ». */
  operator: string;
  config?: PocConfig;
}

/**
 * Module 1 : lit la feuille, valide le format et liste les données manquantes ou illisibles.
 * Rien n'est supprimé : une ligne incomplète est importée et signalée.
 */
export function importFromMatrix(matrix: unknown[][], opts: ImportOptions): ImportedFile {
  const config = opts.config ?? DEFAULT_POC_CONFIG;
  const mapping = detectPocColumns(matrix);
  const base: ImportedFile = {
    fileName: opts.fileName,
    size: opts.size,
    sheet: opts.sheet,
    sheets: opts.sheets,
    operator: opts.operator,
    operatorColumn: false,
    totalRows: 0,
    columns: [],
    blocking: [],
    records: [],
    issues: [],
  };
  if (!mapping.ok || !mapping.map) {
    base.blocking = ['Site_ID A', 'Site_ID B'];
    base.issues.push({ fileName: opts.fileName, row: 0, id: '', field: 'Format', severity: 'erreur', message: mapping.reason });
    return base;
  }
  const map = mapping.map;
  const i = map.idx;
  base.operatorColumn = i.operator !== -1;

  const issues: ImportIssue[] = [];
  const records: PocRecord[] = [];
  const filled: Record<string, number> = {};
  const bump = (k: string) => (filled[k] = (filled[k] ?? 0) + 1);

  for (let r = map.headerRow + 1; r < matrix.length; r++) {
    const row = matrix[r] ?? [];
    const siteIdA = cellToText(at(row, i.siteA));
    const siteIdB = cellToText(at(row, i.siteB));
    if (!siteIdA && !siteIdB) continue;
    const excelRow = r + 1;
    const label = cellToText(at(row, i.id)) || `ligne ${excelRow}`;
    const issue = (field: string, severity: ImportIssue['severity'], message: string) =>
      issues.push({ fileName: opts.fileName, row: excelRow, id: label, field, severity, message });

    if (!siteIdA) issue('Site A', 'erreur', 'Site A manquant');
    else bump('siteA');
    if (!siteIdB) issue('Site B', 'erreur', 'Site B manquant');
    else bump('siteB');

    const notes: string[] = [];
    const raw = { latA: '', lonA: '', latB: '', lonB: '' };
    const invalid = { A: false, B: false };
    const coord = (key: 'latA' | 'lonA' | 'latB' | 'lonB', kind: 'lat' | 'lon', side: 'A' | 'B', text: string) => {
      if (i[key] === -1) return null;
      const cell = at(row, i[key]);
      raw[key] = cellToText(cell);
      const p = parseCoordinate(cell, kind, config.country);
      if (p.value !== null) {
        bump(key);
        for (const n of p.notes) {
          notes.push(`${text} : ${n}`);
          issue(text, 'avertissement', `${n} (« ${raw[key]} »)`);
        }
      } else if (p.invalid) {
        invalid[side] = true;
        issue(text, 'erreur', `${text} illisible : « ${raw[key]} »`);
      } else {
        issue(text, 'erreur', `${text} manquante`);
      }
      return p.value;
    };
    const latA = coord('latA', 'lat', 'A', 'Latitude du site A');
    const lonA = coord('lonA', 'lon', 'A', 'Longitude du site A');
    const latB = coord('latB', 'lat', 'B', 'Latitude du site B');
    const lonB = coord('lonB', 'lon', 'B', 'Longitude du site B');

    const txCell = at(row, i.tx);
    const rxCell = at(row, i.rx);
    const tx = parseNumbers(txCell);
    const rx = parseNumbers(rxCell);
    if (!tx.length) issue('Fréquence Tx', 'erreur', cellToText(txCell) ? `Fréquence Tx non numérique : « ${cellToText(txCell)} »` : 'Fréquence Tx manquante');
    else bump('tx');
    if (!rx.length) issue('Fréquence Rx', 'erreur', cellToText(rxCell) ? `Fréquence Rx non numérique : « ${cellToText(rxCell)} »` : 'Fréquence Rx manquante');
    else bump('rx');

    const antenna = i.antenna !== -1 ? parseAntennaText(cellToText(at(row, i.antenna))) : null;
    const operator = cellToText(at(row, i.operator)) || opts.operator;
    if (operator) bump('operator');

    const polRaw = i.pol !== -1 ? cellToText(at(row, i.pol)) : (antenna?.pol ?? '');
    if (normalizePolarisation(polRaw)) bump('pol');
    records.push({
      n: 0,
      fileName: opts.fileName,
      row: excelRow,
      id: cellToText(at(row, i.id)),
      operator,
      region: normalizeRegion(cellToText(at(row, i.region))),
      siteIdA,
      siteIdB,
      nomA: cellToText(at(row, i.nomA)),
      nomB: cellToText(at(row, i.nomB)),
      keyA: baseSiteKey(siteIdA),
      keyB: baseSiteKey(siteIdB),
      latA,
      lonA,
      latB,
      lonB,
      coordSource: { A: latA !== null && lonA !== null ? 'fichier' : null, B: latB !== null && lonB !== null ? 'fichier' : null },
      coordRaw: raw,
      coordNotes: notes,
      coordInvalid: invalid,
      txRaw: cellToText(txCell),
      rxRaw: cellToText(rxCell),
      tx,
      rx,
      pol: normalizePolarisation(polRaw),
      comment: cellToText(at(row, i.comment)),
      date: cellToText(at(row, i.date)),
    });
  }

  // Coordonnées du site B retrouvées sur d'autres lignes : calculées ici pour signaler ce qui reste introuvable.
  const resolved = resolveCoordinates(records, config).records;
  resolved.forEach((rec, k) => {
    if (rec.latB === null && !rec.coordInvalid.B) {
      issues.push({
        fileName: opts.fileName,
        row: rec.row,
        id: rec.id || `ligne ${rec.row}`,
        field: 'Coordonnées du site B',
        severity: 'erreur',
        message: 'Coordonnées du site B introuvables (ni dans ce fichier, ni dans le référentiel des sites)',
      });
    } else if (records[k].latB === null && rec.latB !== null) {
      bump('latB');
      bump('lonB');
      issues.push({
        fileName: opts.fileName,
        row: rec.row,
        id: rec.id || `ligne ${rec.row}`,
        field: 'Coordonnées du site B',
        severity: 'info',
        message: rec.coordSource.B === 'référentiel'
          ? 'Coordonnées du site B reprises du référentiel des sites (positions connues des opérateurs)'
          : 'Coordonnées du site B reprises depuis une autre ligne du fichier',
      });
    }
  });
  // « Latitude/Longitude du site B manquante » n'a plus lieu d'être quand la position a été retrouvée.
  const found = new Set(resolved.filter((r, k) => records[k].latB === null && r.latB !== null).map((r) => r.row));
  for (let n = issues.length - 1; n >= 0; n--) {
    if (found.has(issues[n].row) && /^(Latitude|Longitude) du site B$/.test(issues[n].field)) issues.splice(n, 1);
  }

  if (!base.operatorColumn && !opts.operator) {
    issues.unshift({ fileName: opts.fileName, row: 0, id: '', field: 'Opérateur', severity: 'erreur', message: 'Opérateur non renseigné : saisissez-le pour ce fichier' });
  }

  const header = (k: PocKey) => (i[k] !== -1 ? map.headers[i[k]] || '—' : '');
  const col = (key: string, label: string, required: boolean, found: boolean, headerText: string, note?: string): ImportColumn => ({
    key, label, required, found, header: headerText, filled: filled[key] ?? 0, note,
  });
  const derivedB = resolved.some((r) => r.coordSource.B === 'registre' || r.coordSource.B === 'référentiel');
  const columns: ImportColumn[] = [
    col('siteA', 'Site A', true, i.siteA !== -1, header('siteA')),
    col('siteB', 'Site B', true, i.siteB !== -1, header('siteB')),
    col('latA', 'Latitude A', true, i.latA !== -1, header('latA')),
    col('lonA', 'Longitude A', true, i.lonA !== -1, header('lonA')),
    col('latB', 'Latitude B', true, i.latB !== -1 || derivedB, header('latB') || 'reprise du site (autre ligne ou référentiel)', i.latB === -1 ? 'dérivée' : undefined),
    col('lonB', 'Longitude B', true, i.lonB !== -1 || derivedB, header('lonB') || 'reprise du site (autre ligne ou référentiel)', i.lonB === -1 ? 'dérivée' : undefined),
    col('tx', 'Fréquence Tx', true, i.tx !== -1, header('tx')),
    col('rx', 'Fréquence Rx', true, i.rx !== -1, header('rx')),
    col('operator', 'Opérateur', true, i.operator !== -1 || !!opts.operator, header('operator') || (opts.operator ? `saisi : ${opts.operator}` : '')),
    col('pol', 'Polarisation', false, i.pol !== -1 || (i.antenna !== -1 && antenna_(records)), header('pol') || (i.antenna !== -1 ? 'champ POL de l’antenne' : '')),
    col('comment', 'Commentaires', false, i.comment !== -1, header('comment')),
  ];
  // « filled » du site B dérivé : on compte les lignes qui ont des coordonnées B (fichier ou reprises).
  base.columns = columns;
  base.records = records;
  base.issues = issues;
  base.totalRows = records.length;
  base.blocking = columns.filter((c) => ['siteA', 'siteB', 'latA', 'lonA', 'tx', 'rx'].includes(c.key) && !c.found).map((c) => c.label);
  return base;
}

function antenna_(records: PocRecord[]): boolean {
  return records.some((r) => r.pol !== '');
}
