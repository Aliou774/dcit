import { ParaOpts, buildReport, fmtLongDate, kv, p, saveDocx, spacer, t, table, text } from '../../../core/report/docx-kit';
import { AnnexeData } from '../models';
import { bullet } from '../../../core/report/docx-kit';

export type CertView = Omit<AnnexeData, 'plagesMhz'>;

const NAVY = '0D2D61';
const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
const long = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : fmtLongDate(d); };
const line = (s: string, o: ParaOpts & { b?: boolean } = {}) => p(t(s, { b: o.b }), { after: 40, ...o });

/**
 * Courrier de transmission du certificat d'agrément (partie 1) suivi de
 * l'« ANNEXE 01 : Caractéristiques radioélectriques de l'équipement » (partie 2).
 */
export async function buildCertificatDocx(a: CertView, numero: string, dateIso = ''): Promise<Uint8Array> {
  const eq = [a.marque, a.modele].filter(Boolean).join(' ') || 'Équipement';
  const d = a.demandeur;
  const fonction = d.fonction.trim();
  const mme = /^\s*(mme|madame|mlle|mademoiselle)\b/i.test(d.nom);
  const civ = mme ? 'Madame' : 'Monsieur';
  const dest = fonction ? `${civ} ${/^(l[’']|la |le )/i.test(fonction) ? fonction : `l’${fonction}`}` : civ;
  const body: string[] = [];

  // ---------------------------------------------------------------- partie 1 : lettre
  body.push(line('N°-------------ARTP/DG/DCIT', { b: true, after: 200 }));
  body.push(line(`Dakar, le ${long(dateIso) || fmtLongDate()}`, { align: 'right', after: 200 }));
  body.push(line('LE DIRECTEUR GÉNÉRAL', { b: true, after: 200 }));
  // destinataire, aligné à droite de la page
  const to = [`A ${civ} ${d.nom || ''}`.trim(), d.fonction, d.societe, d.adresse, d.telephone ? `TEL : ${d.telephone}` : ''].filter(Boolean);
  to.forEach((l, i) => body.push(p(t(l, { b: i < 3 }), { ind: 5200, after: 20 })));
  body.push(spacer(160));
  body.push(p(t('Objet : ', { b: true }) + t('Certificat d’agrément'), { after: 60 }));
  body.push(p(t('Référence : ', { b: true }) + t(`Votre demande d’agrément${a.dateDemande && long(a.dateDemande) ? ` en date du ${long(a.dateDemande)}` : ''}`), { after: 220 }));
  body.push(text(`${dest},`));
  body.push(p(t('À la suite de votre demande rappelée en référence, nous vous transmettons, ci-joint, le certificat d’agrément numéro ') + t(numero, { b: true }) + t(' valable à compter de sa date de signature, pour une durée indéterminée.'), { align: 'both', after: 140 }));
  body.push(text('Les caractéristiques techniques de l’équipement sont détaillées en annexe.'));
  body.push(text(`Nous vous prions d’agréer, ${dest}, l’expression de notre considération distinguée.`));
  body.push(spacer(300));
  body.push(line('LE DIRECTEUR GÉNÉRAL', { b: true, align: 'right', after: 700 }));
  body.push(p(t('Pièces jointes : ', { b: true }) + t('01 Annexe technique et 01 Certificat d’Agrément'), { before: 400 }));

  // ---------------------------------------------------------------- partie 2 : annexe
  body.push(PAGE_BREAK);
  body.push(p(t('ANNEXE 01 : Caractéristiques radioélectriques de l’équipement', { b: true, color: NAVY, sz: 26 }), { align: 'center', after: 60 }));
  body.push(p(t(`Certificat d’agrément n° ${numero}`, { color: '5B6B86', sz: 20 }), { align: 'center', after: 240 }));
  body.push(kv('Désignation de l’équipement', a.designation));
  body.push(kv('Marque / type de l’équipement', eq === 'Équipement' ? '' : eq));
  body.push(kv('Nom du constructeur', [a.constructeur, a.paysConstructeur].filter(Boolean).join(', ')));
  body.push(p(t('Bandes de fréquences et technologies supportées :', { b: true }), { before: 160, after: 80, keepNext: true }));
  if (a.technologies.length) body.push(table([3600, 6038], ['Technologies supportées', 'Bandes de fréquences (MHz)'], a.technologies.map((x) => [x.technologie, x.bandes.replace(/\s*MHz\s*$/i, '')]), { boldCols: [0, 1] }));
  else body.push(text('Non renseigné', { i: true, color: '8A97AD' }));
  body.push(spacer(120));
  body.push(kv('Espacement des canaux', a.espacement));
  body.push(kv('Type de modulation', a.modulation));
  body.push(kv('Type d’antenne', a.typeAntenne));
  body.push(kv('Gain de l’antenne', a.gainAntenne));
  body.push(kv('Puissance', a.puissance));
  body.push(p(t('Déclaration de conformité avec les normes étrangères :', { b: true }), { before: 200, after: 80, keepNext: true }));
  const sec = (title: string, list: string[]) => {
    body.push(p(t(title, { b: true, color: NAVY }), { before: 80, after: 40, keepNext: true }));
    if (list.length) list.forEach((s) => body.push(bullet('', s)));
    else body.push(text('Non renseigné', { i: true, color: '8A97AD' }));
  };
  sec('EMC', a.normes.emc);
  sec('Spectre radioélectrique', a.normes.spectre);
  sec('Santé et Sécurité', a.normes.sante);
  if (a.normes.autres.length) sec('Autres références', a.normes.autres);
  return buildReport(body, `Certificat d’agrément ${numero}`);
}

export async function downloadCertificat(a: CertView, numero: string, dateIso = ''): Promise<void> {
  const name = `Certificat_agrement_${numero.replace(/[^\w-]+/g, '-')}_${[a.marque, a.modele].filter(Boolean).join('_').replace(/[^\w-]+/g, '_') || 'equipement'}.docx`;
  saveDocx(await buildCertificatDocx(a, numero, dateIso), name);
}
