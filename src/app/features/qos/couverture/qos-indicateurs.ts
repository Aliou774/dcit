import { OPS, TECHS } from './couv.models';
import { norm } from './carte-engine';
const low = (s: string) => norm(s).toLowerCase();

export const SERVICES = ['VOIX', 'SMS', 'WEB', 'STREAMING', 'DOWNLOAD', 'UPLOAD'] as const;
export type Service = (typeof SERVICES)[number];
export const SERVICE_LIB: Record<Service, string> = { VOIX: 'Voix', SMS: 'SMS', WEB: 'Navigation web', STREAMING: 'Streaming vidéo', DOWNLOAD: 'Téléchargement (10 Mo)', UPLOAD: 'Envoi (2 Mo)' };
export type Resultat = 'OK' | 'BLOCAGE' | 'COUPURE' | 'ECHEC';

/** Un test unitaire de qualité de service. */
export interface Test { op: string; tech: string; service: Service; res: Resultat; d: number | null; c: number | null; mos: number | null; lat: number | null; lon: number | null; date: string }

/** Indicateur de l'annexe I de la Décision ARTP n°2021-002. */
export interface IndDef { id: string; service: Service; libelle: string; seuil: number; sens: 'min' | 'max'; strict?: boolean; delai?: number; unite: '%' | ''; techs: string[] }
const VX = ['2G', '3G', '4G'], DX = ['3G', '4G'];
export const IND_NORME: IndDef[] = [
  { id: 'voix_blocage', service: 'VOIX', libelle: 'Taux de blocage', seuil: 2, sens: 'max', unite: '%', techs: VX },
  { id: 'voix_coupure', service: 'VOIX', libelle: 'Taux de coupure', seuil: 2, sens: 'max', strict: true, unite: '%', techs: VX },
  { id: 'voix_reussi', service: 'VOIX', libelle: 'Communications réussies (120 s)', seuil: 98, sens: 'min', unite: '%', techs: VX },
  { id: 'voix_etab', service: 'VOIX', libelle: 'Établissement', seuil: 98, sens: 'min', delai: 15, unite: '%', techs: VX },
  { id: 'voix_mos', service: 'VOIX', libelle: 'MOS moyen', seuil: 3, sens: 'min', unite: '', techs: VX },
  { id: 'sms_recu', service: 'SMS', libelle: 'SMS reçu', seuil: 98, sens: 'min', delai: 15, unite: '%', techs: VX },
  { id: 'web', service: 'WEB', libelle: 'Pages chargées', seuil: 98, sens: 'min', delai: 10, unite: '%', techs: DX },
  { id: 'stream', service: 'STREAMING', libelle: 'Vidéo lancée', seuil: 95, sens: 'min', delai: 15, unite: '%', techs: DX },
  { id: 'dl_conn', service: 'DOWNLOAD', libelle: 'Connexion', seuil: 95, sens: 'min', delai: 10, unite: '%', techs: DX },
  { id: 'dl_ok', service: 'DOWNLOAD', libelle: 'Téléchargement réussi', seuil: 97, sens: 'min', delai: 120, unite: '%', techs: DX },
  { id: 'ul_conn', service: 'UPLOAD', libelle: 'Connexion', seuil: 95, sens: 'min', delai: 10, unite: '%', techs: DX },
  { id: 'ul_ok', service: 'UPLOAD', libelle: 'Envoi réussi', seuil: 97, sens: 'min', delai: 120, unite: '%', techs: DX },
];
const KEY = 'artp.qos.indicateurs';
export function chargerInd(): IndDef[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Record<string, [number, number | null]> | null; if (v) return IND_NORME.map((d) => ({ ...d, seuil: v[d.id]?.[0] ?? d.seuil, delai: v[d.id]?.[1] ?? d.delai })); } catch { /* valeurs de la norme */ }
  return IND_NORME.map((d) => ({ ...d }));
}
export const sauverInd = (l: IndDef[]) => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(l.map((d) => [d.id, [d.seuil, d.delai ?? null]])))); } catch { /* stockage indisponible */ } };

export interface Val { v: number | null; n: number; ok: boolean | null }
const part = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
export function mesurer(d: IndDef, t: Test[]): Val {
  const n = t.length; let v: number | null = null, base = n;
  const dl = d.delai ?? 0;
  switch (d.id) {
    case 'voix_blocage': v = part(t.filter((x) => x.res === 'BLOCAGE').length, n); break;
    case 'voix_coupure': base = t.filter((x) => x.res !== 'BLOCAGE').length; v = part(t.filter((x) => x.res === 'COUPURE').length, base); break;
    case 'voix_reussi': v = part(t.filter((x) => x.res === 'OK').length, n); break;
    case 'voix_etab': { const e = t.filter((x) => x.res !== 'BLOCAGE' && x.d !== null); base = e.length; v = part(e.filter((x) => x.d! < dl).length, base); break; }
    case 'voix_mos': { const m = t.filter((x) => x.mos !== null); base = m.length; v = base ? Math.round((m.reduce((s, x) => s + x.mos!, 0) / base) * 100) / 100 : null; break; }
    case 'dl_conn': case 'ul_conn': { const e = t.filter((x) => x.c !== null); base = e.length; v = part(e.filter((x) => x.c! < dl).length, base); break; }
    default: v = part(t.filter((x) => x.res === 'OK' && x.d !== null && x.d < dl).length, n);
  }
  const ok = v === null ? null : d.sens === 'min' ? v >= d.seuil : d.strict ? v < d.seuil : v <= d.seuil;
  return { v, n: base, ok };
}

