/** Sites BTS des trois opérateurs (listes de septembre 2026) : public/data/bts.json, produit par scripts/build-bts.py. */
export interface Bts { op: string; nom: string; id: string; lat: number; lon: number; region: string; techs: string[]; urbain: boolean | null }
const CELL = 0.02;
let LISTE: Bts[] = [];
const grille = new Map<number, number[]>();
let promesse: Promise<void> | null = null;
const key = (a: number, b: number) => a * 100000 + b;

export function chargerBts(): Promise<void> {
  promesse ??= fetch('data/bts.json').then((r) => r.json()).then((j: { sites: [string, string, string, number, number, string, number, number][] }) => {
    LISTE = j.sites.map(([op, nom, id, lat, lon, region, m, u]) => ({ op, nom, id, lat, lon, region, techs: (['2G', '3G', '4G', '5G'] as const).filter((_, i) => m & (1 << i)), urbain: u < 0 ? null : u === 1 }));
    LISTE.forEach((s, i) => { const k = key(Math.floor(s.lat / CELL), Math.floor(s.lon / CELL)); const g = grille.get(k); if (g) g.push(i); else grille.set(k, [i]); });
  }).catch(() => { promesse = null; });
  return promesse;
}
export const nbBts = () => LISTE.length;

const dM = (la1: number, lo1: number, la2: number, lo2: number) => Math.hypot((lo2 - lo1) * 111320 * Math.cos((la1 * Math.PI) / 180), (la2 - la1) * 110574);
export const relevement = (la1: number, lo1: number, la2: number, lo2: number) => (Math.atan2((lo2 - lo1) * Math.cos((la1 * Math.PI) / 180), la2 - la1) * 180 / Math.PI + 360) % 360;

export interface BtsProche extends Bts { d: number; az: number }
/** Sites à moins de rM mètres du point, triés par distance. */
export function btsProches(lat: number, lon: number, rM: number, ops?: Set<string>): BtsProche[] {
  const rc = Math.ceil(rM / 111000 / CELL) + 1, ci = Math.floor(lat / CELL), cj = Math.floor(lon / CELL), out: BtsProche[] = [];
  for (let a = ci - rc; a <= ci + rc; a++) for (let b = cj - rc; b <= cj + rc; b++) for (const i of grille.get(key(a, b)) ?? []) {
    const s = LISTE[i]; if (ops && ops.size && !ops.has(s.op)) continue;
    const d = dM(lat, lon, s.lat, s.lon); if (d <= rM) out.push({ ...s, d, az: relevement(lat, lon, s.lat, s.lon) });
  }
  return out.sort((x, y) => x.d - y.d);
}
