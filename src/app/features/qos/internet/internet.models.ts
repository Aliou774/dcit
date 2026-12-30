import * as XLSX from 'xlsx-js-style';

export type Svc = 'web' | 'dl' | 'ul';
export type Carte = 'web' | 'dl' | 'ul' | 'ddl' | 'dul';
export const CARTES: { id: Carte; svc: Svc; lib: string; coul: string }[] = [
  { id: 'web', svc: 'web', lib: 'Navigation web', coul: '#2f8cf4' },
  { id: 'dl', svc: 'dl', lib: 'Téléchargement', coul: '#3fae49' },
  { id: 'ul', svc: 'ul', lib: 'Envoi', coul: '#f59a0c' },
  { id: 'ddl', svc: 'dl', lib: 'Débit descendant', coul: '#12a3b4' },
  { id: 'dul', svc: 'ul', lib: 'Débit montant', coul: '#7860d6' },
];

/** Mesure de drive test : `brut` = temps de chargement (s) pour le web, débit tel que dans le fichier sinon. */
export interface Mes { svc: Svc; op: string; lat: number; lon: number; t: number; ok: boolean | null; brut: number | null; zone: string; ref: string; fic: string }
export interface Fic { cle: string; nom: string; web: number; dl: number; ul: number; ops: string[]; mes: Mes[] }

export interface Legende {
  seuilWeb: number; ok: string; ko: string; stop: string;
  deb: [number, number, number]; cdeb: [string, string, string, string];
  taux: [number, number, number]; ctaux: [string, string, string, string]; vide: string;
  tw: [number, number]; tt: [number, number]; cz: [string, string, string];
}
export const LEG_DEFAUT: Legende = {
  seuilWeb: 10, ok: '#2f9e6b', ko: '#c8323a', stop: '#9aa3b2',
  deb: [2, 5, 15], cdeb: ['#c8323a', '#e0822a', '#e8c83a', '#2f9e6b'],
  taux: [95, 80, 50], ctaux: ['#2f9e6b', '#e8c83a', '#e0822a', '#c8323a'], vide: '#cfd6e3',
  tw: [98, 95], tt: [97, 90], cz: ['#2f9e6b', '#e8c83a', '#c8323a'],
};

