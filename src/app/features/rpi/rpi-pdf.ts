import { PdfDoc, dataUrlToPdfImage, loadPdfLogo, savePdf, textWidth, wrap } from '../../core/report/pdf-kit';
import { Field, Section, defFor } from './rpi.schemas';
import { Row, RpiPv, STATUT_LABEL } from './rpi.models';

const NAVY = '#0d2d61', ORANGE = '#d9731a', GREY = '#55657f', LINE = '#8aa0c0', M = 34;
const fmtDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);

const valueOf = (pv: RpiPv, f: Field): string => {
  const v = pv.data[f.key];
  let s = Array.isArray(v) ? (v as string[]).join(', ') : String(v ?? '');
  if (f.kind === 'date') s = fmtDate(s);
  if (f.kind === 'select' && f.options) s = f.options.find((o) => o.v === s)?.l ?? s;
  return s;
};

/** PV RPI en PDF, produit à partir du même schéma que le formulaire (modèles R-CONCONF-cir-ENR). */
export async function buildRpiPdf(pv: RpiPv): Promise<Uint8Array> {
  const def = defFor(pv.type, pv.kind);
  const pdf = new PdfDoc();
  const logo = await loadPdfLogo();
  const W = pdf.W - 2 * M;
  let y = 30;

  const header = () => {
    pdf.rect(M, y, W, 62, { stroke: LINE, lw: 0.8 });
    pdf.line(M + 78, y, M + 78, y + 62, { color: LINE });
    if (logo) pdf.image(logo, M + 12, y + 7, 54, 48);
    pdf.para(M + 88, y + 12, W - 98, def.title, { size: 13, bold: true, color: ORANGE, align: 'center', leading: 16 });
    pdf.text(M + 88, y + 46, 'Autorité de Régulation des Télécommunications et des Postes', { size: 7.5, color: GREY, align: 'center', width: W - 98, italic: true });
    y += 62;
    pdf.rect(M, y, W, 18, { stroke: LINE, lw: 0.8 });
    pdf.line(M + W * 0.5, y, M + W * 0.5, y + 18, { color: LINE });
    pdf.text(M + 6, y + 5, 'Processus : ', { size: 8.5, color: GREY });
    pdf.text(M + 6 + textWidth('Processus : ', 8.5), y + 5, def.process, { size: 8.5, bold: true, color: NAVY });
    pdf.text(M + W * 0.5 + 6, y + 5, 'Référence : ', { size: 8.5, color: GREY });
    pdf.text(M + W * 0.5 + 6 + textWidth('Référence : ', 8.5), y + 5, def.ref, { size: 8.5, bold: true, color: NAVY });
    y += 18;
    pdf.rect(M, y, W, 18, { stroke: LINE, lw: 0.8 });
    const cw = [W * 0.31, W * 0.31, W * 0.38];
    pdf.line(M + cw[0], y, M + cw[0], y + 18, { color: LINE });
    pdf.line(M + cw[0] + cw[1], y, M + cw[0] + cw[1], y + 18, { color: LINE });
    pdf.text(M + 6, y + 5, `Date de création : ${def.created}`, { size: 8.5 });
    pdf.text(M + cw[0] + 6, y + 5, 'Publication : INTERNE/EXTERNE', { size: 8.5, bold: true, color: NAVY });
    pdf.text(M + cw[0] + cw[1] + 6, y + 5, `Date de mise à jour : ${def.updated}`, { size: 8.5 });
    y += 26;
    pdf.text(M, y, `PV n° ${pv.numero}`, { size: 8.5, bold: true, color: NAVY });
    pdf.text(M, y, `Enregistré le ${new Date(pv.createdAt).toLocaleDateString('fr-FR')} par ${pv.ownerName || '—'}`, { size: 8, color: GREY, align: 'right', width: W });
    y += 16;
  };
  const ensure = (h: number) => { if (y + h > 788) { pdf.addPage(); y = 36; } };
  const title = (t: string) => {
    ensure(40);
    pdf.rect(M, y, W, 16, { fill: '#6fb0ea' });
    pdf.text(M + 8, y + 3.5, t, { size: 9.5, bold: true, color: '#ffffff' });
    y += 20;
  };

  /** Cellules étiquette / valeur sur une grille de 6 colonnes, ligne par ligne. */
  const fields = (fs: Field[]) => {
    const rows: Field[][] = [];
    let cur: Field[] = [], used = 0;
    for (const f of fs) {
      if (used + f.s > 6) { rows.push(cur); cur = []; used = 0; }
      cur.push(f); used += f.s;
    }
    if (cur.length) rows.push(cur);
    for (const r of rows) {
      const tot = r.reduce((a, f) => a + f.s, 0);
      const cells = r.map((f) => {
        const w = (W * f.s) / 6 * (6 / tot) * (tot === 6 ? 1 : 1);
        const val = valueOf(pv, f);
        const lines = wrap(val || ' ', w - 10, 9.5, true);
        const lab = wrap(f.label, w - 10, 7.5);
        return { f, w, lines, lab, h: lab.length * 9 + lines.length * 12 + 8 };
      });
      const h = Math.max(...cells.map((c) => c.h), 28);
      ensure(h + 2);
      let x = M;
      for (const c of cells) {
        pdf.rect(x, y, c.w, h, { stroke: LINE, lw: 0.6 });
        c.lab.forEach((l, i) => pdf.text(x + 5, y + 3 + i * 9, l, { size: 7.5, color: GREY }));
        c.lines.forEach((l, i) => pdf.text(x + 5, y + 5 + c.lab.length * 9 + i * 12, l, { size: 9.5, bold: true, color: NAVY }));
        x += c.w;
      }
      y += h;
    }
    y += 8;
  };

  const table = (sec: Section) => {
    const t = sec.table!;
    const rows = ((pv.data[t.key] as Row[] | undefined) ?? []).filter((r) => Object.values(r).some((v) => v?.trim()));
    const tw = t.columns.reduce((a, c) => a + c.w, 0);
    const cw = t.columns.map((c) => (W * c.w) / tw);
    const head = () => {
      const lines = t.columns.map((c, i) => wrap(c.label, cw[i] - 6, 7.5, true));
      const h = Math.max(...lines.map((l) => l.length)) * 9 + 8;
      ensure(h + 24);
      pdf.rect(M, y, W, h, { fill: '#e6eefb', stroke: LINE, lw: 0.6 });
      let x = M;
      lines.forEach((l, i) => { if (i) pdf.line(x, y, x, y + h, { color: LINE, lw: 0.6 }); l.forEach((s, k) => pdf.text(x + 3, y + 4 + k * 9, s, { size: 7.5, bold: true, color: NAVY })); x += cw[i]; });
      y += h;
    };
    head();
    const shown = rows.length ? rows : Array.from({ length: 3 }, () => ({} as Row));
    for (const r of shown) {
      const lines = t.columns.map((c, i) => wrap(r[c.key] ?? '', cw[i] - 6, 8.5));
      const h = Math.max(18, Math.max(...lines.map((l) => l.length)) * 10.5 + 6);
      if (y + h > 788) { pdf.addPage(); y = 36; head(); }
      pdf.rect(M, y, W, h, { stroke: LINE, lw: 0.6 });
      let x = M;
      lines.forEach((l, i) => { if (i) pdf.line(x, y, x, y + h, { color: LINE, lw: 0.6 }); l.forEach((s, k) => pdf.text(x + 3, y + 4 + k * 10.5, s, { size: 8.5, color: '#111111' })); x += cw[i]; });
      y += h;
    }
    y += 8;
  };

  header();
  for (const sec of def.sections) {
    if (sec.title === 'Signature') continue;
    title(sec.title);
    if (sec.fields) fields(sec.fields);
    if (sec.table) table(sec);
  }
  // signatures : agents ARTP à gauche, permissionnaire à droite
  const agents = ((pv.data['agents'] as Row[] | undefined) ?? []).filter((a) => (a['nom'] ?? '').trim() || a['sig']);
  const agentImgs = await Promise.all(agents.map((a) => (a['sig'] ? dataUrlToPdfImage(a['sig']) : Promise.resolve(null))));
  const tiersSig = typeof pv.data['tiersSig'] === 'string' && pv.data['tiersSig'] ? await dataUrlToPdfImage(pv.data['tiersSig'] as string) : null;
  const tiersNom = typeof pv.data['tiersNom'] === 'string' ? pv.data['tiersNom'] : '';
  ensure(60);
  y += 4;
  pdf.text(M, y, `Fait à ${pv.lieu || '________________'}, le ${fmtDate(pv.datePv) || '________________'}`, { size: 10 });
  y += 22;
  const half = W / 2;
  const box = (x: number, yy: number, w: number, name: string, img: typeof tiersSig) => {
    pdf.text(x, yy, name || ' ', { size: 9, bold: true, color: NAVY, align: 'center', width: w });
    pdf.rect(x + 6, yy + 14, w - 12, 56, { stroke: LINE, lw: 0.6 });
    if (img) { const h = Math.min(50, (w - 20) * (img.height / img.width)); const iw = h * (img.width / img.height); pdf.image(img, x + (w - iw) / 2, yy + 17, iw, h); }
  };
  ensure(40);
  pdf.text(M, y, 'Pour l’ARTP', { size: 10, bold: true, color: NAVY, align: 'center', width: half });
  pdf.text(M + half, y, pv.kind === 'RESILIATION' ? 'Le concerné (permissionnaire / liquidateur)' : 'Le concerné (permissionnaire)', { size: 10, bold: true, color: NAVY, align: 'center', width: half });
  y += 16;
  const n = Math.max(agents.length, 1);
  for (let i = 0; i < n; i++) {
    ensure(86);
    if (agents[i]) box(M, y, half, agents[i]['nom'] ?? '', agentImgs[i]);
    if (i === 0) box(M + half, y, half, tiersNom, tiersSig);
    y += 80;
  }
  if (pv.statut) { ensure(16); pdf.text(M, y, `État constaté : ${STATUT_LABEL[pv.statut]}`, { size: 8.5, color: GREY }); }

  const total = pdf.pageCount;
  for (let i = 0; i < total; i++) {
    pdf.usePage(i);
    pdf.line(M, 800, M + W, 800, { color: LINE });
    pdf.text(M, 806, 'Immeuble ARTP - BP : 14130 Dakar - Tél. : (221) 33 869 03 69 - Fax : (221) 33 869 03 70 - www.artp.sn', { size: 7.5, color: GREY, align: 'center', width: W });
    pdf.text(M, 817, `PV ${pv.numero} — page ${i + 1} sur ${total}`, { size: 7, color: GREY, align: 'center', width: W });
  }
  return pdf.build({ title: `${def.title} ${pv.numero}`, author: pv.ownerName || 'ARTP' });
}

export async function downloadRpiPdf(pv: RpiPv): Promise<void> {
  savePdf(await buildRpiPdf(pv), `PV-RPI-${pv.numero}.pdf`);
}
