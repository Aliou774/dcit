import { BaseLink, FhResult, FhSummary, RegionStat } from '../models/fh.models';
import { pairKey } from './site-id';

export function computeSummary(
  base: BaseLink[],
  results: FhResult[],
  visitedPairs: Set<string>,
  baseIndex: Map<string, BaseLink[]>,
): FhSummary {
  const count = (pred: (r: FhResult) => boolean) => results.filter(pred).length;
  const conformes = count((r) => r.status === 'CONFORME');
  const ncFrequence = count((r) => r.status === 'NC_FREQUENCE');
  const ncLb = count((r) => r.status === 'NC_LB');
  const ncFrequenceLb = count((r) => r.status === 'NC_FREQUENCE_LB');
  const nonConformes = ncFrequence + ncLb + ncFrequenceLb;
  const fonctionnelles = conformes + nonConformes;

  const byRegion = new Map<string, RegionStat>();
  for (const r of results) {
    const name = r.region || 'NON RENSEIGNÉE';
    let s = byRegion.get(name);
    if (!s) {
      s = {
        region: name,
        controlees: 0,
        conformes: 0,
        ncFrequence: 0,
        ncLb: 0,
        ncFrequenceLb: 0,
        nonTrouvees: 0,
        nonMesurees: 0,
      };
      byRegion.set(name, s);
    }
    s.controlees++;
    if (r.status === 'CONFORME') s.conformes++;
    else if (r.status === 'NC_FREQUENCE') s.ncFrequence++;
    else if (r.status === 'NC_LB') s.ncLb++;
    else if (r.status === 'NC_FREQUENCE_LB') s.ncFrequenceLb++;
    else if (r.status === 'NON_TROUVEE') s.nonTrouvees++;
    else s.nonMesurees++;
  }

  let baseNonControlees = 0;
  for (const [key, links] of baseIndex) {
    if (!visitedPairs.has(key)) baseNonControlees += links.length;
  }

  return {
    planifiees: base.length,
    resiliees: base.filter((b) => b.resiliee).length,
    controlees: results.length,
    nonTrouvees: count((r) => r.status === 'NON_TROUVEE'),
    nonMesurees: count((r) => r.status === 'NON_MESUREE'),
    fonctionnelles,
    conformes,
    nonConformes,
    ncFrequence,
    ncLb,
    ncFrequenceLb,
    tauxConformite: fonctionnelles ? Math.round((conformes / fonctionnelles) * 1000) / 10 : 0,
    doublonsTerrain: count((r) => r.doublonTerrain),
    idsCorriges: count((r) => r.idQuality === 'corrige'),
    idsApproches: count((r) => r.idQuality === 'approche'),
    baseNonControlees,
    parRegion: [...byRegion.values()].sort((a, b) => b.controlees - a.controlees),
  };
}

/** Utilitaire exposé pour les tests : même clé que celle utilisée par le moteur. */
export const makePairKey = pairKey;
