import { PdfDoc, loadPdfLogo, savePdf, textWidth, wrap } from '../../../core/report/pdf-kit';
import { Analyse } from '../engine/analysis';
import { monthLabel } from '../engine/stats';

const NAVY = '#0d2d61';
const GREY = '#55657f';
const LINE = '#8aa0c0';
const M = 40;

/** Rapport d'analyse automatique : synthèse, récurrence, tendances, secteurs exposés, équipements, priorités. */
export async function buildAnalysePdf(a: Analyse, auteur: string): Promise<Uint8Array> {
  const pdf = new PdfDoc();
  const logo = await loadPdfLogo();
  const W = pdf.W - 2 * M;
  let y = 36;
  const ensure = (h: number) => { if (y + h > 790) { pdf.addPage(); y = 40; } };
  const h1 = (t: string) => { ensure(40); y += 8; pdf.rect(M, y, W, 20, { fill: '#e6eefb' }); pdf.text(M + 8, y + 5, t, { size: 11, bold: true, color: NAVY }); y += 30; };
  const p = (t: string, o: { bold?: boolean; color?: string } = {}) => { const ls = wrap(t, W - 6, 10); ensure(ls.length * 13 + 4); ls.forEach((l, i) => pdf.text(M + 3, y + i * 13, l, { size: 10, ...o })); y += ls.length * 13 + 4; };
  const bullet = (t: string) => { const ls = wrap(t, W - 20, 10); ensure(ls.length * 13 + 3); pdf.text(M + 6, y, '•', { size: 10 }); ls.forEach((l, i) => pdf.text(M + 18, y + i * 13, l, { size: 10 })); y += ls.length * 13 + 3; };
  const row = (cells: string[], widths: number[], head = false) => {
    ensure(20);
    if (head) pdf.rect(M, y - 4, W, 18, { fill: NAVY });
    let x = M + 4;
    cells.forEach((c, i) => { const t = wrap(c, widths[i] - 6, 9, head)[0] ?? ''; pdf.text(x, y, t, { size: 9, bold: head, color: head ? '#ffffff' : '#111111' }); x += widths[i]; });
    if (!head) pdf.line(M, y + 13, M + W, y + 13, { color: '#d5deed', lw: 0.5 });
    y += 19;
  };

  if (logo) pdf.image(logo, M, y, 44, 40);
  pdf.text(M + 56, y + 4, 'Autorité de Régulation des Télécommunications et des Postes', { size: 9, color: GREY });
  pdf.text(M + 56, y + 18, 'Traitement des interférences — Rapport d’analyse', { size: 14, bold: true, color: NAVY });
  y += 52;
  pdf.line(M, y, M + W, y, { color: LINE });
  y += 12;
  pdf.text(M, y, `Généré le ${new Date().toLocaleDateString('fr-FR')} par ${auteur} · ${a.stats.pv} PV analysés · fiabilité des prévisions : ${a.prediction.confiance.toLowerCase()}`, { size: 8.5, color: GREY });
  y += 14;

  h1('1. Synthèse');
  a.synthese.forEach(bullet);

  h1('2. Zones à forte récurrence');
  if (a.recurrentes.length) { const w = [250, 90, 100, 75]; row(['Zone', 'PV', 'Équipements', 'Part'], w, true); a.recurrentes.forEach((r) => row([r.zone, String(r.pv), String(r.equip), `${r.part} %`], w)); }
  else p('Aucune zone n’a encore fait l’objet de plusieurs interventions.');

  h1('3. Tendances');
  if (a.tendanceMensuelle) p(a.tendanceMensuelle.texte);
  if (a.zonesHausse.length) p(`Zones en progression : ${a.zonesHausse.join(', ')}.`);
  if (a.zonesBaisse.length) p(`Zones en recul : ${a.zonesBaisse.join(', ')}.`);
  if (a.prediction.forecast.length) p(`Prévision : ${a.prediction.forecast.map((f) => `${monthLabel(f.ym)} ≈ ${f.value.toFixed(1)} PV (${f.low.toFixed(1)}–${f.high.toFixed(1)})`).join(' ; ')}.`);
  if (!a.tendanceMensuelle && !a.zonesHausse.length) p('Historique insuffisant pour dégager une tendance.');

  h1('4. Secteurs susceptibles de connaître de nouvelles perturbations');
  if (a.secteursExposes.length) a.secteursExposes.forEach((s) => bullet(`${s.zone} : ${s.motif}`)); else p('Aucun secteur supplémentaire identifié pour le moment.');

  h1('5. Catégories d’équipements impliquées');
  if (a.categories.length) { a.categories.forEach((c) => bullet(`${c.name} : ${c.value} équipement(s), ${c.part} %`)); if (a.multiRoles) bullet(`${a.multiRoles} équipement(s) cumulent plusieurs rôles (répéteur, booster TV…).`); } else p('Aucune donnée.');
  if (a.stats.parBande.length) p(`Bandes les plus concernées : ${a.stats.parBande.slice(0, 3).map((b) => `${b.name} (${b.value})`).join(' ; ')}.`);

  h1('6. Zones prioritaires pour les prochains contrôles');
  if (a.priorites.length) { const w = [30, 150, 70, 50, 215]; row(['#', 'Zone', 'Niveau', 'Indice', 'Action recommandée'], w, true); a.priorites.forEach((r) => row([String(r.rang), r.zone, r.niveau, `${r.score}/100`, `${r.action} (${r.delai})`], w)); }
  else p('Aucune zone prioritaire.');

  h1('7. Recommandations');
  a.prediction.recommandations.forEach(bullet);
  y += 6;
  ensure(30);
  pdf.text(M, y, 'Analyse automatique fondée sur les PV enregistrés : elle aide à la décision et ne remplace pas l’appréciation des agents.', { size: 8, italic: true, color: GREY });

  const total = pdf.pageCount;
  for (let i = 0; i < total; i++) { pdf.usePage(i); pdf.line(M, 808, M + W, 808, { color: LINE }); pdf.text(M, 815, `ARTP — Traitement des interférences — page ${i + 1} sur ${total}`, { size: 7.5, color: GREY, align: 'center', width: W }); }
  void textWidth;
  return pdf.build({ title: 'Rapport d’analyse — Traitement des interférences', author: auteur });
}

export async function downloadAnalysePdf(a: Analyse, auteur: string): Promise<void> {
  savePdf(await buildAnalysePdf(a, auteur), `Rapport_analyse_interferences_${new Date().toISOString().slice(0, 10)}.pdf`);
}
