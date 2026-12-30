import { CellInfo } from './yas-parser';
import { presDeTerre, surTerre } from './terre';

/**
 * Localisation probable de sources de brouillage à partir des secteurs d'un opérateur dont le bruit montant (UL RSSI)
 * est anormal : chaque secteur « regarde » dans la direction de son azimut ; les endroits vers lesquels convergent
 * les secteurs les plus bruyants sont les zones où chercher. Les relèvements goniométriques de l'équipe affinent ensuite la zone.
 */
export interface LocParams {
  /** Plancher de bruit (dBm) : seul l'excès au-dessus compte. */
  plancher: number;
  /** Écart-type angulaire du faisceau (°). */
  sigma: number;
  /** Portée utile d'un secteur (m). */
  portee: number;
  /** Distance minimale entre deux zones retenues (m). */
  separation: number;
  /** Nombre minimal de sites distincts convergents. */
  minSites: number;
}
export const DEFAUT: LocParams = { plancher: -102, sigma: 30, portee: 2500, separation: 1300, minSites: 3 };

export interface Releve { id: number; lat: number; lon: number; azimut: number; sigma: number }

export interface Zone {
  rang: number;
  priorite: 'P1' | 'P2' | 'P3';
  lat: number;
  lon: number;
  /** Rayon (m) de la zone où la densité reste ≥ 70 % du maximum : zone de recherche. */
  rayon: number;
  score: number;
  sites: number;
  cellules: number;
  bloquees: number;
  critiques: number;
  rssiMax: number | null;
  secteurs: { site: string; techno: string; azimut: number; rssi: number | null; cell: string }[];
  /** Liste de sites triée. */
  sitesListe: string[];
}

export interface Heat {
  w: number;
  h: number;
  lat0: number; // coin nord-ouest
  lon0: number;
  pas: number; // m
  latSud: number;
  lonEst: number;
  data: Float32Array; // 0..1
  sites: Uint8Array;
}

const R_LAT = 110574;
const rLon = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);
export const dist = (a: [number, number], b: [number, number]) => Math.hypot((b[1] - a[1]) * rLon((a[0] + b[0]) / 2), (b[0] - a[0]) * R_LAT);
export function cap(a: [number, number], b: [number, number]): number {
  const dx = (b[1] - a[1]) * rLon((a[0] + b[0]) / 2), dy = (b[0] - a[0]) * R_LAT;
  return (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
}
export const cardinal = (d: number) => ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(((d % 360) + 360) % 360 / 45) % 8];
const dAng = (a: number, b: number) => { let d = Math.abs(a - b) % 360; if (d > 180) d = 360 - d; return d; };

export interface LocResult { heat: Heat; zones: Zone[]; utilisees: number; pasM: number }

