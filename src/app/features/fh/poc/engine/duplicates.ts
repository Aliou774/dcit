import { DuplicateStatus, PocConfig, PocRecord } from '../poc.models';
import { distanceKm } from './geo';

export interface DuplicateInfo {
  status: DuplicateStatus;
  group: string;
  with: string[];
  reason: string;
}

const none: DuplicateInfo = { status: 'AUCUN', group: '', with: [], reason: '' };

const pairKey = (a: string, b: string) => (a <= b ? `${a}|${b}` : `${b}|${a}`);
/** Signature des fréquences, sans tenir compte du sens (Tx/Rx inversés = même liaison vue de l'autre extrémité). */
const freqSignature = (r: PocRecord) => (r.tx.length && r.rx.length ? [r.tx.join('/'), r.rx.join('/')].sort().join('~') : '');

const meters = (r1: PocRecord, r2: PocRecord, a: 'A' | 'B', b: 'A' | 'B'): number => {
  const la = a === 'A' ? r1.latA : r1.latB;
  const oa = a === 'A' ? r1.lonA : r1.lonB;
  const lb = b === 'A' ? r2.latA : r2.latB;
  const ob = b === 'A' ? r2.lonA : r2.lonB;
  if (la === null || oa === null || lb === null || ob === null) return Number.POSITIVE_INFINITY;
  return distanceKm(la, oa, lb, ob) * 1000;
};

/**
 * Module 2 : détection des doublons.
 *  - Doublon confirmé : mêmes sites A/B (dans un sens ou dans l'autre), même polarisation, mêmes fréquences.
 *  - Doublon probable : même opérateur, extrémités à moins de `probableMeters` et fréquences à moins de
 *    `probableFreqMhz`, ou mêmes sites avec des fréquences proches.
 */
export function detectDuplicates(records: PocRecord[], config: PocConfig): Map<number, DuplicateInfo> {
  const out = new Map<number, DuplicateInfo>();
  const label = (r: PocRecord) => r.id;

  // --- Doublons confirmés ---
  const groups = new Map<string, PocRecord[]>();
  for (const r of records) {
    const sig = freqSignature(r);
    if (!r.keyA || !r.keyB || !sig) continue;
    const key = `${pairKey(r.keyA, r.keyB)}#${r.pol}#${sig}`;
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  let g = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const gid = `D${String(++g).padStart(3, '0')}`;
    const unknownPol = list[0].pol === '';
    for (const r of list) {
      out.set(r.n, {
        status: 'CONFIRME',
        group: gid,
        with: list.filter((x) => x !== r).map(label),
        reason:
          `Mêmes sites (${r.siteIdA} / ${r.siteIdB}) et mêmes fréquences (${r.txRaw} / ${r.rxRaw} MHz)` +
          (unknownPol ? ' ; polarisation non renseignée sur ces lignes.' : ` ; même polarisation (${r.pol}).`),
      });
    }
  }

  // --- Doublons probables ---
  const f = config.probableFreqMhz;
  const near = (a: number[], b: number[]) => a.length > 0 && b.length > 0 && Math.abs(a[0] - b[0]) <= f;
  const probable = new Map<number, { with: Set<string>; reason: string }>();
  for (let x = 0; x < records.length; x++) {
    const r1 = records[x];
    if (!r1.operator || !r1.tx.length || !r1.rx.length) continue;
    for (let y = x + 1; y < records.length; y++) {
      const r2 = records[y];
      if (r2.operator.toLowerCase() !== r1.operator.toLowerCase() || !r2.tx.length || !r2.rx.length) continue;
      if (out.get(r1.n)?.group && out.get(r1.n)?.group === out.get(r2.n)?.group) continue;
      const direct = near(r1.tx, r2.tx) && near(r1.rx, r2.rx);
      const crossed = near(r1.tx, r2.rx) && near(r1.rx, r2.tx);
      if (!direct && !crossed) continue;

      const sameSites = !!r1.keyA && !!r1.keyB && pairKey(r1.keyA, r1.keyB) === pairKey(r2.keyA, r2.keyB);
      const dDirect = Math.max(meters(r1, r2, 'A', 'A'), meters(r1, r2, 'B', 'B'));
      const dCross = Math.max(meters(r1, r2, 'A', 'B'), meters(r1, r2, 'B', 'A'));
      const closeGps = Math.min(dDirect, dCross) <= config.probableMeters;
      if (!sameSites && !closeGps) continue;

      const reason = sameSites
        ? `Mêmes sites avec des fréquences proches (écart ≤ ${f} MHz).`
        : `Extrémités à moins de ${Math.round(Math.min(dDirect, dCross))} m l'une de l'autre, même opérateur, fréquences proches (écart ≤ ${f} MHz).`;
      for (const [a, b] of [[r1, r2], [r2, r1]] as const) {
        const e = probable.get(a.n) ?? { with: new Set<string>(), reason };
        e.with.add(label(b));
        probable.set(a.n, e);
      }
    }
  }
  let p = 0;
  for (const [n, e] of probable) {
    if (out.has(n)) continue; // déjà confirmé
    out.set(n, { status: 'PROBABLE', group: `P${String(++p).padStart(3, '0')}`, with: [...e.with].slice(0, 6), reason: e.reason });
  }
  return out;
}

export { none as NO_DUPLICATE };
