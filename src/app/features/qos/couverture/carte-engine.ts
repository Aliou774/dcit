import { AnsdData, Campagne, HexStat, LocRow, Seuils, TECHS, statutOf } from './couv.models';

export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
/**
 * Variantes d'écriture des départements entre le découpage officiel (OCHA/ANSD 2024), l'ancienne carte et la liste des localités ANSD.
 * Clé normalisée → forme utilisée par la liste ANSD.
 */
const ALIAS_DEP: Record<string, string> = {
  'MALEM HODAR': 'MALEM HODDAR', 'NIORO DU RIP': 'NIORO', 'MEDINA YOROFOULA': 'MEDINA YORO FOULAH',
  'RANEROU': 'RANEROU FERLO', 'BIREKELANE': 'BIRKELANE', 'BIRKILANE': 'BIRKELANE',
};
/** Communes dont le tracé porte un autre nom que dans la liste ANSD. Clé normalisée du tracé → nom ANSD. */
const ALIAS_COM: Record<string, string> = { 'THIAMENE DJOLOFF': 'THIAMENE PASSE' };
const normCom = (s: string) => { const n = norm(s); return ALIAS_COM[n] ?? n; };
/** Nom de département normalisé, variantes comprises. */
export const normDep = (s: string) => { const n = norm(s); return ALIAS_DEP[n] ?? n; };
export const cap = (s: string) => s.toLowerCase().replace(/(^|[\s'’-])\p{L}/gu, (c) => c.toUpperCase());

export type Niveau = 'region' | 'dept' | 'commune' | 'hex5' | 'hex1' | 'hexm';
/** hexm = grille mixte : hexagones de 1 km en zone urbaine, de 5 km ailleurs. */
export type NiveauHex = 'hex5' | 'hex1' | 'hexm';
export type Grille = 'hex5' | 'hex1';
export const HEX: Record<Grille, { flat: number; prefix: string }> = { hex5: { flat: 5000, prefix: 'h' }, hex1: { flat: 1000, prefix: 'd' } };
export interface ComProps { id: string; r: string; d: string; a: string; c: string; km: number }
export interface LimProps { t: 'r' | 'd'; n: string; r?: string; km: number }

/** Couverture déclarée : [tous opérateurs, Orange, Yas, Expresso]. */
export interface Agg { loc: number; pop: number; cov: [number, number, number, number]; locCov: [number, number, number, number] }
/** Couverture mesurée : localités visitées par statut. */
export interface Mes { vis: number; couv: number; non: number; nc: number }
export const aggVide = (): Agg => ({ loc: 0, pop: 0, cov: [0, 0, 0, 0], locCov: [0, 0, 0, 0] });
export const mesVide = (): Mes => ({ vis: 0, couv: 0, non: 0, nc: 0 });

function lev(a: string, b: string): number {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

export interface Index {
  /** Agrégats ANSD par région, département (« région|département ») et commune (identifiant du polygone). */
  reg: Map<string, Agg>; dep: Map<string, Agg>; com: Map<string, Agg>;
  /** Commune ANSD rattachée à chaque polygone (-1 si aucune). */
  comIdx: Map<string, number>;
  rattachees: number; exactes: number; sansPolygone: number;
}

/** Agrège le référentiel ANSD et le rattache aux polygones administratifs (noms exacts, puis noms proches dans le même département). */
export function indexer(d: AnsdData, communes: ComProps[]): Index {
  const nbC = d.communes.length;
  const aggC = Array.from({ length: nbC }, aggVide), aggD = Array.from({ length: d.depts.length }, aggVide), aggR = Array.from({ length: d.regions.length }, aggVide);
  for (let i = 0; i < d.n; i++) {
    const ci = d.commune[i], di = d.communes[ci][1], ri = d.depts[di][1];
    const s = d.sonatel[i], y = d.yas[i], e = d.expresso[i]; const flags = [s || y || e ? 1 : 0, s, y, e];
    for (const a of [aggC[ci], aggD[di], aggR[ri]]) { a.loc++; a.pop += d.pop[i]; for (let k = 0; k < 4; k++) if (flags[k]) { a.cov[k] += d.pop[i]; a.locCov[k]++; } }
  }
  const ansdParDept = new Map<string, number[]>();
  d.communes.forEach(([, di], ci) => { const k = norm(d.regions[d.depts[di][1]]) + '|' + normDep(d.depts[di][0]); (ansdParDept.get(k) ?? ansdParDept.set(k, []).get(k)!).push(ci); });
  const exact = new Map<string, number>();
  d.communes.forEach(([nom, di], ci) => exact.set(norm(d.regions[d.depts[di][1]]) + '|' + normDep(d.depts[di][0]) + '|' + norm(nom), ci));
  const comIdx = new Map<string, number>(); const pris = new Set<number>(); let exactes = 0;
  for (const c of communes) { const ci = exact.get(norm(c.r) + '|' + normDep(c.d) + '|' + normCom(c.c)); if (ci !== undefined && !pris.has(ci)) { comIdx.set(c.id, ci); pris.add(ci); exactes++; } }
  for (const c of communes) {
    if (comIdx.has(c.id)) continue;
    const n = normCom(c.c); let best = -1, bd = 99;
    for (const ci of ansdParDept.get(norm(c.r) + '|' + normDep(c.d)) ?? []) {
      if (pris.has(ci)) continue;
      const a = norm(d.communes[ci][0]); const dist = Math.min(lev(n, a), a.includes(n) || n.includes(a) ? 1 : 99);
      if (dist < bd) { bd = dist; best = ci; }
    }
    if (best >= 0 && bd <= Math.max(2, Math.floor(n.length / 4))) { comIdx.set(c.id, best); pris.add(best); } else comIdx.set(c.id, -1);
  }
  const com = new Map<string, Agg>(); for (const [id, ci] of comIdx) if (ci >= 0) com.set(id, aggC[ci]);
  const reg = new Map<string, Agg>(); d.regions.forEach((r, k) => reg.set(norm(r), aggR[k]));
  const dep = new Map<string, Agg>(); d.depts.forEach(([n, ri], k) => dep.set(norm(d.regions[ri]) + '|' + normDep(n), aggD[k]));
  return { reg, dep, com, comIdx, rattachees: com.size, exactes, sansPolygone: nbC - pris.size };
}

export interface MesIndex { reg: Map<string, Mes>; dep: Map<string, Mes>; com: Map<string, Mes>; hex: Map<string, Mes> }

/** Statut des localités visitées (opérateur, technologie, seuils) regroupé par commune, département et région. */
export function indexerMesures(d: AnsdData, idx: Index, rows: LocRow[], o: number, t: number, p: Seuils, hl?: string[]): MesIndex {
  const com = new Map<string, Mes>(), dep = new Map<string, Mes>(), reg = new Map<string, Mes>(), hex = new Map<string, Mes>();
  const idParCi = new Map<number, string>(); for (const [id, ci] of idx.comIdx) if (ci >= 0) idParCi.set(ci, id);
  const tech = TECHS[t];
  for (const r of rows) {
    if (r.o !== o || r.t !== t) continue;
    const ci = d.commune[r.l]; if (ci === undefined) continue;
    const di = d.communes[ci][1], ri = d.depts[di][1];
    const st = statutOf(r, tech, p).statut;
    const cles: [Map<string, Mes>, string | undefined][] = [[com, idParCi.get(ci)], [dep, norm(d.regions[ri]) + '|' + normDep(d.depts[di][0])], [reg, norm(d.regions[ri])], [hex, hl?.[r.l]]];
    for (const [m, k] of cles) { if (!k) continue; const a = m.get(k) ?? m.set(k, mesVide()).get(k)!; a.vis++; if (st === 'COUVERTE') a.couv++; else if (st === 'NON_COUVERTE') a.non++; else a.nc++; }
  }
  return { reg, dep, com, hex };
}

/** Projection UTM fuseau 28N (WGS84), en mètres : mêmes axes que la grille hexagonale prégénérée. */
export function utm28(lat: number, lon: number): [number, number] {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, n = f / (2 - f);
  const A = (a / (1 + n)) * (1 + n * n / 4 + n ** 4 / 64);
  const al = [n / 2 - (2 * n * n) / 3 + (5 * n ** 3) / 16, (13 * n * n) / 48 - (3 * n ** 3) / 5, (61 * n ** 3) / 240];
  const p = (lat * Math.PI) / 180, l = ((lon + 15) * Math.PI) / 180;
  const c = (2 * Math.sqrt(n)) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(p)) - c * Math.atanh(c * Math.sin(p)));
  const xi = Math.atan2(t, Math.cos(l)), eta = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
  let x = eta, y = xi;
  for (let j = 1; j <= 3; j++) { x += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); y += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); }
  return [500000 + k0 * A * x, k0 * A * y];
}

