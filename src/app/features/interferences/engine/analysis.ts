import { Demantelement } from '../models';
import { Prediction, predict } from './predict';
import { Stats, computeStats, monthLabel } from './stats';

export interface Recurrence { zone: string; pv: number; equip: number; part: number }
export interface Priorite { rang: number; zone: string; niveau: string; score: number; action: string; delai: string }
export interface Analyse {
  stats: Stats;
  prediction: Prediction;
  recurrentes: Recurrence[];
  tendanceMensuelle: { sens: 'hausse' | 'baisse' | 'stable'; pct: number; texte: string } | null;
  zonesHausse: string[];
  zonesBaisse: string[];
  secteursExposes: { zone: string; motif: string }[];
  categories: { name: string; value: number; part: number }[];
  multiRoles: number;
  priorites: Priorite[];
  synthese: string[];
}

const ACTION: Record<string, [string, string]> = {
  Critique: ['Opération de contrôle immédiate avec analyseur de spectre', 'sous 15 jours'],
  'Élevé': ['Patrouille de détection et vérification des sites récidivistes', 'sous 30 jours'],
  'Modéré': ['Surveillance renforcée et contrôle ciblé', 'sous 60 jours'],
  Faible: ['Veille, aucun contrôle spécifique', 'à surveiller'],
};

export function analyser(list: Demantelement[], today = new Date()): Analyse {
  const stats = computeStats(list);
  const prediction = predict(list, today);
  const total = Math.max(1, stats.pv);
  const recurrentes = stats.parZone.filter((z) => z.pv >= 2).slice(0, 8).map((z) => ({ zone: z.name, pv: z.pv, equip: z.equip, part: Math.round((z.pv / total) * 100) }));

  const h = prediction.historique.map((x) => x.value);
  let tendanceMensuelle: Analyse['tendanceMensuelle'] = null;
  if (h.length >= 4) {
    const k = Math.min(3, Math.floor(h.length / 2));
    const rec = h.slice(-k).reduce((a, b) => a + b, 0) / k;
    const prev = h.slice(-2 * k, -k).reduce((a, b) => a + b, 0) / k;
    const pct = prev > 0 ? Math.round(((rec - prev) / prev) * 100) : rec > 0 ? 100 : 0;
    const sens = pct >= 15 ? 'hausse' : pct <= -15 ? 'baisse' : 'stable';
    const l = prediction.historique;
    tendanceMensuelle = { sens, pct, texte: `Sur les ${k} derniers mois (${monthLabel(l[l.length - k].ym)} à ${monthLabel(l[l.length - 1].ym)}), ${rec.toFixed(1)} PV par mois en moyenne contre ${prev.toFixed(1)} sur les ${k} mois précédents (${pct > 0 ? '+' : ''}${pct} %) : tendance ${sens === 'stable' ? 'stable' : sens === 'hausse' ? 'à la hausse' : 'à la baisse'}.` };
  }

  const zonesHausse = prediction.zones.filter((z) => z.tendance === 'hausse' || z.tendance === 'nouvelle').map((z) => z.zone);
  const zonesBaisse = prediction.zones.filter((z) => z.tendance === 'baisse').map((z) => z.zone);

  const secteursExposes: Analyse['secteursExposes'] = [];
  for (const hs of prediction.hotspots.filter((x) => !x.connu)) if (!secteursExposes.some((s) => s.zone === hs.zone)) secteursExposes.push({ zone: hs.zone, motif: 'Aucun démantèlement enregistré, mais forte densité de PV récents dans les zones voisines (extension probable).' });
  for (const z of prediction.zones.filter((x) => x.tendance === 'hausse' || x.tendance === 'nouvelle')) if (!secteursExposes.some((s) => s.zone === z.zone)) secteursExposes.push({ zone: z.zone, motif: z.tendance === 'nouvelle' ? 'Zone apparue récemment dans les PV.' : `Activité en hausse : ${z.recent} PV sur 90 jours contre ${z.precedent} auparavant.` });

  const totEq = Math.max(1, stats.parType.reduce((s, c) => s + c.value, 0));
  const categories = stats.parType.map((c) => ({ ...c, part: Math.round((c.value / totEq) * 100) }));
  const multiRoles = list.reduce((n, d) => n + d.equipements.filter((e) => (e.types?.length ?? 1) > 1).length, 0);

  const priorites = prediction.zones.filter((z) => z.niveau !== 'Faible').slice(0, 6).map((z, i) => ({ rang: i + 1, zone: z.zone, niveau: z.niveau, score: z.score, action: ACTION[z.niveau][0], delai: ACTION[z.niveau][1] }));

  const synthese: string[] = [];
  if (!stats.pv) synthese.push('Aucun PV de démantèlement n’est encore enregistré : les analyses seront produites dès les premières saisies.');
  else {
    synthese.push(`${stats.pv} PV de démantèlement ont été enregistrés, portant sur ${stats.equipements} équipement(s) dans ${stats.zones} zone(s). La dernière intervention date du ${stats.derniere}.`);
    if (recurrentes[0]) synthese.push(`La zone la plus touchée est ${recurrentes[0].zone} (${recurrentes[0].pv} PV, soit ${recurrentes[0].part} % des interventions).`);
    if (tendanceMensuelle) synthese.push(tendanceMensuelle.texte);
    if (categories[0]) synthese.push(`L’équipement le plus souvent impliqué est « ${categories[0].name} » (${categories[0].part} % des équipements saisis).`);
    if (prediction.nbPv) synthese.push(`Prévision : environ ${prediction.prochainMois} PV attendus le mois prochain (fiabilité ${prediction.confiance.toLowerCase()}).`);
    if (priorites[0]) synthese.push(`Zone à contrôler en priorité : ${priorites[0].zone} (${priorites[0].niveau.toLowerCase()}, indice ${priorites[0].score}/100).`);
  }
  return { stats, prediction, recurrentes, tendanceMensuelle, zonesHausse, zonesBaisse, secteursExposes, categories, multiRoles, priorites, synthese };
}
