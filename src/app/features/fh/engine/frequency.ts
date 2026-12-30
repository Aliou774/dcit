/**
 * Transforme « 7415/7359 », « 7 415 » ou 7415 en liste de nombres.
 * Les séparateurs de liste acceptés sont « / », « ; » et « + ». Une virgule suivie d'une ou deux
 * décimales est lue comme une virgule décimale ; sinon c'est un séparateur de liste.
 */
export function parseNumbers(value: unknown): number[] {
  if (value === null || value === undefined) return [];
  if (typeof value === 'number') return Number.isFinite(value) ? [value] : [];
  const text = String(value).replace(/\s+/g, '');
  if (!text) return [];
  const withDecimals = text.replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2');
  const out: number[] = [];
  for (const part of withDecimals.split(/[\/;+,]/)) {
    if (!part) continue;
    const n = Number(part);
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

export function nearlyEqual(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance + 1e-9;
}

export interface FreqPair {
  tx: number;
  rx: number;
}

/**
 * Couples (Tx, Rx) assignés. Quand les listes ont la même longueur, le i-ème Tx va avec le i-ème Rx
 * (« 7415/7387 » avec « 7254/7226 » donne deux couples). Sinon on teste toutes les combinaisons.
 */
export function buildPairs(tx: number[], rx: number[]): FreqPair[] {
  if (!tx.length || !rx.length) return [];
  if (tx.length === rx.length) return tx.map((t, i) => ({ tx: t, rx: rx[i] }));
  const out: FreqPair[] = [];
  for (const t of tx) for (const r of rx) out.push({ tx: t, rx: r });
  return out;
}

export interface FreqMatch {
  ok: boolean;
  orientation: 'direct' | 'inverse' | null;
  /** Écart minimal observé (pour choisir la meilleure ligne de la base quand aucune ne correspond). */
  distance: number;
}

/**
 * Compare le couple mesuré (Tx, Rx) aux couples de la base. Règle métier : le Tx de la base peut
 * correspondre au Rx mesuré et inversement (liaison relevée à l'autre extrémité).
 */
export function matchFrequencies(
  fieldTx: number,
  fieldRx: number,
  basePairs: FreqPair[],
  tolerance: number,
): FreqMatch {
  let distance = Number.POSITIVE_INFINITY;
  let inverse = false;
  for (const p of basePairs) {
    const direct = nearlyEqual(fieldTx, p.tx, tolerance) && nearlyEqual(fieldRx, p.rx, tolerance);
    if (direct) return { ok: true, orientation: 'direct', distance: 0 };
    const crossed = nearlyEqual(fieldTx, p.rx, tolerance) && nearlyEqual(fieldRx, p.tx, tolerance);
    if (crossed) inverse = true;
    distance = Math.min(
      distance,
      Math.abs(fieldTx - p.tx) + Math.abs(fieldRx - p.rx),
      Math.abs(fieldTx - p.rx) + Math.abs(fieldRx - p.tx),
    );
  }
  if (inverse) return { ok: true, orientation: 'inverse', distance: 0 };
  return { ok: false, orientation: null, distance };
}

export function formatList(values: number[], raw: string): string {
  return raw || values.join('/');
}