const ALIAS: Record<string, string[]> = {
  op: ['operateur', 'operator', 'reseau', 'opco'], tech: ['technologie', 'tech', 'techno', 'rat', 'generation'], service: ['service', 'type', 'test', 'type de test'],
  res: ['resultat', 'result', 'statut', 'status', 'succes', 'success', 'etat'], d: ['duree_s', 'duree', 'delai', 'delai_s', 'temps', 'time', 'duration'],
  c: ['connexion_s', 'connexion', 'connect_s', 'connection_time'], mos: ['mos'], lat: ['latitude', 'lat'], lon: ['longitude', 'lon', 'lng', 'long'], date: ['date', 'horodatage', 'timestamp', 'datetime'],
};
const num = (x: unknown): number | null => { if (x === null || x === undefined || x === '') return null; const n = typeof x === 'number' ? x : parseFloat(String(x).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const opDe = (s: string) => { const n = low(s); return n.includes('orange') || n.includes('sonatel') ? 'Orange' : n.includes('yas') || n.includes('free') || n.includes('tigo') ? 'Yas' : n.includes('expresso') || n.includes('sudatel') ? 'Expresso' : s.trim(); };
const techDe = (s: string) => { const m = /([2-5])\s*g/i.exec(s) ?? /^([2-5])$/.exec(s.trim()); return m ? m[1] + 'G' : s.trim().toUpperCase(); };
const serviceDe = (s: string): Service | null => {
  const n = low(s);
  if (/voix|voice|appel|call|^cs/.test(n)) return 'VOIX'; if (/sms/.test(n)) return 'SMS'; if (/web|http|nav/.test(n)) return 'WEB';
  if (/stream|video|youtube/.test(n)) return 'STREAMING'; if (/down|telech|^dl|ftp_?get/.test(n)) return 'DOWNLOAD'; if (/up|envoi|^ul|ftp_?put/.test(n)) return 'UPLOAD'; return null;
};
const resDe = (x: unknown): Resultat => {
  const n = low(String(x ?? ''));
  if (/bloc|setup|failed_setup|not_established/.test(n)) return 'BLOCAGE'; if (/coup|drop|cut/.test(n)) return 'COUPURE';
  if (n === '1' || n === 'true' || /^(ok|reussi|succes|success|completed|oui|yes)/.test(n)) return 'OK'; return 'ECHEC';
};

export interface Lecture { tests: Test[]; lignes: number; ignorees: number; colonnes: string[]; manquantes: string[] }
/** Convertit des lignes tabulaires (en-têtes libres) en tests normalisés. */
export function lireTests(rows: Record<string, unknown>[]): Lecture {
  const cles = rows.length ? Object.keys(rows[0]) : []; const nk = new Map(cles.map((k) => [low(k).replace(/\s+/g, '_'), k]));
  const col = (a: string[]) => { for (const x of a) { const k = nk.get(x.replace(/\s+/g, '_')); if (k) return k; } return undefined; };
  const C = Object.fromEntries(Object.entries(ALIAS).map(([k, a]) => [k, col(a)])) as Record<string, string | undefined>;
  const manquantes = (['op', 'tech', 'service', 'res'] as const).filter((k) => !C[k]).map((k) => ({ op: 'operateur', tech: 'technologie', service: 'service', res: 'resultat' })[k]);
  const tests: Test[] = []; let ignorees = 0;
  if (!manquantes.length) for (const r of rows) {
    const s = serviceDe(String(r[C['service']!] ?? '')); const tech = techDe(String(r[C['tech']!] ?? '')); const op = opDe(String(r[C['op']!] ?? ''));
    if (!s || !op || !/^[2-5]G$/.test(tech)) { ignorees++; continue; }
    tests.push({ op, tech, service: s, res: resDe(r[C['res']!]), d: C['d'] ? num(r[C['d']]) : null, c: C['c'] ? num(r[C['c']]) : null, mos: C['mos'] ? num(r[C['mos']]) : null, lat: C['lat'] ? num(r[C['lat']]) : null, lon: C['lon'] ? num(r[C['lon']]) : null, date: C['date'] ? String(r[C['date']] ?? '') : '' });
  }
  return { tests, lignes: rows.length, ignorees, colonnes: cles, manquantes };
}
export const MODELE_CSV = 'operateur;technologie;service;resultat;duree_s;connexion_s;mos;latitude;longitude;date\nOrange;4G;VOIX;OK;4,2;;3,8;14,7167;-17,4677;2026-12-01 09:15\nYas;3G;WEB;OK;3,1;;;14,69;-17,44;2026-12-01 09:20\nExpresso;4G;DOWNLOAD;OK;38;1,2;;14,71;-17,45;2026-12-01 09:25\n';
export { OPS, TECHS };

/** Lecture d'un CSV (séparateur « ; », tabulation ou « , », champs entre guillemets). */
export function lireCsv(txt: string): Record<string, unknown>[] {
  txt = txt.replace(/^\ufeff/, ''); const l1 = txt.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].reduce((a, c) => (l1.split(c).length > l1.split(a).length ? c : a), ',');
  const rows: string[][] = []; let cur: string[] = [], f = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { cur.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; cur.push(f); f = ''; if (cur.some((x) => x !== '')) rows.push(cur); cur = []; }
    else f += ch;
  }
  cur.push(f); if (cur.some((x) => x !== '')) rows.push(cur);
  const [h, ...r] = rows; return h ? r.map((x) => Object.fromEntries(h.map((k, i) => [k.trim(), x[i] ?? '']))) : [];
}
