import { bullet, buildReport, callout, cover, fmtLongDate, h1, h2, note, saveDocx, stats, table, text } from '../../../core/report/docx-kit';
import { fmtDate } from '../engine/text-utils';
import { DOC_KIND_LABEL, DossierResult, FIELD_KEYS, FIELD_LABEL, RISK_LABEL, RiskLevel, SEVERITY_LABEL } from '../models';

const TONE: Record<RiskLevel, 'ok' | 'warn' | 'bad'> = { CRITIQUE: 'bad', ELEVE: 'bad', MOYEN: 'warn', FAIBLE: 'ok' };
const SIG = { PRESENTE: 'Présente', VIDE: 'Cadre vide', ABSENTE: 'Absente', NUMERIQUE: 'Numérique' } as const;

/** Fiche de synthèse d'un dossier : informations générales, pièces, anomalies, risque, recommandations. */
export async function buildSyntheseDocx(r: DossierResult): Promise<Uint8Array> {
  const body: string[] = [];
  body.push(cover('FICHE DE SYNTHÈSE', 'Dossier d’homologation d’équipement', [`${r.id} · ${r.name}`, `Édité le ${fmtLongDate()}`]));
  body.push(callout(`Niveau de risque : ${RISK_LABEL[r.risk].toUpperCase()} — score ${r.riskScore}/100`, r.summary, TONE[r.risk]));

  const recues = r.pieces.filter((p) => p.present).length;
  body.push(stats([
    { label: 'Pièces reçues', value: `${recues}/${r.pieces.length}`, tone: recues === r.pieces.length ? 'ok' : 'warn' },
    { label: 'Anomalies', value: String(r.anomalies.length), tone: r.anomalies.length ? 'warn' : 'ok' },
    { label: 'Doublons', value: String(r.duplicates.length), tone: r.duplicates.length ? 'bad' : 'ok' },
    { label: 'Champs extraits', value: `${r.extracted}/7`, tone: 'info' },
  ]));

  body.push(h1('1. Informations générales'));
  body.push(table([3300, 6338], ['Rubrique', 'Valeur retenue'], [
    ...FIELD_KEYS.map((k) => [FIELD_LABEL[k], r.fields[k].found ? r.fields[k].value : { text: 'Non trouvé', color: 'C8323A', bold: false }] as [string, string | { text: string; color: string; bold: boolean }]),
    ['Numéro de série', r.serie],
    ['Demandeur', r.demandeur],
    ['Date de la demande', r.dateDemande ? fmtDate(r.dateDemande) : ''],
    ...(r.annexe.numeroAgrement ? [['Certificat d’agrément n°', r.annexe.numeroAgrement] as [string, string]] : []),
  ], { boldCols: [1] }));

  body.push(h1('2. Pièces du dossier'));
  body.push(table([3400, 1700, 4538], ['Pièce', 'État', 'Document(s)'], r.pieces.map((p) => [
    p.label,
    p.present ? { text: 'Reçue', color: '1B8A5A', bold: true } : { text: p.required ? 'Manquante' : 'Non fournie', color: p.required ? 'C8323A' : '8A97AD', bold: true },
    p.docs.join(' ; '),
  ])));
  body.push(h2('Documents lus'));
  body.push(table([4100, 2200, 900, 2438], ['Document', 'Type', 'Pages', 'Signature'], r.documents.map((d) => [d.name, DOC_KIND_LABEL[d.kind], String(d.pages), d.scanned ? 'Illisible (scan)' : SIG[d.signature]]), { fontSz: 20 }));

  body.push(h1('3. Anomalies détectées'));
  if (!r.anomalies.length) body.push(text('Aucune anomalie détectée par les règles automatiques.', { i: true }));
  else body.push(table([1600, 3000, 5038], ['Gravité', 'Anomalie', 'Détail'], r.anomalies.map((a) => [{ text: SEVERITY_LABEL[a.severity], bold: true, color: a.severity === 'critique' || a.severity === 'rouge' ? 'C8323A' : a.severity === 'orange' || a.severity === 'doublon' ? 'B8661A' : '2A6FDB' }, { text: a.title, bold: true }, a.message]), { fontSz: 21 }));

  let n = 4;
  if (r.duplicates.length) {
    body.push(h1(`${n++}. Doublons`));
    body.push(table([2200, 3000, 4438], ['Type', 'Avec', 'Détail'], r.duplicates.map((d) => [d.type === 'HOMOLOGUE' ? 'Déjà enregistré' : d.type === 'DEMANDE' ? 'Déjà demandé' : 'Référence proche', { text: d.with, bold: true }, d.detail]), { fontSz: 21 }));
  }
  body.push(h1(`${n}. Recommandations`));
  r.recommendations.forEach((x) => body.push(bullet(x)));
  body.push(note('Aide à la décision : l’agent instructeur reste responsable de l’avis. La présence d’une signature est constatée, sa validité n’est pas vérifiée.'));
  return buildReport(body, `Fiche de synthèse — ${r.name}`);
}

export async function downloadSynthese(r: DossierResult): Promise<void> {
  saveDocx(await buildSyntheseDocx(r), `Fiche_synthese_${r.id}.docx`);
}
