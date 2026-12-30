import { FhResult } from '../models/fh.models';
import { parseNumbers } from '../engine/frequency';
import { fillMedian, isolationForest, topDeviation } from './isolation-forest';
import { priorityOf } from './priority';

const NAMES = ['Tx mesuré', 'Rx mesuré', 'Largeur de bande mesurée', 'Écart duplex', 'Tx ARTP', 'Rx ARTP', 'Largeur de bande ARTP', 'Écart Tx', 'Écart Rx', 'Écart largeur de bande'];
const first = (v: string) => parseNumbers(v)[0] ?? NaN;

/**
 * Couche IA du module conformité : Isolation Forest sur les mesures, les assignations et leurs écarts,
 * puis priorité de vérification croisée avec le verdict des règles.
 */
export function enrichConformity(results: FhResult[]): void {
  const rows = results.map((r) => {
    const tx = first(r.tx);
    const rx = first(r.rx);
    const lb = first(r.lb);
    const bt = first(r.baseTx);
    const br = first(r.baseRx);
    const bl = first(r.baseLb);
    return [tx, rx, lb, Math.abs(tx - rx), bt, br, bl, Math.abs(tx - bt), Math.abs(rx - br), Math.abs(lb - bl)];
  });
  const X = fillMedian(rows);
  const f = isolationForest(X);
  results.forEach((r, i) => {
    r.iaScore = f.score[i];
    r.iaAtypique = f.atypical[i];
    const violated = r.status !== 'CONFORME';
    r.iaPriorite = priorityOf(violated, f.atypical[i]);
    if (f.atypical[i]) {
      const d = topDeviation(X[i], X, NAMES);
      r.iaMotif = d ? `Valeurs inhabituelles pour ce lot (surtout : ${d.name.toLowerCase()}).` : 'Valeurs inhabituelles pour ce lot.';
    } else r.iaMotif = '';
  });
}
