/** Couverture et mesures de terrain : types communs (pages, store, worker). */
export type AnsdData = {
  v: number; source: string; n: number; ecartees: number;
  regions: string[]; depts: [string, number][]; communes: [string, number][]; types: string[];
  nom: string[]; commune: number[]; type: number[]; urbain: number[]; pop: number[]; lat: number[]; lon: number[];
  sonatel: number[]; yas: number[]; expresso: number[];
};

export const OPS = ['Orange', 'Yas', 'Expresso'] as const;
export type Op = (typeof OPS)[number];
/** Les colonnes du fichier ANSD portent le nom commercial historique (Sonatel = Orange). */
export const OP_ANSD: Record<Op, 'sonatel' | 'yas' | 'expresso'> = { Orange: 'sonatel', Yas: 'yas', Expresso: 'expresso' };
export const OP_COLOR: Record<string, string> = { Orange: '#f26b00', Yas: '#7a2aa5', Expresso: '#1c9a4a' };
export const TECHS = ['2G', '3G', '4G', '5G'] as const;

export type Statut = 'COUVERTE' | 'NON_COUVERTE' | 'NON_CONCLUANTE';
export const STATUT_LABEL: Record<Statut, string> = { COUVERTE: 'Couverte', NON_COUVERTE: 'Non couverte', NON_CONCLUANTE: 'Non concluante' };
export const STATUT_COLOR: Record<Statut, string> = { COUVERTE: '#2f9e6b', NON_COUVERTE: '#c8323a', NON_CONCLUANTE: '#8a96ab' };

/** Seuils de couverture de la Décision ARTP n°2021-002 (annexe II) : puissance minimale reçue et taux d'échantillons requis. */
export const ENVS = ['Indoor', 'Incar', 'Outdoor'] as const;
export type Env = (typeof ENVS)[number];
export const NORME_COUV: Record<Env, Record<string, { seuil: number; pct: number }>> = {
  Indoor: { '2G': { seuil: -75, pct: 75 }, '3G': { seuil: -90, pct: 70 }, '4G': { seuil: -75, pct: 60 }, '5G': { seuil: -75, pct: 60 } },
  Incar: { '2G': { seuil: -85, pct: 85 }, '3G': { seuil: -105, pct: 80 }, '4G': { seuil: -95, pct: 75 }, '5G': { seuil: -95, pct: 75 } },
  Outdoor: { '2G': { seuil: -102, pct: 95 }, '3G': { seuil: -115, pct: 90 }, '4G': { seuil: -118, pct: 85 }, '5G': { seuil: -118, pct: 85 } },
};
/** Niveaux de champ des cartes de couverture (annexe II, §3.1) : bornes basses, de « très bonne » à « acceptable ». */
export const NIVEAUX_CHAMP: Record<string, [number, number, number]> = { '2G': [-75, -85, -102], '3G': [-90, -105, -115], '4G': [-75, -95, -118] };

/** Règles de statut des localités (RF-D2) : seuil (dBm) et taux requis par technologie, selon l'environnement de mesure. */
export interface Seuils { env: Env; seuil: Record<string, number>; pct: Record<string, number>; minN: number }
export function seuilsNorme(env: Env): Seuils {
  const t = NORME_COUV[env]; const k = Object.keys(t);
  return { env, seuil: Object.fromEntries(k.map((x) => [x, t[x].seuil])), pct: Object.fromEntries(k.map((x) => [x, t[x].pct])), minN: 3 };
}
export const DEFAULT_SEUILS: Seuils = seuilsNorme('Incar');
const KEY_SEUILS = 'artp.qos.seuils2';
export function chargerSeuils(): Seuils {
  try { const v = JSON.parse(localStorage.getItem(KEY_SEUILS) ?? 'null') as Seuils | null; if (v?.env && v.seuil && typeof v.pct === 'object') return v; } catch { /* valeurs de la norme */ }
  return seuilsNorme('Incar');
}
export function sauverSeuils(v: Seuils): void { try { localStorage.setItem(KEY_SEUILS, JSON.stringify(v)); } catch { /* stockage indisponible */ } }

/** Ligne agrégée : une localité ANSD, un opérateur, une technologie. `h` = [niveau en dBm arrondi, nombre de mesures, …]. */
export interface LocRow { l: number; o: number; t: number; n: number; h: number[] }

export interface QualiteImport {
  lignesLues: number; valides: number; sansPosition: number; sansSignal: number; doublons: number; completees: number;
  horsSenegal: number; rattachees: number; horsRayon: number;
  alertes: string[];
}
export interface ResumeOpTech { o: number; t: number; n: number; h: number[] }
export interface DetailFichier { fichier: string; feuille: string; op: string; tech: string; lues: number; valides: number; doublons: number; debut: string; fin: string }
export interface Campagne {
  id: string; nom: string; uid: string; ownerName: string; createdAt: string; rayonKm: number;
  fichiers: string[]; ops: string[]; techs: string[]; periode: [string, string] | null; qualite: QualiteImport;
  resume: ResumeOpTech[]; nLignes: number; details?: DetailFichier[]; fusions?: string[];
  /** Références des fichiers (colonne « Reference ») ; leurs indices sont utilisés par `HexStat.r`. */
  refs?: string[];
  /** Version du regroupement par hexagone (absent : campagne importée avant cette fonction). */
  hexV?: number;
  /** Version des points : 2 = [lat, lon, opérateur, techno, dBm (2 décimales), jour, référence] ; absent = 5 valeurs (échantillon). */
  ptsV?: number;
}
/** Nombre de valeurs par point de mesure. */
export const PT = 7;

