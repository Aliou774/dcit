import { Estimation, Releve, estimer, distM, ParamsIA, PriorPoint } from './rf-locate';

/**
 * Modèle d'apprentissage du module « Traitement des interférences ».
 *
 * Chaque démantèlement renseigné devient un échantillon d'entraînement. La « mémoire » du modèle est autonome :
 * elle contient les échantillons eux-mêmes et peut être exportée en un fichier, indépendamment de la base de données
 * des PV. Les paramètres (exposant de propagation, biais de localisation, positions connues, profil des équipements
 * par bande de fréquences) sont recalculés à partir de cette mémoire : ils ne dépendent d'aucune autre donnée.
 */
export interface Echantillon {
  id: string;
  at: string;
  /** Position réelle de la source (relevée lors du démantèlement). */
  lat: number; lon: number;
  zone: string;
  types: string[];
  freqMHz: number[];
  operateurs: string[];
  secteur: string;
  puissanceDbm?: number | null;
  /** Relevés de spectre pris avant le démantèlement (campagne « Lieu signalé »), s'il y en avait. */
  releves?: Releve[];
  /** Estimation du modèle avant démantèlement et erreur réelle (m), pour mesurer la progression. */
  estime?: { lat: number; lon: number; rayon68: number } | null;
  erreurM?: number | null;
}

export interface BandeProfil { bande: string; total: number; types: Record<string, number> }
export interface MemoireIA {
  schema: 1;
  creeLe: string;
  majLe: string;
  echantillons: Echantillon[];
}
export interface ModeleIA { memoire: MemoireIA; params: ParamsIA; prior: PriorPoint[]; bandes: BandeProfil[]; courbe: { at: string; erreurM: number }[] }

/** Une prédiction est réussie si la source est trouvée dans son rayon d'incertitude, borné entre 150 et 500 m. */
export const seuilReussite = (rayon68: number) => Math.min(500, Math.max(150, rayon68));
export const predictionReussie = (e: Echantillon) => !!e.estime && e.erreurM != null && e.erreurM <= seuilReussite(e.estime.rayon68);

export const MEMOIRE_VIDE = (): MemoireIA => ({ schema: 1, creeLe: new Date().toISOString(), majLe: new Date().toISOString(), echantillons: [] });
const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export const BANDES: [string, number, number][] = [
  ['Moins de 300 MHz', 0, 300], ['300–700 MHz (TV UHF)', 300, 700], ['700–960 MHz (GSM 900 / LTE 800)', 700, 960], ['960–1710 MHz', 960, 1710],
  ['1710–2200 MHz (DCS 1800 / UMTS)', 1710, 2200], ['2200–2700 MHz (LTE 2600 / Wi-Fi)', 2200, 2700], ['Plus de 2700 MHz', 2700, 1e9],
];
export const bandeDe = (f: number) => (BANDES.find((b) => f >= b[1] && f < b[2]) ?? BANDES[0])[0];

/** Exposant n qui explique au mieux les niveaux relevés autour d'une source de position connue. */
function exposantPour(e: Echantillon): { n: number; r2: number; res: number } | null {
  const r = e.releves ?? [];
  if (r.length < 3) return null;
  const x = r.map((p) => -10 * Math.log10(Math.max(15, distM(e.lat, e.lon, p.lat, p.lon)))); // niveau = P0 + n·x
  const y = r.map((p) => p.niveau);
  const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < x.length; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); syy += (y[i] - my) ** 2; }
  if (sxx < 1e-6 || syy < 1e-6) return null;
  const n = sxy / sxx; const r2 = (sxy * sxy) / (sxx * syy);
  let sse = 0; for (let i = 0; i < x.length; i++) sse += (y[i] - my - n * (x[i] - mx)) ** 2;
  return { n, r2, res: Math.sqrt(sse / x.length) };
}

