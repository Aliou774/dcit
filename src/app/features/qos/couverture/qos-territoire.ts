import { ComProps, hexCentre, hexId } from './carte-engine';
import { IndDef, Test, mesurer } from './qos-indicateurs';

export type NivT = 'region' | 'dept' | 'commune' | 'hex';
export const NIV_LIB: Record<NivT, string> = { region: 'Région', dept: 'Département', commune: 'Commune', hex: 'Hexagone' };

export interface Com { p: ComProps; geom: { type: string; coordinates: number[][][] | number[][][][] }; box: [number, number, number, number]; polys: number[][][][] }
let cache: Promise<Com[]> | null = null;
/** Communes (polygones) du référentiel de l'application. */
export function chargerCommunes(): Promise<Com[]> {
  cache ??= fetch('/data/communes.geojson').then((r) => r.json()).then((fc: { features: { properties: ComProps; geometry: Com['geom'] }[] }) =>
    fc.features.map((f) => {
      const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
      const box: Com['box'] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const pl of polys) for (const [x, y] of pl[0]) { if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y; }
      return { p: f.properties, geom: f.geometry, box, polys };
    }));
  return cache;
}

export function communeDe(cs: Com[], lon: number, lat: number): Com | undefined {
  const dans = (ring: number[][]) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c; } return c; };
  for (const c of cs) {
    if (lon < c.box[0] || lon > c.box[2] || lat < c.box[1] || lat > c.box[3]) continue;
    if (c.polys.some((pl) => dans(pl[0]) && !pl.slice(1).some(dans))) return c;
  }
  return undefined;
}

export interface Unite { cle: string; nom: string; parent: string; tests: Test[] }
export type Repartition = Record<NivT, Map<string, Unite>> & { hors: number };

/** Rattache chaque test à sa commune, son département, sa région et son hexagone (1 km en zone urbaine, 5 km ailleurs). */
export function repartir(tests: Test[], cs: Com[], urbaines: Set<string> | null): Repartition {
  const r: Repartition = { region: new Map(), dept: new Map(), commune: new Map(), hex: new Map(), hors: 0 };
  const ajouter = (m: Map<string, Unite>, cle: string, nom: string, parent: string, t: Test) => {
    let u = m.get(cle); if (!u) m.set(cle, (u = { cle, nom, parent, tests: [] })); u.tests.push(t);
  };
  const memo = new Map<string, Com | null>();
  for (const t of tests) {
    if (t.lat === null || t.lon === null) { r.hors++; continue; }
    const k = t.lon.toFixed(4) + ',' + t.lat.toFixed(4);
    let c = memo.get(k); if (c === undefined) { c = communeDe(cs, t.lon, t.lat) ?? null; memo.set(k, c); }
    if (!c) { r.hors++; continue; }
    ajouter(r.region, c.p.r, c.p.r, '', t);
    ajouter(r.dept, c.p.r + '|' + c.p.d, c.p.d, c.p.r, t);
    ajouter(r.commune, c.p.id, c.p.c, c.p.d + ' · ' + c.p.r, t);
    const h5 = hexId(t.lat, t.lon, 5000, 'h');
    const h = urbaines?.has(h5) ? hexId(t.lat, t.lon, 1000, 'd') : h5;
    ajouter(r.hex, h, 'Hexagone ' + h, '', t);
  }
  for (const u of r.hex.values()) { const [la, lo] = hexCentre(u.cle); const c = communeDe(cs, lo, la); u.parent = c ? `${c.p.c} · ${c.p.r}` : ''; }
  return r;
}

export type Classe = 'succes' | 'partiel' | 'echec' | 'nc';
export const CLASSE_LIB: Record<Classe, string> = { succes: 'Conforme', partiel: 'Partiellement conforme', echec: 'Non conforme', nc: 'Non concluant' };
export const CLASSE_COUL: Record<Classe, string> = { succes: '#2f9e6b', partiel: '#f2a93b', echec: '#c8323a', nc: '#aab3c3' };
export interface Eval { classe: Classe; ok: number; total: number; n: number }

/** Évalue les tests d'une unité avec les indicateurs et seuils de la Décision n°2021-002 (seuils inchangés). */
export function evaluer(tests: Test[], defs: IndDef[], tech: string, minN: number): Eval {
  const ts = tests.filter((t) => t.tech === tech);
  if (ts.length < minN) return { classe: 'nc', ok: 0, total: 0, n: ts.length };
  let ok = 0, total = 0;
  for (const d of defs) {
    if (!d.techs.includes(tech)) continue;
    const s = ts.filter((t) => t.service === d.service); if (!s.length) continue;
    const v = mesurer(d, s); if (v.ok === null) continue;
    total++; if (v.ok) ok++;
  }
  return { classe: total === 0 ? 'nc' : ok === total ? 'succes' : ok === 0 ? 'echec' : 'partiel', ok, total, n: ts.length };
}

/** Rattachement par lots (sans bloquer l'interface) de points quelconques aux communes, départements et régions. */
export async function repartirLots<T extends { lat: number; lon: number }>(pts: T[], cs: Com[]): Promise<{ region: Map<string, T[]>; dept: Map<string, T[]>; commune: Map<string, T[]>; noms: Map<string, { nom: string; parent: string }>; hors: number }> {
  const r = { region: new Map<string, T[]>(), dept: new Map<string, T[]>(), commune: new Map<string, T[]>(), noms: new Map<string, { nom: string; parent: string }>(), hors: 0 };
  const add = (m: Map<string, T[]>, k: string, nom: string, parent: string, t: T) => { let l = m.get(k); if (!l) { m.set(k, (l = [])); r.noms.set(m === r.region ? 'r|' + k : m === r.dept ? 'd|' + k : 'c|' + k, { nom, parent }); } l.push(t); };
  const memo = new Map<string, Com | null>();
  for (let i = 0; i < pts.length; i++) {
    const t = pts[i]; const k = t.lon.toFixed(3) + ',' + t.lat.toFixed(3);
    let c = memo.get(k); if (c === undefined) { c = communeDe(cs, t.lon, t.lat) ?? null; memo.set(k, c); }
    if (!c) { r.hors++; } else { add(r.region, c.p.r, c.p.r, '', t); add(r.dept, c.p.r + '|' + c.p.d, c.p.d, c.p.r, t); add(r.commune, c.p.id, c.p.c, c.p.d + ' · ' + c.p.r, t); }
    if (i % 3000 === 2999) await new Promise<void>((res) => setTimeout(res));
  }
  return r;
}
