import { CertRef, DatedItem, DocExtraction, DocKind, RawDocument, SignatureState } from '../models';
import { normalizeForms } from './forms';
import { extractAnnexe } from './annexe';
import { findDates, normKey, stripAccents } from './text-utils';

const BRANDS = [
  'Huawei', 'Samsung', 'Apple', 'Xiaomi', 'Redmi', 'Nokia', 'Ericsson', 'ZTE', 'Tecno', 'Infinix', 'Itel', 'Oppo', 'Vivo', 'Realme', 'Motorola', 'TP-Link',
  'D-Link', 'Cisco', 'Ubiquiti', 'MikroTik', 'Alcatel', 'Sagemcom', 'Cambium', 'Honor', 'Google', 'Sony', 'LG', 'Lenovo', 'Asus', 'Netgear', 'Teltonika',
  'Fortinet', 'Juniper', 'Nokia Siemens', 'Orange', 'Sierra Wireless', 'Quectel', 'Telit', 'Zyxel', 'Mercusys', 'Tenda', 'OnePlus', 'Poco', 'HMD',
];

const SEP = String.raw`\s*[:：=|]\s*|\t+|\s{2,}`;

function clean(v: string): string {
  return v
    .replace(/\s+/g, ' ')
    .replace(/^[\s:：=|\-–]+|[\s|;,.]+$/g, '')
    .slice(0, 80)
    .trim();
}

/** Valeur qui suit un libellé ; la lecture s'arrête à un double espace, une barre ou un point-virgule. */
function labelled(lines: string[], label: string, maxLen = 60): string {
  const re = new RegExp(`(?:^|[\\s|;])(?:${label})(?:${SEP})([^|;\\n]*?)(?=\\s{3,}|\\s\\|\\s|\\||;|$)`, 'i');
  for (const l of lines) {
    const m = re.exec(l);
    if (m) {
      const v = clean(m[1]);
      if (v && v.length <= maxLen && !/^[_\-.\s]+$/.test(v)) return v;
    }
  }
  return '';
}

const MODEL_LABEL = String.raw`mod[èeé]le(?:\s*(?:n[°o.]|number|name|commercial))?|model(?:\s*(?:no\.?|number|name))?|r[ée]f[ée]rence commerciale|type d.?[ée]quipement|product model`;

function cleanModel(v: string): string {
  const m = v.replace(/^(?:n[°o.]\s*)/i, '').trim();
  // Un modèle contient au moins un chiffre ou une majuscule.
  if (!/[0-9]/.test(m) && !/[A-Z]{3,}/.test(m)) return '';
  return m.split(/\s+(?:marque|brand|fabricant|manufacturer|technologie|date|serial|s\/n)\b/i)[0].trim();
}

function toMhz(value: number, unit: string): number {
  return /ghz/i.test(unit) ? value * 1000 : value;
}

const num = (s: string) => Number(s.replace(',', '.'));
const round = (n: number) => String(Math.round(n * 100) / 100);

export function parseBands(text: string): { bandes: string[]; labels: string[] } {
  const bandes = new Set<string>();
  const labels = new Set<string>();
  const t = text.replace(/ /g, ' ');
  // plages : 2400-2483.5 MHz, 3.4 – 3.8 GHz
  const rng = /(\d{3,5}(?:[.,]\d+)?|\d(?:[.,]\d+)?)\s*(?:-|–|—|à|to)\s*(\d{3,5}(?:[.,]\d+)?|\d(?:[.,]\d+)?)\s*(MHz|GHz)/gi;
  let m: RegExpExecArray | null;
  const used: [number, number][] = [];
  while ((m = rng.exec(t))) {
    const a = toMhz(num(m[1]), m[3]);
    const b = toMhz(num(m[2]), m[3]);
    if (a >= 100 && b <= 100000 && b > a) {
      bandes.add(`${round(a)}-${round(b)}`);
      used.push([m.index, m.index + m[0].length]);
    }
  }
  const single = /(?<![\d.,-])(\d{3,5}(?:[.,]\d+)?|\d[.,]\d+)\s*(MHz|GHz)\b/gi;
  while ((m = single.exec(t))) {
    if (used.some(([s, e]) => m!.index >= s && m!.index < e)) continue;
    const v = toMhz(num(m[1]), m[2]);
    if (v >= 100 && v <= 100000) bandes.add(round(v));
  }
  // listes « 700/1800/2100 MHz »
  const list = /((?:\d{3,5}\s*[/,;]\s*)+\d{3,5})\s*(MHz|GHz)\b/gi;
  while ((m = list.exec(t))) {
    for (const p of m[1].split(/[/,;]/)) {
      const v = toMhz(num(p.trim()), m[2]);
      if (v >= 100 && v <= 100000) bandes.add(round(v));
    }
    const last = num(m[1].split(/[/,;]/).pop()!.trim());
    bandes.add(round(toMhz(last, m[2])));
  }
  const bl = /\b(?:band|bande)s?\s*((?:\d{1,2}\s*[/,&+]?\s*)+)|\b(B\d{1,2}|n\d{1,3})\b/g;
  while ((m = bl.exec(t))) {
    if (m[1]) m[1].split(/[/,&+\s]+/).filter(Boolean).forEach((x) => +x >= 1 && +x <= 99 && labels.add(`B${+x}`));
    if (m[2]) labels.add(m[2].toUpperCase().replace(/^N/, 'n'));
  }
  const sorted = [...bandes].sort((a, b) => parseFloat(a) - parseFloat(b));
  return { bandes: sorted, labels: [...labels] };
}

