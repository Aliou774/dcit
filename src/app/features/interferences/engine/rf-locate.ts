/**
 * Localisation d'une source de brouillage à partir de relevés « niveau de signal + position » pris avec un analyseur de spectre.
 *
 * Modèle de propagation : P(d) = P0 − 10·n·log10(d). Pour chaque position candidate, P0 est calculé au mieux
 * (moindres carrés) et l'écart restant mesure la plausibilité de la position (bruit de mesure ≈ 6 dB, effet de masque
 * compris). L'exposant n est celui appris par le modèle IA à partir des démantèlements précédents ; sans apprentissage,
 * plusieurs valeurs sont essayées. L'estimation combine la vraisemblance des mesures et la connaissance accumulée
 * (positions des sources déjà démantelées), puis corrige le biais moyen observé sur les cas passés.
 */
export interface Releve { id: string; lat: number; lon: number; niveau: number; freqMHz?: number | null; label?: string; at?: string }
export interface ParamsIA { n: number | null; nEcart: number; nEch: number; sigma: number; biaisLat: number; biaisLon: number; biaisEch: number; erreurMed: number | null; reussites: number; taux: number | null }
export interface PriorPoint { lat: number; lon: number; w: number }
/** Position proposée par le réseau de neurones entraîné sur des relevés d'analyseur, et son incertitude (m). */
export interface PointReseau { lat: number; lon: number; sigma: number }
export interface Contexte { params?: ParamsIA | null; prior?: PriorPoint[]; poidsPrior?: number; reseau?: PointReseau | null }
export interface Estimation {
  lat: number; lon: number;
  /** Rayon (m) qui contient la source avec une probabilité d'environ 68 %. */
  rayon68: number; rayon95: number;
  n: number; p0: number; residuDb: number;
  confiance: 'Faible' | 'Moyenne' | 'Bonne' | 'Très bonne';
  scoreConfiance: number;
  avertissements: string[];
  /** Grille de probabilité normalisée (0..1) pour l'affichage. */
  grille: { lat: number; lon: number; p: number }[];
  appris: { exposant: boolean; biais: boolean; prior: boolean; nEch: number; reseau?: boolean };
}

const R = 110574;
const rl = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);
export const distM = (la1: number, lo1: number, la2: number, lo2: number) => Math.hypot((lo2 - lo1) * rl((la1 + la2) / 2), (la2 - la1) * R);
const N_ESSAIS = [2, 2.5, 3, 3.5, 4];

