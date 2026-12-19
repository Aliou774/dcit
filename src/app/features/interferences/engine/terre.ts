import { DEPTS, Dept } from '../data/senegal-land';
import { poidsLocal } from './ansd-densite';

/**
 * Terre ferme et densité de population : limites départementales (geoBoundaries) et population projetée 2023 (ANSD, RGPH-5).
 * Sert à écarter les positions de brouilleur situées en mer et à pondérer selon la densité d'habitants.
 */
function dansAnneau(x: number, y: number, r: [number, number][]): boolean {
  let in_ = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) in_ = !in_;
  }
  return in_;
}

export function departement(lat: number, lon: number): Dept | null {
  for (const d of DEPTS) {
    const b = d.b;
    if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
    for (const r of d.r) if (dansAnneau(lon, lat, r)) return d;
  }
  return null;
}

export const surTerre = (lat: number, lon: number): boolean => departement(lat, lon) !== null;

/** Vrai si le point, ou un point à moins de tolM mètres, est sur terre (tolère l'imprécision du trait de côte). */
export function presDeTerre(lat: number, lon: number, tolM = 150): boolean {
  if (surTerre(lat, lon)) return true;
  const dl = tolM / 110574, dn = tolM / (111320 * Math.cos((lat * Math.PI) / 180));
  return surTerre(lat + dl, lon) || surTerre(lat - dl, lon) || surTerre(lat, lon + dn) || surTerre(lat, lon - dn);
}

/** Densité du département (hab/km²), ou null si inconnue. */
export function densite(lat: number, lon: number): number | null {
  const d = departement(lat, lon);
  return d && d.p ? d.p / Math.max(1, d.a) : null;
}

/** Pondération 0,6 à 1 : un équipement brouilleur est plus probable là où il y a des utilisateurs à couvrir. */
export function poidsPopulation(lat: number, lon: number): number {
  const loc = poidsLocal(lat, lon); // densité fine par localité (ANSD) quand elle est chargée
  if (loc !== null) return loc;
  const d = densite(lat, lon);
  if (d === null) return 1;
  const t = Math.min(1, Math.max(0, Math.log10(d / 50) / Math.log10(3000 / 50)));
  return 0.6 + 0.4 * t;
}

/** Anneaux des départements qui touchent l'emprise donnée (pour masquer la mer sur la carte de chaleur). */
export function anneauxDans(latS: number, lonO: number, latN: number, lonE: number): [number, number][][] {
  const out: [number, number][][] = [];
  for (const d of DEPTS) {
    if (d.b[2] < lonO || d.b[0] > lonE || d.b[3] < latS || d.b[1] > latN) continue;
    out.push(...d.r);
  }
  return out;
}
