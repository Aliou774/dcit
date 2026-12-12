import { AnnexeData, AnnexeKey, AnnexeResult, RawDocument } from '../models';
import { findDates, stripAccents } from './text-utils';
import { cleanLeaders, isNullValue, normalizeForms, parseMandate } from './forms';

/**
 * Extraction de l'annexe technique (Annexe 01 : caractéristiques radioélectriques).
 * Elle lit TOUT le texte du document, quelle que soit sa longueur : les valeurs sont repérées par leur libellé
 * (français ou anglais), par leur position dans un tableau, ou par leur forme (normes, plages de fréquences).
 */

export const emptyAnnexe = (): AnnexeData => ({
  designation: '', marque: '', modele: '', modeles: [], constructeur: '', paysConstructeur: '', technologies: [], plagesMhz: [],
  espacement: '', modulation: '', typeAntenne: '', gainAntenne: '', puissance: '',
  normes: { emc: [], spectre: [], sante: [], autres: [] },
  numeroAgrement: '', dateDemande: '',
  demandeur: { nom: '', fonction: '', societe: '', adresse: '', email: '', telephone: '' },
});

// ---------------------------------------------------------------- outils de lecture en colonnes

interface Cell { t: string; col: number }
const cellsOf = (line: string): Cell[] => {
  const out: Cell[] = [];
  const re = /\S+(?: \S+)*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out.push({ t: m[0], col: m.index });
  return out;
};

const tidy = (v: string) => v.replace(/\s+/g, ' ').replace(/^[\s:：=|\-–]+|[\s|;]+$/g, '').trim();

interface Hit { value: string; extra: string[]; line: number }

/** Valeur qui suit un libellé : dans la même cellule, dans la cellule voisine, ou sur la ligne suivante ; avec les lignes de suite d'une même colonne. */
function field(lines: string[], label: string, opts: { multi?: boolean; maxLines?: number; all?: boolean } = {}): Hit[] {
  const re = new RegExp(`^(?:${label})(?![\\p{L}\\p{N}])\\s*(?:[:：=]\\s*)?`, 'iu');
  const hits: Hit[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cells = cellsOf(lines[i]);
    for (let k = 0; k < cells.length; k++) {
      const m = re.exec(cells[k].t);
      if (!m) continue;
      let rest = cells[k].t.slice(m[0].length);
      let vc = cells[k].col + m[0].length;
      if (!tidy(rest) && cells[k + 1]) { rest = cells[k + 1].t; vc = cells[k + 1].col; }
      let at = i;
      if (!tidy(rest)) {
        // libellé seul sur sa ligne : la valeur est sur la ligne suivante
        const nc = lines[i + 1] ? cellsOf(lines[i + 1]) : [];
        // la valeur est sous le libellé : on prend la cellule qui le recouvre (un bloc « Applicant | Manufacturer » côte à côte)
        const lo = cells[k].col, hi = cells[k].col + cells[k].t.length;
        const next = (cells[k].col < 8 ? nc[0] : undefined) ?? nc.find((c) => c.col <= hi + 4 && c.col + c.t.length >= lo - 4);
        if (next && !/^[A-Za-zÀ-ÿ' /()]{3,60}\s*[:：]\s*$/.test(next.t)) { rest = next.t; vc = next.col; at = i + 1; }
      }
      if (!tidy(rest) || isNullValue(tidy(rest))) continue;
      const extra: string[] = [];
      if (opts.multi) {
        let skipped = 0;
        for (let j = at + 1; j < lines.length && extra.length < (opts.maxLines ?? 8); j++) {
          const c = cellsOf(lines[j]);
          if (!c.length) break;
          if (c[0].col <= cells[k].col + 3 && c[0].col < vc - 3) break; // nouvelle rubrique dans la colonne des libellés
          const v = c.find((x) => x.col >= vc - 3 && x.col <= vc + 8);
          if (v) { extra.push(v.t); skipped = 0; }
          else if (++skipped > 2) break; // ligne qui ne contient que l'autre colonne : on la saute
        }
      }
      hits.push({ value: tidy(rest), extra, line: i });
      if (!opts.all) return hits;
      break;
    }
  }
  return hits;
}
const first = (h: Hit[]) => (h[0] ? [h[0].value, ...h[0].extra] : []);

// ---------------------------------------------------------------- normes

const STD_RE: RegExp[] = [
  // ETSI EN 301 489-1 V2.1.1: 2016 ; EN 300 676 ; ETSI TS 136 521
  /\b(?:ETSI\s+)?(?:EN|TS)\s?3\d{2}\s?\d{3}(?:-\d+){0,2}(?:\s*V\d+(?:\.\d+){1,2})?(?:\s*(?:[:(]\s*|:\s*)(?:19|20)\d{2}(?:-\d{2})?\)?)?/g,
  // EN 60950-1 :2006 ; EN 62368-1 :2014 ; EN 62311 :2008 ; EN 50385 :2017 ; EN 55032 ; EN 61000-4-2 ; IEC 62209
  /\b(?:EN|IEC|CISPR)\s?(?:IEC\s?)?(?:5\d{4}|6\d{4}|\d{2})(?:-\d+){0,3}(?:\s*:\s*(?:19|20)\d{2})(?:\s*(?:\+|\/)\s*A\d+\s*:\s*(?:19|20)\d{2})?/g,
  /\b(?:EN|IEC|CISPR)\s?(?:5\d{4}|6\d{4})(?:-\d+){0,3}(?![\d:-])(?:\s*:\s*(?:19|20)\d{2})?/g,
  /\bFCC\s*(?:CFR\s*47\s*)?Part\s*\d+[A-Za-z]?(?:\s*Subpart\s*[A-Z])?(?:\s*:\s*(?:19|20)\d{2})?/gi,
  /\bICES[- ]?\d{3}(?:\s*(?:Issue\s*\d+|:\s*(?:19|20)\d{2}))?/g,
  /\b(?:RSS|CNR)[- ]?\d{3}(?:\s*(?:Issue\s*\d+|:\s*(?:19|20)\d{2}))?/g,
  /\bICAO\s+Annex\s+\d+/gi,
  /\bED[- ]\d{2,3}[A-Z]?\b/g,
  /\bITU-R\s+[A-Z]{1,2}\.\d+(?:-\d+)?/g,
  /\bIEEE\s*802\.\d+[a-z]{0,2}/gi,
  /\b3GPP\s+TS\s*\d{2}\.\d{3}/gi,
];

const normStd = (s: string) =>
  s.replace(/\s+/g, ' ').replace(/^ETSI\s+/i, '').replace(/\s*:\s*/g, ': ').replace(/\(\s*/g, '(').replace(/\s*\)/g, ')').replace(/^(EN|TS)\s?(\d{3})\s?(\d{3})/i, '$1 $2 $3').replace(/\bICES[- ]?/i, 'ICES-').replace(/\b(RSS|CNR)[- ]?/i, '$1-').replace(/^(EN|IEC|CISPR)(\d)/i, '$1 $2').trim().replace(/[:\s]+$/, '');

type Cat = 'emc' | 'spectre' | 'sante' | 'autres';
function categoryOf(s: string): Cat {
  const u = s.toUpperCase();
  if (/^EN 301 489|^EN 55|^EN 61000|^CISPR|^FCC PART 15|^ICES|^EN 50121|^EN 60601-1-2/.test(u)) return 'emc';
  if (/^EN (?:60950|62368|62311|62479|50385|50371|50360|50566|60215|60065)|^IEC (?:60950|62368|62311|62209|62479|60215)|^EN IEC/.test(u)) return 'sante';
  if (/^(?:EN|TS) 3\d{2} |^FCC PART|^RSS|^CNR/.test(u)) return 'spectre';
  return 'autres';
}

export function parseStandards(text: string): AnnexeData['normes'] {
  const found = new Map<string, string>();
  for (const re of STD_RE) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const n = normStd(m[0]);
      if (n.length < 5) continue;
      found.set(n.toLowerCase(), n);
    }
  }
  // on retire « EN 300 676 » quand « EN 300 676-1 V1.5.2: 2011 » est présent
  const all = [...found.values()];
  const kept = all.filter((a) => !all.some((b) => b !== a && b.toLowerCase().startsWith(a.toLowerCase()) && /^[\s\-:V(]/.test(b.slice(a.length))));
  const out: AnnexeData['normes'] = { emc: [], spectre: [], sante: [], autres: [] };
  for (const s of kept) out[categoryOf(s)].push(s);
  return out;
}

// ---------------------------------------------------------------- fréquences

const num = (s: string) => Number(s.replace(',', '.'));
const toMhz = (v: number, unit: string) => (/ghz/i.test(unit) ? v * 1000 : /khz/i.test(unit) ? v / 1000 : v);
const fr = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');
const FREQ_KEY = /fr[ée]quenc|frequenc|bande|plage|gamme|range/i;

function parseRanges(lines: string[]): [number, number][] {
  const out: [number, number][] = [];
  const re = /(\d{1,5}(?:[.,]\d+)?)\s*(MHz|GHz|kHz)?\s*(?:-|–|—|à|a|to|and|et)\s*(\d{1,5}(?:[.,]\d+)?)\s*(MHz|GHz|kHz)\b/gi;
  lines.forEach((l, i) => {
    const ctx = `${lines[i - 1] ?? ''} ${l}`;
    if (!FREQ_KEY.test(l) && !(/^\s*(?:extend|extens|jusqu|up to|between|entre)/i.test(l) && FREQ_KEY.test(lines[i - 1] ?? ''))) return;
    void ctx;
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(l))) {
      const unit = m[4];
      const a = toMhz(num(m[1]), m[2] ?? unit);
      const b = toMhz(num(m[3]), unit);
      if (b > a && a >= 1.5 && b <= 100000) out.push([a, b]);
    }
  });
  return out;
}

