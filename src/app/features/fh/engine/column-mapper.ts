import { normalizeHeader } from './text-utils';

export type SheetKind = 'base' | 'field';

export interface ColumnMap {
  headerRow: number; // index 0 dans la matrice
  siteA: number;
  siteB: number;
  tx: number;
  rx: number;
  lb: number;
  idLiaison: number;
  region: number;
  nomA: number;
  nomB: number;
  comment: number;
  date: number;
}

export interface MappingReport {
  ok: boolean;
  map: ColumnMap | null;
  /** Colonnes obligatoires non trouvées, en clair. */
  missing: string[];
  /** Colonnes détectées, pour affichage à l'utilisateur. */
  detected: { label: string; header: string; required: boolean }[];
}

const REQUIRED: { key: keyof ColumnMap; label: string }[] = [
  { key: 'siteA', label: 'Site_ID A' },
  { key: 'siteB', label: 'Site_ID B' },
  { key: 'tx', label: 'Fréquence Tx' },
  { key: 'rx', label: 'Fréquence Rx' },
  { key: 'lb', label: 'Largeur de bande' },
];

const OPTIONAL: { key: keyof ColumnMap; label: string }[] = [
  { key: 'idLiaison', label: 'Id Liaison' },
  { key: 'region', label: 'Région' },
  { key: 'nomA', label: 'Nom site émission' },
  { key: 'nomB', label: 'Nom site réception' },
  { key: 'comment', label: 'Commentaires' },
  { key: 'date', label: 'Date du contrôle' },
];

function emptyMap(headerRow: number): ColumnMap {
  return {
    headerRow,
    siteA: -1,
    siteB: -1,
    tx: -1,
    rx: -1,
    lb: -1,
    idLiaison: -1,
    region: -1,
    nomA: -1,
    nomB: -1,
    comment: -1,
    date: -1,
  };
}

function mapHeaderRow(cells: string[], headerRow: number): ColumnMap {
  const map = emptyMap(headerRow);
  const freqColumns: number[] = [];
  cells.forEach((h, i) => {
    if (!h) return;
    const set = (key: keyof ColumnMap) => {
      if (map[key] === -1) map[key] = i;
    };
    if (h.includes('siteida') || h === 'idsitea') set('siteA');
    else if (h.includes('siteidb') || h === 'idsiteb') set('siteB');
    else if (h.includes('idliaison') || h === 'idlien') set('idLiaison');
    else if (h.startsWith('region')) set('region');
    else if (h.includes('nomsiteemission') || h.includes('nomsitea') || h === 'siteemissiona') set('nomA');
    else if (h.includes('nomsitereception') || h.includes('nomsiteb') || h === 'sitereceptionb') set('nomB');
    else if (h.startsWith('commentaire') || h.startsWith('observation')) set('comment');
    else if (h.startsWith('datedu') || h.startsWith('datecontrole')) set('date');
    else if (h.includes('largeurdebande') || /^lb/.test(h) || h.includes('bandwidth')) set('lb');
    else if (/^tx/.test(h)) set('tx');
    else if (/^rx/.test(h)) set('rx');
    else if (/^(frequence|frequency|freq)/.test(h)) freqColumns.push(i);
  });
  // Base ARTP : deux colonnes « Fréquence (MHz) », la première est le Tx, la seconde le Rx.
  if (map.tx === -1 && map.rx === -1 && freqColumns.length >= 2) {
    map.tx = freqColumns[0];
    map.rx = freqColumns[1];
  }
  return map;
}

/** Cherche la ligne d'en-tête (dans les 40 premières lignes) et associe les colonnes utiles. */
export function detectColumns(matrix: unknown[][]): MappingReport {
  let best: { map: ColumnMap; score: number; headers: string[] } | null = null;
  const limit = Math.min(matrix.length, 40);
  for (let r = 0; r < limit; r++) {
    const row = matrix[r] ?? [];
    const cells = row.map((c) => normalizeHeader(c));
    const map = mapHeaderRow(cells, r);
    const score = REQUIRED.filter((c) => map[c.key] !== -1).length + (map.siteA !== -1 ? 1 : 0);
    if (score > 0 && (!best || score > best.score)) {
      best = { map, score, headers: row.map((c) => String(c ?? '').replace(/\s+/g, ' ').trim()) };
    }
    if (REQUIRED.every((c) => map[c.key] !== -1)) break;
  }
  if (!best) {
    return { ok: false, map: null, missing: REQUIRED.map((c) => c.label), detected: [] };
  }
  const missing = REQUIRED.filter((c) => best!.map[c.key] === -1).map((c) => c.label);
  const detected = [
    ...REQUIRED.map((c) => ({ ...c, required: true })),
    ...OPTIONAL.map((c) => ({ ...c, required: false })),
  ]
    .filter((c) => best!.map[c.key] !== -1)
    .map((c) => ({ label: c.label, header: best!.headers[best!.map[c.key]] || '—', required: c.required }));
  return { ok: missing.length === 0, map: best.map, missing, detected };
}
