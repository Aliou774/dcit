/// <reference lib="webworker" />
import * as XLSX from 'xlsx-js-style';
import type { DetailFichier, HexStat, LocRow, QualiteImport, ResumeOpTech } from './couv.models';
import { HEX, hexId } from './carte-engine';

export interface WorkerIn { files: { name: string; buffer: ArrayBuffer }[]; lat: number[]; lon: number[]; rayonKm: number }
export interface WorkerOut {
  type: 'progress' | 'done' | 'error'; msg?: string;
  result?: { ops: string[]; techs: string[]; qualite: QualiteImport; resume: ResumeOpTech[]; rows: LocRow[]; periode: [string, string] | null; fichiers: string[]; echantillon: number[]; nLignes: number; details: DetailFichier[]; fusions: string[]; hex: HexStat[]; refs: string[] };
}

const OP_ALIAS: [RegExp, string][] = [[/orange|sonatel/i, 'Orange'], [/yas|free|tigo/i, 'Yas'], [/expresso|sudatel/i, 'Expresso']];
const normOp = (v: unknown): string => { const s = String(v ?? '').trim(); if (!s) return ''; return OP_ALIAS.find(([r]) => r.test(s))?.[1] ?? s; };
const normTech = (v: unknown): string => { const m = /([2-5])\s*g/i.exec(String(v ?? '')); return m ? `${m[1]}G` : ''; };
const num = (v: unknown): number => (typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.').trim()));
const FIELDS: Record<string, RegExp> = {
  date: /^(date|horodatage|time)/i, lat: /^lat/i, lon: /^(lon|lng)/i, sig: /^(signal|niveau|rsrp|rscp|rxlev|level)/i,
  op: /^(oper|opér)/i, tech: /^(tech)/i, status: /^(status|etat|état)/i, ref: /^(r[ée]f[ée]rence|ref\b|campagne)/i,
};
const toDate = (v: unknown): number => {
  if (typeof v === 'number') return Math.round((v - 25569) * 86400000);
  const s = String(v ?? ''); const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (m) return Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5], +(m[6] ?? 0));
  const t = Date.parse(s); return Number.isNaN(t) ? NaN : t;
};

