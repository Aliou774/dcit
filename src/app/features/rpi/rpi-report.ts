import { buildReport, bullet, cover, fmtLongDate, h1, h2, note, saveDocx, table, text } from '../../core/report/docx-kit';
import { CATS, CAT_LABEL, Planning, Row, RpiCat, RpiPv } from './rpi.models';

const fd = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);
const s = (pv: RpiPv, k: string) => { const v = pv.data[k]; return typeof v === 'string' ? v.trim() : ''; };
const join = (a: string[], sep: string) => a.filter(Boolean).join(sep);
const pct = (a: number, b: number) => (b > 0 ? `${(Math.round((a / b) * 1000) / 10).toString().replace('.', ',')} %` : '0 %');
const rowsOf = (pv: RpiPv): Row[] => (Array.isArray(pv.data['equipements']) ? (pv.data['equipements'] as Row[]) : []);

const contact = (pv: RpiPv) => join([pv.raisonSociale, s(pv, 'contact') || s(pv, 'contactTel'), s(pv, 'telephone')], ' — ');
const adresse = (pv: RpiPv) => join([s(pv, 'adresse') || s(pv, 'adresseTel') || s(pv, 'adresseA') || s(pv, 'site'), s(pv, 'ville')], ', ');
const freqs = (pv: RpiPv) => {
  if (pv.type === 'VSAT') return join([s(pv, 'freqEm') && `Tx ${s(pv, 'freqEm')} MHz`, s(pv, 'freqRx') && `Rx ${s(pv, 'freqRx')} MHz`], ' / ');
  if (pv.type === 'BLR') return join([s(pv, 'tx') && `Tx ${s(pv, 'tx')} MHz`, s(pv, 'rx') && `Rx ${s(pv, 'rx')} MHz`], ' / ');
  return join(rowsOf(pv).map((r) => r['frequences'] ?? ''), ' ; ');
};
const equips = (pv: RpiPv) => {
  if (pv.type === 'VSAT') return join([s(pv, 'modem'), s(pv, 'diametre') && `antenne ${s(pv, 'diametre')} m`], ', ');
  if (pv.type === 'BLR') return join([join([s(pv, 'marqueEA'), s(pv, 'typeEA')], ' '), join([s(pv, 'marqueEB'), s(pv, 'typeEB')], ' ')], ' ; ');
  return join(rowsOf(pv).map((r) => join([r['nbr'], r['marque'], r['fonction'] && `(${r['fonction']})`], ' ')), ' ; ');
};
const colour = (p: RpiPv) => (p.statut === 'CONFORME' ? '1B8A5A' : p.statut === 'NON_CONFORME' ? 'C8323A' : 'B8661A');

