/**
 * Isolation Forest (Liu, Ting, Zhou, 2008), en TypeScript pur : repère les points « faciles à isoler »,
 * c'est-à-dire atypiques par rapport au lot analysé. Non supervisé, déterministe (graine fixe).
 */

type Tree = { f: number; v: number; l: Tree; r: Tree } | { size: number };

const EULER = 0.5772156649;
/** Longueur moyenne d'un chemin de recherche infructueuse dans un arbre binaire de n points. */
const c = (n: number) => (n <= 1 ? 0 : n === 2 ? 1 : 2 * (Math.log(n - 1) + EULER) - (2 * (n - 1)) / n);

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function grow(rows: number[][], depth: number, limit: number, rand: () => number): Tree {
  if (depth >= limit || rows.length <= 1) return { size: rows.length };
  const dims = rows[0].length;
  const order = Array.from({ length: dims }, (_, i) => i).sort(() => rand() - 0.5);
  for (const f of order) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of rows) {
      if (r[f] < lo) lo = r[f];
      if (r[f] > hi) hi = r[f];
    }
    if (hi > lo) {
      const v = lo + rand() * (hi - lo);
      return {
        f,
        v,
        l: grow(rows.filter((r) => r[f] < v), depth + 1, limit, rand),
        r: grow(rows.filter((r) => r[f] >= v), depth + 1, limit, rand),
      };
    }
  }
  return { size: rows.length };
}

function pathLength(x: number[], t: Tree, depth = 0): number {
  if ('size' in t) return depth + c(t.size);
  return pathLength(x, x[t.f] < t.v ? t.l : t.r, depth + 1);
}

export interface ForestResult {
  /** Score d'isolement de 0 à 1 (plus il est haut, plus la ligne est atypique). */
  raw: number[];
  /** Score normalisé de 0 à 100 sur le lot. */
  score: number[];
  /** Vrai pour la part `contamination` des lignes les plus isolées (et seulement si raw > 0,5). */
  atypical: boolean[];
}

export function isolationForest(
  X: number[][],
  opts: { trees?: number; sample?: number; contamination?: number; seed?: number } = {},
): ForestResult {
  const n = X.length;
  const { trees = 200, sample = 256, contamination = 0.1, seed = 42 } = opts;
  if (n < 10 || !X[0]?.length) return { raw: new Array(n).fill(0), score: new Array(n).fill(0), atypical: new Array(n).fill(false) };
  const rand = rng(seed);
  const psi = Math.min(sample, n);
  const limit = Math.ceil(Math.log2(psi));
  const forest: Tree[] = [];
  for (let t = 0; t < trees; t++) {
    const idx = Array.from({ length: n }, (_, i) => i).sort(() => rand() - 0.5).slice(0, psi);
    forest.push(grow(idx.map((i) => X[i]), 0, limit, rand));
  }
  const cn = c(psi);
  const raw = X.map((x) => Math.pow(2, -(forest.reduce((s, t) => s + pathLength(x, t), 0) / trees) / cn));
  const lo = Math.min(...raw);
  const hi = Math.max(...raw);
  const score = raw.map((s) => (hi > lo ? Math.round(((s - lo) / (hi - lo)) * 1000) / 10 : 0));
  const cut = [...raw].sort((a, b) => b - a)[Math.max(0, Math.ceil(n * contamination) - 1)];
  return { raw, score, atypical: raw.map((s) => s >= cut && s > 0.5) };
}

/** Remplace les valeurs manquantes (NaN) par la médiane de la colonne. */
export function fillMedian(X: number[][]): number[][] {
  const dims = X[0]?.length ?? 0;
  const med: number[] = [];
  for (let j = 0; j < dims; j++) {
    const v = X.map((r) => r[j]).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
    med.push(v.length ? v[Math.floor(v.length / 2)] : 0);
  }
  return X.map((r) => r.map((x, j) => (Number.isFinite(x) ? x : med[j])));
}

/** Nom de la variable qui s'écarte le plus de la médiane (écart robuste), pour expliquer l'atypie. */
export function topDeviation(x: number[], X: number[][], names: string[]): { name: string; z: number } | null {
  let best: { name: string; z: number } | null = null;
  for (let j = 0; j < names.length; j++) {
    const col = X.map((r) => r[j]).sort((a, b) => a - b);
    const med = col[Math.floor(col.length / 2)];
    const mad = [...col].map((v) => Math.abs(v - med)).sort((a, b) => a - b)[Math.floor(col.length / 2)] || 1e-9;
    const z = Math.abs(x[j] - med) / (1.4826 * mad);
    if (!best || z > best.z) best = { name: names[j], z };
  }
  return best;
}