/** Identifiant de l'hexagone (à plat, largeur `flat` mètres) contenant un point. */
export function hexId(lat: number, lon: number, flat: number, prefix: string): string {
  const [x, y] = utm28(lat, lon); const a = flat / Math.sqrt(3);
  const q = ((2 / 3) * x) / a, r = (-x / 3 + (Math.sqrt(3) / 3) * y) / a;
  let rx = Math.round(q), rz = Math.round(r), ry = Math.round(-q - r);
  const dx = Math.abs(rx - q), dy = Math.abs(ry - (-q - r)), dz = Math.abs(rz - r);
  if (dx > dy && dx > dz) rx = -ry - rz; else if (dy > dz) ry = -rx - rz; else rz = -rx - ry;
  return `${prefix}${rx}_${rz}`;
}

/** Hexagone de chaque localité ANSD. */
export const hexParLocalite = (d: AnsdData, nv: NiveauHex): string[] => {
  if (nv === 'hexm') {
    const u = cellulesUrbaines(d);
    return Array.from({ length: d.n }, (_, i) => { const h = hexId(d.lat[i], d.lon[i], HEX.hex5.flat, HEX.hex5.prefix); return u.has(h) ? hexId(d.lat[i], d.lon[i], HEX.hex1.flat, HEX.hex1.prefix) : h; });
  }
  const { flat, prefix } = HEX[nv]; return Array.from({ length: d.n }, (_, i) => hexId(d.lat[i], d.lon[i], flat, prefix));
};