export function parseTechnologies(text: string): string[] {
  const t = stripAccents(text);
  const out: string[] = [];
  const add = (c: boolean, v: string) => c && out.push(v);
  add(/\b(?:2g|gsm|gprs|edge)\b/i.test(t), '2G');
  add(/\b(?:3g|umts|wcdma|hspa\+?)\b/i.test(t), '3G');
  add(/\b(?:4g|lte(?:-a)?|lte advanced)\b/i.test(t), '4G');
  add(/\b(?:5g|nr)\b/i.test(t), '5G');
  add(/\b(?:wi-?fi|wlan|802\.11[a-z]{0,2})\b/i.test(t), 'Wi-Fi');
  add(/\bbluetooth\b/i.test(t), 'Bluetooth');
  add(/\b(?:lora|lorawan)\b/i.test(t), 'LoRa');
  add(/\b(?:nb-?iot|lte-?m|cat-?m1)\b/i.test(t), 'NB-IoT');
  add(/\bdect\b/i.test(t), 'DECT');
  add(/\bzigbee\b/i.test(t), 'Zigbee');
  add(/\bnfc\b/i.test(t), 'NFC');
  add(/wireless (?:power transfer|charg)|\bwpt\b|\bqi2?\b/i.test(t), 'Wireless Power Transfer');
  return out;
}

export function parsePowers(lines: string[]): { dbm: number[]; texts: string[] } {
  const dbm: number[] = [];
  const texts: string[] = [];
  const re = /(?:puissance|power|e\.?i\.?r\.?p\.?|tx power|output power|max(?:imum)? (?:rf )?power)(?!\s*(?:consumption|supply|consommation|d.?alimentation|input|dissipation|requirement|cord|cable))[^0-9\n]{0,28}?(-?\d+(?:[.,]\d+)?)\s*(dBm|dBW|mW|W)\b/gi;
  for (const l of lines) {
    if (/rectif|receiver|coil|charging|battery|\bDC\b|adapter|chargeur|batterie/i.test(l)) continue; // puissance de charge, pas puissance radio
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(l))) {
      const v = num(m[1]);
      const u = m[2].toLowerCase();
      const d = u === 'dbm' ? v : u === 'dbw' ? v + 30 : u === 'mw' ? (v > 0 ? 10 * Math.log10(v) : NaN) : v > 0 ? 10 * Math.log10(v * 1000) : NaN;
      if (Number.isFinite(d)) {
        dbm.push(Math.round(d * 10) / 10);
        texts.push(`${m[1].replace(',', '.')} ${m[2]}`);
      }
    }
  }
  return { dbm, texts };
}