addEventListener('message', (ev: MessageEvent<WorkerIn>) => {
  const post = (m: WorkerOut) => postMessage(m);
  try {
    const { files, lat, lon, rayonKm } = ev.data;
    // grille de recherche des localités : cellule ≥ rayon, on regarde les 9 cellules voisines
    const cell = Math.max(rayonKm / 111, 0.01);
    const grid = new Map<number, number[]>();
    const key = (a: number, b: number) => a * 100003 + b;
    for (let i = 0; i < lat.length; i++) { const k = key(Math.floor(lat[i] / cell), Math.floor(lon[i] / cell)); const g = grid.get(k); if (g) g.push(i); else grid.set(k, [i]); }
    const cosLat = Math.cos((14 * Math.PI) / 180);

    const q: QualiteImport = { lignesLues: 0, valides: 0, sansPosition: 0, sansSignal: 0, doublons: 0, completees: 0, horsSenegal: 0, rattachees: 0, horsRayon: 0, alertes: [] };
    const ops: string[] = [], techs: string[] = [];
    const seen = new Set<string>();
    const agg = new Map<string, { l: number; o: number; t: number; n: number; h: Map<number, number> }>();
    const nat = new Map<string, { o: number; t: number; n: number; h: Map<number, number> }>();
    let tMin = Infinity, tMax = -Infinity, nLignes = 0;
    // échantillon des points : réservoir par hexagone de 1 km, opérateur et technologie, pour que chaque hexagone garde ses points
    const reservoirs = new Map<string, { n: number; p: number[] }>(); let graine = 123456789;
    const alea = () => { graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0; return graine / 4294967296; };
    const PAR_HEX = 3000, MAX_POINTS = 400000, S = 7;
    const noms: string[] = []; const details: DetailFichier[] = [];
    // regroupement par hexagone (5 km et 1 km) : tous les points, pas seulement ceux rattachés à une localité
    const refs: string[] = [];
    const hx = new Map<string, HexStat>();
    const jour = (ts: number) => Math.floor(ts / 86400000);
    const ajoutHex = (h: string, o: number, t: number, sig: number | null, ts: number, rk: number) => {
      const k = `${h}|${o}|${t}`; let e = hx.get(k);
      if (!e) { e = { h, o, t, n: 0, ns: 0, s: 0, a: Infinity, b: -Infinity, r: 0 }; hx.set(k, e); }
      e.n++; if (sig !== null) { e.ns++; e.s += sig; }
      if (Number.isFinite(ts)) { const j = jour(ts); if (j < e.a) e.a = j; if (j > e.b) e.b = j; }
      if (rk >= 0 && rk < 31) e.r |= 1 << rk;
    };

    for (const f of files) {
      post({ type: 'progress', msg: `Lecture de ${f.name}…` });
      const wb = XLSX.read(new Uint8Array(f.buffer), { type: 'array', cellDates: false, raw: true });
      noms.push(f.name);
      const opFile = normOp(f.name.replace(/\.[^.]+$/, '').split(/[_\s-]/)[0]);
      for (const sn of wb.SheetNames) {
        post({ type: 'progress', msg: `${f.name} — feuille ${sn}…` });
        const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sn], { header: 1, raw: true, defval: null, blankrows: false });
        if (rows.length < 2) continue;
        const head = (rows[0] as unknown[]).map((h) => String(h ?? '').trim());
        const col: Record<string, number> = {};
        for (const [k, re] of Object.entries(FIELDS)) col[k] = head.findIndex((h) => re.test(h));
        if (col['lat'] < 0 || col['lon'] < 0 || col['sig'] < 0) { q.alertes.push(`${f.name} / ${sn} : colonnes latitude, longitude ou signal introuvables, feuille ignorée.`); continue; }
        const dataRows = rows.length - 1;
        if ((rows.length >= 65500 && rows.length <= 65537) || rows.length >= 1048500) q.alertes.push(`${f.name} / ${sn} : ${dataRows} lignes, soit la limite du format Excel — le fichier est probablement tronqué, demandez l'export complet (CSV).`);
        const techSheet = normTech(sn);
        const sh = new Map<string, { op: string; te: string; valides: number; dup: number; min: number; max: number }>();
        const bil = (op: string, te: string) => { const k = `${op}|${te}`; let e = sh.get(k); if (!e) { e = { op, te, valides: 0, dup: 0, min: Infinity, max: -Infinity }; sh.set(k, e); } return e; };
        for (let r = 1; r < rows.length; r++) {
          const row = rows[r] as unknown[]; q.lignesLues++; nLignes++;
          const la = num(row[col['lat']]), lo = num(row[col['lon']]);
          if (!Number.isFinite(la) || !Number.isFinite(lo)) { q.sansPosition++; continue; }
          if (la < 11 || la > 17.5 || lo < -18.5 || lo > -11) { q.horsSenegal++; continue; }
          let sg = num(row[col['sig']]);
          const st = col['status'] >= 0 ? String(row[col['status']] ?? '') : '';
          let sansSig = false;
          if (!Number.isFinite(sg)) { if (/hors|out|no serv|indispon/i.test(st)) { sg = -140; sansSig = true; } else { q.sansSignal++; continue; } }
          let op = col['op'] >= 0 ? normOp(row[col['op']]) : ''; let te = col['tech'] >= 0 ? normTech(row[col['tech']]) : '';
          if (!op || !te) { q.completees++; op ||= opFile; te ||= techSheet; }
          if (!op || !te) { q.sansSignal++; continue; }
          const dk = col['date'] >= 0 ? `${row[col['date']]}|${la}|${lo}|${op}|${te}` : `|${la}|${lo}|${op}|${te}|${sg}`;
          const be = bil(op, te);
          if (seen.has(dk)) { q.doublons++; be.dup++; continue; }
          seen.add(dk); be.valides++;
          const ts = col['date'] >= 0 ? toDate(row[col['date']]) : NaN;
          if (Number.isFinite(ts)) { if (ts < be.min) be.min = ts; if (ts > be.max) be.max = ts; }
          if (Number.isFinite(ts)) { if (ts < tMin) tMin = ts; if (ts > tMax) tMax = ts; }
          q.valides++;
          let oi = ops.indexOf(op); if (oi < 0) { ops.push(op); oi = ops.length - 1; }
          let ti = techs.indexOf(te); if (ti < 0) { techs.push(te); ti = techs.length - 1; }
          const bin = Math.max(-140, Math.min(-30, Math.round(sg)));
          const refTxt = col['ref'] >= 0 ? String(row[col['ref']] ?? '').trim() : '';
          let rk = -1; if (refTxt) { rk = refs.indexOf(refTxt); if (rk < 0) { refs.push(refTxt); rk = refs.length - 1; } }
          const h1 = hexId(la, lo, HEX.hex1.flat, HEX.hex1.prefix);
          ajoutHex(hexId(la, lo, HEX.hex5.flat, HEX.hex5.prefix), oi, ti, sansSig ? null : Math.round(sg * 100) / 100, ts, rk);
          ajoutHex(h1, oi, ti, sansSig ? null : Math.round(sg * 100) / 100, ts, rk);
          const nk = `${oi}|${ti}`; let ne = nat.get(nk); if (!ne) { ne = { o: oi, t: ti, n: 0, h: new Map() }; nat.set(nk, ne); }
          ne.n++; ne.h.set(bin, (ne.h.get(bin) ?? 0) + 1);
          const rkey = `${h1}|${oi}|${ti}`; let rv = reservoirs.get(rkey); if (!rv) { rv = { n: 0, p: [] }; reservoirs.set(rkey, rv); }
          rv.n++;
          const pt = [Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5, oi, ti, Math.round(sg * 100) / 100, Number.isFinite(ts) ? jour(ts) : -1, rk];
          if (rv.p.length < PAR_HEX * S) rv.p.push(...pt);
          else { const j = Math.floor(alea() * rv.n); if (j < PAR_HEX) rv.p.splice(j * S, S, ...pt); }
          // rattachement : localité la plus proche dans le rayon
          const ci = Math.floor(la / cell), cj = Math.floor(lo / cell);
          let best = -1, bd = rayonKm;
          for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) {
            const g = grid.get(key(a, b)); if (!g) continue;
            for (const i of g) { const dx = (lo - lon[i]) * 111.32 * cosLat, dy = (la - lat[i]) * 111.32; const d = Math.hypot(dx, dy); if (d <= bd) { bd = d; best = i; } }
          }
          if (best < 0) { q.horsRayon++; continue; }
          q.rattachees++;
          const ak = `${best}|${oi}|${ti}`; let ae = agg.get(ak); if (!ae) { ae = { l: best, o: oi, t: ti, n: 0, h: new Map() }; agg.set(ak, ae); }
          ae.n++; ae.h.set(bin, (ae.h.get(bin) ?? 0) + 1);
        }
        const iso = (t: number) => (Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '');
        for (const e of sh.values()) details.push({ fichier: f.name, feuille: sn, op: e.op, tech: e.te, lues: e.valides + e.dup, valides: e.valides, doublons: e.dup, debut: iso(e.min), fin: iso(e.max) });
        if (dataRows === 0) continue;
      }
    }
    // nombre de points conservés par hexagone : le plus grand possible sans dépasser MAX_POINTS au total
    const total = (c: number) => { let t = 0; for (const v of reservoirs.values()) t += Math.min(v.p.length / S, c); return t; };
    let lo2 = 1, hi2 = PAR_HEX; while (lo2 < hi2) { const mid = Math.ceil((lo2 + hi2) / 2); if (total(mid) <= MAX_POINTS) lo2 = mid; else hi2 = mid - 1; }
    const ech: number[] = []; for (const v of reservoirs.values()) { const k = Math.min(v.p.length, lo2 * S); for (let i = 0; i < k; i++) ech.push(v.p[i]); }
    const fusions: string[] = [];
    const groupes = new Map<string, DetailFichier[]>();
    for (const d of details) { const k = `${d.op} ${d.tech}`; (groupes.get(k) ?? groupes.set(k, []).get(k)!).push(d); }
    for (const [k, l] of groupes) {
      const fich = [...new Set(l.map((x) => x.fichier))]; if (fich.length < 2) continue;
      const tot = l.reduce((a, x) => a + x.valides, 0), dup = l.reduce((a, x) => a + x.doublons, 0);
      const per = fich.map((fn) => { const m = l.filter((x) => x.fichier === fn && x.debut); return m.length ? [m.map((x) => x.debut).sort()[0], m.map((x) => x.fin).sort().at(-1)!] : null; });
      const ok = per.every(Boolean); const tri = ok ? [...per].sort((a, b) => a![0].localeCompare(b![0])) : [];
      const succ = ok && tri.every((p, i) => i === 0 || p![0] > tri[i - 1]![1]);
      fusions.push(`${k} : ${fich.length} fichiers fusionnés (${tot.toLocaleString('fr-FR')} points${dup ? `, ${dup.toLocaleString('fr-FR')} doublons écartés` : ''})${ok ? (succ ? ' ; périodes successives.' : ' ; périodes qui se chevauchent, doublons retirés.') : '.'}`);
    }
    if (q.completees) q.alertes.push(`${q.completees} lignes sans opérateur ou technologie ont été complétées à partir du nom du fichier et de la feuille.`);
    const flat = (h: Map<number, number>) => [...h].flat();
    post({
      type: 'done',
      result: {
        ops, techs, qualite: q, fichiers: noms, nLignes,
        resume: [...nat.values()].map((e) => ({ o: e.o, t: e.t, n: e.n, h: flat(e.h) })),
        rows: [...agg.values()].map((e) => ({ l: e.l, o: e.o, t: e.t, n: e.n, h: flat(e.h) })),
        periode: Number.isFinite(tMin) ? [new Date(tMin).toISOString().slice(0, 10), new Date(tMax).toISOString().slice(0, 10)] : null,
        echantillon: ech, details, fusions, refs,
        hex: [...hx.values()].map((e) => ({ ...e, s: Math.round(e.s * 100) / 100, a: Number.isFinite(e.a) ? e.a : 0, b: Number.isFinite(e.b) ? e.b : 0 })),
      },
    });
  } catch (e) { post({ type: 'error', msg: e instanceof Error ? e.message : String(e) }); }
});
