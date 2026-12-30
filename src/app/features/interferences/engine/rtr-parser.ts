import { Trace } from './trace-parser';

/**
 * Lecture des enregistrements de traces R&S PR200 (.rtr).
 * Structure (Operation Manual, chap. 7 « Mass data output », protocole EB200) :
 *  - en-tête XML <TraceRecording> (appareil, mode, position de départ…),
 *  - suite de datagrammes EB200 : en-tête (magic 0x000EB200, taille) + attribut générique (tag) + attribut de trace.
 *    Tag 11201 = PScan (balayage panoramique) : en-tête optionnel de 100 octets (fréquences de début/fin, pas, horodatage ns),
 *    puis fréquences (UINT32 Hz), table réservée, niveaux (INT16, 1/10 dBµV).
 *  - Tag 1801 = GPS/boussole (ignoré ici : le parcours est lu dans le fichier .gpx).
 * Un balayage complet est reconstitué en juxtaposant les segments ; l'enregistrement commençant en cours de balayage,
 * les parties manquantes sont complétées par le balayage voisin.
 */
export interface RtrMeta { mode: string; app: string; demod: string; date: string | null; lat: number | null; lon: number | null; device: string; sweeps: number; partial: boolean; stepKHz: number; /** horodatage (ms epoch UTC) de chaque balayage */ times: number[] }
export interface RtrResult { trace: Trace; meta: RtrMeta }

const MAGIC = 0x000eb200;
const TAG_PSCAN = 11201;

export function isRtrBinary(buf: Uint8Array): boolean {
  const head = new TextDecoder('latin1').decode(buf.subarray(0, Math.min(buf.length, 2000)));
  return head.includes('<TraceRecording');
}

export function parseRtr(buf: Uint8Array): RtrResult {
  const txt = new TextDecoder('latin1').decode(buf);
  const endTag = '</TraceRecording>';
  const e = txt.indexOf(endTag);
  if (e < 0 || !txt.includes('<TraceRecording')) throw new Error('Fichier RTR non reconnu : en-tête <TraceRecording> introuvable.');
  const xmlStart = txt.indexOf('<?xml');
  const xml = txt.slice(xmlStart < 0 ? txt.indexOf('<TraceRecording') : xmlStart, e + endTag.length);
  const attr = (tag: string, a: string) => new RegExp(`<${tag}[^>]*\\s${a}="([^"]*)"`).exec(xml)?.[1] ?? '';
  const body = buf.subarray(e + endTag.length);
  const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);

  // 1) Datagrammes EB200 → segments PScan
  type Seg = { f0: number; step: number; n: number; t: number; levels: number[] };
  const segs: Seg[] = [];
  let o = 0; while (o + 4 <= body.length && dv.getUint32(o, false) !== MAGIC) o++; // saute le saut de ligne éventuel
  while (o + 16 <= body.length && dv.getUint32(o, false) === MAGIC) {
    const size = dv.getUint32(o + 12, false);
    if (size < 16 || o + size > body.length) break;
    const tag = dv.getUint16(o + 16, false);
    if (tag === TAG_PSCAN) {
      const ta = o + 16 + 24; // attribut générique « avancé » (24 octets) puis attribut de trace avancé
      const n = dv.getUint32(ta, false); const ohl = dv.getUint32(ta + 8, false);
      const H = ta + 36; const D = H + ohl; // en-tête optionnel (little-endian) puis données
      if (ohl >= 48 && n > 0 && D + 10 * n <= o + size + 2 * n) {
        const stop = dv.getUint32(H + 4, true), step = dv.getUint32(H + 8, true);
        const t = Number(dv.getBigUint64(H + 24, true)) / 1e6; // ms
        const f0 = Number(dv.getBigUint64(H + 40, true)) || dv.getUint32(D, true);
        const levels: number[] = [];
        const L = D + 8 * n;
        if (L + 2 * n <= body.length) {
          for (let i = 0; i < n; i++) levels.push(dv.getInt16(L + 2 * i, true));
          segs.push({ f0, step: step || 100_000, n, t, levels }); void stop;
        }
      }
    }
    o += size;
  }
  if (!segs.length) throw new Error('Aucune trace de niveaux (PScan) trouvée dans ce fichier RTR.');
  const step = segs[0].step;

  // 2) Regroupement en balayages (nouveau balayage dès que la fréquence de départ ne progresse plus).
  const groups: Seg[][] = [[]];
  for (const s of segs) { const g = groups[groups.length - 1]; if (g.length && s.f0 <= g[g.length - 1].f0) groups.push([s]); else g.push(s); }
  const fMin = Math.min(...segs.map((s) => s.f0));
  const fMax = Math.max(...segs.map((s) => s.f0 + (s.n - 1) * s.step));
  const N = Math.round((fMax - fMin) / step) + 1;
  const bad = (v: number) => v > 1500 || v <= 0; // 0 / valeurs hors plage = mesure invalide
  const sweeps: (number | null)[][] = groups.map((g) => {
    const row: (number | null)[] = new Array(N).fill(null);
    for (const s of g) { const i0 = Math.round((s.f0 - fMin) / step); s.levels.forEach((v, i) => { if (i0 + i < N) row[i0 + i] = bad(v) ? null : v / 10; }); }
    return row;
  });
  const complete = sweeps.map((r) => r.every((v) => v !== null));
  const filled: number[][] = sweeps.map((r, k) => r.map((v, i) => {
    if (v !== null) return v;
    for (let d = 1; d < sweeps.length; d++) for (const j of [k + d, k - d]) { const w = sweeps[j]?.[i]; if (w !== null && w !== undefined) return w; }
    const known = r.filter((x): x is number => x !== null); return Math.min(...known);
  }));
  const times = groups.map((g) => g[Math.floor(g.length / 2)].t);
  const freqs = Array.from({ length: N }, (_, i) => (fMin + i * step) / 1e6);
  const lat = Number(/<wpt[^>]*\slat="([^"]*)"/.exec(xml)?.[1]), lon = Number(/<wpt[^>]*\slon="([^"]*)"/.exec(xml)?.[1]);
  const meta: RtrMeta = {
    mode: attr('GuiState', 'OperationMode'), app: attr('GuiState', 'ApplicationMode'), demod: `${attr('DemodState', 'DemodType')} ${attr('DemodState', 'DemodBandwidth')}`.trim(),
    date: /<time>([^<]*)<\/time>/.exec(xml)?.[1] ?? null, lat: Number.isFinite(lat) ? lat : null, lon: Number.isFinite(lon) ? lon : null,
    device: /<src>([^<]*)<\/src>/.exec(xml)?.[1]?.replace(/&amp;/g, '&') ?? '', sweeps: filled.length, partial: complete.some((c) => !c), stepKHz: step / 1000, times,
  };
  const note = `R&S PR200 ${meta.app || 'PScan'} · ${freqs[0].toFixed(1)}–${freqs[N - 1].toFixed(1)} MHz, pas ${meta.stepKHz} kHz · ${filled.length} balayage(s)${meta.partial ? ' (les parties non enregistrées d’un balayage incomplet sont complétées par le balayage voisin)' : ''}`;
  return { trace: { freqs, sweeps: filled, unit: 'dBµV', note }, meta };
}