function mergeRanges(r: [number, number][]): [number, number][] {
  const s = [...r].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const x of s) {
    const last = out[out.length - 1];
    if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1]);
    else out.push([x[0], x[1]]);
  }
  return out;
}

const ituName = (mid: number) => (mid < 30 ? 'HF' : mid < 300 ? 'VHF' : mid < 3000 ? 'UHF' : mid < 30000 ? 'SHF' : 'EHF');

function parseBandTable(lines: string[]): { rows: { technologie: string; bandes: string }[]; plages: string[] } {
  const rows: { technologie: string; bandes: string }[] = [];
  const plages: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/technolog/i.test(lines[i]) || !/bande|band|fr[ée]quence/i.test(lines[i]) || !lines[i].includes('|')) continue;
    const unit = (/\((MHz|GHz|kHz)\)/i.exec(lines[i])?.[1] ?? 'MHz');
    for (let j = i + 1; j < lines.length && lines[j].includes('|'); j++) {
      const [tech, ...rest] = lines[j].split('|').map(tidy);
      const bands = rest.join(' ');
      if (!tech || !bands) continue;
      const hasUnit = /(MHz|GHz|kHz)/i.test(bands);
      rows.push({ technologie: tech, bandes: hasUnit ? bands : `${bands} ${unit}` });
      const m = /(\d+(?:[.,]\d+)?)\s*(?:-|–|à|to)\s*(\d+(?:[.,]\d+)?)/i.exec(bands);
      if (m) plages.push(`${toMhz(num(m[1]), unit)}-${toMhz(num(m[2]), unit)}`);
    }
    if (rows.length) break;
  }
  return { rows, plages };
}

// ---------------------------------------------------------------- société, pays, titre

const COUNTRIES =
  /\b(ROYAUME[- ]UNI|UNITED KINGDOM|U\.?K\.?|FRANCE|[ÉE]TATS[- ]UNIS(?: D.AM[ÉE]RIQUE)?|UNITED STATES(?: OF AMERICA)?|U\.?S\.?A\.?|CHINE|CHINA|COR[ÉE]E(?: DU SUD)?|(?:SOUTH )?KOREA|JAPON|JAPAN|ALLEMAGNE|GERMANY|ITALIE|ITALY|ESPAGNE|SPAIN|SU[ÈE]DE|SWEDEN|FINLANDE|FINLAND|TAIWAN|INDE|INDIA|ISRA[ËE]L|CANADA|SUISSE|SWITZERLAND|PAYS[- ]BAS|NETHERLANDS|BELGIQUE|BELGIUM|NORV[ÈE]GE|NORWAY|DANEMARK|DENMARK|HONG[- ]KONG|SINGAPOUR|SINGAPORE|MALAISIE|MALAYSIA|TURQUIE|TURKEY|AFRIQUE DU SUD|SOUTH AFRICA|AUSTRALIE|AUSTRALIA|BR[ÉE]SIL|BRAZIL|RUSSIE|RUSSIA|POLOGNE|POLAND|AUTRICHE|AUSTRIA|IRLANDE|IRELAND|PORTUGAL|S[ÉE]N[ÉE]GAL|MAROC|MOROCCO|TUNISIE|TUNISIA|EMIRATS|UAE)\b/i;

const LEGAL = /\b(?:Ltd\.?|Limited|GmbH|Inc\.?|LLC|S\.?A\.?S?\.?|AG|Corp(?:oration)?\.?|Co\.|B\.V\.|S\.p\.A\.?|Oy|AB|A\/S|Pty|PLC|SARL)(?![\p{L}])/iu;

function cleanCompany(v: string): string {
  return tidy(v.replace(/\s*[,;]\s*$/, '')).replace(/[,\s]+$/, '');
}

