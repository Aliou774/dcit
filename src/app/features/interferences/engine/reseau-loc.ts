import { CellInfo } from './yas-parser';

/**
 * Localisation de brouilleurs par réseau d'attention (transformer) entraîné hors ligne (`ml-loc/`).
 * Chaque site perturbé est un « jeton » (excès de bruit, secteurs, azimut, bande) ; le réseau en déduit la position de la source.
 * L'inférence est faite ici, dans le navigateur, à partir des poids exportés dans `model-loc.json`.
 */
interface Tens { s: number[]; d: number[] }
interface Fichier { version: string; date: string; meta: Record<string, unknown>; heads: number; w: Record<string, Tens> }
interface Lin { w: Float32Array; b: Float32Array; i: number; o: number }
interface Couche { qkv: Lin; out: Lin; l1: Lin; l2: Lin; n1: [Float32Array, Float32Array]; n2: [Float32Array, Float32Array] }
export interface Reseau { version: string; date: string; meta: Record<string, unknown>; emb1: Lin; emb2: Lin; couches: Couche[]; pos1: Lin; pos2: Lin; heads: number }

const MAXN = 14;
const DEG = 111320, K0 = Math.cos((14.7 * Math.PI) / 180);
const xy = (lat: number, lon: number): [number, number] => [((lon + 17) * DEG * K0) / 1000, ((lat - 14) * DEG) / 1000];
const ll = (x: number, y: number): [number, number] => [14 + (y * 1000) / DEG, -17 + (x * 1000) / (DEG * K0)];

const lin = (W: Record<string, Tens>, p: string): Lin => { const w = W[p + '.weight'], b = W[p + '.bias']; return { w: Float32Array.from(w.d), b: Float32Array.from(b.d), o: w.s[0], i: w.s[1] }; };
const vec = (t: Tens) => Float32Array.from(t.d);

export function construire(f: Fichier): Reseau {
  const W = f.w;
  const nc = Object.keys(W).filter((k) => /^enc\.layers\.\d+\.norm1\.weight$/.test(k)).length;
  const couches: Couche[] = Array.from({ length: nc }, (_, k) => k).map((k) => {
    const p = `enc.layers.${k}.`;
    const qw = W[p + 'self_attn.in_proj_weight'], qb = W[p + 'self_attn.in_proj_bias'];
    return {
      qkv: { w: Float32Array.from(qw.d), b: Float32Array.from(qb.d), o: qw.s[0], i: qw.s[1] },
      out: lin(W, p + 'self_attn.out_proj'), l1: lin(W, p + 'linear1'), l2: lin(W, p + 'linear2'),
      n1: [vec(W[p + 'norm1.weight']), vec(W[p + 'norm1.bias'])], n2: [vec(W[p + 'norm2.weight']), vec(W[p + 'norm2.bias'])],
    };
  });
  return { version: f.version, date: f.date, meta: f.meta, emb1: lin(W, 'emb.0'), emb2: lin(W, 'emb.2'), couches, pos1: lin(W, 'pos.0'), pos2: lin(W, 'pos.2'), heads: f.heads };
}

const caches = new Map<string, Promise<Reseau>>();
export function chargerReseau(url = '/model-loc.json'): Promise<Reseau> {
  const c = caches.get(url); if (c) return c;
  const pr = fetch(url).then((r) => { if (!r.ok) throw new Error('model-loc.json introuvable'); return r.json(); }).then(construire).catch((e) => { caches.delete(url); throw e; });
  caches.set(url, pr);
  return pr;
}

const gelu = (x: number) => 0.5 * x * (1 + erf(x / Math.SQRT2));
function erf(x: number): number { // Abramowitz-Stegun 7.1.26 est trop grossier : approximation de haute précision (W. J. Cody simplifiée par série/fraction)
  const s = Math.sign(x); x = Math.abs(x);
  if (x < 2.5) { let t = x, sum = x, n = 0; const x2 = x * x; do { n++; t *= -x2 / n; const term = t / (2 * n + 1); sum += term; if (Math.abs(term) < 1e-9) break; } while (n < 60); return (s * 2 * sum) / Math.sqrt(Math.PI); }
  // fraction continue pour les grandes valeurs
  let f = 0; for (let k = 40; k >= 1; k--) f = k / 2 / (x + f);
  return s * (1 - Math.exp(-x * x) / (Math.sqrt(Math.PI) * (x + f)));
}
function appliquer(L: Lin, x: Float32Array, n: number, act?: 'gelu' | 'relu'): Float32Array {
  const y = new Float32Array(n * L.o);
  for (let t = 0; t < n; t++) for (let o = 0; o < L.o; o++) {
    let s = L.b[o]; const wo = o * L.i, xo = t * L.i;
    for (let i = 0; i < L.i; i++) s += L.w[wo + i] * x[xo + i];
    y[t * L.o + o] = act === 'gelu' ? gelu(s) : act === 'relu' ? Math.max(0, s) : s;
  }
  return y;
}
function norme(x: Float32Array, n: number, d: number, g: Float32Array, b: Float32Array): Float32Array {
  const y = new Float32Array(n * d);
  for (let t = 0; t < n; t++) {
    let m = 0; for (let i = 0; i < d; i++) m += x[t * d + i]; m /= d;
    let v = 0; for (let i = 0; i < d; i++) v += (x[t * d + i] - m) ** 2; v /= d;
    const k = 1 / Math.sqrt(v + 1e-5);
    for (let i = 0; i < d; i++) y[t * d + i] = (x[t * d + i] - m) * k * g[i] + b[i];
  }
  return y;
}