/** Rapport de campagne (Word) au plan du rapport « Contrôle des RPI » : synthèse, tableaux par service, conformité, conclusion. */
export async function buildRpiReport(year: number, latest: RpiPv[], plan: Planning, resiliations: RpiPv[]): Promise<Uint8Array> {
  const by = (c: RpiCat) => latest.filter((p) => p.cat === c).sort((a, b) => a.datePv.localeCompare(b.datePv));
  const planTot = CATS.reduce((a, c) => a + (plan[c] ?? 0), 0);
  const ctrl = latest.length;
  const nf = latest.filter((p) => p.statut === 'NON_FONCTIONNEL').length;
  const conf = latest.filter((p) => p.statut === 'CONFORME').length;
  const nconf = latest.filter((p) => p.statut === 'NON_CONFORME').length;
  const body: string[] = [];

  body.push(cover('RAPPORT DE CONTRÔLE DES RÉSEAUX PRIVÉS INDÉPENDANTS (RPI)', `Campagne ${year}`, ['DCIT — Département Homologation et Contrôle Fréquence (DHCF)', 'Service Contrôle et Mesures RF (SCM)', `Édité le ${fmtLongDate()}`]));
  body.push(table([2000, 2600, 2600, 2438], ['', 'Rédaction', 'Validation', 'Approbation'], [['Noms', '', '', '']], { boldCols: [0] }));

  body.push(h1('I. Introduction'));
  body.push(text(`Dans le cadre de ses missions de contrôle du spectre des fréquences radioélectriques, la Direction du Contrôle et de l’Inspection Technique (DCIT) a procédé au contrôle des réseaux privés indépendants (RPI) selon le planning annuel de la campagne ${year}.`));
  body.push(text('Cette campagne vise à fiabiliser la base de données des permissionnaires des réseaux radioélectriques et à vérifier la conformité des réseaux aux fréquences assignées par l’Autorité de régulation, ainsi que l’exhaustivité des équipements déclarés. Un procès-verbal est établi à l’issue de chaque contrôle.'));

  body.push(h1('II. Matériel utilisé et mode opératoire'));
  body.push(h2('1. Matériel utilisé'));
  body.push(text('À compléter : matériel de mesure et de contrôle utilisé lors de la campagne.', { i: true }));
  body.push(h2('2. Mode opératoire'));
  body.push(text('Le contrôle consiste à vérifier sur site : le fonctionnement du réseau, les équipements radioélectriques en service, les fréquences exploitées et les coordonnées du lieu d’exploitation, puis à les comparer aux parties annexes de l’autorisation. Les données administratives (raison sociale, personne technique à contacter, adresse) sont également vérifiées.'));

  body.push(h1('III. Présentation des résultats du contrôle'));
  body.push(text(`Sur les ${planTot} réseaux planifiés, ${ctrl} ont été contrôlés durant cette campagne et ${Math.max(0, planTot - ctrl)} n’ont pas été contrôlés. Sur les ${ctrl} réseaux contrôlés, ${nf} sont non fonctionnels et ${conf + nconf} sont fonctionnels (${conf} conformes, ${nconf} non conformes).`));
  body.push(text('Bilan des réseaux RPI contrôlés par type de service :'));
  const cell = (f: (c: RpiCat) => string | number, tot: string | number): string[] => [...CATS.map((c) => String(f(c))), String(tot)];
  const l = (c: RpiCat) => by(c);
  body.push(table([2400, 1100, 1100, 1250, 900, 900, 1000], ['', ...CATS.map((c) => CAT_LABEL[c]), 'TOTAL'], [
    ['Réseaux planifiés', ...cell((c) => plan[c] ?? 0, planTot)],
    ['Réseaux contrôlés', ...cell((c) => l(c).length, ctrl)],
    ['Taux de contrôle', ...CATS.map((c) => pct(l(c).length, plan[c] ?? 0)), pct(ctrl, planTot)],
    ['Réseaux non contrôlés', ...cell((c) => Math.max(0, (plan[c] ?? 0) - l(c).length), Math.max(0, planTot - ctrl))],
    ['Réseaux non fonctionnels', ...cell((c) => l(c).filter((p) => p.statut === 'NON_FONCTIONNEL').length, nf)],
    ['Réseaux fonctionnels', ...cell((c) => l(c).filter((p) => p.statut !== 'NON_FONCTIONNEL').length, conf + nconf)],
    ['  dont conformes', ...cell((c) => l(c).filter((p) => p.statut === 'CONFORME').length, conf)],
    ['  dont non conformes', ...cell((c) => l(c).filter((p) => p.statut === 'NON_CONFORME').length, nconf)],
  ], { boldCols: [0], fontSz: 18 }));
  body.push(note('Tableau : synthèse des réseaux RPI par type de service.'));

  const order: RpiCat[] = ['PMR_T', 'VSAT', 'BLR', 'PMR_M', 'PMR_A'];
  order.forEach((c, i) => {
    body.push(h2(`${i + 1}. Réseaux ${CAT_LABEL[c]}`));
    const list = l(c);
    if (!list.length) { body.push(text('Aucun PV de contrôle enregistré pour ce service.', { i: true })); return; }
    body.push(table([520, 1800, 1300, 1050, 1400, 1800, 1250, 1100, 2000], ['N°', 'Raison sociale / contact', 'Adresse', 'Autorisation', 'Fréquences', 'Équipements contrôlés', 'Statut', 'Date', 'Commentaires'],
      list.map((p, n) => [String(n + 1), contact(p), adresse(p), p.autorisation, freqs(p), equips(p), { text: ({ CONFORME: 'Conforme', NON_CONFORME: 'Non conforme', NON_FONCTIONNEL: 'Non fonctionnel' } as Record<string, string>)[p.statut || 'NON_FONCTIONNEL'], color: colour(p), bold: true }, fd(p.datePv), s(p, 'commentaires') || s(p, 'motif')]),
      { fontSz: 15 }));
  });

  body.push(h1('IV. Synthèse des résultats du contrôle'));
  body.push(h2('1. Conformité des réseaux fonctionnels'));
  body.push(text('Un réseau est conforme si les équipements radio et la fréquence exploitée sont identiques à la partie annexe de l’autorisation.'));
  const fonc = latest.filter((p) => p.statut !== 'NON_FONCTIONNEL');
  body.push(fonc.length ? table([2600, 1600, 1100, 1300, 3000], ['Raison sociale', 'Service', 'Autorisation', 'Statut', 'Commentaires'],
    fonc.map((p) => [p.raisonSociale, CAT_LABEL[p.cat], p.autorisation, { text: p.statut === 'CONFORME' ? 'Conforme' : 'Non conforme', color: colour(p), bold: true }, s(p, 'commentaires')]), { fontSz: 17 })
    : text('Aucun réseau fonctionnel enregistré.', { i: true }));
  body.push(h2('2. Conformité des réseaux non fonctionnels'));
  const nfl = latest.filter((p) => p.statut === 'NON_FONCTIONNEL');
  body.push(nfl.length ? table([2600, 1600, 1100, 4300], ['Raison sociale', 'Service', 'Autorisation', 'Commentaires'], nfl.map((p) => [p.raisonSociale, CAT_LABEL[p.cat], p.autorisation, s(p, 'commentaires')]), { fontSz: 17 })
    : text('Aucun réseau non fonctionnel enregistré.', { i: true }));
  if (resiliations.length) {
    body.push(text(`${resiliations.length} PV de résiliation (mise sous scellé) ont été établis durant la campagne :`));
    body.push(table([2800, 1600, 1500, 1500, 2200], ['Raison sociale', 'Service', 'Autorisation', 'Date', 'PV'], resiliations.map((p) => [p.raisonSociale, CAT_LABEL[p.cat], p.autorisation, fd(p.datePv), p.numero]), { fontSz: 17 }));
  }
  body.push(h2('3. Réseaux restant à contrôler'));
  const rest = CATS.filter((c) => (plan[c] ?? 0) > l(c).length);
  if (rest.length) rest.forEach((c) => body.push(bullet(` ${(plan[c] ?? 0) - l(c).length} réseau(x) restant à contrôler sur ${plan[c]} planifiés`, CAT_LABEL[c] + ' :')));
  else body.push(text(planTot ? 'Tous les réseaux planifiés ont été contrôlés.' : 'Renseignez le planning dans la page Statistiques pour établir les réseaux restant à contrôler.', { i: true }));

  body.push(h1('V. Conclusion'));
  body.push(text(`La campagne ${year} a permis de contrôler ${ctrl} réseaux RPI (taux de contrôle : ${pct(ctrl, planTot)}). ${nf} réseaux se sont révélés non fonctionnels, ${conf} fonctionnels conformes et ${nconf} fonctionnels non conformes.`));
  body.push(h2('1. Difficultés rencontrées'));
  body.push(text('À compléter.', { i: true }));
  body.push(h2('2. Recommandations'));
  body.push(text('À compléter.', { i: true }));
  return buildReport(body, `Rapport de contrôle des RPI — campagne ${year}`);
}

export async function downloadRpiReport(year: number, latest: RpiPv[], plan: Planning, resiliations: RpiPv[]): Promise<void> {
  saveDocx(await buildRpiReport(year, latest, plan, resiliations), `Rapport_controle_RPI_${year}.docx`);
}