function splitCompanyCountry(v: string): { nom: string; pays: string } {
  const parts = v.split(/\s*,\s*/);
  const last = parts[parts.length - 1];
  if (parts.length > 1 && COUNTRIES.test(last) && last.replace(COUNTRIES, '').trim() === '') {
    return { nom: cleanCompany(parts.slice(0, -1).join(', ')), pays: tidy(last) };
  }
  const m = COUNTRIES.exec(v);
  if (m && /,\s*[^,]*$/.test(v.slice(0, m.index + m[0].length))) return { nom: cleanCompany(v.slice(0, m.index).replace(/[,\s]+$/, '')), pays: m[1] };
  return { nom: cleanCompany(v), pays: '' };
}

const GENERIC_TITLE = /\b(?:VHF|UHF|HF|SHF|Software|Radios?|Receivers?|Transmitters?|Transceivers?|User|Manuel|Manual|Guide|Datasheet|Data\s?sheet|System|Quick|Technical|Product|Fiche|Technique|Documentation|Specifications?|Rapport|Report|Certificat|Certificate)\b/i;

function titleInfo(lines: string[]): { marque: string; modele: string; designation: string } {
  const head = lines.slice(0, 25).map((l) => tidy(cellsOf(l).map((c) => c.t).join('  '))).filter((l) => l && !/^(?:title|product code|table of contents|contents|sommaire|page \d+)/i.test(l) && !/^[\d\W]+$/.test(l));
  const l1 = head[0];
  if (!l1 || l1.length > 90 || /^(?:r[ée]publique|republique|autorit[ée]|autorite|demande\s+d|technical\s+details|un\s+peuple|test\s+report|rapport|declaration|certificat|authori[sz]ation|power of attorney|confidential|product identification|functional description|eu declaration|doc\b)/i.test(l1)) return { marque: '', modele: '', designation: '' };
  const cell1 = cellsOf(lines.find((l) => tidy(l) === l1 || tidy(l).startsWith(l1.split('  ')[0])) ?? l1)[0]?.t ?? l1;
  const base = cell1.length > 3 ? cell1 : l1;
  const cut = GENERIC_TITLE.exec(base);
  const ident = tidy(cut ? base.slice(0, cut.index) : base);
  const rest = tidy(cut ? base.slice(cut.index) : '');
  const tokens = ident.split(' ').filter(Boolean);
  if (!tokens.length) return { marque: '', modele: '', designation: rest };
  const last = tokens[tokens.length - 1];
  let marque = ident;
  let modele = '';
  if (tokens.length >= 2 && /\d/.test(last)) { marque = tokens.slice(0, -1).join(' '); modele = last; }
  let designation = rest;
  if (!designation) {
    const l2 = head[1] ? cellsOf(head[1])[0]?.t ?? head[1] : '';
    if (l2 && l2.length <= 70 && !/\d{4}|©|www\.|@/.test(l2)) designation = tidy(l2);
  }
  return { marque, modele, designation };
}

// ---------------------------------------------------------------- puissance, gain, antenne

const POWER_LABEL = String.raw`puissance(?:\s+(?:de\s+sortie|maximale?|max\.?|[ée]mise|rayonn[ée]e|isotrope\s+rayonn[ée]e\s+[ée]quivalente|d.?[ée]mission|nominale?|apparente\s+rayonn[ée]e))?|(?:max(?:imum)?\s+)?(?:rf\s+|tx\s+|transmit\s+|transmitter\s+)?output\s+power|rf\s+power|tx\s+power|transmit\s+power|max(?:imum)?\s+power|e\.?i\.?r\.?p\.?|e\.?r\.?p\.?|rated\s+power`;

function parsePower(lines: string[]): string {
  const re = new RegExp(`(?:^|[\\s|;(])(?:${POWER_LABEL})(?![\\p{L}])\\s*(?:\\([^)]{0,20}\\))?\\s*(?:[:：=]\\s*|\\s{1,40})(?:[<≤≈~]|max\\.?|up to|jusqu.?à)?\\s*(-?\\d+(?:[.,]\\d+)?)\\s*(dBm|dBW|mW|kW|W)\\b`, 'giu');
  const vals: { dbm: number; txt: string }[] = [];
  for (const l of lines) {
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(l))) {
      const v = num(m[1]);
      const u = m[2].toLowerCase();
      const w = u === 'kw' ? v * 1000 : u === 'w' ? v : u === 'mw' ? v / 1000 : NaN;
      const dbm = u === 'dbm' ? v : u === 'dbw' ? v + 30 : w > 0 ? 10 * Math.log10(w * 1000) : NaN;
      if (Number.isFinite(dbm)) vals.push({ dbm, txt: Number.isNaN(w) ? '' : `${m[1].replace('.', ',')} ${m[2]}` });
    }
  }
  if (!vals.length) return '';
  const best = vals.reduce((a, b) => (b.dbm > a.dbm ? b : a));
  const r = Math.abs(best.dbm - Math.round(best.dbm)) < 0.06 ? String(Math.round(best.dbm)) : String(Math.round(best.dbm * 10) / 10).replace('.', ',');
  return best.txt ? `${r} dBm (${best.txt})` : `${r} dBm`;
}

function parseGain(lines: string[]): string {
  const re = /(?:gain(?:\s+de\s+l.?antenne|\s+d.?antenne)?|antenna\s+gain)(?![\p{L}])\s*(?:[:：=]\s*|\s{1,30})(-?\d+(?:[.,]\d+)?(?:\s*(?:\/|à|to)\s*-?\d+(?:[.,]\d+)?)?)\s*(dBi|dBd|dB)\b/iu;
  for (const l of lines) {
    const m = re.exec(l);
    if (m) return `${m[1].replace(/\s+/g, '').replace(/\./g, ',')} ${m[2]}`;
  }
  return '';
}

const ANT_WORDS: [RegExp, string][] = [
  [/omni-?directionn?[ae]l+e?s?/i, 'Omnidirectionnelle'],
  [/(?:bi|uni)?directionn?[ae]l+e?s?/i, 'Directionnelle'],
  [/sector(?:ial|ized)?|sectori?elle?/i, 'Sectorielle'],
  [/parabolic|parabolique/i, 'Parabolique'],
  [/yagi/i, 'Yagi'],
  [/panel|panneau/i, 'Panneau'],
  [/dipole|dipôle/i, 'Dipôle'],
  [/co-?linear|colin[ée]aire/i, 'Colinéaire'],
  [/whip|fouet/i, 'Fouet'],
  [/log-?periodic|log-?p[ée]riodique/i, 'Log-périodique'],
];

function parseAntennaType(lines: string[]): string {
  const h = first(field(lines, "type d.?antenne|antenna type|type of antenna|type d.?antennes?"));
  if (h.length) return tidy(h.join(' '));
  for (const l of lines) {
    if (!/antenn/i.test(l)) continue;
    for (const [re, name] of ANT_WORDS) if (re.test(l)) return name;
  }
  return '';
}


// ---------------------------------------------------------------- blocs de formulaire, bandes et valeurs par technologie