const low = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const num = (x: unknown): number | null => { if (x === null || x === undefined || x === '') return null; const n = typeof x === 'number' ? x : parseFloat(String(x).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const opDe = (s: string) => { const n = low(s); return n.includes('orange') || n.includes('sonatel') ? 'Orange' : n.includes('yas') || n.includes('free') || n.includes('tigo') ? 'Yas' : n.includes('expresso') || n.includes('sudatel') ? 'Expresso' : s.trim(); };
const svcDe = (nom: string): Svc | null => { const n = low(nom); return /web|navig|brows/.test(n) ? 'web' : /down|telech|^dl/.test(n) ? 'dl' : /^up|envoi|^ul/.test(n) ? 'ul' : null; };

function dateDe(x: unknown): number {
  if (typeof x === 'number') return Math.round((x - 25569) * 86400000);
  const m = /^(\d{1,4})[\/-](\d{1,2})[\/-](\d{1,4})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?/.exec(String(x ?? '').trim());
  if (!m) return 0;
  let [a, b, c] = [+m[1], +m[2], +m[3]]; let an: number, mo: number, j: number;
  if (a > 31) { an = a; mo = b; j = c; } else if (a > 12) { j = a; mo = b; an = c; } else { mo = a; j = b; an = c; }
  return new Date(an, mo - 1, j, +m[4], +m[5], +(m[6] ?? 0), Math.round(+('0.' + (m[7] ?? '0')) * 1000)).getTime();
}
const issue = (x: unknown): boolean | null => { const n = low(String(x ?? '')); if (/stop|interromp|abort|cancel/.test(n)) return null; if (/succ|reussi|ok|true|^1$/.test(n)) return true; return false; };

const opFichier = (nom: string) => { const n = opDe(nom); return ['Orange', 'Yas', 'Expresso'].includes(n) ? n : ''; };
export interface Lu { fic: Fic; diag: string }
/** Lit un classeur de drive test (feuilles Web, Download, Upload). */
export function lireClasseur(buf: ArrayBuffer, nom: string, taille: number): Lu {
  const wb = XLSX.read(buf, { type: 'array' });
  const mes: Mes[] = []; const diag: string[] = []; const opNom = opFichier(nom);
  for (const sh of wb.SheetNames) {
    const svc = svcDe(sh); if (!svc) { diag.push(`« ${sh} » : feuille non reconnue`); continue; }
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sh], { defval: null, raw: true });
    if (!rows.length) { diag.push(`« ${sh} » : vide`); continue; }
    const cles = Object.keys(rows[0]); const col = (re: RegExp) => cles.find((k) => re.test(low(k)));
    const cLat = col(/^lat/), cLon = col(/^lon/), cDate = col(/date|horodat/), cOp = col(/operat|operateur|reseau/), cRef = col(/referen|campagn/), cZone = col(/^zone/);
    const cOut = col(/outcome|resultat/);
    const cVal = svc === 'web' ? (col(/page.?load|chargement|load/) ?? col(/duree|duration|delai|delay/)) : col(/throughput|debit/);
    const manque = [!cLat && 'latitude', !cLon && 'longitude', !cVal && (svc === 'web' ? 'temps de chargement' : 'débit')].filter(Boolean);
    if (manque.length) { diag.push(`« ${sh} » : colonne absente (${manque.join(', ')})`); continue; }
    let n = 0;
    for (const r of rows) {
      const lat = num(r[cLat!]), lon = num(r[cLon!]); if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) continue;
      const brut = num(r[cVal!]);
      const ok = cOut ? issue(r[cOut]) : svc === 'web' ? null : brut !== null;
      if (svc === 'web' && brut === null && ok !== false) continue;
      const o = cOp ? opDe(String(r[cOp] ?? '')) : ''; const op = o || opNom || 'Non identifié';
      mes.push({ svc, op, lat, lon, t: cDate ? dateDe(r[cDate]) : 0, ok, brut, zone: String(cZone ? r[cZone] ?? '' : ''), ref: String(cRef ? r[cRef] ?? '' : ''), fic: nom }); n++;
    }
    if (!n) diag.push(`« ${sh} » : aucune ligne avec position valide`);
  }
  const fic: Fic = { cle: nom + '|' + taille, nom, web: 0, dl: 0, ul: 0, ops: [], mes };
  return { fic: resume(fic), diag: diag.join(' ; ') };
}
export function resume(f: Fic): Fic {
  f.web = f.dl = f.ul = 0; const ops = new Set<string>();
  for (const m of f.mes) { f[m.svc]++; ops.add(m.op); }
  f.ops = [...ops]; return f;
}

export const webOk = (m: Mes, seuil: number): boolean => m.brut !== null && m.ok !== false && m.brut <= seuil;
export const valeur = (m: Mes, f: number): number | null => (m.brut === null ? null : m.svc === 'web' ? m.brut : m.brut / f);
export const facteurAuto = (ms: Mes[]): number => {
  const v = ms.filter((m) => m.svc !== 'web' && m.brut !== null).map((m) => m.brut!).sort((a, b) => a - b);
  return v.length && v[Math.floor(v.length / 2)] > 500 ? 1000 : 1;
};

export function classeDeb(v: number, l: Legende): number { return v < l.deb[0] ? 0 : v <= l.deb[1] ? 1 : v <= l.deb[2] ? 2 : 3; }
export function classeTaux(v: number, l: Legende): number { return v >= l.taux[0] ? 0 : v >= l.taux[1] ? 1 : v >= l.taux[2] ? 2 : 3; }
export const libDeb = (l: Legende): string[] => [`Débit inférieur à ${l.deb[0]} Mbit/s`, `Débit compris entre ${l.deb[0]} et ${l.deb[1]} Mbit/s`, `Débit compris entre ${l.deb[1]} et ${l.deb[2]} Mbit/s`, `Débit supérieur à ${l.deb[2]} Mbit/s`];
export const libTaux = (l: Legende): string[] => [`≥ ${l.taux[0]} %`, `${l.taux[1]} à ${l.taux[0]} %`, `${l.taux[2]} à ${l.taux[1]} %`, `< ${l.taux[2]} %`];

