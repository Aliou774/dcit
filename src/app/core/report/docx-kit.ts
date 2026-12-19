import { strToU8, zipSync } from 'fflate';
import { audit } from '../audit.service';

/**
 * Charte des rapports Word de l'application : A4, Calibri 12, en-tête avec logo ARTP, pied de page « DCIT »
 * avec numérotation, titres en bleu marine, informations extraites en gras.
 */

/** Direction qui édite les rapports : à modifier ici si l'intitulé change. */
export const ORG = {
  name: 'Autorité de Régulation des Télécommunications et des Postes',
  short: 'ARTP',
  unit: 'DCIT',
  footerNote: 'Document généré par l’application ARTP · Contrôle technique — usage interne',
};

const NAVY = '0D2D61';
const BLUE = '2A6FDB';
const GREY = '5B6B86';
const LINE = 'C9D6EA';
const PAGE_W = 11906;
const MARGIN = 1134; // 2 cm
const TEXT_W = PAGE_W - 2 * MARGIN; // 9638

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface RunOpts { b?: boolean; i?: boolean; color?: string; sz?: number; caps?: boolean }
export const t = (text: string, o: RunOpts = {}) =>
  `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}${o.caps ? '<w:caps/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : ''}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;

export interface ParaOpts { before?: number; after?: number; align?: 'left' | 'center' | 'right' | 'both'; style?: string; keepNext?: boolean; ind?: number; hanging?: number; shade?: string }
export const p = (inner: string, o: ParaOpts = {}) =>
  `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}${o.keepNext ? '<w:keepNext/>' : ''}${o.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>` : ''}<w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 100}" w:line="276" w:lineRule="auto"/>${o.ind ? `<w:ind w:left="${o.ind}"${o.hanging ? ` w:hanging="${o.hanging}"` : ''}/>` : ''}${o.align ? `<w:jc w:val="${o.align}"/>` : ''}</w:pPr>${inner}</w:p>`;

export const h1 = (text: string) => p(t(text), { style: 'Heading1', keepNext: true, before: 280, after: 120 });
export const h2 = (text: string) => p(t(text), { style: 'Heading2', keepNext: true, before: 200, after: 80 });
export const text = (s: string, o: RunOpts = {}) => p(t(s, o), { align: 'both' });
export const note = (s: string) => p(t(s, { i: true, color: GREY, sz: 20 }), { before: 200, after: 0 });
export const spacer = (after = 120) => p('', { after });

/** « Libellé : valeur » — la valeur extraite est toujours en gras. */
export const kv = (label: string, value: string, empty = 'Non renseigné') =>
  p(t(`${label} : `) + (value ? t(value, { b: true }) : t(empty, { i: true, color: '8A97AD' })), { after: 90 });

export const bullet = (s: string, boldPart = '') =>
  p(t('•  ', { color: BLUE, b: true }) + (boldPart ? t(boldPart, { b: true }) : '') + t(s), { ind: 360, hanging: 260, after: 60 });

export function cover(title: string, subtitle: string, meta: string[]): string {
  const band = `<w:tbl><w:tblPr><w:tblW w:w="${TEXT_W}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${TEXT_W}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${TEXT_W}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${NAVY}"/><w:tcMar><w:top w:w="200" w:type="dxa"/><w:left w:w="280" w:type="dxa"/><w:bottom w:w="200" w:type="dxa"/><w:right w:w="280" w:type="dxa"/></w:tcMar></w:tcPr>${p(t(title, { b: true, color: 'FFFFFF', sz: 36 }), { after: 40 })}${p(t(subtitle, { color: 'CFE0FA', sz: 24 }), { after: 0 })}</w:tc></w:tr></w:tbl>`;
  return band + p(meta.map((m, i) => t(i ? `   ·   ${m}` : m, { color: GREY, sz: 21 })).join(''), { before: 120, after: 200 });
}

type Tone = 'ok' | 'warn' | 'bad' | 'info';
const TONES: Record<Tone, { bg: string; fg: string }> = { ok: { bg: 'E4F6EC', fg: '1B8A5A' }, warn: { bg: 'FDEFD9', fg: 'B8661A' }, bad: { bg: 'FBE3E4', fg: 'C8323A' }, info: { bg: 'E6F0FD', fg: NAVY } };

/** Encadré coloré (conclusion, niveau de risque…). */
export function callout(title: string, body: string, tone: Tone = 'info'): string {
  const c = TONES[tone];
  const bd = `<w:tcBorders><w:left w:val="single" w:sz="36" w:space="0" w:color="${c.fg}"/></w:tcBorders>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${TEXT_W}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${TEXT_W}"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="${TEXT_W}" w:type="dxa"/>${bd}<w:shd w:val="clear" w:color="auto" w:fill="${c.bg}"/><w:tcMar><w:top w:w="120" w:type="dxa"/><w:left w:w="220" w:type="dxa"/><w:bottom w:w="120" w:type="dxa"/><w:right w:w="200" w:type="dxa"/></w:tcMar></w:tcPr>${p(t(title, { b: true, color: c.fg }), { after: 40 })}${p(t(body), { after: 0, align: 'both' })}</w:tc></w:tr></w:tbl>` + spacer(80);
}

/** Tableau : en-tête bleu marine, lignes alternées, colonnes de valeurs extraites en gras. */
export function table(widths: number[], head: string[], rows: (string | { text: string; color?: string; bold?: boolean })[][], opts: { boldCols?: number[]; fontSz?: number; fit?: boolean } = {}): string {
  const total = widths.reduce((a, c) => a + c, 0);
  const k = opts.fit === false ? 1 : TEXT_W / total;
  const w = widths.map((x) => Math.round(x * k));
  const sz = opts.fontSz ?? 22;
  const borders = '<w:tblBorders>' + ['top', 'bottom', 'insideH'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="${LINE}"/>`).join('') + '</w:tblBorders>';
  const cell = (v: string | { text: string; color?: string; bold?: boolean }, i: number, head_: boolean, shade?: string) => {
    const o = typeof v === 'string' ? { text: v } : v;
    const bold = head_ || o.bold || opts.boldCols?.includes(i);
    const fill = head_ ? NAVY : shade;
    return `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="dxa"/>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${p(t(o.text || '—', { b: bold, color: head_ ? 'FFFFFF' : o.color, sz }), { after: 0, before: 0 })}</w:tc>`;
  };
  const header = `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${head.map((x, i) => cell(x, i, true)).join('')}</w:tr>`;
  const body = rows.map((r, n) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((x, i) => cell(x, i, false, n % 2 ? 'F4F8FE' : undefined)).join('')}</w:tr>`).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${w.reduce((a, c) => a + c, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${borders}<w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map((x) => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>${header}${body}</w:tbl>` + spacer(100);
}

/** Cartes d'indicateurs alignées sur une ligne (chiffre en gras, libellé dessous). */
export function stats(items: { label: string; value: string; tone?: Tone }[]): string {
  const n = items.length;
  const w = Math.floor(TEXT_W / n);
  const cells = items
    .map((it) => {
      const c = TONES[it.tone ?? 'info'];
      return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${c.bg}"/><w:tcBorders><w:left w:val="single" w:sz="24" w:space="0" w:color="FFFFFF"/><w:right w:val="single" w:sz="24" w:space="0" w:color="FFFFFF"/></w:tcBorders><w:tcMar><w:top w:w="120" w:type="dxa"/><w:bottom w:w="120" w:type="dxa"/></w:tcMar></w:tcPr>${p(t(it.value, { b: true, color: c.fg, sz: 36 }), { after: 0, align: 'center' })}${p(t(it.label, { color: GREY, sz: 19 }), { after: 0, align: 'center' })}</w:tc>`;
    })
    .join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${w * n}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${items.map(() => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid><w:tr>${cells}</w:tr></w:tbl>` + spacer(140);
}

// ------------------------------------------------------------------ assemblage

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

const STYLES = `${XML}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="3" w:color="${BLUE}"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="${NAVY}"/><w:sz w:val="30"/><w:szCs w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="${BLUE}"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/></w:style></w:styles>`;

function headerXml(logo: boolean, label: string): string {
  const size = 560000; // ≈ 1,55 cm
  const pic = logo
    ? `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${size}" cy="${size}"/><wp:docPr id="1" name="Logo ARTP" descr="Logo de l’ARTP"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="logo-artp.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${size}" cy="${size}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
    : '';
  return `${XML}<w:hdr ${NS}><w:p><w:pPr><w:pStyle w:val="Header"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="6" w:color="${LINE}"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${TEXT_W}"/></w:tabs><w:spacing w:after="0"/></w:pPr>${pic}<w:r><w:tab/></w:r>${t(ORG.name, { b: true, color: NAVY, sz: 18 })}<w:r><w:br/></w:r><w:r><w:tab/></w:r>${t(label, { color: GREY, sz: 18 })}</w:p></w:hdr>`;
}

function footerXml(): string {
  const field = (instr: string) => `<w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>${t('1', { sz: 18, color: GREY })}<w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
  return `${XML}<w:ftr ${NS}><w:p><w:pPr><w:pStyle w:val="Footer"/><w:pBdr><w:top w:val="single" w:sz="6" w:space="6" w:color="${LINE}"/></w:pBdr><w:spacing w:after="20"/><w:jc w:val="center"/></w:pPr>${t(`${ORG.short} — Direction ${ORG.unit}`, { b: true, color: NAVY, sz: 20 })}</w:p><w:p><w:pPr><w:pStyle w:val="Footer"/><w:tabs><w:tab w:val="right" w:pos="${TEXT_W}"/></w:tabs><w:spacing w:after="0"/></w:pPr>${t(ORG.footerNote, { color: GREY, sz: 17 })}<w:r><w:tab/></w:r>${t('Page ', { color: GREY, sz: 18 })}${field('PAGE')}${t(' sur ', { color: GREY, sz: 18 })}${field('NUMPAGES')}</w:p></w:ftr>`;
}

let logoCache: Promise<Uint8Array | null> | null = null;
export function loadLogo(): Promise<Uint8Array | null> {
  logoCache ??= fetch('logo-artp.png')
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .then((b) => (b ? new Uint8Array(b) : null))
    .catch(() => null);
  return logoCache;
}

/** Assemble le document : `label` s'affiche sous le nom de l'ARTP dans l'en-tête de chaque page. */
export async function buildReport(body: string[], label: string): Promise<Uint8Array> {
  const logo = await loadLogo();
  const doc = `${XML}<w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:footerReference w:type="default" r:id="rIdF"/><w:pgSz w:w="${PAGE_W}" w:h="16838"/><w:pgMar w:top="1700" w:right="${MARGIN}" w:bottom="1400" w:left="${MARGIN}" w:header="600" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`),
    '_rels/.rels': strToU8(`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
    'word/_rels/document.xml.rels': strToU8(`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdH" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rIdF" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`),
    'word/document.xml': strToU8(doc),
    'word/styles.xml': strToU8(STYLES),
    'word/header1.xml': strToU8(headerXml(!!logo, label)),
    'word/footer1.xml': strToU8(footerXml()),
  };
  if (logo) {
    files['word/_rels/header1.xml.rels'] = strToU8(`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo-artp.png"/></Relationships>`);
    files['word/media/logo-artp.png'] = logo;
  }
  return zipSync(files);
}

export function saveDocx(bytes: Uint8Array, filename: string) {
  audit('EXPORT', filename);
  const blob = new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const fmtLongDate = (d = new Date()) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
