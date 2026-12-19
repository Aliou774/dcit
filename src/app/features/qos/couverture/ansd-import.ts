import * as XLSX from 'xlsx-js-style';
import { AnsdData } from './couv.models';

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const num = (v: unknown): number | null => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : n; };
const txt = (v: unknown) => String(v ?? '').trim();

export interface ImportAnsd { data: AnsdData; ignorees: number; lignes: number }

/**
 * Lit le fichier « Listes de localités » de l'ANSD (Excel) : colonnes REGION, DEPARTEMENT, COMMUNE, QUARTIERS/VILLAGES/HAMEAUX,
 * TYPE, MILIEU, POPULATION, LATITUDE, LONGITUDE, SONATEL, YAS, EXPRESSO (reconnues par leur intitulé, dans n'importe quel ordre).
 * Les lignes sans population ou sans coordonnées sont écartées et comptées.
 */
export function lireAnsd(buf: ArrayBuffer, nomFichier: string): ImportAnsd {
  const wb = XLSX.read(buf, { type: 'array' });
  let best: { rows: unknown[][]; col: Record<string, number>; h: number } | null = null;
  for (const sn of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sn], { header: 1, raw: true, defval: null, blankrows: false });
    for (let h = 0; h < Math.min(10, rows.length); h++) {
      const col: Record<string, number> = {};
      (rows[h] ?? []).forEach((c, j) => {
        const k = norm(c);
        if (/^region/.test(k)) col['reg'] ??= j; else if (/^departement/.test(k)) col['dep'] ??= j; else if (/^commune/.test(k)) col['com'] ??= j;
        else if (/quartier|village|hameau/.test(k)) col['nom'] ??= j; else if (/^type/.test(k)) col['typ'] ??= j; else if (/^milieu/.test(k)) col['mil'] ??= j;
        else if (/^population/.test(k)) col['pop'] ??= j; else if (/^latitude/.test(k)) col['lat'] ??= j; else if (/^longitude/.test(k)) col['lon'] ??= j;
        else if (/sonatel|orange/.test(k)) col['son'] ??= j; else if (/^yas/.test(k)) col['yas'] ??= j; else if (/expresso/.test(k)) col['exp'] ??= j;
      });
      if (['reg', 'dep', 'com', 'nom', 'pop', 'lat', 'lon'].every((k) => k in col) && (!best || Object.keys(col).length > Object.keys(best.col).length)) best = { rows: rows.slice(h + 1), col, h };
    }
  }
  if (!best) throw new Error('Colonnes introuvables : le fichier doit contenir REGION, DEPARTEMENT, COMMUNE, QUARTIERS/VILLAGES/HAMEAUX, POPULATION, LATITUDE et LONGITUDE.');
  const { col } = best;
  const L: { reg: string; dep: string; com: string; nom: string; typ: number; urb: number; pop: number; lat: number; lon: number; s: number; y: number; e: number }[] = [];
  let ign = 0;
  const types = ['VILLAGE', 'HAMEAU', 'QUARTIER'];
  const b = (r: unknown[], k: string) => (k in col ? (num(r[col[k]]) === 1 || /^(1|oui|ok|x)$/i.test(txt(r[col[k]])) ? 1 : 0) : 0);
  for (const r of best.rows) {
    if (!r || r.every((v) => v === null || v === '')) continue;
    const pop = num(r[col['pop']]), lat = num(r[col['lat']]), lon = num(r[col['lon']]);
    if (pop === null || lat === null || lon === null || !(lat > 11 && lat < 18 && lon > -19 && lon < -10)) { ign++; continue; }
    const t = txt(col['typ'] !== undefined ? r[col['typ']] : '').toUpperCase();
    L.push({ reg: txt(r[col['reg']]), dep: txt(r[col['dep']]), com: txt(r[col['com']]), nom: txt(r[col['nom']]), typ: Math.max(0, types.indexOf(t)), urb: /^urb/i.test(txt(col['mil'] !== undefined ? r[col['mil']] : '')) ? 1 : 0,
      pop: Math.round(pop), lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5, s: b(r, 'son'), y: b(r, 'yas'), e: b(r, 'exp') });
  }
  if (L.length < 100) throw new Error(`Seulement ${L.length} localités exploitables : le fichier ne ressemble pas à la liste ANSD.`);
  const regions = [...new Set(L.map((x) => x.reg))].sort();
  const dk = [...new Set(L.map((x) => x.dep + '|' + x.reg))].sort();
  const ck = [...new Set(L.map((x) => x.com + '|' + x.dep + '|' + x.reg))].sort();
  const ri = new Map(regions.map((r, i) => [r, i])), di = new Map(dk.map((d, i) => [d, i])), ci = new Map(ck.map((c, i) => [c, i]));
  const data: AnsdData = {
    v: 1, source: `ANSD — ${nomFichier}`, n: L.length, ecartees: ign, regions,
    depts: dk.map((d) => { const [n, r] = d.split('|'); return [n, ri.get(r) as number]; }),
    communes: ck.map((c) => { const [n, d, r] = c.split('|'); return [n, di.get(d + '|' + r) as number]; }),
    types, nom: L.map((x) => x.nom), commune: L.map((x) => ci.get(x.com + '|' + x.dep + '|' + x.reg) as number), type: L.map((x) => x.typ), urbain: L.map((x) => x.urb),
    pop: L.map((x) => x.pop), lat: L.map((x) => x.lat), lon: L.map((x) => x.lon), sonatel: L.map((x) => x.s), yas: L.map((x) => x.y), expresso: L.map((x) => x.e),
  } as AnsdData;
  return { data, ignorees: ign, lignes: best.rows.length };
}