const STOP_FIELD = /^\s*(?:espacement|type\s+de\s+modulation|autres\s+caract|puissance|gain|type\s+d.?antenne|bandes?\s+de\s+fr|\d\.\s+[A-ZÉ]|nbre|number\s+of\s+channels|spacing|health|technical\s+variants|antenna|rf\s+output|type\s+of\s+modulation|details\s+of|frequency\s+details|product\s+description|intended\s+use|made\s+in|year\s+of)/i;

/** Texte d'une rubrique de formulaire : ce qui suit le libellé, plus les lignes de suite jusqu'à la rubrique suivante. */
function block(lines: string[], label: string, maxLines = 6): string {
  const re = new RegExp(`(?:^|\\s{2,})(?:${label})(?![\\p{L}\\p{N}])[^:：]{0,28}?\\s*[:：]\\s*`, 'iu');
  const firstCell = (t: string) => t.split(/\s{4,}/).map((c) => c.trim()).filter(Boolean).map((c) => c.replace(/^[.…·]+/, '')).filter((c) => !(/[:：]$/.test(c) && !/\d/.test(c)) && !/^[A-Z][a-z]+(?: [A-Za-z/.]+){1,4}\s*:/.test(c))[0] ?? '';
  for (let i = 0; i < lines.length; i++) {
    const m = re.exec(lines[i]);
    if (!m) continue;
    const parts: string[] = [];
    const head = firstCell(lines[i].slice(m.index + m[0].length));
    if (head) parts.push(head);
    for (let j = i + 1; j < lines.length && j <= i + maxLines; j++) {
      if (STOP_FIELD.test(lines[j]) || /^\s*[A-Za-zÀ-ÿ' ]{4,40}\s*:\s{2,}\S/.test(lines[j]) && !/^\s*(?:AM|FM|DAB|BT|BLE|WLAN|GNSS|GPS)\b/i.test(lines[j])) break;
      const c = firstCell(lines[j]);
      if (c) parts.push(c);
    }
    const t = tidy(parts.join(' '));
    if (t) return t;
  }
  return '';
}

const TECH_ORDER = ['bluetooth', 'ble', 'wlan', 'wifi', 'gnss', 'gps', 'am', 'fm', 'dab'];
const techName = (n: string) => {
  const u = tidy(n).replace(/\s+/g, ' ');
  if (/^(?:bt|bluetooth)\s*\/\s*(?:ble|le)$/i.test(u) || /^bluetooth\s*\/?\s*ble$/i.test(u)) return 'Bluetooth /BLE';
  if (/^(?:bt|bluetooth)$/i.test(u)) return 'Bluetooth';
  return u;
};
const dot = (n: number, fixed3: boolean) => (fixed3 ? n.toFixed(3) : String(Math.round(n * 1000) / 1000));

/** « BT/BLE : [2402 – 2480] MHz ; WLAN : 2412-2472 MHz, 5150-5250 MHz ; AM : [522-1710] KHz » → une ligne par technologie, en MHz. */
function bandsFromText(text: string): { technologie: string; bandes: string; mhz: string[] }[] {
  const rows = new Map<string, { r: [number, number][]; k: boolean[] }>();
  let cur = '';
  for (const e of text.split(/\s*;\s*/).map((x) => x.trim()).filter(Boolean)) {
    let body = e;
    const m = /^([A-Za-z][A-Za-z0-9/ .+-]{0,24}?)\s*:\s*(.*)$/.exec(e);
    if (m && /\d/.test(m[2])) { cur = techName(m[1]); body = m[2]; }
    if (!cur) continue;
    const re = /\[?\s*(\d+(?:[.,]\d+)?)\s*(?:-|–|—|~)\s*(\d+(?:[.,]\d+)?)\s*\]?\s*(kHz|MHz|GHz)?/gi;
    let x: RegExpExecArray | null;
    while ((x = re.exec(body))) {
      const u = (x[3] ?? 'MHz').toLowerCase();
      const f = u === 'khz' ? 1 / 1000 : u === 'ghz' ? 1000 : 1;
      const lo = num(x[1]) * f, hi = num(x[2]) * f;
      if (!(hi > lo)) continue;
      const row = rows.get(cur) ?? { r: [], k: [] };
      if (!row.r.some((q) => q[0] === lo && q[1] === hi)) { row.r.push([lo, hi]); row.k.push(u === 'khz'); }
      rows.set(cur, row);
    }
  }
  const rank = (n: string) => { const i = TECH_ORDER.indexOf(n.toLowerCase().split(/[\s/]/)[0]); return i < 0 ? 99 : i; };
  return [...rows.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([technologie, v]) => ({
    technologie,
    bandes: v.r.map(([lo, hi], i) => `${dot(lo, v.k[i])} – ${dot(hi, v.k[i])}`).join(' / '),
    mhz: v.r.map(([lo, hi]) => `${Math.round(lo * 1e6) / 1e6}-${Math.round(hi * 1e6) / 1e6}`),
  }));
}

/** « BT : 5.53 dBm ; BLE : 8.72 dBm ; WLAN 5.2GHz : 10.82 ; WLAN 5.8GHz : 11.74 » → « BT @ 5.53 ; BLE @ 8.72 ; WLAN 5GHz @ 10.82 / 11.74 ». */
function techValues(text: string, mergeFiveGhz: boolean): string {
  const out: { name: string; vals: string[] }[] = [];
  let last = '';
  for (const e of text.replace(/\s*(?:dBm|dBi|dBd)(?![A-Za-z])/gi, '').split(/\s*;\s*/).map(tidy).filter(Boolean)) {
    const m = /^(.*?)\s*[@:]\s*(-?\d+(?:[.,]\d+)?(?:\s*\/\s*-?\d+(?:[.,]\d+)?)*)\s*(?:max\.?)?$/i.exec(e);
    if (!m) continue;
    let name = tidy(m[1]).replace(/^(WLAN|WIFI|WI-FI)(?=\d)/i, '$1 ');
    if (!name || /^\[.*\]$/.test(name)) name = `${last} ${name}`.trim();
    else last = name.split(/\s+/)[0];
    if (!name) continue;
    if (mergeFiveGhz) name = name.replace(/^(WLAN|WIFI|WI-FI)\s*5(?:[.,]\d)?\s*GHz$/i, '$1 5GHz');
    const vals = m[2].replace(/\s+/g, '');
    const hit = out.find((o) => o.name.toLowerCase() === name.toLowerCase());
    if (hit) hit.vals.push(vals); else out.push({ name, vals: [vals] });
  }
  return out.map((o) => `${o.name} @ ${o.vals.join(' / ')}`).join(' ; ');
}

const DESIGNATION_FR: [RegExp, string][] = [
  [/^(?:car|vehicle)?\s*infotainment(?:\s+system)?$|^(?:car|vehicle)\s+(?:multimedia|audio)\s+system$/i, 'Système multimédia pour véhicule'],
  [/^wireless\s+(?:phone\s+)?charg(?:er|ing)\b/i, 'Chargeur sans fil pour téléphone'],
  [/^(?:vhf|uhf)\s+(?:air\s*band\s+)?(?:radio\s+)?receiver$/i, 'Récepteur radio'],
];
const frDesignation = (d: string) => { const t = tidy(d); for (const [re, fr_] of DESIGNATION_FR) if (re.test(t)) return fr_; return t; };

const COUNTRY_FR: Record<string, string> = { 'coree du sud': 'Corée du Sud', 'south korea': 'Corée du Sud', korea: 'Corée du Sud', chine: 'Chine', china: 'Chine', allemagne: 'Allemagne', germany: 'Allemagne', 'etats-unis': 'États-Unis', 'etats unis': 'États-Unis', usa: 'États-Unis', france: 'France', japon: 'Japon', japan: 'Japon', 'royaume-uni': 'Royaume-Uni', 'royaume uni': 'Royaume-Uni', 'united kingdom': 'Royaume-Uni', uk: 'Royaume-Uni', suede: 'Suède', sweden: 'Suède', finlande: 'Finlande', finland: 'Finlande', taiwan: 'Taïwan', inde: 'Inde', india: 'Inde', italie: 'Italie', italy: 'Italie', espagne: 'Espagne', spain: 'Espagne', suisse: 'Suisse', switzerland: 'Suisse' };
const niceCountry = (c: string) => { const t = tidy(c); return COUNTRY_FR[stripAccents(t).toLowerCase()] ?? (t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t); };

/** Rubriques « RENSEIGNEMENTS CONCERNANT LE DEMANDEUR » du formulaire de demande d'agrément ARTP. */
function parseApplicantForm(lines: string[], full: string): Partial<AnnexeData> {
  if (!/renseignements\s+concernant\s+le\s+demandeur|demande\s+d.?agr[ée]ment\s+d.?[ée]quipements/i.test(full)) return {};
  const out: Partial<AnnexeData> = {};
  const d = { nom: '', fonction: '', societe: '', adresse: '', email: '', telephone: '' };
  d.societe = field(lines, 'nom\\s+et\\s+pr[ée]noms?\\s+ou\\s+raison\\s+sociale|raison\\s+sociale')[0]?.value ?? '';
  d.adresse = field(lines, 'adresse')[0]?.value ?? '';
  d.telephone = (field(lines, 't[ée]l[ée]phone')[0]?.value ?? '').replace(/\s+e-?mail.*$/i, '');
  d.email = /[\w.+-]+@[\w.-]+\.\w+/.exec(lines.find((l) => /e-?mail/i.test(l)) ?? '')?.[0] ?? '';
  const dc = /le\s+d[ée]clarant\s*\([^)]*\)\s*([^\n]+)/i.exec(full)?.[1] ?? '';
  if (dc) {
    const p = dc.split(',').map(tidy);
    if (p.length >= 3) { d.nom = `${p[1]} ${p[0]}`.trim(); d.fonction = /^(g[ée]rant|directeur|directrice|pr[ée]sident|pdg|dg|manager|responsable)/i.exec(p[2])?.[1] ?? ''; }
    else if (p.length === 2) d.nom = `${p[1]} ${p[0]}`.trim();
  }
  if (d.societe || d.nom) out.demandeur = d;
  const dl = lines.map((l) => /(?:dakar|fait\s+[àa]\s+\w+)\s*,?\s*le\s+(.+)$/i.exec(l)?.[1]).find(Boolean);
  if (dl) out.dateDemande = findDates(dl)[0] ?? '';
  return out;
}

// ---------------------------------------------------------------- lettre d'agrément

function parseLetter(lines: string[], full: string): Partial<AnnexeData> {
  const out: Partial<AnnexeData> = {};
  const num1 = /agr[ée]ment\s+(?:num[ée]ro|n[°o.]?)\s*[:：]?\s*([A-Z0-9][A-Z0-9/.\-]{3,30})/i.exec(full) ?? /(?:n[°o]\s*d.?agr[ée]ment|num[ée]ro\s+d.?agr[ée]ment)\s*[:：]?\s*([A-Z0-9][A-Z0-9/.\-]{3,30})/i.exec(full);
  if (num1) out.numeroAgrement = num1[1].replace(/[.,;]+$/, '');
  const dm = /demande\s+d.?agr[ée]ment[^\n]{0,40}?\ben date du\s+([^\n,;.]{6,30})/i.exec(full) ?? /(?:votre\s+)?demande[^\n]{0,60}?(?:en date du|du)\s+(\d{1,2}[^\n,;.]{4,25})/i.exec(full);
  if (dm) out.dateDemande = findDates(dm[1])[0] ?? '';
  const iAddr = lines.findIndex((l) => /^A\s+(?:Monsieur|Madame|Mme|M\.|Mlle)\b/i.test(l));
  if (iAddr >= 0) {
    const d = { nom: '', fonction: '', societe: '', adresse: '', email: '', telephone: '' };
    d.nom = tidy(lines[iAddr].replace(/^A\s+/i, '').replace(/^(Monsieur|Madame|Mme|M\.|Mlle)\s+/i, ''));
    const addr: string[] = [];
    for (let j = iAddr + 1; j < Math.min(lines.length, iAddr + 10); j++) {
      const l = tidy(lines[j]);
      if (!l) continue;
      if (/^(?:pi[èe]ces?\s+jointes?|objet|r[ée]f)/i.test(l)) break;
      const em = /(?:e-?mail|courriel)\s*[:：]?\s*([\w.+-]+@[\w.-]+\.\w+)/i.exec(l);
      if (em) { d.email = em[1]; continue; }
      const tl = /(?:t[ée]l(?:[ée]phone)?\.?|phone)\s*[:：]?\s*([+\d][\d\s.()-]{6,})/i.exec(l);
      if (tl) { d.telephone = tidy(tl[1]); continue; }
      if (!d.fonction && /^(?:directeur|directrice|g[ée]rant|pr[ée]sident|pdg|dg|responsable|chef|manager|director|ceo|administrateur)/i.test(l)) d.fonction = l;
      else if (!d.societe) d.societe = l;
      else addr.push(l);
    }
    d.adresse = addr.join(', ');
    if (!d.email) d.email = /[\w.+-]+@[\w.-]+\.\w+/.exec(full)?.[0] ?? '';
    if (d.nom || d.societe) out.demandeur = d;
  }
  return out;
}

// ---------------------------------------------------------------- extraction d'un document

const MARQUE_LABEL = String.raw`marque\s+et\s+type|brand\s+name|marque\s*(?:\/\s*type)?(?:\s+de\s+l.?[ée]quipement)?|brand(?:\s*\/\s*type)?|trade\s?mark|trade\s+name|marque\s+commerciale`;
const MODELE_LABEL = String.raw`mod[èeé]le(?:\s*(?:n[°o.]|number|name|commercial))?|model(?:\s*(?:no\.?|number|name))?|r[ée]f[ée]rence\s+commerciale|product\s+model`;
const MAKER_LABEL = String.raw`fabricant\s+du\s+mat[ée]riel|nom\s+du\s+constructeur|constructeur|fabricant(?:\s*\/\s*constructeur)?|manufacturer(?:\s+name)?|manufactured\s+by|published\s+by|made\s+by|fabriqu[ée]e?\s+par`;

/** « Technologies used : WPT (BPP, EPP), NFC » + « Frequencies : 127.55 kHz, 360 kHz, 13.56 MHz » → une ligne par technologie. */
function parseFormTech(lines: string[]): { technologie: string; bandes: string; mhz: number[] }[] {
  const tech = field(lines, 'technolog(?:y|ies)(?:\\s+(?:used|tested))?|technologies?\\s+utilis[ée]es?')[0]?.value ?? '';
  const fr_ = field(lines, 'frequenc(?:y|ies)(?:\\s+(?:range|band))?|fr[ée]quences?', { all: true });
  const fq: { mhz: number; txt: string }[] = [];
  for (const h of fr_) for (const m of [h.value, ...h.extra].join(', ').matchAll(/(\d+(?:[.,]\d+)?)\s*(kHz|MHz|GHz)/gi)) {
    const x = num(m[1]);
    const mhz = m[2].toLowerCase() === 'khz' ? x / 1000 : m[2].toLowerCase() === 'ghz' ? x * 1000 : x;
    if (!fq.some((f) => Math.abs(f.mhz - mhz) < 1e-9)) fq.push({ mhz, txt: `${String(x).replace('.', ',')} ${({ khz: 'kHz', mhz: 'MHz', ghz: 'GHz' } as Record<string, string>)[m[2].toLowerCase()]}` });
  }
  if (!tech || !fq.length) return [];
  const names: string[] = [];
  let depth = 0, cur = '';
  for (const ch of tech) {
    if (ch === '(') depth++; if (ch === ')') depth--;
    if ((ch === ',' || ch === ';' || ch === '/') && depth === 0) { names.push(cur); cur = ''; } else cur += ch;
  }
  names.push(cur);
  const techs = names.map((n) => tidy(n)).filter((n) => n && !isNullValue(n));
  if (!techs.length) return [];
  const isNfc = (n: string) => /nfc|rfid/i.test(n);
  const nfcF = fq.filter((f) => f.mhz > 13.3 && f.mhz < 13.8);
  const rest = fq.filter((f) => !nfcF.includes(f));
  const hasNfc = techs.some(isNfc);
  const others = techs.filter((n) => !isNfc(n));
  return techs.map((n) => {
    const mine = techs.length === 1 ? fq : isNfc(n) ? nfcF : n === others[0] ? (hasNfc ? rest : fq) : [];
    return { technologie: n, bandes: mine.map((f) => f.txt).join(', '), mhz: mine.map((f) => f.mhz) };
  }).filter((r) => r.bandes);
}

export function extractAnnexe(doc: Pick<RawDocument, 'text'>, kind?: string): AnnexeData {
  // le titre d'un rapport, d'une lettre ou d'une annexe n'est pas le nom du produit
  const titleOk = !kind || kind === 'FICHE_TECHNIQUE' || kind === 'FORMULAIRE';
  const a = emptyAnnexe();
  const form = normalizeForms(cleanLeaders(doc.text));
  const lines = form.split(/\r?\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim());
  const full = lines.join('\n');
  if (!lines.length) return a;

  // Désignation
  const long = doc.text.length > 20000;
  const des = long ? [] : field(lines, "d[ée]signation(?:\\s+de\\s+l.?[ée]quipement)?|description\\s+de\\s+l.?[ée]quipement|equipment\\s+(?:designation|description|type)|name\\s+of\\s+equipment|product\\s+(?:name|description)");
  if (des[0]) a.designation = frDesignation(des[0].value);

  // Marque / modèle
  const t = titleOk ? titleInfo(lines) : { marque: '', modele: '', designation: '' };
  const mar = long && t.marque ? '' : field(lines, MARQUE_LABEL)[0]?.value ?? '';
  const mod = long && t.modele ? '' : field(lines, MODELE_LABEL)[0]?.value ?? '';
  if (mar && /\S\s*\/\s*\S/.test(mar) && !mod && !/^[A-Za-z]+\s*\/\s*[A-Za-z]+$/.test(mar)) {
    const k = mar.lastIndexOf('/');
    a.marque = tidy(mar.slice(0, k));
    a.modele = tidy(mar.slice(k + 1));
  } else if (mar) {
    const tokens = mar.split(' ');
    const last = tokens[tokens.length - 1];
    if (!mod && tokens.length >= 2 && /\d/.test(last)) { a.marque = tokens.slice(0, -1).join(' '); a.modele = last; }
    else a.marque = mar;
  }
  if (mod && !a.modele) a.modele = mod.split(/\s{2,}|\s+(?:marque|brand|fabricant|manufacturer)\b/i)[0];
  if (!a.marque && t.marque && !/^(?:le|la|les|the|a|an|un|une)\s/i.test(t.marque)) a.marque = t.marque;
  if (!a.modele && t.modele) a.modele = t.modele;
  if (!a.designation && t.designation) a.designation = t.designation;
  if (a.modele) {
    const esc = a.modele.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const v = new Set<string>();
    const re = new RegExp(`(?<![\\w-])${esc}-[A-Z0-9]{1,6}(?![\\w-])`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(full))) v.add(m[0]);
    if (!v.size && /-/.test(a.modele)) v.add(a.modele);
    a.modeles = [...v];
  }

  // Constructeur et pays
  const mk = field(lines, MAKER_LABEL, { multi: true, maxLines: 7 })[0];
  if (mk) {
    const { nom, pays } = splitCompanyCountry(mk.value);
    let name = nom;
    let country = pays;
    for (const e of mk.extra) {
      if (!country && COUNTRIES.test(e) && e.replace(COUNTRIES, '').replace(/[\W\d]/g, '').length < 3) country = tidy(e);
      else if (name && LEGAL.test(e) && e.length < 60 && !/\d{3,}/.test(e) && !LEGAL.test(name)) name = `${name} ${cleanCompany(e)}`;
    }
    a.constructeur = name;
    a.paysConstructeur = country || (COUNTRIES.exec(mk.extra.join(' '))?.[1] ?? '');
  } else if (titleOk || kind === 'CERTIFICAT') {
    const lm = new RegExp(`((?:[A-Z][\\w&'’.-]*\\s+){1,5}${LEGAL.source})`, 'u').exec(full);
    if (lm) {
      a.constructeur = cleanCompany(lm[1]);
      const after = full.slice(lm.index + lm[0].length, lm.index + lm[0].length + 220);
      const cm = COUNTRIES.exec(after);
      if (cm) a.paysConstructeur = cm[1];
    }
  }

  if (!a.constructeur || /^details$/i.test(a.constructeur)) a.constructeur = /Manufacturer\s+Details\s+Name\s*:\s*([^\n]+?)(?:\s{2,}|\n)/i.exec(full)?.[1]?.trim() ?? '';
  if (!a.paysConstructeur) a.paysConstructeur = field(lines, "pays\\s+d.?origine|country\\s+of\\s+origin")[0]?.value ?? '';
  if (a.paysConstructeur) a.paysConstructeur = niceCountry(a.paysConstructeur);

  // Constructeur absent (« Manufacturer : - ») : le demandeur est alors le responsable du produit
  if (!a.constructeur) {
    const ap = field(lines, 'applicant(?=\\s*[:：])')[0]?.value;
    if (ap) { a.constructeur = cleanCompany(ap); a.paysConstructeur = field(lines, 'applicant\\s+country')[0]?.value ?? ''; }
  }

  // Bandes de fréquences et technologies
  const bt = bandsFromText(block(lines, 'bandes?\\s+de\\s+fr[ée]quences?', 12) || block(lines, 'range', 12));
  const formRows = bt.length ? [] : parseFormTech(lines);
  const table = formRows.length || bt.length ? { rows: [], plages: [] } : parseBandTable(lines);
  const fl = [...field(lines, 'operating\\s+frequenc(?:y|ies)|frequency\\s+range|plages?\\s+de\\s+fr[ée]quences?|bandes?\\s+de\\s+fr[ée]quences?|gamme\\s+de\\s+fr[ée]quences?|fr[ée]quences?\\s+(?:de\\s+fonctionnement|d.?utilisation|d.?exploitation)', { multi: true, maxLines: 6, all: true }).flatMap((h) => [h.value, ...h.extra])];
  const ranges = parseRanges([...fl, ...lines]);
  const merged = mergeRanges(ranges);
  if (bt.length) {
    a.technologies = bt.map((r) => ({ technologie: r.technologie, bandes: r.bandes }));
    a.plagesMhz = bt.flatMap((r) => r.mhz);
  } else if (formRows.length) {
    a.technologies = formRows.map((r) => ({ technologie: r.technologie, bandes: r.bandes }));
    a.plagesMhz = formRows.flatMap((r) => r.mhz.map(String));
  } else if (table.rows.length) {
    a.technologies = table.rows;
    a.plagesMhz = table.plages;
  } else if (merged.length) {
    a.technologies = merged.map(([lo, hi]) => ({ technologie: ituName((lo + hi) / 2), bandes: `${fr(lo)} à ${fr(hi)} MHz` }));
    a.plagesMhz = merged.map(([lo, hi]) => `${Math.round(lo * 1000) / 1000}-${Math.round(hi * 1000) / 1000}`);
  } else {
    // point unique annoncé (ex. « Fréquence de fonctionnement : 2450 MHz »)
    const single = first(field(lines, 'operating\\s+frequenc(?:y|ies)|fr[ée]quences?\\s+(?:de\\s+fonctionnement|d.?utilisation)'))
      .map((v) => /(\d+(?:[.,]\d+)?)\s*(MHz|GHz)/i.exec(v)).find(Boolean);
    if (single) {
      const mhz = toMhz(num(single[1]), single[2]);
      a.technologies = [{ technologie: ituName(mhz), bandes: `${fr(mhz)} MHz` }];
      a.plagesMhz = [`${mhz}`];
    }
  }

  // Espacement des canaux
  const es = field(lines, 'espacement(?:\\s+des)?\\s+canaux|channel\\s+spacings?|channel\\s+separation|pas\\s+de\\s+canalisation|[ée]cartement\\s+des\\s+canaux', { all: true });
  const spacings = new Set<number>();
  for (const h of es) for (const v of [h.value, ...h.extra]) {
    for (const m of v.matchAll(/(\d+(?:[.,]\d+)?)\s*kHz/gi)) { let x = num(m[1]); if (x === 8.3 || x === 8.333) x = 8.33; spacings.add(x); }
  }
  for (const l of lines) {
    if (!/channel spacing|espacement des canaux/i.test(l)) continue;
    for (const m of l.matchAll(/(\d+(?:[.,]\d+)?)\s*kHz/gi)) { let x = num(m[1]); if (x === 8.3 || x === 8.333) x = 8.33; if (x >= 5 && x <= 200) spacings.add(x); }
  }
  if (spacings.size) a.espacement = [...spacings].sort((x, y) => x - y).map((x) => `${String(x).replace('.', ',')} kHz`).join('/');

  // Modulation / formes d'onde
  const mo = field(lines, 'type\\s+de\\s+modulation|modulations?(?=\\s*[:：])|waveforms?|formes?\\s+d.?onde|type\\s+d.?[ée]mission|classes?\\s+d.?[ée]missions?|class\\s+of\\s+emission|modulation\\s+type', { multi: true, maxLines: 6 })[0];
  if (mo) {
    a.modulation = [mo.value, ...mo.extra]
      .map((v) => tidy(v.replace(/\s*\((?=[^)]*kHz)[^)]*\)?/gi, '').replace(/\s+with\s+[\d.,]+\s*kHz.*$/i, '')))
      .filter(Boolean)
      .join(', ');
  }

  if (!a.modulation) a.modulation = block(lines, 'type\\s+(?:de\\s+)?modulation|type\\s+of\\s+modulation', 3);
  if (!a.espacement) a.espacement = block(lines, 'espacement\\s+des\\s+canaux|spacing', 2).replace(/\s*@\s*/g, ' @ ').split(/\s*;\s*/).map((e) => (/[a-z]Hz/i.test(e) || !/\d$/.test(e) ? e : `${e} MHz`)).join(' ; ');

  if (/[kMG]Hz\s+[A-Z]/.test(a.modulation)) a.modulation = [...new Set([...a.modulation.matchAll(/\d[\d.,]*\s*[kMG]Hz\s+([A-Z][A-Z0-9/-]{1,10})/g)].map((m) => m[1]))].join(', ') || a.modulation;
  a.typeAntenne = parseAntennaType(lines);
  if (/^(?:interne|internal|integrated|int[ée]gr[ée]e?|antenne\s+(?:interne|int[ée]gr[ée]e)|(?:internal|integrated)\s+antenna|built-?in)$/i.test(a.typeAntenne.replace(/\s+/g, ' ').trim())) a.typeAntenne = 'Antenne intégrée';
  const gtxt = block(lines, "gain\\s+d.?antenne|antenna\\s+gain", 3);
  a.gainAntenne = (gtxt && techValues(gtxt, false)) || parseGain(lines);
  const ptxt = block(lines, 'puissance|rf\\s+output\\s+power', 4);
  a.puissance = (ptxt && techValues(ptxt, true)) || parsePower(lines);
  a.normes = parseStandards(full);
  Object.assign(a, parseApplicantForm(lines, full));
  Object.assign(a, parseLetter(lines, full));
  const man = parseMandate(form);
  if (man) a.demandeur = { nom: '', fonction: '', societe: man.societe, adresse: man.adresse, email: '', telephone: '', mandataire: true };
  return a;
}

