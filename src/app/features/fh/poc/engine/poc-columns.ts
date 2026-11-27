import { normalizeHeader } from '../../engine/text-utils';

export type PocKey =
  | 'siteA' | 'siteB' | 'id' | 'region' | 'nomA' | 'nomB'
  | 'latA' | 'lonA' | 'latB' | 'lonB'
  | 'tx' | 'rx' | 'antenna' | 'pol' | 'operator' | 'comment' | 'date';

export interface PocColumnMap {
  headerRow: number;
  headers: string[];
  idx: Record<PocKey, number>;
}

export interface PocMapping {
  ok: boolean;
  map: PocColumnMap | null;
  reason: string;
}

const KEYS: PocKey[] = [
  'siteA', 'siteB', 'id', 'region', 'nomA', 'nomB', 'latA', 'lonA', 'latB', 'lonB',
  'tx', 'rx', 'antenna', 'pol', 'operator', 'comment', 'date',
];

function emptyIdx(): Record<PocKey, number> {
  return Object.fromEntries(KEYS.map((k) => [k, -1])) as Record<PocKey, number>;
}

function mapRow(cells: string[]): Record<PocKey, number> {
  const idx = emptyIdx();
  const set = (k: PocKey, i: number) => {
    if (idx[k] === -1) idx[k] = i;
  };
  const lats: { i: number; side: 'A' | 'B' | '' }[] = [];
  const lons: { i: number; side: 'A' | 'B' | '' }[] = [];
  const freq: number[] = [];

  cells.forEach((h, i) => {
    if (!h) return;
    let m: RegExpExecArray | null;
    if (h.includes('siteida') || h === 'sitea' || h === 'idsitea') set('siteA', i);
    else if (h.includes('siteidb') || h === 'siteb' || h === 'idsiteb') set('siteB', i);
    else if (h.includes('idliaison') || h === 'idfh' || h === 'idlien' || h === 'idliaisonfh') set('id', i);
    else if (h.startsWith('region')) set('region', i);
    else if (h.includes('nomsiteemission') || h.includes('nomsitea')) set('nomA', i);
    else if (h.includes('nomsitereception') || h.includes('nomsiteb')) set('nomB', i);
    else if ((m = /^(?:latitude|lat)(?:site)?(a|b)?$/.exec(h))) lats.push({ i, side: (m[1]?.toUpperCase() as 'A' | 'B') ?? '' });
    else if ((m = /^(?:longitude|long|lon)(?:site)?(a|b)?$/.exec(h))) lons.push({ i, side: (m[1]?.toUpperCase() as 'A' | 'B') ?? '' });
    else if (h.includes('antenne')) set('antenna', i);
    else if (h === 'pol' || h.startsWith('polarisation')) set('pol', i);
    else if (/^(operateur|operator)/.test(h)) set('operator', i);
    else if (h.startsWith('commentaire') || h.startsWith('observation') || h.startsWith('remarque')) set('comment', i);
    else if (h.startsWith('datedu') || h.startsWith('datecontrole') || h === 'date') set('date', i);
    else if (/^tx/.test(h)) set('tx', i);
    else if (/^rx/.test(h)) set('rx', i);
    else if (/^(frequence|frequency|freq)/.test(h)) freq.push(i);
  });

  if (idx.tx === -1 && idx.rx === -1 && freq.length >= 2) {
    idx.tx = freq[0];
    idx.rx = freq[1];
  }
  const side = (list: { i: number; side: string }[], keyA: PocKey, keyB: PocKey) => {
    for (const e of list) {
      if (e.side === 'B') set(keyB, e.i);
      else if (e.side === 'A') set(keyA, e.i);
    }
    // Colonnes sans lettre : la première est le site A ; une seconde, située après Site_ID B, est le site B.
    const plain = list.filter((e) => e.side === '');
    if (plain.length) set(keyA, plain[0].i);
    const later = plain.find((e) => e.i !== idx[keyA] && (idx.siteB === -1 || e.i > idx.siteB));
    if (later) set(keyB, later.i);
  };
  side(lats, 'latA', 'latB');
  side(lons, 'lonA', 'lonB');
  return idx;
}

/** Cherche la ligne d'en-têtes (40 premières lignes) et associe chaque champ du cahier des charges à une colonne. */
export function detectPocColumns(matrix: unknown[][]): PocMapping {
  const limit = Math.min(matrix.length, 40);
  for (let r = 0; r < limit; r++) {
    const row = matrix[r] ?? [];
    const cells = row.map((c) => normalizeHeader(c));
    const idx = mapRow(cells);
    if (idx.siteA !== -1 && idx.siteB !== -1) {
      return {
        ok: true,
        reason: '',
        map: { headerRow: r, headers: row.map((c) => String(c ?? '').replace(/\s+/g, ' ').trim()), idx },
      };
    }
  }
  return { ok: false, map: null, reason: 'Colonnes Site_ID A et Site_ID B introuvables dans les 40 premières lignes.' };
}

/** Extrait la polarisation d'une cellule « Caractéristiques de l'antenne ». */
export function parseAntennaText(text: string): { pol: string } {
  const pol = /POL(?:ARISATION)?\s*:[ \t]*([A-Za-z/]*)/i.exec(text);
  return {
    pol: pol ? pol[1].trim() : '',
  };
}

/** Polarisation normalisée : H, V, H/V (l'ordre des lettres est ignoré). */
export function normalizePolarisation(raw: string): string {
  const letters = raw.toUpperCase().replace(/[^HVX]/g, '');
  if (!letters) return '';
  return [...new Set(letters.split(''))].sort().join('/');
}
