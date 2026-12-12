import { DocKind } from '../models';

/**
 * Lecture des pièces selon leur RÔLE dans un dossier réel :
 *  - formulaires « Product Identification » à colonnes (Explication | Exemple | Vos valeurs) : seule la colonne « Vos valeurs » compte ;
 *  - rubriques numérotées « 1. Applicant / 2. Manufacturer / 3. Production site » : « Name » devient « Applicant : … » ;
 *  - gros documents (rapports de test, déclarations en 24 langues) : seule la page de garde identifie l'équipement.
 */

const NULL_VALUE = /^(?:n\/?a\.?|n\.a\.?|-+|—|–|\/|none|nil|aucun|non applicable|not applicable|tbd|x{2,}|\.+)$/i;
export const isNullValue = (v: string) => NULL_VALUE.test(v.replace(/\s+/g, ' ').trim()) || /\.{4,}|^[\s.:_\-–—]*$/.test(v);

interface Cell { t: string; col: number }
const cells = (line: string): Cell[] => {
  const out: Cell[] = [];
  const re = /\S+(?: \S+)*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out.push({ t: m[0], col: m.index });
  return out;
};
const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s:：|]+|[\s|]+$/g, '').trim();
const FOOTER = /IB-Lenhardt AG •|HRB:|Doc\.:|Transaction ID|Document Name:|^\s*CONFIDENTIAL\s*$|All Rights Reserved/i;

const SECTION_FIELDS: [RegExp, string][] = [
  [/^name$/i, ''], [/^(?:full\s+)?address$/i, ' address'], [/^country$/i, ' country'], [/^(?:telephone|phone|tel)$/i, ' telephone'], [/^e-?mail$/i, ' e-mail'],
];

function sectionName(h: string): string | null {
  const m = /^\s*\d+\.\s+([A-Za-zÀ-ÿ][^(,]*)/.exec(h);
  if (!m) return null;
  const n = tidy(m[1]);
  if (/applicant|demandeur/i.test(n)) return 'Applicant';
  if (/manufacturer|fabricant|constructeur/i.test(n)) return 'Manufacturer';
  if (/production|factory|site/i.test(n)) return 'Production site';
  return '';
}

/**
 * Formulaires ARTP à points de conduite (« 1. Marque et Type ………… HYUNDAI MOBIS/VCS40ZZZXX ………… ») et renvois de notes « [4] » :
 * les points sont remplacés par un grand espace pour que « libellé  valeur » se lise comme une cellule de tableau.
 */
export function cleanLeaders(text: string): string {
  return text
    .split(/\r?\n/)
    .map((l) => {
      let had = false;
      let o = l.replace(/(?:[….]\s*){4,}|(?:…\s*)+/g, (m, off: number, str: string) => {
        had = true;
        // « Ltd.………… » : le point final d'une abréviation reste
        return m.startsWith('.') && /[A-Za-z]/.test(str[off - 1] ?? '') && m.includes('…') && !m.startsWith('..') ? '.  ' : '  ';
      });
      o = o.replace(/\s*\[\d{1,2}\](?!\d)/g, '');
      if (had) o = o.replace(/^(\s*)\d+\.\s+(?=[A-Za-zÀ-ÿ])/, '$1');
      return o.replace(/\s+$/, '');
    })
    .join('\n');
}

/** Réécrit les formulaires à colonnes et rubriques numérotées en lignes « Libellé : valeur ». Le reste du texte est inchangé. */
export function normalizeForms(text: string): string {
  if (!/your\s+values|^\s*\d+\.\s+(?:applicant|manufacturer)/im.test(text)) return text;
  const lines = text.split(/\r?\n/);
  // marge gauche du document (pdf.js décale tout le texte) : les colonnes sont repérées par rapport à elle
  const lead = lines.filter((l) => l.trim().length >= 6).map((l) => l.search(/\S/)).sort((a, b) => a - b);
  const margin = lead.length ? lead[Math.floor(lead.length * 0.05)] : 0;
  const out: string[] = [];
  let section: string | null = null;
  let valueCol = -1;
  let cur: { label: string; parts: string[] } | null = null;
  const flush = () => {
    if (cur) {
      const v = tidy(cur.parts.join(' '));
      if (v && !isNullValue(v) && cur.label) out.push(`${cur.label}: ${v}`);
    }
    cur = null;
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (FOOTER.test(line)) { flush(); valueCol = -1; section = null; continue; }
    const cs = cells(line);
    // nouvelle rubrique numérotée
    const sec = sectionName(line);
    if (sec !== null && cs.length === 1) { flush(); section = sec; valueCol = -1; if (sec === '') out.push(line); continue; }
    if (/^\s*\d+\.\s+[A-Za-z]/.test(line) && cs.length === 1) { flush(); section = null; valueCol = -1; out.push(line); continue; }
    const yv = /your\s+values/i.exec(line);
    if (yv) { flush(); valueCol = yv.index; section = null; continue; }
    if (valueCol >= 0) {
      if (!cs.length) continue;
      if (/^corresponding to your|^EUT$/i.test(cs[cs.length - 1].t) && cs[0].col >= valueCol - 3) continue; // fin de l'en-tête
      const left = cs.find((c) => c.col <= margin + 6);
      const vals = cs.filter((c) => c.col >= valueCol - 3).map((c) => c.t);
      if (left) {
        flush();
        cur = { label: tidy(left.t.replace(/\s*\[[^\]]*\]/g, '').replace(/[:：]\s*$/, '')), parts: vals };
      } else if (vals.length && cur) cur.parts.push(...vals);
      continue;
    }
    if (section !== null && section !== '') {
      if (!cs.length) continue;
      const left = cs[0].col <= margin + 6 ? cs[0] : null;
      if (left) {
        const lab = tidy(left.t.replace(/[:：]\s*$/, ''));
        const f = SECTION_FIELDS.find(([re]) => re.test(lab));
        if (f) {
          flush();
          cur = { label: section + f[1], parts: cs.slice(1).map((c) => c.t) };
          continue;
        }
      } else if (cur && cs[0].col >= margin + 20) { cur.parts.push(...cs.map((c) => c.t)); continue; }
      if (left && !cur) { out.push(line); continue; }
      continue;
    }
    out.push(line);
  }
  flush();
  return out.join('\n');
}