const memoUrbain = new WeakMap<AnsdData, Set<string>>();
/** Cellules de 5 km « urbaines » : elles contiennent au moins une localité classée urbaine par l'ANSD ; elles sont découpées en hexagones de 1 km. */
export function cellulesUrbaines(d: AnsdData): Set<string> {
  const hit = memoUrbain.get(d); if (hit) return hit;
  const out = new Set<string>();
  for (let i = 0; i < d.n; i++) if (d.urbain[i]) out.add(hexId(d.lat[i], d.lon[i], HEX.hex5.flat, HEX.hex5.prefix));
  memoUrbain.set(d, out); return out;
}
const parents = new Map<string, string>();
/** Cellule de 5 km qui contient le centre d'un hexagone de 1 km (un hexagone de 5 km est son propre parent). */
export function hexParent(id: string): string {
  if (id[0] !== HEX.hex1.prefix) return id;
  let p = parents.get(id); if (!p) { const [la, lo] = hexCentre(id); p = hexId(la, lo, HEX.hex5.flat, HEX.hex5.prefix); parents.set(id, p); }
  return p;
}
/** Hexagones de 1 km dont le centre est dans une cellule de 5 km. */
export function sousHexagones(h: string, marge = 0): string[] {
  const [x0, y0, a0] = hexCentreUtm(h); const a = a0 + marge; const r = (a0 * Math.sqrt(3)) / 2 + marge; const a1 = HEX.hex1.flat / Math.sqrt(3); const h3 = Math.sqrt(3) / 2;
  const out: string[] = [];
  for (let q = Math.ceil((x0 - a) / (a1 * 1.5)), qm = Math.floor((x0 + a) / (a1 * 1.5)); q <= qm; q++) {
    const dx = Math.abs(a1 * 1.5 * q - x0);
    for (let k = Math.ceil((y0 - r) / (a1 * Math.sqrt(3)) - q / 2), km = Math.floor((y0 + r) / (a1 * Math.sqrt(3)) - q / 2); k <= km; k++) {
      const dy = Math.abs(a1 * Math.sqrt(3) * (k + q / 2) - y0);
      if (dy <= r && dx * h3 + dy / 2 <= r) out.push(`${HEX.hex1.prefix}${q}_${k}`);
    }
  }
  return out;
}

const memoTouche = new WeakMap<Set<string>, Map<string, boolean>>();
/** Un hexagone de 1 km à cheval sur une cellule urbaine (centre ou sommet dans la cellule) : il est conservé pour ne laisser aucune surface sans hexagone. */
export function hexTouche(id: string, urb?: Set<string>): boolean {
  if (!urb || id[0] !== HEX.hex1.prefix) return false;
  let m = memoTouche.get(urb); if (!m) { m = new Map(); memoTouche.set(urb, m); }
  let v = m.get(id); if (v !== undefined) return v;
  const [la, lo] = hexCentre(id);
  v = urb.has(hexId(la, lo, HEX.hex5.flat, HEX.hex5.prefix)) || hexPolygone(id)[0].slice(0, 6).some(([x, y]) => urb.has(hexId(y, x, HEX.hex5.flat, HEX.hex5.prefix)));
  m.set(id, v); return v;
}

/** Couverture déclarée agrégée par hexagone. */
export function indexerHex(d: AnsdData, hl: string[]): Map<string, Agg> {
  const m = new Map<string, Agg>();
  for (let i = 0; i < d.n; i++) {
    const a = m.get(hl[i]) ?? m.set(hl[i], aggVide()).get(hl[i])!;
    const fl = [d.sonatel[i] || d.yas[i] || d.expresso[i] ? 1 : 0, d.sonatel[i], d.yas[i], d.expresso[i]];
    a.loc++; a.pop += d.pop[i]; for (let k = 0; k < 4; k++) if (fl[k]) { a.cov[k] += d.pop[i]; a.locCov[k]++; }
  }
  return m;
}

