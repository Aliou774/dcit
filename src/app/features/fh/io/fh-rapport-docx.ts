import { bullet, buildReport, callout, cover, fmtLongDate, h1, h2, note, table, text } from '../../../core/report/docx-kit';
import { FhAnalysis, FhResult, FhStatus } from '../models/fh.models';

const nf = (n: number) => n.toLocaleString('fr-FR');
const pct = (n: number) => `${(Math.round(n * 10) / 10).toString().replace('.', ',')} %`;
const rate = (a: number, b: number) => (b ? pct((a / b) * 100) : '—');
const plur = (n: number, s: string, p = s + 's') => `${nf(n)} ${n > 1 ? p : s}`;

const STATUT_LABEL: Partial<Record<FhStatus, string>> = {
  NC_FREQUENCE: 'Fréquence', NC_LB: 'Largeur de bande', NC_FREQUENCE_LB: 'Fréquence et LB', COUPLE_ILLICITE: 'Couple illicite',
};

export interface RapportMeta { libelle: string; auteur: string }

/**
 * Rapport Word de conformité, destiné à être relu par l'agent avant transmission à l'opérateur.
 * Entièrement rédigé à partir du bilan de la confrontation « base ARTP / mesures terrain ».
 */
export async function buildFhRapport(a: FhAnalysis, m: RapportMeta): Promise<Uint8Array> {
  const s = a.summary;
  const evaluees = s.evaluees ?? s.conformes + s.nonConformes;
  const nc = s.ncFrequence + s.ncLb + s.ncFrequenceLb;
  const date = new Date(a.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const controleesBase = s.planifiees - s.baseNonControlees;
  const body: string[] = [];

  body.push(cover('RAPPORT DE CONFORMITÉ DES LIAISONS EN FAISCEAUX HERTZIENS', m.libelle, [
    `Base de référence : ${a.baseFileName}`, `Mesures de terrain : ${a.fieldFileName}`, `Confrontation du ${date}`, `Édité le ${fmtLongDate()}${m.auteur ? ` par ${m.auteur}` : ''}`,
  ]));

  const tone = s.tauxConformite >= 80 ? 'ok' : s.tauxConformite >= 50 ? 'warn' : 'bad';
  const appr = s.tauxConformite >= 80 ? 'globalement satisfaisant' : s.tauxConformite >= 50 ? 'perfectible' : 'préoccupant';
  body.push(callout(`Taux de conformité : ${pct(s.tauxConformite)}`,
    `Sur ${plur(evaluees, 'liaison comparée', 'liaisons comparées')} à la base de l’ARTP, ${plur(s.conformes, 'liaison est conforme', 'liaisons sont conformes')} et ${plur(s.nonConformes, 'liaison présente', 'liaisons présentent')} un écart. Le niveau de conformité est jugé ${appr}.`, tone));

  // 1. Objet
  body.push(h1('1. Objet et périmètre du contrôle'));
  body.push(text(`Le présent rapport expose les résultats de la confrontation entre les paramètres radioélectriques des liaisons en faisceaux hertziens enregistrés dans la base de données de l’Autorité de Régulation des Télécommunications et des Postes (ARTP) et ceux relevés sur le terrain lors des missions de contrôle.`));
  body.push(text(`La base de référence « ${a.baseFileName} » recense ${plur(s.planifiees, 'liaison')}. Le fichier de mesures « ${a.fieldFileName} » comporte ${plur(s.controlees, 'ligne relevée', 'lignes relevées')}, soit ${plur(controleesBase, 'liaison de la base effectivement contrôlée', 'liaisons de la base effectivement contrôlées')} (${rate(controleesBase, s.planifiees)} de la base).`));

  // 2. Méthode
  body.push(h1('2. Méthodologie'));
  body.push(text(`Chaque liaison mesurée est rapprochée de la base par l’identifiant de ses deux sites. ${a.options.idMatch === 'intelligent' ? 'Le rapprochement a été effectué en mode intelligent : les écarts de format des identifiants (préfixes, séparateurs, casse) sont tolérés et chaque correction est comptabilisée.' : 'Le rapprochement a été effectué en mode strict : seuls les identifiants strictement identiques sont retenus.'} La liaison est ensuite comparée à la base sur deux paramètres : le couple de fréquences d’émission et de réception, et la largeur de bande.`));
  body.push(text(a.options.toleranceMhz ? `Un écart de ${String(a.options.toleranceMhz).replace('.', ',')} MHz a été toléré sur les fréquences.` : 'Aucune tolérance n’a été appliquée : les fréquences doivent être strictement égales à celles de la base.'));
  body.push(table([2800, 6838], ['Statut', 'Signification'], [
    ['Conforme', 'Fréquences et largeur de bande conformes aux valeurs assignées.'],
    ['Non conforme en fréquence', 'Le couple de fréquences relevé diffère de celui de la base.'],
    ['Non conforme en largeur de bande', 'La largeur de bande relevée diffère de celle de la base.'],
    ['Non conforme en fréquence et largeur de bande', 'Les deux paramètres diffèrent de la base.'],
    ['New Link', 'Liaison relevée sur le terrain mais absente de la base de l’ARTP.'],
    ['FH non trouvée', 'Liaison pour laquelle aucune fréquence n’a pu être relevée.'],
    ['Couple de fréquences illicite', 'Couple additionnel non attribué sur une liaison dont un autre couple est conforme.'],
    ['Résiliation', 'Liaison signalée comme résiliée lors du contrôle.'],
  ], { boldCols: [0], fontSz: 20 }));

  // 3. Résultats
  body.push(h1('3. Synthèse des résultats'));
  body.push(text(`Sur les ${plur(s.fonctionnelles, 'liaison fonctionnelle', 'liaisons fonctionnelles')} contrôlées, ${nf(s.conformes)} sont conformes, soit un taux de conformité de ${pct(s.tauxConformite)}. ${nf(nc)} ${nc > 1 ? 'liaisons sont non conformes' : 'liaison est non conforme'}${nc ? `, dont ${nf(s.ncFrequence)} en fréquence, ${nf(s.ncLb)} en largeur de bande et ${nf(s.ncFrequenceLb)} sur les deux paramètres` : ''}.`));
  body.push(table([6000, 3638], ['Indicateur', 'Valeur'], [
    ['Liaisons de la base ARTP', nf(s.planifiees)],
    ['Liaisons de la base contrôlées', `${nf(controleesBase)} (${rate(controleesBase, s.planifiees)})`],
    ['Liaisons de la base restant à contrôler', `${nf(s.baseNonControlees)} (${rate(s.baseNonControlees, s.planifiees)})`],
    ['Lignes du fichier de mesures', nf(s.controlees)],
    ['Liaisons fonctionnelles', nf(s.fonctionnelles)],
    ['Liaisons conformes', nf(s.conformes)],
    ['Liaisons non conformes', nf(s.nonConformes)],
    ['New Link (absentes de la base)', nf(s.nonTrouvees)],
    ['FH non trouvées', nf(s.nonMesurees)],
    ['Couples de fréquences illicites', nf(s.couplesIllicites ?? 0)],
    ['Résiliations constatées', nf(s.resiliationsTerrain ?? 0)],
    ['Liaisons de la base résiliées', nf(s.resiliees)],
    ['Doublons dans les mesures', nf(s.doublonsTerrain)],
  ], { boldCols: [1] }));

  // 4. Régions
  body.push(h1('4. Résultats par région'));
  const regs = s.parRegion.map((r) => ({ ...r, nc: r.ncFrequence + r.ncLb + r.ncFrequenceLb, comp: r.conformes + r.ncFrequence + r.ncLb + r.ncFrequenceLb }));
  const ranked = regs.filter((r) => r.comp >= 3).sort((x, y) => y.conformes / y.comp - x.conformes / x.comp);
  if (ranked.length > 1) {
    const best = ranked[0], worst = ranked[ranked.length - 1];
    body.push(text(`La région de ${best.region} affiche le meilleur taux de conformité (${rate(best.conformes, best.comp)} sur ${plur(best.comp, 'liaison comparée', 'liaisons comparées')}). À l’inverse, la région de ${worst.region} présente le taux le plus faible (${rate(worst.conformes, worst.comp)} sur ${plur(worst.comp, 'liaison comparée', 'liaisons comparées')}) et appelle une attention particulière.`));
  } else body.push(text('Le tableau ci-dessous détaille les résultats obtenus dans chaque région.'));
  body.push(table([1900, 1300, 1300, 1050, 900, 1500, 1688], ['Région', 'Contrôlées', 'Conformes', 'NC fréq.', 'NC LB', 'NC fréq. + LB', 'New Link'],
    regs.map((r) => [r.region, nf(r.controlees), nf(r.conformes), nf(r.ncFrequence), nf(r.ncLb), nf(r.ncFrequenceLb), nf(r.nonTrouvees)]), { boldCols: [1, 2], fontSz: 20 }));

  // 5. Analyse
  body.push(h1('5. Analyse des écarts constatés'));
  body.push(h2('5.1 Non-conformités'));
  body.push(text(nc ? `${plur(nc, 'liaison présente', 'liaisons présentent')} un écart par rapport aux paramètres assignés. Les écarts de fréquence (${nf(s.ncFrequence)}) traduisent l’utilisation d’un couple de fréquences différent de celui autorisé ; ceux de largeur de bande (${nf(s.ncLb)}) révèlent une occupation spectrale différente de celle prévue ; ${nf(s.ncFrequenceLb)} liaison(s) cumulent les deux écarts. Ces situations doivent être régularisées par l’opérateur concerné.` : 'Aucune non-conformité de fréquence ou de largeur de bande n’a été constatée sur les liaisons comparées.'));
  body.push(h2('5.2 Liaisons absentes de la base (New Link)'));
  body.push(text(s.nonTrouvees ? `${plur(s.nonTrouvees, 'liaison relevée sur le terrain ne figure', 'liaisons relevées sur le terrain ne figurent')} pas dans la base de l’ARTP. Il appartient à l’opérateur de justifier leur autorisation ou de procéder à leur régularisation.` : 'Toutes les liaisons relevées sur le terrain figurent dans la base de l’ARTP.'));
  body.push(h2('5.3 Couples de fréquences illicites et résiliations'));
  body.push(text(`${(s.couplesIllicites ?? 0) ? `${plur(s.couplesIllicites ?? 0, 'couple de fréquences additionnel illicite a été détecté', 'couples de fréquences additionnels illicites ont été détectés')} sur des liaisons dont un autre couple est conforme.` : 'Aucun couple de fréquences additionnel illicite n’a été détecté.'} ${(s.resiliationsTerrain ?? 0) ? `${plur(s.resiliationsTerrain ?? 0, 'résiliation a été constatée', 'résiliations ont été constatées')} lors des contrôles.` : 'Aucune résiliation n’a été constatée lors des contrôles.'}`));
  body.push(h2('5.4 Qualité des données'));
  body.push(text(`${s.nonMesurees ? `${plur(s.nonMesurees, 'liaison n’a', 'liaisons n’ont')} pas pu être mesurée${s.nonMesurees > 1 ? 's' : ''} (fréquences non relevées). ` : ''}${s.doublonsTerrain ? `${plur(s.doublonsTerrain, 'doublon a été identifié', 'doublons ont été identifiés')} dans le fichier de mesures. ` : 'Aucun doublon n’a été identifié dans le fichier de mesures. '}${s.idsCorriges + s.idsApproches ? `${nf(s.idsCorriges)} identifiant(s) de site ont été corrigés et ${nf(s.idsApproches)} rapprochés par approximation ; ils méritent une vérification.` : 'Les identifiants de site étaient cohérents avec la base.'}`));

  // 6. Liste des écarts
  const ecarts: FhResult[] = a.results.filter((r) => r.status in STATUT_LABEL);
  body.push(h1('6. Liste des liaisons en écart'));
  if (ecarts.length) {
    const MAX = 120;
    body.push(text(`Le tableau suivant présente les ${nf(Math.min(ecarts.length, MAX))} premières liaisons en écart${ecarts.length > MAX ? ` sur ${nf(ecarts.length)}` : ''}. La liste complète est disponible dans l’export Excel de la confrontation.`));
    body.push(table([1300, 1750, 1750, 1500, 1500, 1838], ['Région', 'Site A', 'Site B', 'Relevé Tx / Rx (MHz)', 'Base Tx / Rx (MHz)', 'Écart'],
      ecarts.slice(0, MAX).map((r) => [r.region, r.siteIdA || r.nomA, r.siteIdB || r.nomB, `${r.tx} / ${r.rx}`, r.baseRow ? `${r.baseTx} / ${r.baseRx}` : '—', STATUT_LABEL[r.status] ?? '']), { fontSz: 17 }));
  } else body.push(text('Aucune liaison en écart n’est à signaler.'));

  // 7. Recommandations
  body.push(h1('7. Recommandations'));
  const rec: string[] = [];
  if (nc) rec.push(`Inviter l’opérateur à mettre en conformité les ${plur(nc, 'liaison non conforme', 'liaisons non conformes')}, ou à justifier les paramètres relevés.`);
  if (s.nonTrouvees) rec.push(`Demander à l’opérateur de régulariser ou de justifier les ${plur(s.nonTrouvees, 'liaison absente', 'liaisons absentes')} de la base.`);
  if (s.couplesIllicites) rec.push('Faire cesser l’exploitation des couples de fréquences additionnels non attribués.');
  if (s.baseNonControlees) rec.push(`Programmer le contrôle des ${plur(s.baseNonControlees, 'liaison restante', 'liaisons restantes')} de la base (${rate(s.baseNonControlees, s.planifiees)}).`);
  if (s.doublonsTerrain) rec.push('Supprimer les doublons du fichier de mesures avant toute exploitation ultérieure.');
  if (s.idsCorriges + s.idsApproches) rec.push('Vérifier les identifiants de sites corrigés ou approchés pour fiabiliser la base.');
  if (!rec.length) rec.push('Poursuivre les contrôles périodiques afin de maintenir ce niveau de conformité.');
  rec.forEach((r) => body.push(bullet(r)));

  // 8. Conclusion
  body.push(h1('8. Conclusion'));
  body.push(text(`La confrontation des mesures de terrain à la base de l’ARTP fait ressortir un taux de conformité de ${pct(s.tauxConformite)}, ${appr}. ${nc || s.nonTrouvees ? 'Les écarts relevés devront faire l’objet d’une régularisation par l’opérateur dans les meilleurs délais, sous le contrôle des services de l’ARTP.' : 'Aucun écart n’appelle de régularisation à ce stade.'}`));
  body.push(note('Ce rapport est établi à partir des fichiers importés. Il doit être relu et validé par l’agent responsable avant sa transmission à l’opérateur concerné.'));
  return buildReport(body, 'Rapport de conformité des faisceaux hertziens');
}
