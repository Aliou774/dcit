import {
  BaseLink,
  FhAnalysisOptions,
  FhResult,
  FhStatus,
  FieldLink,
  NON_CONFORM_STATUSES,
} from '../models/fh.models';
import { buildPairs, FreqMatch, matchFrequencies, nearlyEqual } from './frequency';
import { pairKey, SiteIndex } from './site-id';
import { normalizeRegion } from './text-utils';
import { computeSummary } from './fh-stats';
import { FhSummary } from '../models/fh.models';
import { enrichConformity } from '../ai/conformity-ai';

interface Candidate {
  link: BaseLink;
  freq: FreqMatch;
  lbOk: boolean;
}

function evaluate(field: FieldLink, link: BaseLink, tolerance: number): Candidate {
  const freq = matchFrequencies(field.tx[0], field.rx[0], buildPairs(link.tx, link.rx), tolerance);
  const lbOk = field.lb.length > 0 && link.lb.some((b) => nearlyEqual(field.lb[0], b, tolerance));
  return { link, freq, lbOk };
}

/** Meilleure ligne de la base : d'abord celle qui valide le plus de critères, puis la plus proche. */
function pickBest(field: FieldLink, links: BaseLink[], tolerance: number): Candidate {
  let best: Candidate | null = null;
  let bestScore = -1;
  for (const link of links) {
    const c = evaluate(field, link, tolerance);
    const score = (c.freq.ok ? 2 : 0) + (c.lbOk ? 1 : 0);
    if (
      score > bestScore ||
      (score === bestScore && best && !c.freq.ok && c.freq.distance < best.freq.distance)
    ) {
      best = c;
      bestScore = score;
    }
  }
  return best as Candidate;
}

function statusOf(freqOk: boolean, lbOk: boolean): FhStatus {
  if (freqOk && lbOk) return 'CONFORME';
  if (freqOk) return 'NC_LB';
  if (lbOk) return 'NC_FREQUENCE';
  return 'NC_FREQUENCE_LB';
}

function describe(status: FhStatus, c: Candidate, field: FieldLink): string {
  const link = c.link;
  switch (status) {
    case 'CONFORME':
      return c.freq.orientation === 'inverse'
        ? 'Fréquences et largeur de bande conformes (Tx mesuré = Rx assigné, liaison relevée à l’autre extrémité).'
        : 'Fréquences et largeur de bande conformes.';
    case 'NC_FREQUENCE':
      return `Fréquences mesurées ${field.txRaw}/${field.rxRaw} MHz différentes de l’assignation ${link.txRaw}/${link.rxRaw} MHz. Largeur de bande conforme.`;
    case 'NC_LB':
      return `Largeur de bande mesurée ${field.lbRaw} MHz au lieu de ${link.lbRaw || 'non renseignée'} MHz assignés. Fréquences conformes.`;
    default:
      return `Fréquences mesurées ${field.txRaw}/${field.rxRaw} MHz au lieu de ${link.txRaw}/${link.rxRaw} MHz, et largeur de bande ${field.lbRaw} MHz au lieu de ${link.lbRaw || 'non renseignée'} MHz.`;
  }
}

export interface EngineOutput {
  results: FhResult[];
  summary: FhSummary;
}

/**
 * Compare chaque liaison mesurée sur le terrain à la base de l'ARTP.
 * La recherche se fait par les identifiants Site_ID A et Site_ID B (dans un sens ou dans l'autre),
 * jamais par la position de la ligne.
 */
export function analyze(
  base: BaseLink[],
  field: FieldLink[],
  options: FhAnalysisOptions,
): EngineOutput {
  const baseIndex = new Map<string, BaseLink[]>();
  for (const link of base) {
    const key = pairKey(link.keyA, link.keyB);
    const list = baseIndex.get(key);
    if (list) list.push(link);
    else baseIndex.set(key, [link]);
  }
  const sites = new SiteIndex(base.flatMap((b) => [b.keyA, b.keyB]));
  const seen = new Map<string, number>();
  const visitedPairs = new Set<string>();
  const results: FhResult[] = [];

  field.forEach((f, i) => {
    const a = sites.resolve(f.siteIdA, options.idMatch);
    const b = sites.resolve(f.siteIdB, options.idMatch);
    const key = pairKey(a.key, b.key);
    const candidates = a.key && b.key ? baseIndex.get(key) : undefined;
    const measured = f.tx.length > 0 && f.rx.length > 0;
    const idQuality = worstQuality(a.quality, b.quality);
    const dupKey = `${key}|${f.txRaw}|${f.rxRaw}|${f.lbRaw}`;
    const dup = measured && seen.has(dupKey);
    if (measured) seen.set(dupKey, (seen.get(dupKey) ?? 0) + 1);

    const result: FhResult = {
      n: i + 1,
      fieldRow: f.rowNumber,
      region: normalizeRegion(f.region),
      siteIdA: f.siteIdA,
      siteIdB: f.siteIdB,
      nomA: f.nomA,
      nomB: f.nomB,
      tx: f.txRaw,
      rx: f.rxRaw,
      lb: f.lbRaw,
      date: f.date,
      fieldComment: f.comment,
      keyA: a.key,
      keyB: b.key,
      idQuality,
      status: 'NON_TROUVEE',
      freqOk: null,
      lbOk: null,
      orientation: null,
      baseRow: null,
      baseId: '',
      baseRegion: '',
      baseTx: '',
      baseRx: '',
      baseLb: '',
      baseComment: '',
      baseCandidates: candidates?.length ?? 0,
      doublonTerrain: dup,
      detail: '',
    };

    if (!candidates || !candidates.length) {
      result.detail = measured
        ? 'Aucune liaison de la base ne relie ces deux sites.'
        : 'Aucune liaison de la base ne relie ces deux sites, et aucune fréquence n’a été relevée.';
      results.push(result);
      return;
    }

    visitedPairs.add(key);
    const best = pickBest(f, candidates, options.toleranceMhz);
    result.baseRow = best.link.rowNumber;
    result.baseId = best.link.idLiaison;
    result.baseRegion = best.link.region;
    result.baseTx = best.link.txRaw;
    result.baseRx = best.link.rxRaw;
    result.baseLb = best.link.lbRaw;
    result.baseComment = best.link.comment;

    if (!measured) {
      result.status = 'NON_MESUREE';
      result.detail = 'Liaison présente dans la base, mais aucune fréquence Tx/Rx n’a été relevée sur le terrain.';
      results.push(result);
      return;
    }

    result.freqOk = best.freq.ok;
    result.lbOk = best.lbOk;
    result.orientation = best.freq.orientation;
    result.status = statusOf(best.freq.ok, best.lbOk);
    result.detail = describe(result.status, best, f);
    if (best.link.resiliee) result.detail += ' Attention : cette assignation figure comme résiliée dans la base.';
    results.push(result);
  });

  enrichConformity(results);
  const summary = computeSummary(base, results, visitedPairs, baseIndex);
  return { results, summary };
}

const QUALITY_ORDER = ['exact', 'corrige', 'approche', 'inconnu'] as const;
function worstQuality(
  a: (typeof QUALITY_ORDER)[number],
  b: (typeof QUALITY_ORDER)[number],
): (typeof QUALITY_ORDER)[number] {
  return QUALITY_ORDER[Math.max(QUALITY_ORDER.indexOf(a), QUALITY_ORDER.indexOf(b))];
}

export function isNonConform(status: FhStatus): boolean {
  return NON_CONFORM_STATUSES.includes(status);
}