export function estimer(rel: Releve[], ctx: Contexte = {}): Estimation | null {
  const pts = rel.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon) && Number.isFinite(r.niveau));
  if (pts.length < 3) return null;
  const avert: string[] = [];
  const la0 = pts.reduce((s, r) => s + r.lat, 0) / pts.length, lo0 = pts.reduce((s, r) => s + r.lon, 0) / pts.length;
  const xy = pts.map((r) => ({ x: (r.lon - lo0) * rl(la0), y: (r.lat - la0) * R, p: r.niveau }));
  const ext = Math.max(...xy.map((a) => Math.hypot(a.x, a.y)), 50);
  const niv = xy.map((a) => a.p);
  const spread = Math.max(...niv) - Math.min(...niv);
  if (spread < 4) avert.push('Les niveaux relevés varient très peu (moins de 4 dB) : la source est probablement éloignée ou les relevés trop rapprochés. Espacez les points de mesure et recherchez le sens où le niveau augmente.');
  // colinéarité : surface du plus grand triangle
  let aire = 0;
  for (let i = 0; i < xy.length; i++) for (let j = i + 1; j < xy.length; j++) for (let k = j + 1; k < xy.length; k++)
    aire = Math.max(aire, Math.abs((xy[j].x - xy[i].x) * (xy[k].y - xy[i].y) - (xy[k].x - xy[i].x) * (xy[j].y - xy[i].y)) / 2);
  if (aire < 0.02 * ext * ext) avert.push('Les points de mesure sont presque alignés : la position est ambiguë de part et d\'autre de la ligne. Ajoutez des relevés sur un autre axe.');

  const marge = Math.max(600, 1.6 * ext);
  const pas = Math.max(15, (2 * marge) / 80);
  const sig = Math.max(3, ctx.params?.sigma ?? 6);
  const nAppris = ctx.params?.n ?? null;
  const appris = nAppris !== null && (ctx.params?.nEch ?? 0) >= 2;
  // exposant appris : on garde de la souplesse autour de lui (pénalité proportionnelle à l'écart observé entre sites)
  const ns = appris ? [nAppris! - 0.6, nAppris! - 0.3, nAppris!, nAppris! + 0.3, nAppris! + 0.6] : N_ESSAIS;
  const ecartN = Math.max(0.4, ctx.params?.nEcart ?? 0.6);
  const prior = ctx.prior ?? [];
  const poidsPrior = prior.length ? (ctx.poidsPrior ?? Math.min(1, prior.length / 15)) : 0;
  const bw = 1800; // largeur du noyau des positions passées (m)
  // point du réseau de neurones, ramené dans le repère local
  const rx = ctx.reseau ? (ctx.reseau.lon - lo0) * rl(la0) : null, ry = ctx.reseau ? (ctx.reseau.lat - la0) * R : 0, rs = Math.max(60, ctx.reseau?.sigma ?? 300);

  const cells: { x: number; y: number; ll: number; n: number; p0: number }[] = [];
  for (let gx = -marge; gx <= marge; gx += pas) for (let gy = -marge; gy <= marge; gy += pas) {
    let best = { ll: -Infinity, n: ns[0], p0: 0 };
    const dl = xy.map((a) => Math.max(15, Math.hypot(a.x - gx, a.y - gy)));
    for (const n of ns) {
      let m = 0; for (let i = 0; i < xy.length; i++) m += xy[i].p + 10 * n * Math.log10(dl[i]);
      const p0 = m / xy.length;
      let sse = 0; for (let i = 0; i < xy.length; i++) { const e = xy[i].p - (p0 - 10 * n * Math.log10(dl[i])); sse += e * e; }
      const ll = -sse / (2 * sig * sig) - (appris ? ((n - nAppris!) ** 2) / (2 * ecartN * ecartN) : 0);
      if (ll > best.ll) best = { ll, n, p0 };
    }
    let lp = 0;
    if (poidsPrior > 0) {
      const lat = la0 + gy / R, lon = lo0 + gx / rl(la0);
      let dens = 0; for (const q of prior) { const d = distM(lat, lon, q.lat, q.lon); if (d < 6 * bw) dens += q.w * Math.exp(-(d * d) / (2 * bw * bw)); }
      lp = poidsPrior * Math.log(0.15 + dens / Math.max(1, prior.length) * 6);
    }
    if (rx !== null) { const dx = gx - rx, dy = gy - ry; lp += -(dx * dx + dy * dy) / (2 * rs * rs); }
    cells.push({ x: gx, y: gy, ll: best.ll + lp, n: best.n, p0: best.p0 });
  }
  const mx = Math.max(...cells.map((c) => c.ll));
  const w = cells.map((c) => Math.exp(c.ll - mx));
  const sw = w.reduce((s, v) => s + v, 0);
  let top = 0; w.forEach((v, i) => { if (v > w[top]) top = i; });
  // centre = moyenne pondérée autour du maximum (stable quand la vraisemblance est plate)
  let cx = 0, cy = 0, cs = 0;
  cells.forEach((c, i) => { if (Math.hypot(c.x - cells[top].x, c.y - cells[top].y) < 4 * pas + marge * 0.15) { cx += c.x * w[i]; cy += c.y * w[i]; cs += w[i]; } });
  cx /= cs; cy /= cs;
  const dist = cells.map((c, i) => ({ d: Math.hypot(c.x - cx, c.y - cy), p: w[i] / sw })).sort((a, b) => a.d - b.d);
  let acc = 0, r68 = dist[dist.length - 1].d, r95 = r68, got68 = false;
  for (const e of dist) { acc += e.p; if (!got68 && acc >= 0.68) { r68 = e.d; got68 = true; } if (acc >= 0.95) { r95 = e.d; break; } }
  r68 = Math.max(r68, pas); r95 = Math.max(r95, r68);

  let lat = la0 + cy / R, lon = lo0 + cx / rl(la0);
  const p = ctx.params;
  const biais = !!p && p.biaisEch >= 3;
  if (biais) { lat += p!.biaisLat; lon += p!.biaisLon; }
  const c0 = cells[top];
  const residu = Math.sqrt(-2 * sig * sig * (cells[top].ll - (poidsPrior > 0 ? 0 : 0)) / xy.length) || 0;
  const grille = cells.map((c, i) => ({ lat: la0 + c.y / R + (biais ? p!.biaisLat : 0), lon: lo0 + c.x / rl(la0) + (biais ? p!.biaisLon : 0), p: w[i] })).filter((g) => g.p > 0.1);
  const interieur = Math.hypot(cx, cy) <= ext * 1.05;
  if (!interieur) avert.push('La source estimée se trouve en dehors de la zone parcourue : rapprochez-vous de cette direction et prenez de nouveaux relevés pour confirmer.');
  let score = 55;
  score += Math.min(20, (pts.length - 3) * 4);
  score += Math.min(15, spread / 2);
  score -= Math.min(25, r68 / Math.max(ext, 100) * 20);
  score -= avert.length * 8;
  if (nAppris !== null && (p?.nEch ?? 0) >= 2) score += 8;
  score = Math.max(5, Math.min(97, score));
  return {
    lat, lon, rayon68: Math.round(r68), rayon95: Math.round(r95), n: c0.n, p0: c0.p0, residuDb: Math.round(residu * 10) / 10,
    confiance: score >= 80 ? 'Très bonne' : score >= 62 ? 'Bonne' : score >= 40 ? 'Moyenne' : 'Faible', scoreConfiance: Math.round(score),
    avertissements: avert, grille,
    appris: { exposant: nAppris !== null && (p?.nEch ?? 0) >= 2, biais, prior: poidsPrior > 0, nEch: p?.nEch ?? 0, reseau: !!ctx.reseau },
  };
}

/** Conseil de déplacement : direction vers laquelle le niveau croît (barycentre pondéré par le niveau relatif). */
export function directionConseillee(rel: Releve[]): { cap: number; texte: string } | null {
  if (rel.length < 2) return null;
  const la0 = rel.reduce((s, r) => s + r.lat, 0) / rel.length, lo0 = rel.reduce((s, r) => s + r.lon, 0) / rel.length;
  const mn = Math.min(...rel.map((r) => r.niveau));
  let vx = 0, vy = 0;
  for (const r of rel) { const w = r.niveau - mn + 0.5; vx += (r.lon - lo0) * rl(la0) * w; vy += (r.lat - la0) * R * w; }
  const cap = (Math.atan2(vx, vy) * 180 / Math.PI + 360) % 360;
  const c = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'][Math.round(cap / 45) % 8];
  return { cap, texte: `Le niveau est plus fort vers le ${c} (cap ${Math.round(cap)}°).` };
}
