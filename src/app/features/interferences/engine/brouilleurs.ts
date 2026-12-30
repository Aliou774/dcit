import { CellInfo } from './yas-parser';
import { LocParams, DEFAUT, Releve, cap, dist } from './source-locator';
import { poidsPopulation, presDeTerre, surTerre } from './terre';

/**
 * Brouilleurs probables, déduits cellule par cellule : le bruit d'une cellule provient d'un équipement placé dans le sens de
 * son azimut ; la distance se lit dans l'excès de bruit (plus c'est fort, plus la source est proche) et se précise là où
 * les faisceaux d'autres sites croisent celui de la cellule. Une cellule peut avoir plusieurs candidats (plusieurs brouilleurs),
 * et un même équipement peut perturber plusieurs cellules : les candidats voisins sont fusionnés en un seul point.
 */
export interface Cand { lat: number; lon: number; d: number; score: number; appui: number }
export interface CellRef { cell: string; site: string; techno: string; azimut: number; rssi: number | null; d: number; bloquee: boolean }
export interface Brouilleur {
  id: number;
  rang: number;
  priorite: 'P1' | 'P2' | 'P3';
  lat: number;
  lon: number;
  rayon: number;
  score: number;
  confiance: 'élevée' | 'moyenne' | 'faible';
  cells: CellRef[];
  sites: string[];
  rssiMax: number | null;
  bloquees: number;
}
export interface BrouilleursRes { sources: Brouilleur[]; parCellule: Map<string, Cand[]> }

const R_LAT = 110574;
const rLon = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);
const dAng = (a: number, b: number) => { let d = Math.abs(a - b) % 360; if (d > 180) d = 360 - d; return d; };
const exces = (c: CellInfo, p: LocParams) => (c.rssi === null ? 3 : Math.max(0, c.rssi - p.plancher));
/** Distance probable de la source (m) d'après l'excès de bruit au-dessus du plancher. */
export const distanceProbable = (ex: number, portee = 2500) => Math.max(120, Math.min(portee, portee * Math.pow(10, -ex / 30)));