/** Recalcule tous les paramètres appris à partir de la mémoire. Déterministe : le même contenu donne le même modèle. */
export function apprendre(memoire: MemoireIA): ModeleIA {
  const ech = [...memoire.echantillons].sort((a, b) => a.at.localeCompare(b.at));
  const ns: number[] = [], res: number[] = [];
  for (const e of ech) { const f = exposantPour(e); if (f && f.r2 >= 0.2 && f.n >= 1 && f.n <= 6) { ns.push(f.n); res.push(f.res); } }
  const n = ns.length ? median(ns) : null;
  const nEcart = ns.length ? median(ns.map((v) => Math.abs(v - n!))) * 1.4826 : 0;
  const sigma = res.length ? Math.max(3, Math.min(10, median(res))) : 6;
  const avecEstime = ech.filter((e) => e.estime && e.erreurM !== null && e.erreurM !== undefined);
  const dLat = avecEstime.map((e) => e.lat - e.estime!.lat), dLon = avecEstime.map((e) => e.lon - e.estime!.lon);
  const params: ParamsIA = {
    n, nEcart, nEch: ns.length, sigma,
    biaisLat: avecEstime.length >= 3 ? median(dLat) : 0, biaisLon: avecEstime.length >= 3 ? median(dLon) : 0, biaisEch: avecEstime.length,
    erreurMed: avecEstime.length ? Math.round(median(avecEstime.map((e) => e.erreurM!))) : null,
    reussites: avecEstime.filter(predictionReussie).length,
    taux: avecEstime.length ? Math.round(100 * avecEstime.filter(predictionReussie).length / avecEstime.length) : null,
  };
  const now = Date.now();
  const prior: PriorPoint[] = ech.map((e) => ({ lat: e.lat, lon: e.lon, w: Math.pow(0.5, Math.max(0, now - Date.parse(e.at)) / (365 * 86400000)) }));
  const map = new Map<string, BandeProfil>();
  for (const e of ech) for (const f of e.freqMHz.length ? e.freqMHz : []) {
    const b = bandeDe(f); const p = map.get(b) ?? { bande: b, total: 0, types: {} };
    for (const t of e.types) { p.types[t] = (p.types[t] ?? 0) + 1; p.total++; }
    map.set(b, p);
  }
  const courbe = avecEstime.map((e) => ({ at: e.at, erreurM: Math.round(e.erreurM!) }));
  return { memoire: { ...memoire, echantillons: ech }, params, prior, bandes: BANDES.map((b) => map.get(b[0])).filter((x): x is BandeProfil => !!x), courbe };
}

/** Ajoute (ou remplace, à identifiant égal) un échantillon : le modèle est ensuite réappris. */
export function entrainer(m: ModeleIA, e: Echantillon): ModeleIA {
  const reste = m.memoire.echantillons.filter((x) => x.id !== e.id);
  // erreur du modèle AVANT d'apprendre ce cas : mesure honnête de la progression
  let ech = e;
  if (e.releves && e.releves.length >= 3 && (e.estime === undefined || e.estime === null)) {
    const avant = apprendre({ ...m.memoire, echantillons: reste });
    const est = estimer(e.releves, { params: avant.params, prior: avant.prior });
    if (est) ech = { ...e, estime: { lat: est.lat, lon: est.lon, rayon68: est.rayon68 }, erreurM: Math.round(distM(est.lat, est.lon, e.lat, e.lon)) };
  }
  return apprendre({ ...m.memoire, majLe: new Date().toISOString(), echantillons: [...reste, ech] });
}

/** Fusion de deux mémoires (union des échantillons par identifiant, le plus récent l'emporte). */
export function fusionner(a: MemoireIA, b: MemoireIA): MemoireIA {
  const map = new Map<string, Echantillon>();
  for (const e of [...a.echantillons, ...b.echantillons]) { const o = map.get(e.id); if (!o || e.at >= o.at) map.set(e.id, e); }
  return { schema: 1, creeLe: a.creeLe < b.creeLe ? a.creeLe : b.creeLe, majLe: a.majLe > b.majLe ? a.majLe : b.majLe, echantillons: [...map.values()] };
}

/** Type d'équipement le plus probable pour des fréquences données, d'après les cas déjà démantelés. */
export function typesProbables(m: ModeleIA, freqs: number[]): { type: string; p: number }[] {
  const tot: Record<string, number> = {};
  for (const f of freqs) { const b = m.bandes.find((x) => x.bande === bandeDe(f)); if (b) for (const [t, c] of Object.entries(b.types)) tot[t] = (tot[t] ?? 0) + c / b.total; }
  const s = Object.values(tot).reduce((x, y) => x + y, 0);
  return Object.entries(tot).map(([type, v]) => ({ type, p: s ? v / s : 0 })).sort((a, b) => b.p - a.p);
}

export const memoireValide = (o: unknown): o is MemoireIA => !!o && typeof o === 'object' && (o as MemoireIA).schema === 1 && Array.isArray((o as MemoireIA).echantillons);
export type { Estimation };