// ---------------------------------------------------------------- fusion des documents d'un dossier

const SIMPLE: Exclude<AnnexeKey, 'technologies' | 'normes' | 'demandeur'>[] = [
  'designation', 'marque', 'modele', 'constructeur', 'paysConstructeur', 'espacement', 'modulation', 'typeAntenne', 'gainAntenne', 'puissance', 'numeroAgrement', 'dateDemande',
];

const richness = (a: AnnexeData) =>
  SIMPLE.filter((k) => a[k]).length + (a.technologies.length ? 2 : 0) + Object.values(a.normes).reduce((s, l) => s + l.length, 0) * 0.2 + (a.demandeur.nom ? 1 : 0);

/** Fusionne les annexes de tous les documents : le document le plus riche l'emporte, les normes et bandes s'additionnent. */
const RANK: Record<string, number> = { FORMULAIRE: 0, CERTIFICAT: 1, FICHE_TECHNIQUE: 2, RAPPORT_TEST: 3, AUTRE: 4 };
/** Valeurs techniques (puissance, gain, bandes) : la fiche du constructeur prime sur la déclaration du demandeur. */
const RANK_TECH: Record<string, number> = { FICHE_TECHNIQUE: 0, FORMULAIRE: 1, CERTIFICAT: 2, RAPPORT_TEST: 3, AUTRE: 4 };
const TECH_FIELDS = new Set(['puissance', 'gainAntenne']);
const weakRow = (t: string) => /^(?:HF|VHF|UHF|SHF|EHF)$/.test(t);
const strongRows = (a: AnnexeData) => a.technologies.filter((r) => !weakRow(r.technologie)).length;