export function parseCertificates(text: string): CertRef[] {
  const out: CertRef[] = [];
  const push = (type: CertRef['type'], reference: string) => {
    const r = reference.trim().replace(/[.,;]+$/, '');
    if (!out.some((c) => c.type === type && c.reference === r)) out.push({ type, reference: r });
  };
  let m: RegExpExecArray | null;
  const fcc = /FCC\s*ID\s*[:：]?\s*([A-Z0-9][A-Z0-9-]{4,16})/gi;
  while ((m = fcc.exec(text))) push('FCC', m[1].toUpperCase());
  const ic = /\bIC\s*[:：]\s*(\d{3,6}[A-Z]?-?[A-Z0-9]*)/g;
  while ((m = ic.exec(text))) push('IC', m[1]);
  const cb = /\bCB\s*(?:Scheme\s*)?(?:certificate|cert\.?|n[°o.])?\s*[:：]?\s*([A-Z]{2,4}\s?\d{4,}[A-Z0-9-]*)/g;
  while ((m = cb.exec(text))) push('CB', m[1]);
  const cert = /(?:certificat(?:e)?|certificate|declaration of conformity|déclaration de conformité|certificat)\s*(?:n[°o.]|no\.?|number|num[ée]ro|ref(?:erence)?\.?|réf(?:érence)?\.?)\s*[:：]?\s*([A-Z0-9][A-Z0-9\-/.]{4,30})/gi;
  while ((m = cert.exec(text))) push(/ce|doc|conform/i.test(m[0]) ? 'CE' : 'AUTRE', m[1].toUpperCase());
  const cert2 = /(?:r[ée]f(?:[ée]rence)?\.?|n[°o]\.?|num[ée]ro)\s*(?:du|de)?\s*certificat\s*[:：]?\s*([A-Z0-9][A-Z0-9\-/.]{4,30})|\bcertificat\s*[:：]\s*([A-Z]{1,5}[A-Z0-9\-/.]*\d[A-Z0-9\-/.]*)/gi;
  while ((m = cert2.exec(text))) { const v = (m[1] ?? m[2] ?? '').toUpperCase(); if (v) push(/^(?:CE|RED|DOC)/.test(v) || /ce\b/i.test(text.slice(0, 300)) ? 'CE' : 'AUTRE', v); }
  if (/(?:marquage\s+)?\bCE\b\s*(?:marking|mark|0\d{3})|conformit[ée]\s+(?:aux?\s+)?(?:exigences|directive)|RED\s*2014\/53\/(?:EU|UE)|2014\/53\/(?:EU|UE)|Declaration of Conformity|D[ée]claration de conformit[ée]/i.test(text)) {
    if (!out.some((c) => c.type === 'CE')) push('CE', 'CE');
  }
  return out;
}

function brandIn(text: string): string {
  const t = text.slice(0, 2500);
  for (const b of BRANDS) {
    if (new RegExp(`(?<![A-Za-z])${b.replace(/[-]/g, '[- ]?')}(?![A-Za-z])`, 'i').test(t)) return b;
  }
  return '';
}

const ROLE_WORDS: { role: DatedItem['role']; re: RegExp }[] = [
  { role: 'expiration', re: /(?:date d.?expiration|expir(?:y|ation|e|es)|valid(?:e)? (?:until|to|through)|valable jusqu|validit[ée]|fin de validit|echeance|jusqu.?au)/i },
  { role: 'emission', re: /(?:date d.?[ée]mission|issue date|issued|date of issue|d[ée]livr[ée]e? le|date de d[ée]livrance|date de certification|date of certification|[ée]mis le)/i },
  { role: 'essai', re: /(?:date d.?essais?|date des essais|test date|date of test|tested on|date des tests|date du rapport|report date|date of report)/i },
  { role: 'demande', re: /(?:date de (?:la )?demande|application date|date of application|date de d[ée]p[ôo]t|date de soumission|submission date|request date)/i },
  { role: 'signature', re: /(?:fait [àa] .{2,30} le|signed on|sign[ée]e? le|date de signature|date and signature|date et signature)/i },
];

function parseDates(lines: string[]): DatedItem[] {
  const out: DatedItem[] = [];
  for (const l of lines) {
    if (/\bversion\b|released by|created by|\bpage\b|©|copyright|doc\.\s*:|transaction id/i.test(l)) continue;
    const ds = findDates(l);
    if (!ds.length) continue;
    const plain = stripAccents(l);
    let role: DatedItem['role'] = 'autre';
    for (const r of ROLE_WORDS) {
      if (r.re.test(l) || r.re.test(plain)) {
        role = r.role;
        break;
      }
    }
    // « valable du 01/01/2024 au 31/12/2025 » : émission puis expiration
    if (ds.length >= 2 && /(?:du|from|valid from)\b.*\b(?:au|to|until)\b/i.test(plain)) {
      out.push({ role: 'emission', iso: ds[0], label: l.trim().slice(0, 60) }, { role: 'expiration', iso: ds[1], label: l.trim().slice(0, 60) });
      continue;
    }
    ds.forEach((iso) => out.push({ role, iso, label: l.trim().slice(0, 60) }));
  }
  return out;
}

