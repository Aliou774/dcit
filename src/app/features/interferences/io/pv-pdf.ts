import { PdfDoc, dataUrlToPdfImage, loadPdfLogo, savePdf, textWidth, wrap } from '../../../core/report/pdf-kit';
import { Demantelement, EQUIP_LABEL, EquipLine, OPERATEURS, RAISON_LABEL, Raison, typesOf } from '../models';
import { fmtDms } from '../engine/geo';

const NAVY = '#0d2d61';
const BLUE = '#1c5fb5';
const ORANGE = '#d9731a';
const GREY = '#55657f';
const LINE = '#8aa0c0';
const M = 34;

const fmtDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);
const fmtPuis = (e: EquipLine) => (e.puissance === null ? '' : `${String(e.puissance).replace('.', ',')} ${e.puissanceUnit}`);
const num = (v: number | null, u = '') => (v === null ? '' : `${String(Math.round(v * 10) / 10).replace('.', ',')}${u}`);

/** Fiche de transmission après démantèlement d'équipement radioélectrique illicite (modèle R-CONCONF-dir-FO/04-00). */
export async function buildPvPdf(d: Demantelement): Promise<Uint8Array> {
  const pdf = new PdfDoc();
  const logo = await loadPdfLogo();
  const W = pdf.W - 2 * M;
  let y = 30;

  const header = () => {
    // cartouche de référence
    pdf.rect(M, y, W, 62, { stroke: LINE, lw: 0.8 });
    pdf.line(M + 78, y, M + 78, y + 62, { color: LINE });
    if (logo) pdf.image(logo, M + 12, y + 7, 54, 48);
    pdf.para(M + 88, y + 8, W - 98, 'FICHE DE TRANSMISSION APRÈS DÉMANTÈLEMENT D’ÉQUIPEMENT RADIOÉLECTRIQUE ILLICITE', { size: 12.5, bold: true, color: ORANGE, align: 'center', leading: 16 });
    pdf.text(M + 88, y + 46, 'Autorité de Régulation des Télécommunications et des Postes', { size: 7.5, color: GREY, align: 'center', width: W - 98, italic: true });
    y += 62;
    pdf.rect(M, y, W, 18, { stroke: LINE, lw: 0.8 });
    pdf.line(M + W * 0.5, y, M + W * 0.5, y + 18, { color: LINE });
    pdf.text(M + 6, y + 5, 'Processus : ', { size: 8.5, color: GREY });
    pdf.text(M + 6 + textWidth('Processus : ', 8.5), y + 5, 'CONTRÔLE DE LA CONFORMITÉ', { size: 8.5, bold: true, color: NAVY });
    pdf.text(M + W * 0.5 + 6, y + 5, 'Référence : ', { size: 8.5, color: GREY });
    pdf.text(M + W * 0.5 + 6 + textWidth('Référence : ', 8.5), y + 5, 'R-CONCONF-dir-FO/04-00', { size: 8.5, bold: true, color: NAVY });
    y += 18;
    pdf.rect(M, y, W, 18, { stroke: LINE, lw: 0.8 });
    const cw = [W * 0.31, W * 0.31, W * 0.38];
    pdf.line(M + cw[0], y, M + cw[0], y + 18, { color: LINE });
    pdf.line(M + cw[0] + cw[1], y, M + cw[0] + cw[1], y + 18, { color: LINE });
    pdf.text(M + 6, y + 5, 'Date de création : 15/01/2025', { size: 8.5 });
    pdf.text(M + cw[0] + 6, y + 5, 'Publication : INTERNE/EXTERNE', { size: 8.5, bold: true, color: NAVY });
    pdf.text(M + cw[0] + cw[1] + 6, y + 5, 'Date de mise à jour : 03/02/2025', { size: 8.5 });
    y += 30;
    // bandeau
    pdf.rect(M + 12, y, W - 24, 20, { fill: '#6fb0ea' });
    pdf.text(M, y + 5, 'FICHE DE TRANSMISSION', { size: 10, bold: true, color: '#ffffff', align: 'center', width: W });
    y += 30;
    pdf.text(M, y - 2, `PV n° ${d.numero}`, { size: 8.5, bold: true, color: NAVY });
    pdf.text(M, y - 2, `Enregistré le ${new Date(d.createdAt).toLocaleDateString('fr-FR')} par ${d.ownerName || '—'}`, { size: 8, color: GREY, align: 'right', width: W });
    y += 12;
  };
  const footer = (page: number, total: number) => {
    pdf.line(M, 800, M + W, 800, { color: LINE });
    pdf.text(M, 806, 'Immeuble ARTP - BP : 14130 Dakar - Tél. : (221) 33 869 03 69 - Fax : (221) 33 869 03 70 - www.artp.sn', { size: 7.5, color: GREY, align: 'center', width: W });
    pdf.text(M, 817, `PV ${d.numero} — page ${page} sur ${total}`, { size: 7, color: GREY, align: 'center', width: W });
  };
  const ensure = (h: number) => {
    if (y + h > 790) { pdf.addPage(); y = 36; }
  };
  const field = (label: string, value: string) => {
    ensure(22);
    pdf.text(M, y, `${label} :`, { size: 10, bold: true });
    const lx = M + textWidth(`${label} :`, 10, true) + 8;
    const lines = wrap(value, W - (lx - M), 10.5);
    pdf.text(lx, y - 0.5, lines[0] ?? '', { size: 10.5, color: NAVY, bold: true });
    pdf.line(lx - 3, y + 13, M + W, y + 13, { color: '#9aa9c2', dash: [1, 2], lw: 0.6 });
    lines.slice(1).forEach((l, i) => { pdf.text(lx, y + 14 + i * 13, l, { size: 10.5, color: NAVY, bold: true }); });
    y += 21 + Math.max(0, lines.length - 1) * 13;
  };

  header();
  field('Raison Sociale', d.raisonSociale);
  field('Adresse', d.adresse);
  field('Prénom/Nom', d.prenomNom);
  field('Téléphone/Fixe', d.telephone);
  field('E-mail', d.email);
  y += 6;

  // tableau des équipements
  const cols = [W * 0.34, W * 0.1, W * 0.28, W * 0.28];
  const heads = ['Type d’équipement radio', 'Nombre', 'Coordonnées géographiques', 'Statut de l’équipement (actif / éteint)'];
  ensure(30);
  pdf.rect(M, y, W, 24, { fill: '#e6eefb', stroke: LINE });
  let cx = M;
  cols.forEach((w, i) => {
    if (i) pdf.line(cx, y, cx, y + 24, { color: LINE });
    pdf.para(cx + 4, y + (i === 3 ? 3 : 7), w - 8, heads[i], { size: 8.5, bold: true, align: 'center', leading: 10 });
    cx += w;
  });
  y += 24;
  for (const e of d.equipements) {
    const sub: string[] = [];
    if (e.designation) sub.push(`Nom / désignation : ${e.designation}`);
    if (e.puissance !== null) sub.push(`Puissance : ${fmtPuis(e)}`);
    if (e.frequences) sub.push(`Fréquence(s) : ${e.frequences}`);
    const subLines = sub.flatMap((s) => wrap(s, cols[0] - 12, 9));
    const types = (['REPETEUR_MOBILE', 'AMPLI_TV', 'RECEPTEUR_CATV', 'AUTRE'] as const);
    const h0 = 12 + types.length * 15 + (typesOf(e).includes('AUTRE') && e.autre ? 12 : 0) + subLines.length * 11 + 6;
    const coords = [`Longitude : ${e.lon === null ? '' : fmtDms(e.lon, 'lon')}`, `Latitude : ${e.lat === null ? '' : fmtDms(e.lat, 'lat')}`, `Altitude : ${num(e.altitude, ' m')}`, `Hauteur antenne : ${num(e.hauteur, ' m')}`];
    const stat = wrap(e.observation, cols[3] - 10, 8.5);
    const h = Math.max(h0, 12 + coords.length * 17, 12 + 2 * 15 + (stat.length ? 6 + stat.length * 11 : 0) + 6);
    ensure(h + 4);
    pdf.rect(M, y, W, h, { stroke: LINE });
    cx = M;
    cols.forEach((w, i) => { if (i) pdf.line(cx, y, cx, y + h, { color: LINE }); cx += w; });
    let ty = y + 8;
    types.forEach((t) => {
      pdf.checkbox(M + 8, ty, typesOf(e).includes(t), 9);
      pdf.text(M + 22, ty - 0.5, t === 'AUTRE' ? 'Autres' : EQUIP_LABEL[t], { size: 9 });
      ty += 15;
    });
    if (typesOf(e).includes('AUTRE') && e.autre) { pdf.text(M + 22, ty - 4, e.autre, { size: 9, color: '#000000' }); ty += 12; }
    subLines.forEach((l) => { pdf.text(M + 8, ty, l, { size: 9, color: '#000000' }); ty += 11; });
    pdf.text(M + cols[0], y + h / 2 - 9, String(e.nombre).padStart(2, '0'), { size: 15, bold: true, color: NAVY, align: 'center', width: cols[1] });
    coords.forEach((c, i) => pdf.text(M + cols[0] + cols[1] + 7, y + 9 + i * 17, c, { size: 8.5, bold: i < 2 ? true : false, color: NAVY }));
    const sx = M + cols[0] + cols[1] + cols[2] + 8;
    (['ACTIF', 'ETEINT'] as const).forEach((st, i) => {
      pdf.checkbox(sx, y + 8 + i * 15, e.statut === st, 9);
      pdf.text(sx + 14, y + 7.5 + i * 15, st === 'ACTIF' ? 'Actif' : 'Éteint', { size: 9.5, bold: e.statut === st, color: NAVY });
    });
    stat.forEach((l, i) => pdf.text(sx - 2, y + 44 + i * 11, l, { size: 8.5, color: '#222222', italic: true }));
    y += h;
  }
  y += 14;

  // raisons
  ensure(110);
  pdf.text(M, y, 'Raisons d’installation de l’équipement radioélectrique illicite :', { size: 10, bold: true });
  pdf.line(M, y + 13, M + textWidth('Raisons d’installation de l’équipement radioélectrique illicite :', 10, true), y + 13, { lw: 0.8 });
  y += 22;
  (Object.keys(RAISON_LABEL) as Raison[]).forEach((r) => {
    pdf.checkbox(M + 6, y, d.raisons.includes(r), 9);
    pdf.text(M + 22, y - 0.5, RAISON_LABEL[r], { size: 10 });
    if ((r === 'AUTRE' || r === 'AUTRE_QOS') && d.raisons.includes(r) && d.raisonAutre) pdf.text(M + 24 + textWidth(RAISON_LABEL[r], 10), y - 0.5, `: ${d.raisonAutre}`, { size: 10, bold: true, color: NAVY });
    y += 16;
  });
  y += 4;
  pdf.text(M + W * 0.55, y - 80, 'Date d’installation :', { size: 10, bold: true });
  pdf.text(M + W * 0.55, y - 64, d.installation || '……/……/………', { size: 10.5, bold: true, color: NAVY });

  // opérateurs
  ensure(60);
  pdf.text(M, y, 'Opérateur(s) concerné(s) :', { size: 10, bold: true });
  pdf.line(M, y + 13, M + textWidth('Opérateur(s) concerné(s) :', 10, true), y + 13, { lw: 0.8 });
  y += 22;
  for (const o of [...OPERATEURS, 'Autres']) {
    const on = o === 'Autres' ? !!d.operateurAutre.trim() : d.operateurs.includes(o);
    pdf.checkbox(M + 6, y, on, 9);
    pdf.text(M + 22, y - 0.5, o === 'Autres' && d.operateurAutre ? `Autres : ${d.operateurAutre}` : o, { size: 10, bold: o === 'Autres' && !!d.operateurAutre });
    y += 15;
  }
  y += 8;
  if (d.notes.trim()) {
    const lines = wrap(d.notes, W - 10, 9.5);
    ensure(lines.length * 12 + 22);
    pdf.text(M, y, 'Observations :', { size: 10, bold: true });
    lines.forEach((l, i) => pdf.text(M + 4, y + 15 + i * 12, l, { size: 9.5 }));
    y += lines.length * 12 + 26;
  }

  // signatures : le concerné à gauche, tous les agents ARTP (nom + signature) à droite
  const sigConc = d.signatureConcerne ? await dataUrlToPdfImage(d.signatureConcerne) : null;
  const agentsList = (d.signataires?.length ? d.signataires : d.agents.map((nom) => ({ nom, signature: '' }))).filter((a) => a.nom.trim());
  const agentSigs = await Promise.all(agentsList.map((a) => (a.signature ? dataUrlToPdfImage(a.signature) : Promise.resolve(null))));
  const ROW = 56;
  const rows = Math.max(1, agentsList.length);
  const boxH = Math.max(110, 22 + rows * ROW);
  ensure(boxH + 52);
  pdf.text(M, y, `Fait à ${d.faitA || '………'}, le ${fmtDate(d.faitLe)}`, { size: 10.5, bold: true, color: NAVY });
  y += 24;
  const half = W / 2;
  pdf.text(M, y, 'Pour le Concerné :', { size: 10, bold: true });
  pdf.text(M + half, y, 'Pour ARTP :', { size: 10, bold: true });
  pdf.rect(M, y + 16, half - 14, boxH, { stroke: '#b9c6dc', lw: 0.6 });
  pdf.rect(M + half, y + 16, half - 4, boxH, { stroke: '#b9c6dc', lw: 0.6 });
  // concerné : nom complet, puis dessous la case de signature
  pdf.text(M + 8, y + 24, 'Nom complet :', { size: 8, color: '#667085' });
  pdf.text(M + 8, y + 35, d.concerne || '', { size: 10, bold: true, color: NAVY });
  pdf.line(M + 8, y + 50, M + half - 22, y + 50, { color: '#dfe6f2', lw: 0.4 });
  pdf.text(M + 8, y + 55, 'Signature :', { size: 8, color: '#667085' });
  pdf.rect(M + 8, y + 66, half - 30, boxH - 62, { stroke: '#c9d4e6', lw: 0.5 });
  if (sigConc) {
    const bw = half - 30, bh = boxH - 62;
    const w = Math.min(bw - 8, bh * 1.2 * (sigConc.width / sigConc.height)), h = w * (sigConc.height / sigConc.width);
    pdf.image(sigConc, M + 8 + (bw - w) / 2, y + 66 + (bh - Math.min(h, bh - 4)) / 2, w, Math.min(h, bh - 4));
  }
  agentsList.forEach((a, i) => {
    const ry = y + 24 + i * ROW;
    pdf.text(M + half + 8, ry, 'Nom complet :', { size: 8, color: '#667085' });
    pdf.text(M + half + 8, ry + 11, a.nom, { size: 9.5, bold: true, color: NAVY });
    const bx = M + half + 8, bw = half - 24;
    pdf.rect(bx, ry + 24, bw, ROW - 30, { stroke: '#c9d4e6', lw: 0.5 });
    const sg = agentSigs[i];
    if (sg) {
      const h = Math.min(ROW - 34, 120 * (sg.height / sg.width)), w = h * (sg.width / sg.height);
      pdf.image(sg, bx + (bw - w) / 2, ry + 26, w, h);
    }
  });
  y += boxH + 24;

  const total = pdf.pageCount;
  for (let i = 0; i < total; i++) { pdf.usePage(i); footer(i + 1, total); }
  void BLUE;
  return pdf.build({ title: `PV de démantèlement ${d.numero}`, author: d.ownerName || 'ARTP' });
}

export async function downloadPvPdf(d: Demantelement): Promise<void> {
  savePdf(await buildPvPdf(d), `PV_demantelement_${d.numero}.pdf`);
}
