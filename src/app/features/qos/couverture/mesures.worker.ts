/// <reference lib="webworker" />
import * as XLSX from 'xlsx-js-style';
import type { LocRow, QualiteImport, ResumeOpTech } from './couv.models';

export interface WorkerIn { files: { name: string; buffer: ArrayBuffer }[]; lat: number[]; lon: number[]; rayonKm: number }
export interface WorkerOut {
  type: 'progress' | 'done' | 'error'; msg?: string;
  result?: { ops: string[]; techs: string[]; qualite: QualiteImport; resume: ResumeOpTech[]; rows: LocRow[]; periode: [string, string] | null; fichiers: string[]; echantillon: number[]; nLignes: number };
}

const OP_ALIAS: [RegExp, string][] = [[/orange|sonatel/i, 'Orange'], [/yas|free|tigo/i, 'Yas'], [/expresso|sudatel/i, 'Expresso']];
const normOp = (v: unknown): string => { const s = String(v ?? '').trim(); if (!s) return ''; return OP_ALIAS.find(([r]) => r.test(s))?.[1] ?? s; };
const normTech = (v: unknown): string => { const m = /([2-5])\s*g/i.exec(String(v ?? '')); return m ? `${m[1]}G` : ''; };
const num = (v: unknown): number => (typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.').trim()));
const FIELDS: Record<string, RegExp> = {
  date: /^(date|horodatage|time)/i, lat: /^lat/i, lon: /^(lon|lng)/i, sig: /^(signal|niveau|rsrp|rscp|rxlev|level)/i,
  op: /^(oper|opér)/i, tech: /^(tech)/i, status: /^(status|etat|état)/i,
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
    const ech: number[] = []; let stride = 1;
    const noms: string[] = [];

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
        for (let r = 1; r < rows.length; r++) {
          const row = rows[r] as unknown[]; q.lignesLues++; nLignes++;
          const la = num(row[col['lat']]), lo = num(row[col['lon']]);
          if (!Number.isFinite(la) || !Number.isFinite(lo)) { q.sansPosition++; continue; }
          if (la < 11 || la > 17.5 || lo < -18.5 || lo > -11) { q.horsSenegal++; continue; }
          let sg = num(row[col['sig']]);
          const st = col['status'] >= 0 ? String(row[col['status']] ?? '') : '';
          if (!Number.isFinite(sg)) { if (/hors|out|no serv|indispon/i.test(st)) sg = -140; else { q.sansSignal++; continue; } }
          let op = col['op'] >= 0 ? normOp(row[col['op']]) : ''; let te = col['tech'] >= 0 ? normTech(row[col['tech']]) : '';
          if (!op || !te) { q.completees++; op ||= opFile; te ||= techSheet; }
          if (!op || !te) { q.sansSignal++; continue; }
          const dk = `${row[col['date']]}|${la}|${lo}|${op}|${te}`;
          if (seen.has(dk)) { q.doublons++; continue; }
          seen.add(dk);
          const ts = col['date'] >= 0 ? toDate(row[col['date']]) : NaN;
          if (Number.isFinite(ts)) { if (ts < tMin) tMin = ts; if (ts > tMax) tMax = ts; }
          q.valides++;
          let oi = ops.indexOf(op); if (oi < 0) { ops.push(op); oi = ops.length - 1; }
          let ti = techs.indexOf(te); if (ti < 0) { techs.push(te); ti = techs.length - 1; }
          const bin = Math.max(-140, Math.min(-30, Math.round(sg)));
          const nk = `${oi}|${ti}`; let ne = nat.get(nk); if (!ne) { ne = { o: oi, t: ti, n: 0, h: new Map() }; nat.set(nk, ne); }
          ne.n++; ne.h.set(bin, (ne.h.get(bin) ?? 0) + 1);
          if (q.valides % stride === 0) { ech.push(la, lo, oi, ti, bin); if (ech.length / 5 > 24000) { stride *= 2; let w = 0; for (let i = 0; i < ech.length; i += 10) for (let k = 0; k < 5; k++) ech[w++] = ech[i + k]; ech.length = w; } }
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
        if (dataRows === 0) continue;
      }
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
        echantillon: ech,
      },
    });
  } catch (e) { post({ type: 'error', msg: e instanceof Error ? e.message : String(e) }); }
});