/**
 * Mesures regroupées par hexagone (5 km : identifiant « h… », 1 km : « d… »), par opérateur et technologie.
 * n = points ; ns = points avec un niveau de signal ; s = somme des niveaux (dBm) ; a / b = première et dernière date (jours depuis 1970) ;
 * r = masque des références de la campagne (bit k → `Campagne.refs[k]`).
 */
export interface HexStat { h: string; o: number; t: number; n: number; ns: number; s: number; a: number; b: number; r: number }

/** Légende des cartes de couverture radioélectrique (niveaux de champ, annexe II §3.1). */
export const CLASSES_SIGNAL = [
  { id: 'tb', libelle: 'Très bonne', couleur: '#1f9d55' },
  { id: 'b', libelle: 'Bonne', couleur: '#f2d21b' },
  { id: 'a', libelle: 'Acceptable', couleur: '#f08c2e' },
  { id: 'm', libelle: 'Mauvaise', couleur: '#d7263d' },
  { id: 'ps', libelle: 'Pas de signal', couleur: '#9aa4b5' },
] as const;
export type ClasseSignal = (typeof CLASSES_SIGNAL)[number];

/** Bornes de la technologie (la 5G suit les bornes 4G, faute de seuils propres). */
export const bornesSignal = (tech: string): [number, number, number] => NIVEAUX_CHAMP[tech] ?? NIVEAUX_CHAMP['4G'];

/** Classe d'un niveau moyen (dBm) ; `null` = aucun signal de l'opérateur mesuré. */
export function classeSignal(tech: string, dbm: number | null): ClasseSignal {
  if (dbm === null) return CLASSES_SIGNAL[4];
  const [tb, b, a] = bornesSignal(tech);
  return CLASSES_SIGNAL[dbm >= tb ? 0 : dbm >= b ? 1 : dbm >= a ? 2 : 3];
}

/** Lignes de légende : « ≥ -75 dBm », « -85 dBm ≤ X < -75 dBm »… comme dans le tableau des KPI de couverture. */
export function legendeSignal(tech: string): { c: string; l: string; i: string }[] {
  const [tb, b, a] = bornesSignal(tech);
  const C = CLASSES_SIGNAL;
  return [
    { c: C[0].couleur, l: C[0].libelle, i: `≥ ${tb} dBm` },
    { c: C[1].couleur, l: C[1].libelle, i: `${b} ≤ X < ${tb} dBm` },
    { c: C[2].couleur, l: C[2].libelle, i: `${a} ≤ X < ${b} dBm` },
    { c: C[3].couleur, l: C[3].libelle, i: `< ${a} dBm` },
    { c: C[4].couleur, l: C[4].libelle, i: 'Aucun signal mesuré' },
  ];
}

export function fromHist(h: number[]): { n: number; ok: (seuil: number) => number; moy: number } {
  let n = 0, s = 0;
  for (let i = 0; i < h.length; i += 2) { n += h[i + 1]; s += h[i] * h[i + 1]; }
  return { n, moy: n ? s / n : 0, ok: (seuil) => { let k = 0; for (let i = 0; i < h.length; i += 2) if (h[i] >= seuil) k += h[i + 1]; return k; } };
}

export function statutOf(row: { n: number; h: number[] }, tech: string, p: Seuils): { statut: Statut; pct: number; moy: number } {
  const f = fromHist(row.h);
  const th = p.seuil[tech] ?? -110;
  const pct = f.n ? (f.ok(th) / f.n) * 100 : 0;
  return { statut: row.n < p.minN ? 'NON_CONCLUANTE' : pct >= (p.pct[tech] ?? 80) ? 'COUVERTE' : 'NON_COUVERTE', pct, moy: f.moy };
}

export function mergeRows(a: LocRow[]): LocRow[] {
  const m = new Map<string, { r: LocRow; h: Map<number, number> }>();
  for (const r of a) {
    const k = `${r.l}|${r.o}|${r.t}`;
    let e = m.get(k);
    if (!e) { e = { r: { l: r.l, o: r.o, t: r.t, n: 0, h: [] }, h: new Map() }; m.set(k, e); }
    e.r.n += r.n;
    for (let i = 0; i < r.h.length; i += 2) e.h.set(r.h[i], (e.h.get(r.h[i]) ?? 0) + r.h[i + 1]);
  }
  return [...m.values()].map(({ r, h }) => ({ ...r, h: [...h].flat() }));
}
