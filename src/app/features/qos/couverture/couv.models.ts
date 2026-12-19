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

/** Règles de statut des localités (RF-D2) : paramétrables, valeurs par défaut à confirmer avec la réglementation. */
export interface Seuils { seuil: Record<string, number>; pct: number; minN: number }
export const DEFAULT_SEUILS: Seuils = { seuil: { '2G': -95, '3G': -105, '4G': -110, '5G': -110 }, pct: 80, minN: 3 };

/** Ligne agrégée : une localité ANSD, un opérateur, une technologie. `h` = [niveau en dBm arrondi, nombre de mesures, …]. */
export interface LocRow { l: number; o: number; t: number; n: number; h: number[] }

export interface QualiteImport {
  lignesLues: number; valides: number; sansPosition: number; sansSignal: number; doublons: number; completees: number;
  horsSenegal: number; rattachees: number; horsRayon: number;
  alertes: string[];
}
export interface ResumeOpTech { o: number; t: number; n: number; h: number[] }
export interface Campagne {
  id: string; nom: string; uid: string; ownerName: string; createdAt: string; rayonKm: number;
  fichiers: string[]; ops: string[]; techs: string[]; periode: [string, string] | null; qualite: QualiteImport;
  resume: ResumeOpTech[]; nLignes: number;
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
  return { statut: row.n < p.minN ? 'NON_CONCLUANTE' : pct >= p.pct ? 'COUVERTE' : 'NON_COUVERTE', pct, moy: f.moy };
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
