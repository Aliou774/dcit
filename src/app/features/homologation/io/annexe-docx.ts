import { bullet, buildReport, callout, cover, fmtLongDate, h1, h2, kv, note, saveDocx, table, text } from '../../../core/report/docx-kit';
import { fmtDate } from '../engine/text-utils';
import { AnnexeData } from '../models';

/** Équipement à décrire : une annexe fusionnée ou un enregistrement du registre. */
export type AnnexeView = Omit<AnnexeData, 'plagesMhz'>;

const NR = 'Non renseigné';
const ghost = (v: string) => (v ? v : { text: NR, color: '8A97AD', bold: false });

/** Document « Homologation » : caractéristiques radioélectriques, rédigée comme l'annexe d'un certificat d'agrément. */
export async function buildAnnexeDocx(a: AnnexeView, sources: string[] = []): Promise<Uint8Array> {
  const eq = [a.marque, a.modele].filter(Boolean).join(' ') || 'Équipement';
  const body: string[] = [];
  body.push(cover('HOMOLOGATION', 'Fiche technique de l’équipement — caractéristiques radioélectriques', [eq, `Édité le ${fmtLongDate()}`]));

  const hasLetter = a.numeroAgrement || a.demandeur.societe || a.demandeur.nom || a.dateDemande;
  if (hasLetter) {
    body.push(h1('Références de la demande'));
    const rows: [string, string][] = [];
    if (a.numeroAgrement) rows.push(['Certificat d’agrément n°', a.numeroAgrement]);
    if (a.dateDemande) rows.push(['Demande en date du', fmtDate(a.dateDemande)]);
    if (a.demandeur.societe) rows.push(['Demandeur', a.demandeur.societe]);
    if (a.demandeur.nom) rows.push(['Représentant', `${a.demandeur.nom}${a.demandeur.fonction ? `, ${a.demandeur.fonction}` : ''}`]);
    if (a.demandeur.adresse) rows.push(['Adresse', a.demandeur.adresse]);
    if (a.demandeur.email) rows.push(['Courriel', a.demandeur.email]);
    if (a.demandeur.telephone) rows.push(['Téléphone', a.demandeur.telephone]);
    body.push(table([3300, 6338], ['Rubrique', 'Information extraite'], rows, { boldCols: [1] }));
  }

  body.push(h1('1. Identification de l’équipement'));
  body.push(table([3300, 6338], ['Rubrique', 'Information extraite'], [
    ['Désignation de l’équipement', ghost(a.designation)],
    ['Marque / type de l’équipement', ghost(eq === 'Équipement' ? '' : eq)],
    ...(a.modeles.length > 1 ? [['Références couvertes', a.modeles.join(', ')] as [string, string]] : []),
    ['Nom du constructeur', ghost([a.constructeur, a.paysConstructeur].filter(Boolean).join(', '))],
  ], { boldCols: [1] }));

  body.push(h1('2. Bandes de fréquences et technologies supportées'));
  if (a.technologies.length) body.push(table([3600, 6038], ['Technologies supportées', 'Bandes de fréquences'], a.technologies.map((x) => [x.technologie, /(?:k|M|G)Hz/.test(x.bandes) ? x.bandes : `${x.bandes} MHz`]), { boldCols: [0, 1] }));
  else body.push(text(NR, { i: true, color: '8A97AD' }));

  body.push(h1('3. Caractéristiques radioélectriques'));
  body.push(table([3300, 6338], ['Rubrique', 'Information extraite'], [
    ['Espacement des canaux', ghost(a.espacement)],
    ['Type de modulation', ghost(a.modulation)],
    ['Type d’antenne', ghost(a.typeAntenne)],
    ['Gain de l’antenne', ghost(a.gainAntenne)],
    ['Puissance', ghost(a.puissance)],
  ], { boldCols: [1] }));

  body.push(h1('4. Déclaration de conformité avec les normes étrangères'));
  const sec = (title: string, list: string[]) => {
    body.push(h2(title));
    if (list.length) list.forEach((s) => body.push(bullet('', s)));
    else body.push(text(NR, { i: true, color: '8A97AD' }));
  };
  sec('EMC (compatibilité électromagnétique)', a.normes.emc);
  sec('Spectre radioélectrique', a.normes.spectre);
  sec('Santé et sécurité', a.normes.sante);
  if (a.normes.autres.length) sec('Autres références', a.normes.autres);

  body.push(callout('À valider par l’agent instructeur', 'Les informations ci-dessus ont été extraites automatiquement des documents fournis. Elles doivent être vérifiées avant toute diffusion ou décision.', 'info'));
  if (sources.length) {
    const short = sources.map((n) => n.replace(/#U\d+/g, '').replace(/[_ -]*U\d{10,}/g, '').replace(/\.(pdf|docx|txt)$/i, '').slice(0, 42));
    body.push(note(`Documents analysés (${sources.length}) : ${short.slice(0, 6).join(' ; ')}${short.length > 6 ? ` … et ${short.length - 6} autre(s)` : ''}`));
  }
  return buildReport(body, `Homologation — ${eq}`);
}

export async function downloadAnnexe(a: AnnexeView, sources: string[] = []): Promise<void> {
  const name = `Homologation_${[a.marque, a.modele].filter(Boolean).join('_').replace(/[^\w-]+/g, '_') || 'equipement'}.docx`;
  saveDocx(await buildAnnexeDocx(a, sources), name);
}