export interface Ind { v: number | null; n: number; unite: '%' | 'Mbit/s' }
/** Indicateur d'une carte sur un ensemble de mesures (déjà filtré). */
export function indicateur(c: Carte, ms: Mes[], l: Legende, f: number): Ind {
  const s = ms.filter((m) => m.svc === CARTES.find((x) => x.id === c)!.svc);
  if (c === 'web') return { v: s.length ? (s.filter((m) => webOk(m, l.seuilWeb)).length / s.length) * 100 : null, n: s.length, unite: '%' };
  if (c === 'dl' || c === 'ul') { const e = s.filter((m) => m.ok !== null); return { v: e.length ? (e.filter((m) => m.ok).length / e.length) * 100 : null, n: e.length, unite: '%' }; }
  const d = s.filter((m) => m.ok && m.brut !== null).map((m) => m.brut! / f);
  return { v: d.length ? d.reduce((a, b) => a + b, 0) / d.length : null, n: d.length, unite: 'Mbit/s' };
}
export const mediane = (v: number[]): number | null => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

const KEY_LEG = 'artp.qos.internet.leg';
export function chargerLeg(): Legende { try { const v = JSON.parse(localStorage.getItem(KEY_LEG) ?? 'null') as Legende | null; if (v?.deb && v.cdeb && v.taux) return { ...LEG_DEFAUT, ...v }; } catch { /* défaut */ } return { ...LEG_DEFAUT, deb: [...LEG_DEFAUT.deb], cdeb: [...LEG_DEFAUT.cdeb], taux: [...LEG_DEFAUT.taux], ctaux: [...LEG_DEFAUT.ctaux] } as Legende; }
export function sauverLeg(l: Legende) { try { localStorage.setItem(KEY_LEG, JSON.stringify(l)); } catch { /* indisponible */ } }

export interface Dict { ops: string[]; zones: string[]; refs: string[]; fics: string[] }
export const STRIDE = 10;
/** Encodage à plat (Firestore n'accepte pas les tableaux imbriqués) : svc, opérateur, lat, lon, date, issue, brut, zone, référence, fichier. */
export function encoder(ms: Mes[]): { dict: Dict; flat: number[] } {
  const d: Dict = { ops: [], zones: [], refs: [], fics: [] }; const ix = (l: string[], v: string) => { const i = l.indexOf(v); if (i >= 0) return i; l.push(v); return l.length - 1; };
  const flat: number[] = []; const S: Svc[] = ['web', 'dl', 'ul'];
  for (const m of ms) flat.push(S.indexOf(m.svc), ix(d.ops, m.op), Math.round(m.lat * 1e6) / 1e6, Math.round(m.lon * 1e6) / 1e6, m.t, m.ok === null ? -1 : m.ok ? 1 : 0, m.brut === null ? -1 : m.brut, ix(d.zones, m.zone), ix(d.refs, m.ref), ix(d.fics, m.fic));
  return { dict: d, flat };
}
export function decoder(d: Dict, v: number[]): Mes[] {
  const S: Svc[] = ['web', 'dl', 'ul']; const out: Mes[] = [];
  for (let i = 0; i + STRIDE <= v.length; i += STRIDE) out.push({ svc: S[v[i]], op: d.ops[v[i + 1]], lat: v[i + 2], lon: v[i + 3], t: v[i + 4], ok: v[i + 5] < 0 ? null : v[i + 5] === 1, brut: v[i + 6] < 0 ? null : v[i + 6], zone: d.zones[v[i + 7]] ?? '', ref: d.refs[v[i + 8]] ?? '', fic: d.fics[v[i + 9]] ?? '' });
  return out;
}