/** Entrées : n jetons de 21 valeurs (19 caractéristiques normalisées + dx, dy en km par rapport au 1er). Sortie : décalage (km) par rapport au 1er jeton. */
export function inferer(R: Reseau, X: Float32Array, n: number): [number, number] {
  const d = R.emb2.o, H = R.heads, dh = d / H;
  let h = appliquer(R.emb2, appliquer(R.emb1, X, n, 'gelu'), n);
  for (const C of R.couches) {
    const a = norme(h, n, d, C.n1[0], C.n1[1]);
    const qkv = appliquer(C.qkv, a, n); // [q|k|v] de largeur 3d
    const att = new Float32Array(n * d);
    for (let hd = 0; hd < H; hd++) for (let i = 0; i < n; i++) {
      const sc = new Float32Array(n); let mx = -1e9;
      for (let j = 0; j < n; j++) { let s = 0; for (let k = 0; k < dh; k++) s += qkv[i * 3 * d + hd * dh + k] * qkv[j * 3 * d + d + hd * dh + k]; sc[j] = s / Math.sqrt(dh); mx = Math.max(mx, sc[j]); }
      let z = 0; for (let j = 0; j < n; j++) { sc[j] = Math.exp(sc[j] - mx); z += sc[j]; }
      for (let j = 0; j < n; j++) { const w = sc[j] / z; for (let k = 0; k < dh; k++) att[i * d + hd * dh + k] += w * qkv[j * 3 * d + 2 * d + hd * dh + k]; }
    }
    const o = appliquer(C.out, att, n);
    for (let i = 0; i < h.length; i++) h[i] += o[i];
    const b = norme(h, n, d, C.n2[0], C.n2[1]);
    const f = appliquer(C.l2, appliquer(C.l1, b, n, 'relu'), n);
    for (let i = 0; i < h.length; i++) h[i] += f[i];
  }
  const o = appliquer(R.pos2, appliquer(R.pos1, h, n, 'gelu'), n); // 3 sorties par jeton
  let mx = -1e9; for (let t = 0; t < n; t++) mx = Math.max(mx, o[t * 3 + 2]);
  let z = 0, px = 0, py = 0;
  for (let t = 0; t < n; t++) { const w = Math.exp(o[t * 3 + 2] - mx); z += w; px += w * o[t * 3]; py += w * o[t * 3 + 1]; }
  return [px / z, py / z];
}

// ---------- construction des événements à partir des cellules perturbées ----------
const PLANCHER = -106; // bruit de fond UL RSSI d'un secteur non perturbé (dBm), calé sur les séries journalières YAS
const FREQ: Record<string, number> = { U900: 905, U2100: 1950 };
const freqDe = (t: string) => FREQ[t.toUpperCase()] ?? (/2100|U21/i.test(t) ? 1950 : 905);

interface Site { site: string; techno: string; x: number; y: number; ex: number; jet: number[]; cells: CellInfo[] }
function sites(cells: CellInfo[]): Site[] {
  const g = new Map<string, CellInfo[]>();
  for (const c of cells) if (c.lat !== null && c.lon !== null && c.azimut !== null && c.rssi !== null) { const k = c.site + '|' + c.techno; (g.get(k) ?? g.set(k, []).get(k)!).push(c); }
  const out: Site[] = [];
  for (const [, cs] of g) {
    const ex = cs.map((c) => Math.max(0, (c.rssi as number) - PLANCHER)).sort((a, b) => b - a);
    const best = cs.reduce((m, c) => ((c.rssi as number) > (m.rssi as number) ? c : m));
    const az = ((best.azimut as number) * Math.PI) / 180;
    const [x, y] = xy(cs.reduce((s, c) => s + (c.lat as number), 0) / cs.length, cs.reduce((s, c) => s + (c.lon as number), 0) / cs.length);
    const e = [ex[0] ?? 0, ex[1] ?? 0, ex[2] ?? 0];
    // même normalisation qu'à l'entraînement : [ex,e1,e2,e3,sinA,cosA,hauteur,lf,lbw,tdd,nSect,t2G,t3G,t4G,t5G,urbain,périurbain,rural,plancher]
    const jet = [e[0] / 10, e[0] / 10, e[1] / 10, e[2] / 10, Math.sin(az), Math.cos(az), 35 / 50, Math.log10(freqDe(best.techno)) - 3, Math.log10(5000) - 4, 0, Math.min(3, cs.length), 0, 1, 0, 0, 1, 0, 0, (Math.max(PLANCHER, -104.5) + 120) / 10];
    out.push({ site: best.site, techno: best.techno, x, y, ex: e[0], jet, cells: cs });
  }
  return out;
}

