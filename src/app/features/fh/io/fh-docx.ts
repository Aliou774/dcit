import { bullet, buildReport, callout, cover, fmtLongDate, h1, note, saveDocx, stats, table, text } from '../../../core/report/docx-kit';
import { FhAnalysis } from '../models/fh.models';

const pct = (n: number) => `${(Math.round(n * 10) / 10).toString().replace('.', ',')} %`;

/** Rapport Word de l'analyse de conformité des faisceaux hertziens (base ARTP × mesures terrain). */
export async function buildFhDocx(a: FhAnalysis): Promise<Uint8Array> {
  const s = a.summary;
  const body: string[] = [];
  body.push(cover('RAPPORT DE CONFORMITÉ DES FAISCEAUX HERTZIENS', 'Comparaison de la base de planification et des mesures terrain', [`${a.fieldFileName} / ${a.baseFileName}`, `Analyse du ${new Date(a.createdAt).toLocaleDateString('fr-FR')} · Édité le ${fmtLongDate()}`]));
  body.push(callout(`Taux de conformité : ${pct(s.tauxConformite)}`, `${s.conformes} liaison(s) conforme(s) sur ${s.evaluees ?? s.fonctionnelles} liaison(s) comparée(s) à la base ; ${s.nonConformes} non conforme(s).`, s.tauxConformite >= 80 ? 'ok' : s.tauxConformite >= 50 ? 'warn' : 'bad'));
  body.push(stats([
    { label: 'Liaisons contrôlées', value: String(s.controlees), tone: 'info' },
    { label: 'Conformes', value: String(s.conformes), tone: 'ok' },
    { label: 'Non conformes', value: String(s.nonConformes), tone: 'bad' },
    { label: 'New Link', value: String(s.nonTrouvees), tone: 'warn' },
  ]));
  body.push(h1('1. Résultats globaux'));
  body.push(table([6000, 3638], ['Indicateur', 'Valeur'], [
    ['Liaisons totales (base ARTP)', String(s.planifiees)], ['Liaisons contrôlées / base ARTP', `${s.planifiees - s.baseNonControlees} (${s.planifiees ? Math.round(((s.planifiees - s.baseNonControlees) / s.planifiees) * 1000) / 10 : 0} %)`], ['Liaisons restantes à contrôler', `${s.baseNonControlees} (${s.planifiees ? Math.round((s.baseNonControlees / s.planifiees) * 1000) / 10 : 0} %)`], ['Liaisons résiliées', String(s.resiliees)], ['Lignes du fichier de mesures', String(s.controlees)],
    ['Liaisons fonctionnelles', String(s.fonctionnelles)], ['Conformes', String(s.conformes)], ['Non conformes', String(s.nonConformes)],
    ['dont fréquence', String(s.ncFrequence)], ['dont largeur de bande', String(s.ncLb)], ['dont fréquence et largeur de bande', String(s.ncFrequenceLb)],
    ['New Link (absentes de la base)', String(s.nonTrouvees)], ['FH non trouvées (Tx/Rx vides)', String(s.nonMesurees)], ['Couples de fréquences illicites', String(s.couplesIllicites ?? 0)], ['Résiliations (R)', String(s.resiliationsTerrain ?? 0)], ['Doublons sur le terrain', String(s.doublonsTerrain)],
    ['Identifiants corrigés / approchés', `${s.idsCorriges} / ${s.idsApproches}`], ['Liaisons de la base non contrôlées', String(s.baseNonControlees)],
  ], { boldCols: [1] }));
  body.push(h1('2. Résultats par région'));
  body.push(table([2600, 1200, 1200, 1200, 1200, 1200, 1038], ['Région', 'Contrôlées', 'Conformes', 'NC fréq.', 'NC LB', 'NC fréq.+LB', 'New Link'], s.parRegion.map((r) => [r.region, String(r.controlees), String(r.conformes), String(r.ncFrequence), String(r.ncLb), String(r.ncFrequenceLb), String(r.nonTrouvees)]), { boldCols: [1, 2, 3, 4, 5, 6], fontSz: 20 }));
  body.push(h1('3. Méthode'));
  body.push(text('Chaque liaison mesurée sur le terrain est rapprochée de la base de planification par son identifiant (correspondance intelligente des identifiants proches), puis la fréquence et la largeur de bande mesurées sont comparées aux valeurs assignées.'));
  body.push(bullet(a.options.toleranceMhz ? ` MHz de tolérance sur la fréquence.` : ' MHz de tolérance sur la fréquence (comparaison stricte).', String(a.options.toleranceMhz)));
  body.push(note('Document établi à partir des fichiers importés ; les décisions de mise en demeure restent de la responsabilité de l’agent.'));
  return buildReport(body, 'Conformité des faisceaux hertziens');
}

export async function downloadFhDocx(a: FhAnalysis): Promise<void> {
  saveDocx(await buildFhDocx(a), `Rapport_conformite_FH_${new Date().toISOString().slice(0, 10)}.docx`);
}
