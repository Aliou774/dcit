import { IdMatchMode, IdQuality } from '../models/fh.models';

const CODE = /([A-Z]{2})(\d{3,5})$/;
const DIGITS = /(\d{3,5})$/;

/** Retire tout sauf lettres et chiffres, en majuscules. */
function clean(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function toCode(segment: string): string | null {
  const s = clean(segment);
  if (!s) return null;
  const m = CODE.exec(s);
  if (m) return m[1] + m[2];
  const d = DIGITS.exec(s);
  return d ? d[1] : null;
}

/**
 * Identifiants candidats d'un site, par ordre de fiabilité.
 *   « STL_LG2502 »         → [« LG2502 »]
 *   « STL_LG_2526 »        → [« LG2526 »]
 *   « SLT_SL3560 »         → [« SL3560 »]            (préfixe mal saisi)
 *   « STL_MT3753(TC3753) » → [« MT3753 », « TC3753 »]
 *   « STL_2511 »           → [« 2511 »]               (code région manquant)
 */
export function siteCandidates(raw: string): string[] {
  const text = (raw ?? '').toString().toUpperCase();
  if (!text.trim()) return [];
  const out: string[] = [];
  const outer = toCode(text.replace(/\([^)]*\)/g, ''));
  if (outer) out.push(outer);
  for (const inner of text.matchAll(/\(([^)]*)\)/g)) {
    const c = toCode(inner[1]);
    if (c && !out.includes(c)) out.push(c);
  }
  if (!out.length) {
    const c = clean(text);
    if (c) out.push(c);
  }
  return out;
}

/** Identifiant principal d'un site de la base. */
export function baseSiteKey(raw: string): string {
  return siteCandidates(raw)[0] ?? '';
}

export interface SiteResolution {
  key: string;
  quality: IdQuality;
}

/** Index des sites de la base, pour retrouver un site même si son identifiant est mal saisi. */
export class SiteIndex {
  private readonly exact = new Set<string>();
  private readonly byDigits = new Map<string, Set<string>>();

  constructor(keys: Iterable<string>) {
    for (const k of keys) {
      if (!k) continue;
      this.exact.add(k);
      const digits = k.replace(/\D/g, '');
      if (digits) {
        const set = this.byDigits.get(digits) ?? new Set<string>();
        set.add(k);
        this.byDigits.set(digits, set);
      }
    }
  }

  resolve(raw: string, mode: IdMatchMode): SiteResolution {
    const candidates = siteCandidates(raw);
    if (!candidates.length) return { key: '', quality: 'inconnu' };
    const typed = clean(raw).replace(/^(STL|SLT)/, '');
    // En mode strict, seul l'identifiant principal est accepté (pas les codes entre parenthèses).
    const usable = mode === 'strict' ? candidates.slice(0, 1) : candidates;
    for (let i = 0; i < usable.length; i++) {
      const c = usable[i];
      if (this.exact.has(c)) {
        // « exact » : identifiant saisi tel que dans la base (au préfixe STL près).
        return { key: c, quality: i === 0 && typed === c ? 'exact' : 'corrige' };
      }
    }
    if (mode === 'intelligent') {
      for (const c of candidates) {
        const digits = c.replace(/\D/g, '');
        const hits = this.byDigits.get(digits);
        if (hits && hits.size === 1) return { key: [...hits][0], quality: 'approche' };
      }
    }
    return { key: candidates[0], quality: 'inconnu' };
  }
}

/** Clé non orientée d'une liaison : A→B et B→A désignent la même paire de sites. */
export function pairKey(a: string, b: string): string {
  return a <= b ? `${a}|${b}` : `${b}|${a}`;
}
