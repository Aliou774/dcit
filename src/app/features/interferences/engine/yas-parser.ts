import * as XLSX from 'xlsx-js-style';

/** Cellule d'un opérateur déclarée perturbée (bruit montant UL RSSI), telle que fournie dans les fichiers YAS. */
export interface CellInfo {
  id: string;
  site: string;
  techno: string;
  region: string;
  lat: number | null;
  lon: number | null;
  azimut: number | null;
  /** RSSI UL moyen sur la période (dBm). */
  rssi: number | null;
  rssiMax: number | null;
  bloquee: boolean;
}

export interface YasData {
  cells: CellInfo[];
  periode: string;
  feuilles: string[];
  /** Cellules sans coordonnées ou azimut, donc inexploitables pour la localisation. */
  ignorees: number;
  sansNiveau: number;
}

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const num = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const n = Number(String(v ?? '').replace(',', '.').replace(/[^\d.\-eE+]/g, ''));
  return v === null || v === undefined || String(v).trim() === '' || !Number.isFinite(n) ? null : n;
};
const dmy = (d: Date) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;

/**
 * Lit un classeur YAS : une ou plusieurs feuilles, avec en-têtes reconnus par leur sens
 * (CELL ID, SITE ID, TECHNO, longitude, latitude, AZIMUT, colonnes de dates ou « RSSI UL moy. »).
 * Les feuilles sont fusionnées par identifiant de cellule : coordonnées d'un côté, niveaux de l'autre.
 */
export function parseYas(buf: ArrayBuffer): YasData {
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const byId = new Map<string, CellInfo>();
  const used: string[] = [];
  let dMin = Infinity, dMax = -Infinity;
  const get = (id: string): CellInfo => {
    let c = byId.get(id);
    if (!c) byId.set(id, (c = { id, site: '', techno: '', region: '', lat: null, lon: null, azimut: null, rssi: null, rssiMax: null, bloquee: false }));
    return c;
  };
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: null });
    let h = -1;
    let col: Record<string, number> = {};
    for (let i = 0; i < Math.min(rows.length, 12) && h < 0; i++) {
      const m: Record<string, number> = {};
      (rows[i] ?? []).forEach((v, j) => {
        const s = norm(v);
        if (!s) return;
        if (/^(cell ?id|cellule|cell|id cellule)$/.test(s)) m['id'] ??= j;
        else if (/^(site ?id|site|id site)$/.test(s)) m['site'] ??= j;
        else if (/techno/.test(s)) m['techno'] ??= j;
        else if (/^region/.test(s)) m['region'] ??= j;
        else if (/^lat/.test(s)) m['lat'] ??= j;
        else if (/^lon/.test(s)) m['lon'] ??= j;
        else if (/azim/.test(s)) m['az'] ??= j;
        else if (/rssi.*moy/.test(s) && !/10|dernier/.test(s)) m['mean'] ??= j;
        else if (/rssi.*max/.test(s)) m['max'] ??= j;
        else if (/statut|bloqu/.test(s)) m['stat'] ??= j;
      });
      if (m['id'] !== undefined || (m['site'] !== undefined && m['lat'] !== undefined)) { h = i; col = m; }
    }
    if (h < 0) continue;
    // Colonnes de dates (RSSI quotidien)
    const dateCols: number[] = [];
    (rows[h] ?? []).forEach((v, j) => {
      if (v instanceof Date) { dateCols.push(j); dMin = Math.min(dMin, v.getTime()); dMax = Math.max(dMax, v.getTime()); }
    });
    let any = false;
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i] ?? [];
      const id = String(r[col['id'] ?? -1] ?? '').trim();
      if (!id) continue;
      any = true;
      const c = get(id);
      const site = String(r[col['site'] ?? -1] ?? '').trim();
      if (site) c.site = site; else if (!c.site) c.site = id.replace(/[A-Z0-9]$/, '');
      const t = String(r[col['techno'] ?? -1] ?? '').trim();
      if (t) c.techno = t;
      const rg = String(r[col['region'] ?? -1] ?? '').trim();
      if (rg) c.region = rg;
      const la = num(r[col['lat'] ?? -1]), lo = num(r[col['lon'] ?? -1]), az = num(r[col['az'] ?? -1]);
      if (la !== null && lo !== null) { c.lat = la; c.lon = lo; }
      if (az !== null) c.azimut = az;
      const vals = dateCols.map((j) => num(r[j])).filter((v): v is number => v !== null && v < 0);
      if (vals.length) {
        c.rssi = vals.reduce((s, v) => s + v, 0) / vals.length;
        c.rssiMax = Math.max(...vals);
      }
      const mean = num(r[col['mean'] ?? -1]), mx = num(r[col['max'] ?? -1]);
      if (mean !== null) c.rssi = mean;
      if (mx !== null) c.rssiMax = mx;
      if (/bloqu/.test(norm(r[col['stat'] ?? -1]))) c.bloquee = true;
    }
    if (any) used.push(name.trim());
  }
  const all = [...byId.values()];
  const ok = all.filter((c) => c.lat !== null && c.lon !== null && c.azimut !== null);
  return {
    cells: ok,
    periode: Number.isFinite(dMin) ? `${dmy(new Date(dMin))} – ${dmy(new Date(dMax))}` : '',
    feuilles: used,
    ignorees: all.length - ok.length,
    sansNiveau: ok.filter((c) => c.rssi === null).length,
  };
}