export function mergeAnnexe(parts: { doc: string; data: AnnexeData; kind?: string }[]): AnnexeResult {
  const out: AnnexeResult = { ...emptyAnnexe(), sources: {} };
  const ordered = [...parts].sort((x, y) => (RANK[x.kind ?? 'AUTRE'] - RANK[y.kind ?? 'AUTRE']) || richness(y.data) - richness(x.data));
  const orderedTech = [...parts].sort((x, y) => (RANK_TECH[x.kind ?? 'AUTRE'] - RANK_TECH[y.kind ?? 'AUTRE']) || richness(y.data) - richness(x.data));
  for (const p of ordered) {
    for (const k of SIMPLE) {
      if (TECH_FIELDS.has(k)) continue;
      if (!out[k] && p.data[k]) { out[k] = p.data[k]; out.sources[k] = p.doc; }
    }
    if (p.data.demandeur.mandataire && !out.demandeur.mandataire) { out.demandeur = p.data.demandeur; out.sources.demandeur = p.doc; }
    else if (!out.demandeur.nom && !out.demandeur.societe && (p.data.demandeur.nom || p.data.demandeur.societe)) { out.demandeur = p.data.demandeur; out.sources.demandeur = p.doc; }
    for (const r of p.data.plagesMhz) if (!out.plagesMhz.includes(r)) out.plagesMhz.push(r);
    for (const v of p.data.modeles) if (!out.modeles.includes(v)) out.modeles.push(v);
    for (const c of ['emc', 'spectre', 'sante', 'autres'] as const) {
      for (const s of p.data.normes[c]) {
        if (!out.normes[c].some((x) => x.toLowerCase() === s.toLowerCase())) { out.normes[c].push(s); out.sources.normes ??= p.doc; }
      }
    }
  }
  // puissance et gain : fiche technique du constructeur d'abord ; les valeurs différentes d'un autre document sont signalées
  out.divergences = [];
  for (const k of ['puissance', 'gainAntenne'] as const) {
    const structured = (p: { data: AnnexeData }) => (p.data[k].includes(' @ ') ? 0 : 1);
    const cands = orderedTech.filter((p) => p.data[k]).sort((x, y) => structured(x) - structured(y));
    if (cands.length) { out[k] = cands[0].data[k]; out.sources[k] = cands[0].doc; }
    const norm = (v: string) => v.replace(/[\s,]/g, '').replace(/\./g, '').toLowerCase();
    const diff = cands.filter((c) => structured(c) === structured(cands[0]) && norm(c.data[k]) !== norm(cands[0].data[k]));
    if (diff.length) out.divergences.push({ champ: k === 'puissance' ? 'Puissance' : 'Gain de l’antenne', valeurs: [cands[0], ...diff].map((c) => ({ doc: c.doc, valeur: c.data[k] })) });
  }
  // modulation : union des modulations citées par les documents (ex. formulaire : AM, FM ; fiche constructeur : OFDM, GFSK…)
  {
    const seen = new Set<string>();
    const mods: string[] = [];
    for (const p of orderedTech) for (const m of p.data.modulation.split(/\s*[,;]\s*/).map(tidy).filter(Boolean)) {
      const key = stripAccents(m).toLowerCase();
      if (!seen.has(key)) { seen.add(key); mods.push(m); }
    }
    if (mods.length) out.modulation = mods.join(', ');
  }
  // bandes : le document qui décrit le plus de technologies nommées l'emporte ; à défaut, l'ordre habituel des pièces
  const withTech = ordered.filter((p) => p.data.technologies.length);
  if (withTech.length) {
    const best = [...withTech].sort((x, y) => strongRows(y.data) - strongRows(x.data) || RANK[x.kind ?? 'AUTRE'] - RANK[y.kind ?? 'AUTRE'])[0];
    if (strongRows(best.data) > 0) {
      out.technologies = best.data.technologies.map((r) => ({ ...r }));
      out.sources.technologies = best.doc;
      // technologies présentes dans un autre document mais absentes du meilleur (ex. DAB) : ajoutées
      for (const p of withTech) if (p !== best) for (const r of p.data.technologies) if (!weakRow(r.technologie) && !out.technologies.some((q) => stripAccents(q.technologie).toLowerCase() === stripAccents(r.technologie).toLowerCase())) out.technologies.push({ ...r });
    } else {
      const rank = RANK[withTech[0].kind ?? 'AUTRE'];
      for (const p of withTech) if (RANK[p.kind ?? 'AUTRE'] === rank) for (const row of p.data.technologies) {
        if (!out.technologies.some((r) => stripAccents(r.technologie).toLowerCase() === stripAccents(row.technologie).toLowerCase())) { out.technologies.push(row); out.sources.technologies ??= p.doc; }
      }
    }
  }
  // une norme générique (« EN 300 676 ») est retirée quand une version précise existe dans un autre document
  for (const c of ['emc', 'spectre', 'sante', 'autres'] as const) {
    const l = out.normes[c];
    out.normes[c] = l.filter((a) => !l.some((b) => b !== a && b.toLowerCase().startsWith(a.toLowerCase()) && /^[\s\-:V(]/.test(b.slice(a.length))));
  }
  return out;
}