export type Niveau = 'locale' | 'indicative' | 'diffuse';
export interface SourceModele {
  rang: number; lat: number; lon: number; rayon: number;
  niveau: Niveau; confiance: 'élevée' | 'moyenne' | 'faible';
  sites: string[]; cellules: number; rssiMax: number; techno: string[];
}
/** RSSI maximal à partir duquel une cellule est jugée perturbée par une source locale ; en dessous, le bruit est diffus et non localisable. */
export const SEUIL_LOCAL = -90, SEUIL_INDIC = -95;

/** Localise les sources probables. Les sites dont le bruit reste diffus (≤ -95 dBm) ne servent que de contexte, sans source propre. */
export function localiserReseau(R: Reseau, cells: CellInfo[], rayonEvt = 2.5, rayonCouv = 1.2): SourceModele[] {
  const st = sites(cells).sort((a, b) => b.ex - a.ex);
  const vu = new Set<string>(), out: SourceModele[] = [];
  for (const seed of st) {
    const k = seed.site + '|' + seed.techno;
    if (vu.has(k)) continue;
    const rssi = seed.ex + PLANCHER;
    if (rssi <= SEUIL_INDIC) break; // triés : plus aucun site utile
    const ev = [seed, ...st.filter((s) => s !== seed && Math.hypot(s.x - seed.x, s.y - seed.y) <= rayonEvt)].slice(0, MAXN);
    const n = ev.length, X = new Float32Array(n * 21);
    ev.forEach((s, i) => { s.jet.forEach((v, j) => (X[i * 21 + j] = v)); X[i * 21 + 19] = s.x - seed.x; X[i * 21 + 20] = s.y - seed.y; });
    const [dx, dy] = inferer(R, X, n);
    const px = seed.x + dx, py = seed.y + dy;
    const [lat, lon] = ll(px, py);
    const proches = ev.filter((s) => Math.hypot(s.x - px, s.y - py) <= rayonCouv && s.ex + PLANCHER > SEUIL_INDIC);
    const noms = [...new Set(proches.map((s) => s.site))];
    for (const s of st) if (Math.hypot(s.x - px, s.y - py) <= rayonCouv) vu.add(s.site + '|' + s.techno);
    vu.add(k);
    const cs = proches.reduce((a, s) => a + s.cells.length, 0);
    out.push({
      rang: 0, lat, lon, rayon: noms.length >= 3 ? 500 : noms.length === 2 ? 700 : 1000,
      niveau: rssi > SEUIL_LOCAL ? 'locale' : 'indicative',
      confiance: noms.length >= 3 && rssi > SEUIL_LOCAL ? 'élevée' : noms.length >= 2 ? 'moyenne' : 'faible',
      sites: noms.length ? noms : [seed.site], cellules: cs || seed.cells.length, rssiMax: Math.round(rssi * 10) / 10, techno: [...new Set(proches.map((s) => s.techno))],
    });
  }
  out.sort((a, b) => b.rssiMax - a.rssiMax);
  out.forEach((s, i) => (s.rang = i + 1));
  return out;
}

// ---------- relevés d'analyseur de spectre (page « Lieu signalé ») ----------
export interface PtReleve { lat: number; lon: number; niveau: number; freqMHz?: number | null }
const MAXR = 24;
/** Position de la source estimée par le réseau « relevés » ; null si moins de 3 relevés. Les relevés sans fréquence supposent 900 MHz. */
export function localiserReleves(R: Reseau, rel: PtReleve[]): { lat: number; lon: number } | null {
  const p = rel.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon) && Number.isFinite(r.niveau)).sort((a, b) => b.niveau - a.niveau).slice(0, MAXR);
  if (p.length < 3) return null;
  const la0 = p[0].lat, lo0 = p[0].lon, kx = 111320 * Math.cos((la0 * Math.PI) / 180), mx = p[0].niveau;
  const n = p.length, X = new Float32Array(n * 5);
  p.forEach((r, i) => {
    X[i * 5] = ((r.lon - lo0) * kx) / 500; X[i * 5 + 1] = ((r.lat - la0) * 110574) / 500; X[i * 5 + 2] = (r.niveau - mx) / 10; X[i * 5 + 3] = (r.niveau + 80) / 20;
    X[i * 5 + 4] = Math.log10(Math.max(1, r.freqMHz ?? 900)) - 3;
  });
  const [dx, dy] = inferer(R, X, n);
  return { lat: la0 + (dy * 500) / 110574, lon: lo0 + (dx * 500) / kx };
}