/** Projection inverse UTM 28N → [latitude, longitude] (séries de Krüger). */
export function utm28inv(x: number, y: number): [number, number] {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, n = f / (2 - f);
  const A = (a / (1 + n)) * (1 + n * n / 4 + n ** 4 / 64);
  const be = [n / 2 - (2 * n * n) / 3 + (37 * n ** 3) / 96, (n * n) / 48 + n ** 3 / 15, (17 * n ** 3) / 480];
  const de = [2 * n - (2 * n * n) / 3 - 2 * n ** 3, (7 * n * n) / 3 - (8 * n ** 3) / 5, (56 * n ** 3) / 15];
  const xi = y / (k0 * A), eta = (x - 500000) / (k0 * A);
  let xp = xi, ep = eta;
  for (let j = 1; j <= 3; j++) { xp -= be[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); ep -= be[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); }
  const chi = Math.asin(Math.sin(xp) / Math.cosh(ep));
  let lat = chi; for (let j = 1; j <= 3; j++) lat += de[j - 1] * Math.sin(2 * j * chi);
  return [(lat * 180) / Math.PI, -15 + (Math.atan2(Math.sinh(ep), Math.cos(xp)) * 180) / Math.PI];
}

export const grilleDe = (id: string): Grille => (id[0] === 'd' ? 'hex1' : 'hex5');
const niveauHex = grilleDe;
function hexCentreUtm(id: string): [number, number, number] {
  const a = HEX[niveauHex(id)].flat / Math.sqrt(3);
  const [q, r] = id.slice(1).split('_').map(Number);
  return [a * 1.5 * q, a * Math.sqrt(3) * (r + q / 2), a];
}
/** Centre géographique d'un hexagone [lat, lon], à partir de son identifiant. */
export function hexCentre(id: string): [number, number] { const [x, y] = hexCentreUtm(id); return utm28inv(x, y); }
/** Contour d'un hexagone (GeoJSON, [lon, lat]), à partir de son identifiant : utilisé hors de la grille prégénérée. */
export function hexPolygone(id: string): number[][][] {
  const [x, y, a] = hexCentreUtm(id);
  const ring = Array.from({ length: 7 }, (_, k) => { const t = ((k % 6) * Math.PI) / 3; const [la, lo] = utm28inv(x + a * Math.cos(t), y + a * Math.sin(t)); return [Math.round(lo * 1e5) / 1e5, Math.round(la * 1e5) / 1e5]; });
  return [ring];
}

/** Statistiques d'un hexagone pour un opérateur et une technologie (toutes campagnes confondues). */
export interface HexMes { n: number; ns: number; moy: number | null; a: number; b: number; refs: string[] }
/**
 * Fusionne les statistiques par hexagone des campagnes : moyenne arithmétique des niveaux (dBm), nombre de points,
 * période et références. `mesures` = hexagones où au moins une mesure existe (tous opérateurs et technologies).
 */
export function indexerHexMes(par: { c: Campagne; x: HexStat[] }[], niveau: NiveauHex, o: number, t: number, urbaines?: Set<string>): { hex: Map<string, HexMes>; mesures: Set<string> } {
  // grille mixte : hexagone de 5 km hors zone urbaine, hexagone de 1 km dans une cellule urbaine ; sinon la grille choisie
  const garde = (id: string) => (niveau === 'hexm' ? (id[0] === HEX.hex5.prefix ? !urbaines?.has(id) : !!urbaines?.has(hexParent(id)) || hexTouche(id, urbaines)) : id[0] === HEX[niveau].prefix);
  const hex = new Map<string, HexMes & { s: number; rs: Set<string> }>(); const mesures = new Set<string>();
  for (const { c, x } of par) for (const e of x) {
    if (!garde(e.h)) continue;
    mesures.add(e.h);
    if (e.o !== o || e.t !== t) continue;
    let m = hex.get(e.h); if (!m) { m = { n: 0, ns: 0, s: 0, moy: null, a: Infinity, b: -Infinity, refs: [], rs: new Set() }; hex.set(e.h, m); }
    m.n += e.n; m.ns += e.ns; m.s += e.s; m.a = Math.min(m.a, e.a); m.b = Math.max(m.b, e.b);
    (c.refs ?? []).forEach((r, k) => { if (e.r & (1 << k)) m!.rs.add(r); });
  }
  const out = new Map<string, HexMes>();
  for (const [k, m] of hex) out.set(k, { n: m.n, ns: m.ns, moy: m.ns ? m.s / m.ns : null, a: m.a, b: m.b, refs: [...m.rs] });
  return { hex: out, mesures };
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** Période en mois et année : « décembre 2025 » ou « novembre 2025 – janvier 2026 ». */
export function periodeMois(a: number, b: number): string {
  if (!Number.isFinite(a)) return '—';
  const f = (j: number) => { const d = new Date(j * 86400000); return `${MOIS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  const x = f(a), y = f(b); return x === y ? x : `${x} – ${y}`;
}