export function localiser(cells: CellInfo[], p: LocParams = DEFAUT, releves: Releve[] = []): LocResult {
  const cs = cells.filter((c) => c.lat !== null && c.lon !== null && c.azimut !== null);
  if (!cs.length) return { heat: { w: 0, h: 0, lat0: 0, lon0: 0, pas: 100, latSud: 0, lonEst: 0, data: new Float32Array(0), sites: new Uint8Array(0) }, zones: [], utilisees: 0, pasM: 100 };
  const lats = cs.map((c) => c.lat as number), lons = cs.map((c) => c.lon as number);
  const latC = (Math.min(...lats) + Math.max(...lats)) / 2;
  const padLat = p.portee / R_LAT, padLon = p.portee / rLon(latC);
  const lat0 = Math.max(...lats) + padLat, latS = Math.min(...lats) - padLat;
  const lonW = Math.min(...lons) - padLon, lonE = Math.max(...lons) + padLon;
  const wM = (lonE - lonW) * rLon(latC), hM = (lat0 - latS) * R_LAT;
  const pas = Math.max(100, Math.sqrt((wM * hM) / 450000));
  const W = Math.ceil(wM / pas), H = Math.ceil(hM / pas);
  const grid = new Float32Array(W * H);
  const nSite = new Map<number, Set<string>>();
  const sitesGrid = new Uint8Array(W * H);
  const siteSets: (Set<string> | undefined)[] = new Array(W * H);
  const kx = rLon(latC);
  const s2 = 2 * p.sigma * p.sigma;
  const cut = Math.min(180, 2.6 * p.sigma);
  let used = 0;
  for (const c of cs) {
    const exces = c.rssi === null ? 3 : Math.max(0, c.rssi - p.plancher);
    if (exces <= 0) continue;
    used++;
    const cx = ((c.lon as number) - lonW) * kx, cy = (lat0 - (c.lat as number)) * R_LAT;
    const i0 = Math.max(0, Math.floor((cx - p.portee) / pas)), i1 = Math.min(W - 1, Math.ceil((cx + p.portee) / pas));
    const j0 = Math.max(0, Math.floor((cy - p.portee) / pas)), j1 = Math.min(H - 1, Math.ceil((cy + p.portee) / pas));
    for (let j = j0; j <= j1; j++) {
      const dy = cy - (j + 0.5) * pas; // nord positif
      for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) * pas - cx;
        const d = Math.hypot(dx, dy);
        if (d > p.portee || d < 80) continue;
        const brg = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
        const da = dAng(brg, c.azimut as number);
        if (da > cut) continue;
        const k = j * W + i;
        grid[k] += exces * Math.exp(-(da * da) / s2) * (1 - 0.4 * d / p.portee);
        if (da < 45) (siteSets[k] ??= new Set()).add(c.site);
      }
    }
  }
  void nSite;
  for (let k = 0; k < grid.length; k++) sitesGrid[k] = Math.min(255, siteSets[k]?.size ?? 0);
  // Relèvements goniométriques : chaque relèvement resserre la zone autour de sa droite.
  if (releves.length && grid.some((v) => v > 0)) {
    let mx0 = 0; for (const v of grid) if (v > mx0) mx0 = v;
    for (const r of releves) {
      const rx = (r.lon - lonW) * kx, ry = (lat0 - r.lat) * R_LAT;
      const sg = 2 * r.sigma * r.sigma;
      for (let j = 0; j < H; j++) {
        const dy = ry - (j + 0.5) * pas;
        for (let i = 0; i < W; i++) {
          const k = j * W + i;
          const dx = (i + 0.5) * pas - rx;
          const d = Math.hypot(dx, dy);
          const da = d < 30 ? 0 : dAng((Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360, r.azimut);
          grid[k] = (grid[k] / mx0 + 0.02) * (0.04 + Math.exp(-(da * da) / sg)) * (d > 6000 ? 0.3 : 1);
        }
      }
    }
  }
  let mx = 0;
  for (const v of grid) if (v > mx) mx = v;
  const data = new Float32Array(grid.length);
  if (mx > 0) for (let k = 0; k < grid.length; k++) data[k] = grid[k] / mx;

  // Maxima locaux espacés, convergence de ≥ minSites sites distincts.
  const idx: number[] = [];
  for (let k = 0; k < grid.length; k++) if (grid[k] > 0 && (releves.length || sitesGrid[k] >= p.minSites)) idx.push(k);
  idx.sort((a, b) => grid[b] - grid[a]);
  const maskOn = cs.some((c) => presDeTerre(c.lat as number, c.lon as number, 250));
  const pris: { i: number; j: number; k: number }[] = [];
  for (const k of idx) {
    const i = k % W, j = (k / W) | 0;
    if (pris.some((q) => Math.hypot(q.i - i, q.j - j) * pas < p.separation)) continue;
    if (maskOn && !surTerre(lat0 - (j + 0.5) * pas / R_LAT, lonW + (i + 0.5) * pas / kx)) continue;
    pris.push({ i, j, k });
    if (pris.length >= 60) break;
  }
  const mxScore = pris.length ? grid[pris[0].k] : 1;
  const zones: Zone[] = pris.map((q, n) => {
    const lat = lat0 - (q.j + 0.5) * pas / R_LAT, lon = lonW + (q.i + 0.5) * pas / kx;
    // rayon de la zone ≥ 70 % du pic autour du maximum
    let cnt = 0;
    const rr = Math.ceil(1800 / pas);
    for (let j = Math.max(0, q.j - rr); j <= Math.min(H - 1, q.j + rr); j++)
      for (let i = Math.max(0, q.i - rr); i <= Math.min(W - 1, q.i + rr); i++)
        if (Math.hypot(i - q.i, j - q.j) * pas <= 1800 && grid[j * W + i] >= 0.7 * grid[q.k]) cnt++;
    const rayon = Math.max(pas, Math.sqrt((cnt * pas * pas) / Math.PI));
    // secteurs qui pointent vers la zone
    const sect = cs.filter((c) => {
      const d = dist([c.lat as number, c.lon as number], [lat, lon]);
      return d <= p.portee && d >= 80 && dAng(cap([c.lat as number, c.lon as number], [lat, lon]), c.azimut as number) <= 45 && (c.rssi ?? -200) > p.plancher;
    });
    const sitesListe = [...new Set(sect.map((c) => c.site))].sort();
    const rs = sect.map((c) => c.rssi).filter((v): v is number => v !== null);
    return {
      rang: n + 1,
      priorite: n < 10 ? 'P1' : n < 20 ? 'P2' : 'P3',
      lat, lon, rayon,
      score: Math.round((100 * grid[q.k]) / mxScore),
      sites: sitesListe.length,
      cellules: sect.length,
      bloquees: sect.filter((c) => c.bloquee).length,
      critiques: sect.filter((c) => (c.rssi ?? -200) > -90).length,
      rssiMax: rs.length ? Math.max(...rs) : null,
      secteurs: sect.map((c) => ({ site: c.site, techno: c.techno, azimut: c.azimut as number, rssi: c.rssi, cell: c.id })).sort((a, b) => (b.rssi ?? -200) - (a.rssi ?? -200)),
      sitesListe,
    };
  });
  return { heat: { w: W, h: H, lat0, lon0: lonW, pas, latSud: latS, lonEst: lonE, data, sites: sitesGrid }, zones, utilisees: used, pasM: pas };
}

/** Image RGBA de la carte de chaleur (transparente → jaune → orange → rouge). */
export function heatRgba(h: Heat, seuil = 0.12): Uint8ClampedArray {
  const out = new Uint8ClampedArray(h.w * h.h * 4);
  for (let k = 0; k < h.data.length; k++) {
    const v = h.data[k];
    if (v < seuil) continue;
    const t = Math.min(1, (v - seuil) / (1 - seuil));
    const r = 255, g = Math.round(235 - 200 * t * t - 20 * t), b = Math.round(60 * (1 - t));
    out[k * 4] = r; out[k * 4 + 1] = Math.max(0, g); out[k * 4 + 2] = b;
    out[k * 4 + 3] = Math.round(70 + 150 * Math.sqrt(t));
  }
  return out;
}
