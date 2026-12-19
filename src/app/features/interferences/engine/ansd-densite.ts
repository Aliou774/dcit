/**
 * Population par localité (ANSD, 25 242 localités, 18,1 M d'habitants) : sert à pondérer les brouilleurs probables
 * (un équipement brouilleur se trouve là où vivent des utilisateurs) et à repérer les lieux inhabités ou en mer.
 * Le fichier public/data/ansd.json est chargé une fois ; tant qu'il ne l'est pas, les fonctions rendent null.
 */
interface Ansd { n: number; nom: string[]; commune: number[]; communes: [string, number][]; depts: [string, number][]; regions: string[]; pop: number[]; lat: number[]; lon: number[] }

const CELL = 0.02; // ≈ 2,2 km
let D: Ansd | null = null;
let grille = new Map<number, number[]>();
let promesse: Promise<void> | null = null;
const key = (a: number, b: number) => a * 100000 + b;

export const ansdPret = (): boolean => D !== null;

export function chargerAnsd(): Promise<void> {
  promesse ??= fetch('data/ansd.json').then((r) => r.json()).then((d: Ansd) => {
    D = d;
    for (let i = 0; i < d.n; i++) {
      const k = key(Math.floor(d.lat[i] / CELL), Math.floor(d.lon[i] / CELL));
      const g = grille.get(k); if (g) g.push(i); else grille.set(k, [i]);
    }
  }).catch(() => { promesse = null; });
  return promesse;
}

const dM = (la1: number, lo1: number, la2: number, lo2: number) => Math.hypot((lo2 - lo1) * 111320 * Math.cos((la1 * Math.PI) / 180), (la2 - la1) * 110574);

export interface LocProche { i: number; nom: string; commune: string; dept: string; region: string; pop: number; d: number; lat: number; lon: number }

function dansRayon(lat: number, lon: number, rM: number): { i: number; d: number }[] {
  if (!D) return [];
  const rc = Math.ceil(rM / 111000 / CELL) + 1, ci = Math.floor(lat / CELL), cj = Math.floor(lon / CELL), out: { i: number; d: number }[] = [];
  for (let a = ci - rc; a <= ci + rc; a++) for (let b = cj - rc; b <= cj + rc; b++) for (const i of grille.get(key(a, b)) ?? []) {
    const d = dM(lat, lon, D.lat[i], D.lon[i]); if (d <= rM) out.push({ i, d });
  }
  return out;
}

/** Habitants des localités situées à moins de rM mètres (null si le référentiel n'est pas chargé). */
export function popAutour(lat: number, lon: number, rM: number): number | null {
  if (!D) return null;
  const d = D; return dansRayon(lat, lon, rM).reduce((s, x) => s + d.pop[x.i], 0);
}

/** Localités ANSD les plus proches, triées par distance. */
export function localitesProches(lat: number, lon: number, rM: number, max = 12): LocProche[] {
  if (!D) return [];
  const d = D;
  return dansRayon(lat, lon, rM).sort((a, b) => a.d - b.d).slice(0, max).map(({ i, d: dd }) => {
    const c = d.communes[d.commune[i]]; const dp = d.depts[c[1]];
    return { i, nom: d.nom[i], commune: c[0], dept: dp[0], region: d.regions[dp[1]], pop: d.pop[i], d: dd, lat: d.lat[i], lon: d.lon[i] };
  });
}

/** Recherche de localités par nom (pour saisir un lieu signalé). */
export function chercherLocalite(q: string, max = 15): LocProche[] {
  if (!D || q.trim().length < 2) return [];
  const d = D, s = q.trim().toLowerCase(), out: LocProche[] = [];
  for (let i = 0; i < d.n && out.length < 400; i++) if (d.nom[i].toLowerCase().includes(s)) {
    const c = d.communes[d.commune[i]]; const dp = d.depts[c[1]];
    out.push({ i, nom: d.nom[i], commune: c[0], dept: dp[0], region: d.regions[dp[1]], pop: d.pop[i], d: 0, lat: d.lat[i], lon: d.lon[i] });
  }
  return out.sort((a, b) => b.pop - a.pop).slice(0, max);
}

/**
 * Pondération 0,2 à 1 d'un point d'après les habitants à moins de 1,5 km : 0 habitant → 0,2 ; ~5 000 et plus → 1.
 * null si le référentiel n'est pas encore chargé (l'appelant garde alors la pondération par département).
 */
export function poidsLocal(lat: number, lon: number): number | null {
  const p = popAutour(lat, lon, 1500); if (p === null) return null;
  return 0.2 + 0.8 * Math.min(1, Math.log10(1 + p) / Math.log10(5000));
}
