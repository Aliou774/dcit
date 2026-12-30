import { PdfDoc, PdfImage, dataUrlToPdfImage, loadPdfLogo, savePdf, textWidth, wrap } from '../../../core/report/pdf-kit';
import { Fiche, LiaisonB, SUPPORTS, TECHNOS, liaisonBlank } from './fh-saisie.models';

const NAVY = '#0d2d61', ORANGE = '#d9731a', GREY = '#55657f', LINE = '#8aa0c0', M = 28, MIN_ROWS = 4;
const fmtDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);

/** Fiche de contrôle des liaisons FH en PDF (A4 paysage), fidèle au modèle papier R-CONCONF-cir-ENR/05-00 : un site A, ses sites B, les signatures. */
export async function buildFichesPdf(fiches: Fiche[], titre?: string): Promise<Uint8Array> {
  const pdf = new PdfDoc(true);
  const logo = await loadPdfLogo();
  const W = pdf.W - 2 * M;
  const sigCache = new Map<string, PdfImage | null>();
  const sig = async (d: string) => { if (!d) return null; if (!sigCache.has(d)) sigCache.set(d, await dataUrlToPdfImage(d)); return sigCache.get(d) ?? null; };
  let first = true;
  for (const f of fiches) {
    if (!first) pdf.addPage();
    first = false;
    await drawFiche(pdf, f, logo, W, sig);
  }
  const total = pdf.pageCount;
  for (let i = 0; i < total; i++) {
    pdf.usePage(i);
    pdf.line(M, 566, M + W, 566, { color: LINE });
    pdf.text(M, 570, 'Immeuble ARTP - BP : 14130 Dakar - Tél. : (221) 33 869 03 69 - Fax : (221) 33 869 03 70 - www.artp.sn', { size: 7, color: GREY, align: 'center', width: W });
    pdf.text(M, 580, `Fiche de contrôle FH — page ${i + 1} sur ${total}`, { size: 6.5, color: GREY, align: 'center', width: W });
  }
  return pdf.build({ title: titre ?? 'Fiche de contrôle des liaisons FH', author: 'ARTP' });
}

