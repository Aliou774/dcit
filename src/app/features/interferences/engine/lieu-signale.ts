import { LocProche, localitesProches, popAutour, poidsLocal } from './ansd-densite';
import { BtsProche, btsProches } from './bts';
import { presDeTerre, surTerre } from './terre';

/**
 * Brouillage signalé sans mesures : seul un lieu (coordonnées d'une localité ou d'un quartier) est connu.
 * On borne la zone de recherche autour du lieu, on retire la mer, on pondère par les habitants (ANSD) et on désigne
 * les sites BTS des opérateurs à interroger (bruit montant et azimuts des cellules) pour affiner ensuite.
 */
export interface CandidatLieu { rang: number; lat: number; lon: number; score: number; priorite: 'P1' | 'P2' | 'P3'; pop: number; localites: string[]; sites: BtsProche[] }
export interface ResLieu {
  lat: number; lon: number; rayon: number;
  surTerre: boolean; presTerre: boolean;
  /** Point de terre le plus proche quand le lieu saisi est en mer. */
  terreProche: { lat: number; lon: number; d: number } | null;
  localites: LocProche[]; popRayon: number;
  sites: BtsProche[]; parOp: { op: string; n: number; plusProche: BtsProche | null }[];
  candidats: CandidatLieu[];
  alertes: string[];
}

const R = 110574; const rl = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);

export function analyserLieu(lat: number, lon: number, rayon: number, ops: Set<string>): ResLieu {
  const alertes: string[] = [];
  const terre = surTerre(lat, lon), pres = presDeTerre(lat, lon, 150);
  let terreProche: ResLieu['terreProche'] = null;
  if (!pres) {
    for (let d = 200; d <= 6000 && !terreProche; d += 200) for (let a = 0; a < 360; a += 15) {
      const la = lat + (Math.cos((a * Math.PI) / 180) * d) / R, lo = lon + (Math.sin((a * Math.PI) / 180) * d) / rl(lat);
      if (surTerre(la, lo)) { terreProche = { lat: la, lon: lo, d }; break; }
    }
    alertes.push(`Ces coordonnées sont en mer${terreProche ? ` (terre la plus proche à environ ${Math.round(terreProche.d)} m)` : ''} : vérifiez le signe de la longitude (Sénégal : ouest, donc négative) et l'ordre latitude / longitude.`);
  }
  const loc = localitesProches(lat, lon, Math.max(rayon, 3000), 15);
  const popRayon = popAutour(lat, lon, rayon) ?? 0;
  if (pres && popRayon === 0) alertes.push(`Aucune localité ANSD dans le rayon de ${Math.round(rayon)} m : zone inhabitée, un brouilleur y est peu probable. Élargissez le rayon ou vérifiez le lieu signalé.`);
  const sites = btsProches(lat, lon, rayon + 2500, ops);
  if (!sites.length) alertes.push('Aucun site BTS des opérateurs choisis dans ce secteur : élargissez le rayon ou ajoutez des opérateurs.');
  const parOp = [...new Set(btsProches(lat, lon, rayon + 2500).map((s) => s.op))].map((op) => { const l = sites.filter((s) => s.op === op); return { op, n: l.length, plusProche: l[0] ?? null }; });

  // grille de recherche sur le disque de rayon `rayon` : prior gaussien centré sur le lieu × terre × habitants
  const pas = Math.max(40, rayon / 14), sig = Math.max(rayon, 200) / 2;
  const pts: { lat: number; lon: number; s: number }[] = [];
  for (let y = -rayon; y <= rayon; y += pas) for (let x = -rayon; x <= rayon; x += pas) {
    const d2 = x * x + y * y; if (d2 > rayon * rayon) continue;
    const la = lat + y / R, lo = lon + x / rl(lat);
    if (pres && !surTerre(la, lo)) continue;
    const w = poidsLocal(la, lo) ?? 1;
    pts.push({ lat: la, lon: lo, s: Math.exp(-d2 / (2 * sig * sig)) * w });
  }
  pts.sort((a, b) => b.s - a.s);
  const best = pts[0]?.s ?? 0; const sep = Math.max(150, rayon / 3); const cands: CandidatLieu[] = [];
  for (const p of pts) {
    if (cands.length >= 5 || p.s < 0.35 * best) break;
    if (cands.some((c) => Math.hypot((c.lon - p.lon) * rl(lat), (c.lat - p.lat) * R) < sep)) continue;
    const near = localitesProches(p.lat, p.lon, 1500, 3);
    cands.push({ rang: cands.length + 1, lat: p.lat, lon: p.lon, score: best ? p.s / best : 0, priorite: cands.length === 0 ? 'P1' : cands.length < 3 ? 'P2' : 'P3',
      pop: popAutour(p.lat, p.lon, 1500) ?? 0, localites: near.map((n) => n.nom), sites: btsProches(p.lat, p.lon, 2500, ops).slice(0, 6) });
  }
  return { lat, lon, rayon, surTerre: terre, presTerre: pres, terreProche, localites: loc, popRayon, sites, parOp, candidats: cands, alertes };
}