export function brouilleurs(cells: CellInfo[], p: LocParams = DEFAUT, releves: Releve[] = []): BrouilleursRes {
  const cs = cells.filter((c) => c.lat !== null && c.lon !== null && c.azimut !== null && exces(c, p) > 0);
  const parCellule = new Map<string, Cand[]>();
  if (!cs.length) return { sources: [], parCellule };
  const lat0 = cs.reduce((s, c) => s + (c.lat as number), 0) / cs.length;
  const kx = rLon(lat0);
  const X = cs.map((c) => ((c.lon as number)) * kx), Y = cs.map((c) => (c.lat as number) * R_LAT);
  const EX = cs.map((c) => exces(c, p));
  const all: { ci: number; cand: Cand; ex: number }[] = [];
  const STEP = 50;
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    const az = ((c.azimut as number) * Math.PI) / 180;
    const dEst = distanceProbable(EX[i], p.portee);
    const prof: { t: number; s: number; app: number }[] = [];
    // Si le site est sur la côte ou à l'intérieur des terres, on écarte la mer ; hors de la carte, on ne filtre pas.
    const masque = presDeTerre(c.lat as number, c.lon as number, 250);
    for (let t = 100; t <= p.portee; t += STEP) {
      const px = X[i] + Math.sin(az) * t, py = Y[i] + Math.cos(az) * t;
      const prior = Math.exp(-((Math.log(t / dEst)) ** 2) / (2 * 0.7 * 0.7));
      let sup = 0;
      const sites = new Set<string>();
      for (let j = 0; j < cs.length; j++) {
        if (j === i || cs[j].site === c.site) continue;
        const dx = px - X[j], dy = py - Y[j];
        const d = Math.hypot(dx, dy);
        if (d > p.portee || d < 80) continue;
        const da = dAng((Math.atan2(dx, dy) * 180) / Math.PI + (dx < 0 ? 360 : 0), cs[j].azimut as number);
        if (da > 40) continue;
        const w = EX[j] * Math.exp(-(da * da) / (2 * 20 * 20));
        sup += w;
        if (da <= 25 && w > 1) sites.add(cs[j].site);
      }
      const plat = py / R_LAT, plon = px / kx;
      if (masque && !surTerre(plat, plon)) { prof.push({ t, s: 0, app: 0 }); continue; }
      let f = (0.2 + Math.min(1, sup / 60)) * (masque ? poidsPopulation(plat, plon) : 1);
      for (const r of releves) {
        const bx = (r.lon * kx), by = r.lat * R_LAT;
        const dx = px - bx, dy = py - by;
        const da = Math.hypot(dx, dy) < 30 ? 0 : dAng((Math.atan2(dx, dy) * 180) / Math.PI + (dx < 0 ? 360 : 0), r.azimut);
        f *= 0.08 + Math.exp(-(da * da) / (2 * r.sigma * r.sigma));
      }
      prof.push({ t, s: prior * f, app: sites.size });
    }
    const best = Math.max(...prof.map((q) => q.s));
    if (best <= 0) { parCellule.set(c.id, []); continue; }
    const picks: typeof prof = [];
    [...prof].sort((a, b) => b.s - a.s).forEach((q) => {
      const k = prof.indexOf(q);
      if (picks.length >= 1 && ((k > 0 && prof[k - 1].s > q.s) || (k < prof.length - 1 && prof[k + 1].s > q.s))) return;
      if (picks.length >= 2 || (picks.length === 1 && (q.s < 0.8 * best || q.app < 1))) return;
      if (picks.some((r) => Math.abs(r.t - q.t) < 350)) return;
      picks.push(q);
    });
    const cands: Cand[] = picks.map((q) => ({
      lat: (Y[i] + Math.cos(az) * q.t) / R_LAT,
      lon: (X[i] + Math.sin(az) * q.t) / kx,
      d: q.t, score: q.s, appui: q.app,
    }));
    parCellule.set(c.id, cands);
    cands.forEach((cd) => all.push({ ci: i, cand: cd, ex: EX[i] }));
  }
  // Fusion des candidats proches : un seul équipement pour plusieurs cellules
  all.sort((a, b) => b.cand.score * b.ex - a.cand.score * a.ex);
  interface G { x: number; y: number; w: number; m: typeof all }
  const gs: G[] = [];
  for (const a of all) {
    const ax = a.cand.lon * kx, ay = a.cand.lat * R_LAT;
    let g = gs.find((q) => Math.hypot(q.x - ax, q.y - ay) < 300);
    if (!g) gs.push((g = { x: ax, y: ay, w: 0, m: [] }));
    const w = a.cand.score * a.ex;
    g.x = (g.x * g.w + ax * w) / (g.w + w); g.y = (g.y * g.w + ay * w) / (g.w + w); g.w += w;
    g.m.push(a);
  }
  const out: Brouilleur[] = gs.map((g) => {
    const seen = new Set<string>();
    const refs: CellRef[] = [];
    for (const m of g.m) {
      const c = cs[m.ci];
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      refs.push({ cell: c.id, site: c.site, techno: c.techno, azimut: c.azimut as number, rssi: c.rssi, d: Math.round(m.cand.d), bloquee: c.bloquee });
    }
    refs.sort((a, b) => (b.rssi ?? -200) - (a.rssi ?? -200));
    const sites = [...new Set(refs.map((r) => r.site))];
    const rs = refs.map((r) => r.rssi).filter((v): v is number => v !== null);
    const lat = g.y / R_LAT, lon = g.x / kx;
    const spread = Math.max(0, ...g.m.map((m) => Math.hypot(m.cand.lon * kx - g.x, m.cand.lat * R_LAT - g.y)));
    return {
      id: 0, rang: 0, priorite: 'P3' as const, lat, lon,
      rayon: Math.round(Math.max(150, Math.min(450, 100 + spread + 0.12 * Math.max(...g.m.map((m) => m.cand.d))))),
      score: g.w * (1 + 0.35 * (sites.length - 1)),
      confiance: sites.length >= 3 ? 'élevée' as const : sites.length === 2 ? 'moyenne' as const : 'faible' as const,
      cells: refs, sites, rssiMax: rs.length ? Math.max(...rs) : null, bloquees: refs.filter((r) => r.bloquee).length,
    };
  });
  out.sort((a, b) => b.score - a.score);
  out.forEach((o, i) => { o.id = i + 1; o.rang = i + 1; o.priorite = i < 10 ? 'P1' : i < 30 ? 'P2' : 'P3'; });
  void cap; void dist;
  return { sources: out, parCellule };
}