function parseSignature(lines: string[], doc: Pick<RawDocument, 'signatureFields' | 'images'>): SignatureState {
  if (doc.signatureFields > 0) return 'NUMERIQUE';
  let seenLabel = false;
  for (const l of lines) {
    const p = stripAccents(l);
    const m = /(?:^|[\s|])(?:signature|sign[e]? par|signed by|cachet|lu et approuve|name and signature|nom et signature)(?:\s*(?:du|de la|of the)\s+\w+)?\s*[:：|]?\s*(.*)$/i.exec(p);
    if (!m) continue;
    seenLabel = true;
    const rest = m[1].replace(/\b(?:date|nom|name|cachet|fonction|title)\b.*$/i, '').trim();
    if (/[A-Za-z]{3,}/.test(rest) && !/^[_.\-\s…]+$/.test(rest)) return 'PRESENTE';
  }
  if (seenLabel && doc.images > 0) return 'PRESENTE';
  return seenLabel ? 'VIDE' : 'ABSENTE';
}

/** Lit les informations techniques d'un document. */
export function extractDocument(doc: RawDocument, kind: DocKind): DocExtraction {
  const lines = normalizeForms(doc.text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const full = lines.join('\n');
  const annexe = extractAnnexe(doc, kind);
  const long = doc.text.length > 20000; // manuel : on se fie au titre, pas aux libellés dispersés dans les pages
  const okName = (v: string) => !!v && v.length >= 2 && v.length <= 70 && !/\|/.test(v) && !/^(?:confidential|test|trade name|report|brand|marque|n\/a|description|model|type)$/i.test(v) && !/[^\u0000-ɏ‐-‧™®]/.test(v);
  const modele = (okName(annexe.modele) ? annexe.modele : '') || (long ? annexe.modele : '') || cleanModel(labelled(lines, MODEL_LABEL, 40)) || (okName(annexe.modele) ? annexe.modele : '') || cleanModel(labelled(lines, 'part number|p\\/n', 30));
  let marque = okName(annexe.marque) ? annexe.marque : long ? '' : labelled(lines, 'marque|brand|trademark|trade name|marque commerciale', 40);
  if (!okName(marque)) marque = '';
  if (!marque) marque = (long && okName(annexe.marque) ? annexe.marque : '') || (okName(brandIn(full)) ? brandIn(full) : '');
  else {
    const known = BRANDS.find((b) => normKey(b) === normKey(marque));
    if (known) marque = known;
  }
  const fabricantL = labelled(lines, 'fabricant|manufacturer|constructeur|fabriqu[ée] par|manufactured by|fabricant / constructeur', 70);
  const fabricant = (okName(annexe.constructeur) ? annexe.constructeur : '') || (okName(fabricantL) ? fabricantL : '');
  const demandeur = labelled(lines, 'demandeur|requ[ée]rant|applicant|soci[ée]t[ée] demanderesse|raison sociale', 70) || annexe.demandeur.societe;
  const serie = long ? '' : labelled(lines, `num[ée]ro de s[ée]rie|serial\\s*(?:no\\.?|number|n[°o.])?|s\\/n|\\bSN`, 30).replace(/\s+/g, '');
  const techLines = lines.filter((l) => /techno|standard|network|r[ée]seau|bande|band|LTE|5G|4G|3G|2G|wi-?fi|bluetooth|GSM|NR\b/i.test(l));
  const noClock = (l: string) => !/clock|crystal|oscillat|\bMCU\b|\bCPU\b|processor|sampl/i.test(l);
  const generic = parseBands(doc.text.length > 20000 || annexe.plagesMhz.length ? lines.filter((l) => noClock(l) && /fr[ée]quenc|bande|band\b|range|plage/i.test(l)).join('\n') : lines.filter(noClock).join('\n'));
  const bandes = annexe.plagesMhz.length ? annexe.plagesMhz : generic.bandes;
  const labels = generic.labels;
  const pw = parsePowers(lines);
  if (!pw.dbm.length && annexe.puissance) {
    const m = /^(-?\d+(?:,\d+)?)\s*dBm/.exec(annexe.puissance);
    if (m) { pw.dbm.push(Number(m[1].replace(',', '.'))); pw.texts.push(annexe.puissance); }
  }
  return {
    doc: doc.name,
    kind,
    marque,
    modele,
    fabricant,
    demandeur,
    serie: /^[A-Z0-9\-]{5,30}$/i.test(serie) ? serie : '',
    technologies: (annexe.technologies.length ? annexe.technologies.map((r) => (/wireless power transfer|\bwpt\b/i.test(r.technologie) ? 'Wireless Power Transfer' : r.technologie.replace(/\s*\([^)]*\)/g, '').trim())) : parseTechnologies(techLines.join('\n') || full.slice(0, 3000))).filter((t, i, a) => t.trim() && a.indexOf(t) === i),
    bandes,
    bandLabels: labels,
    puissances: pw.dbm,
    puissanceTexte: pw.texts,
    certificats: parseCertificates(full),
    dates: parseDates(lines),
    signature: parseSignature(lines, doc),
    annexe,
  };
}