/** Texte à analyser : un rapport ou une déclaration de plusieurs dizaines de pages n'est lu que par sa page de garde. */
export function scopeText(text: string, kind: DocKind): string {
  if (text.length > 20000 && (kind === 'RAPPORT_TEST' || kind === 'CERTIFICAT')) return text.slice(0, 6500);
  return text;
}

/** Mandataire au Sénégal d'une lettre « Authorization (power of attorney) » : société, adresse. */
export function parseMandate(text: string): { societe: string; adresse: string } | null {
  if (!/authori[sz]ation|power of attorney|procuration|mandat/i.test(text.slice(0, 1500))) return null;
  const lines = text.split(/\r?\n/);
  const i = lines.findIndex((l) => /authori[sz]e\s*:/i.test(l));
  if (i < 0) return null;
  const col = lines[i].search(/authori[sz]e\s*:/i);
  const block: string[] = [];
  let miss = 0;
  for (let j = i + 1; j < Math.min(lines.length, i + 8); j++) {
    const l = lines[j];
    const right = cells(l).find((c) => c.col >= col - 4 && c.col <= col + 6);
    if (!right) { if (block.length && ++miss > 1) break; continue; }
    const t = tidy(right.t.split(/\s{3,}/)[0]);
    if (/^(?:to act|date|our|contact|phone|e-?mail)/i.test(t)) break;
    if (/^(?:bevollm|wir\b|mandat|autorisons|autorise)/i.test(t)) continue;
    block.push(t);
  }
  if (!block.length) return null;
  const clean = (s: string) => s.replace(/[-–]\s+(?=SARL|SA\b|SUARL|Ltd|Limited)/i, ' ').replace(/\s+/g, ' ').trim();
  return { societe: clean(block[0]), adresse: block.slice(1).map(clean).join(', ') };
}