async function drawFiche(pdf: PdfDoc, f: Fiche, logo: PdfImage | null, W: number, sig: (d: string) => Promise<PdfImage | null>): Promise<void> {
  let y = 24;
  const op = (f.operateur || '').toUpperCase();
  const header = () => {
    pdf.rect(M, y, W, 54, { stroke: LINE, lw: 0.8 });
    pdf.line(M + 70, y, M + 70, y + 54, { color: LINE });
    if (logo) pdf.image(logo, M + 10, y + 5, 48, 44);
    const half = M + 70 + (W - 70) / 2;
    pdf.line(half, y, half, y + 20, { color: LINE });
    pdf.line(M + 70, y + 20, M + W, y + 20, { color: LINE });
    pdf.text(M + 78, y + 6, 'Processus : ', { size: 9, color: GREY });
    pdf.text(M + 78 + textWidth('Processus : ', 9), y + 6, 'CONTRÔLE DE LA CONFORMITÉ', { size: 9, bold: true, color: NAVY });
    pdf.text(half + 8, y + 6, 'Référence : ', { size: 9, color: GREY });
    pdf.text(half + 8 + textWidth('Référence : ', 9), y + 6, 'R-CONCONF-cir-ENR/05-00', { size: 9, bold: true, color: NAVY });
    pdf.text(M + 70, y + 30, `FICHE DE CONTRÔLE DES LIAISONS FH${op ? ' ' + op : ''}`, { size: 12, bold: true, color: ORANGE, align: 'center', width: W - 70 });
    y += 54;
    pdf.rect(M, y, W, 16, { stroke: LINE, lw: 0.8 });
    const a = W * 0.34, b = W * 0.32;
    pdf.line(M + a, y, M + a, y + 16, { color: LINE }); pdf.line(M + a + b, y, M + a + b, y + 16, { color: LINE });
    pdf.text(M + 6, y + 4, 'Date de création : 12/10/2023', { size: 8 });
    pdf.text(M + a + 6, y + 4, 'Publication : INTERNE/EXTERNE', { size: 8, bold: true, color: NAVY });
    pdf.text(M + a + b + 6, y + 4, 'Date de mise à jour : 25/06/2024', { size: 8 });
    y += 24;
  };

  // colonnes du tableau (somme = W)
  const cols = [0.17, 0.14, 0.08, 0.13, 0.08, 0.09, 0.15, 0.16].map((r) => r * W);
  const xs = cols.reduce<number[]>((a, c, i) => (a.push((a[i] ?? M) + c), a), [M]);
  const heads = ['Description du Site', 'Extrémité(s)', 'Commune', 'Fréquences (MHz)', 'Débit Configuré (Mbit/s)', 'Largeur de Bande Configurée (MHz)', 'Caractéristiques de l’équipement', 'Caractéristiques de l’antenne'];
  const tableHead = () => {
    const h = 30;
    pdf.rect(M, y, W, h, { fill: '#eaf2fd', stroke: LINE, lw: 0.8 });
    heads.forEach((t, i) => {
      if (i) pdf.line(xs[i], y, xs[i], y + h, { color: LINE });
      const lines = wrap(t, cols[i] - 6, 7.5, true);
      const top = y + (h - lines.length * 9) / 2;
      lines.forEach((l, k) => pdf.text(xs[i], top + k * 9, l, { size: 7.5, bold: true, color: NAVY, align: 'center', width: cols[i] }));
    });
    y += h;
  };

  const eq = (l: LiaisonB) => [`Marque : ${l.eqMarque}`, `Modèle : ${l.eqModele}`, `P(dBm) : ${l.eqPuissance}`];
  const an = (l: LiaisonB) => [`Marque : ${l.anMarque}`, `Modèle : ${l.anModele}`, `Hauteur (m) : ${l.anHauteur}`, `Gain (dBi) : ${l.anGain}`, `Azimut (°) : ${l.anAzimut}`, `POL : ${l.anPol}`];
  const rowH = (l: LiaisonB | null) => {
    if (!l) return 56;
    const ext = wrap(`${l.siteIdB}${l.nomB ? '\n' + l.nomB : ''}`, cols[1] - 8, 8.5, false).length * 10.5;
    return Math.max(56, ext + 10, 6 * 8.6 + 8);
  };

  const left = (top: number, h: number, cont: boolean) => {
    pdf.rect(M, top, cols[0], h, { stroke: LINE, lw: 0.8 });
    const items: [string, string][] = [
      ['Nom du site : ', f.nomA], ['Code Site : ', f.siteIdA], ['Adresse : ', f.adresse], ['Commune : ', f.communeA],
      ['Longitude : ', f.longitude], ['Latitude : ', f.latitude], ['AMSL (m) : ', f.asml], ['Nombre de liaison(s) : ', String(new Set(f.liaisons.filter((l) => !liaisonBlank(l)).map((l) => `${l.siteIdB}|${l.nomB}`)).size)],
    ];
    let yy = top + 5;
    if (cont) { pdf.text(M + 4, yy, '(suite)', { size: 7, italic: true, color: GREY }); yy += 10; }
    for (const [k, v] of items) {
      if (yy > top + h - 9) break;
      const lw = textWidth(k, 7.5, true);
      const lines = wrap(v || '', cols[0] - 10 - lw, 8);
      pdf.text(M + 4, yy, k, { size: 7.5, bold: true, color: GREY });
      pdf.text(M + 4 + lw, yy, lines[0] ?? '', { size: 8, bold: true, color: NAVY });
      yy += Math.max(1, Math.min(lines.length, 2)) * 10 + 3;
    }
  };

  header();
  tableHead();
  const lia = f.liaisons.filter((l) => !liaisonBlank(l));
  const list: (LiaisonB | null)[] = [...lia];
  while (list.length < MIN_ROWS) list.push(null);
  const BOTTOM = 560;
  const FOOT = 150; // supports, technologies, commentaires, signatures
  let chunkTop = y, chunkH = 0, cont = false;
  const flush = () => { if (chunkH > 0) left(chunkTop, chunkH, cont); };
  for (let i = 0; i < list.length; i++) {
    const l = list[i];
    const h = rowH(l);
    const lastRow = i === list.length - 1;
    if (y + h + (lastRow ? FOOT : 0) > BOTTOM && chunkH > 0) {
      flush(); pdf.addPage(); y = 24; header(); tableHead(); chunkTop = y; chunkH = 0; cont = true;
    }
    pdf.rect(xs[1], y, W - cols[0], h, { stroke: LINE, lw: 0.8 });
    for (let c = 2; c < cols.length; c++) pdf.line(xs[c], y, xs[c], y + h, { color: LINE });
    if (l) {
      pdf.para(xs[1] + 4, y + 5, cols[1] - 8, `${l.siteIdB}${l.nomB ? '\n' + l.nomB : ''}`, { size: 8.5, bold: true, color: NAVY, leading: 10.5 });
      pdf.para(xs[2] + 3, y + 5, cols[2] - 6, l.communeB, { size: 8, align: 'center', leading: 10 });
      pdf.text(xs[3] + 6, y + 8, `Tx : ${l.tx}`, { size: 8.5 });
      pdf.text(xs[3] + 6, y + 26, `Rx : ${l.rx}`, { size: 8.5 });
      pdf.text(xs[4], y + 20, l.debit, { size: 10, bold: true, color: NAVY, align: 'center', width: cols[4] });
      pdf.text(xs[5], y + 20, l.largeurBande, { size: 10, bold: true, color: NAVY, align: 'center', width: cols[5] });
      eq(l).forEach((t, k) => pdf.text(xs[6] + 5, y + 5 + k * 12, t, { size: 8 }));
      an(l).forEach((t, k) => pdf.text(xs[7] + 5, y + 5 + k * 8.6, t, { size: 7.5 }));
    } else {
      pdf.text(xs[1] + 4, y + 5, 'STL_', { size: 8.5, bold: true, color: '#9aa8c0' });
      ['Marque :', 'Modèle :', 'P(dBm) :'].forEach((t, k) => pdf.text(xs[6] + 5, y + 5 + k * 12, t, { size: 8, color: '#9aa8c0' }));
      ['Marque :', 'Modèle :', 'Hauteur (m) :', 'Gain (dBi) :', 'Azimut (°) :', 'POL :'].forEach((t, k) => pdf.text(xs[7] + 5, y + 5 + k * 8.6, t, { size: 7.5, color: '#9aa8c0' }));
    }
    y += h; chunkH += h;
  }
  flush();

  // pied de fiche
  y += 10;
  const cb = (x: number, label: string, on: boolean) => { pdf.checkbox(x, y, on, 9); pdf.text(x + 13, y + 0.5, label, { size: 8.5, bold: true }); return x + 13 + textWidth(label, 8.5, true) + 18; };
  let x = M;
  pdf.text(x, y + 0.5, 'Autres supports de transmission disponibles :', { size: 8.5, bold: true }); x += textWidth('Autres supports de transmission disponibles :', 8.5, true) + 12;
  for (const s of SUPPORTS) x = cb(x, s === 'FIBRE OPTIQUE' ? 'Fibre Optique' : s, f.supports.includes(s));
  y += 16; x = M;
  pdf.text(x, y + 0.5, 'Technologies disponibles :', { size: 8.5, bold: true }); x += textWidth('Technologies disponibles :', 8.5, true) + 12;
  for (const t of TECHNOS) x = cb(x, t, f.technologies.includes(t));
  y += 18;
  pdf.text(M, y, 'Commentaires :', { size: 8.5, bold: true });
  const cl = wrap(f.commentaires || '', W - 80, 8.5);
  cl.slice(0, 2).forEach((l, k) => pdf.text(M + 70, y + k * 11, l, { size: 8.5 }));
  pdf.line(M + 70, y + 10, M + W, y + 10, { color: '#999999', dash: [1, 2] });
  y += 24;
  pdf.text(M + W - 300, y, `Fait à ${f.lieu || '................'}, le ${fmtDate(f.dateControle) || '................'}`, { size: 9, bold: true, color: NAVY, align: 'right', width: 300 });
  y += 14;
  const agentImg = await sig(f.agentSig), repImg = await sig(f.repSig);
  const box = (bx: number, title: string, name: string, img: PdfImage | null) => {
    pdf.text(bx, y, title, { size: 9, bold: true, color: NAVY });
    pdf.text(bx + textWidth(title, 9, true) + 6, y, name, { size: 9 });
    if (img) { const h = Math.min(42, 230 * (img.height / img.width)); const w = h * (img.width / img.height); pdf.image(img, bx + 10, y + 12, w, h); }
  };
  box(M, `Ont signé pour ${op || 'l’opérateur'} :`, f.repNom, repImg);
  box(M + W * 0.55, 'Pour l’ARTP :', f.agentNom, agentImg);
}

export async function downloadFichesPdf(fiches: Fiche[], filename: string): Promise<void> {
  savePdf(await buildFichesPdf(fiches, filename.replace(/\.pdf$/, '')), filename);
}
