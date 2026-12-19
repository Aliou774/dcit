import { bullet, buildReport, callout, cover, fmtLongDate, h1, h2, note, saveDocx, stats, table, text } from '../../../../core/report/docx-kit';
import { COMMENT_CATEGORY_LABEL, PocAnalysis, PocStatus } from '../poc.models';

const STATUT: Record<PocStatus, string> = { CONFORME: 'Conforme', ACCEPTABLE: 'Acceptable', A_SURVEILLER: 'À surveiller', NON_CONFORME: 'Non conforme' };
const ALERTE: Record<string, string> = { DOUBLON: 'Doublons', COMMENTAIRE: 'Commentaires critiques', DONNEES: 'Données manquantes' };
const pct = (n: number) => `${(Math.round(n * 10) / 10).toString().replace('.', ',')} %`;

/** Rapport Word du contrôle de qualité des données de faisceaux hertziens (POC). */
export async function buildPocDocx(a: PocAnalysis): Promise<Uint8Array> {
  const s = a.summary;
  const body: string[] = [];
  body.push(cover('RAPPORT DE CONTRÔLE DE LA QUALITÉ DES DONNÉES', 'Faisceaux hertziens — analyse des fichiers opérateurs', [a.files.map((f) => f.fileName).join(', '), `Analyse du ${new Date(a.createdAt).toLocaleDateString('fr-FR')} · Édité le ${fmtLongDate()}`]));
  const tone = s.tauxAcceptable >= 80 ? 'ok' : s.tauxAcceptable >= 50 ? 'warn' : 'bad';
  body.push(callout(`Score moyen de qualité : ${String(Math.round(s.scoreMoyen * 10) / 10).replace(".", ",")}/100`, `${s.liaisons} liaisons de ${s.operateurs || 1} opérateur(s) ont été contrôlées ; ${pct(s.tauxConformite)} sont conformes et ${pct(s.tauxAcceptable)} conformes ou acceptables. ${s.alertes} alerte(s) ont été levées, dont ${s.alertesCritiques} critique(s).`, tone));
  body.push(stats([
    { label: 'Liaisons', value: String(s.liaisons), tone: 'info' },
    { label: 'Conformes', value: String(s.parStatut.CONFORME), tone: 'ok' },
    { label: 'À surveiller', value: String(s.parStatut.A_SURVEILLER), tone: 'warn' },
    { label: 'Non conformes', value: String(s.parStatut.NON_CONFORME), tone: 'bad' },
  ]));

  body.push(h1('1. Synthèse par statut'));
  body.push(table([5000, 2300, 2338], ['Statut', 'Liaisons', 'Part'], (Object.keys(STATUT) as PocStatus[]).map((k) => [STATUT[k], String(s.parStatut[k]), pct(s.liaisons ? (s.parStatut[k] * 100) / s.liaisons : 0)]), { boldCols: [1, 2] }));

  body.push(h1('2. Résultats par opérateur'));
  body.push(table([3400, 1600, 1600, 1500, 1538], ['Opérateur', 'Liaisons', 'Score moyen', 'Conformes', 'En anomalie'], s.parOperateur.map((o) => [o.operator, String(o.liaisons), String(Math.round(o.scoreMoyen * 10) / 10), String(o.conformes), String(o.anomalies)]), { boldCols: [1, 2, 3, 4] }));

  body.push(h1('3. Anomalies détectées'));
  body.push(table([6000, 3638], ['Type d’alerte', 'Nombre'], (Object.entries(s.alertesParType) as [string, number][]).map(([k, n]) => [ALERTE[k] ?? k, String(n)]), { boldCols: [1] }));
  body.push(h2('Doublons et atypies'));
  body.push(bullet(` doublon(s) confirmé(s) et ${s.doublonsProbables} probable(s).`, String(s.doublonsConfirmes)));
  body.push(bullet(` liaison(s) atypique(s) selon l’Isolation Forest (modèle d’apprentissage non supervisé).`, String(s.atypiques)));
  body.push(bullet(` liaison(s) à examiner en priorité.`, String(s.prioritesCritiques)));

  if (s.commentairesAnalyses) {
    body.push(h1('4. Analyse des commentaires'));
    body.push(text(`${s.commentairesAnalyses} commentaire(s) analysé(s), dont ${s.commentairesCritiques} critique(s).`));
    body.push(table([6000, 3638], ['Catégorie', 'Nombre'], s.commentairesParCategorie.map((c) => [COMMENT_CATEGORY_LABEL[c.category], String(c.count)]), { boldCols: [1] }));
  }
  if (s.donneesManquantes.length) {
    body.push(h1('5. Données manquantes'));
    body.push(table([6000, 3638], ['Champ', 'Lignes concernées'], s.donneesManquantes.map((d) => [d.label, String(d.count)]), { boldCols: [1] }));
  }
  if (a.systemicMissing.length) body.push(callout('Limites de l’analyse', `Champs absents de tout le fichier : ${a.systemicMissing.join(', ')}. Les contrôles correspondants n’ont pas pu être exécutés.`, 'warn'));
  body.push(note('Aide à la décision : les anomalies signalées doivent être confirmées par l’agent avant toute démarche auprès des opérateurs.'));
  return buildReport(body, 'Contrôle qualité des données FH');
}

export async function downloadPocDocx(a: PocAnalysis): Promise<void> {
  saveDocx(await buildPocDocx(a), `Rapport_qualite_FH_${new Date().toISOString().slice(0, 10)}.docx`);
}
