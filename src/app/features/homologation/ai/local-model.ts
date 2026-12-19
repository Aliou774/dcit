import { AnnexeData } from '../models';
import { stripAccents } from '../engine/text-utils';
import { classify } from '../engine/classify';
import { normalizeForms, scopeText } from '../engine/forms';

/**
 * Modèle d'extraction ENTRAÎNÉ localement (voir /ml) : il tourne dans le navigateur, sans serveur, sans clé et sans coût.
 * Principe : chaque couple « libellé → valeur » repéré dans le document est un candidat ; une régression logistique multiclasse,
 * entraînée sur un corpus annoté, décide à quelle rubrique de l'annexe il correspond (ou à aucune). Les mots du libellé, du titre
 * de section, la forme de la valeur et ses unités sont les indices ; le modèle généralise donc à des libellés jamais vus.
 */

export const FIELDS = [
  'designation', 'marque', 'modele', 'constructeur', 'paysConstructeur', 'espacement', 'modulation', 'typeAntenne', 'gainAntenne', 'puissance',
  'numeroAgrement', 'dateDemande', 'demandeur.nom', 'demandeur.fonction', 'demandeur.societe', 'demandeur.adresse', 'demandeur.email', 'demandeur.telephone',
] as const;
export type FieldId = (typeof FIELDS)[number];

export interface LocalModel {
  version: number;
  classes: string[]; // « NONE » + FIELDS
  bias: number[];
  /** caractéristique → [[indice de classe, poids], …] */
  weights: Record<string, [number, number][]>;
  trainedOn: { docs: number; rows: number; date: string };
  thresholds?: Record<string, number>;
}

export interface Candidate { ctx: string; value: string; kind: 'colon' | 'cell' | 'below'; head: string; prev: string; line: number; feats: string[] }

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s:：=|\-–•]+|[\s|;:]+$/g, '').trim();
const words = (s: string) => stripAccents(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
export const normValue = (s: string) => words(s).join(' ');

function shape(v: string): string {
  const s = v.slice(0, 24).replace(/[A-ZÀ-Ý]/g, 'A').replace(/[a-zà-ÿ]/g, 'a').replace(/[0-9]/g, '9');
  return s.replace(/(.)\1+/g, '$1$1');
}

/** Candidats « libellé → valeur » d'un texte (mêmes règles à l'entraînement et à l'exécution). */
export function candidates(text: string): Candidate[] {
  const lines = text.split(/\r?\n/);
  const out: Candidate[] = [];
  let head = '';
  let prevText = '';
  const push = (ctx: string, value: string, kind: Candidate['kind'], i: number) => {
    value = clean(value);
    ctx = clean(ctx);
    if (!value || value.length > 140 || !ctx || ctx.length > 70) return;
    out.push({ ctx, value, kind, head, prev: prevText, line: i, feats: [] });
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line) continue;
    // titre de section : court, sans « : » ni chiffres, suivi d'une ligne non vide
    if (line.length < 48 && !/[:|]/.test(line) && !/\d/.test(line) && !/\s{2,}/.test(line) && words(line).length <= 5) head = line;
    // cellules séparées par 2+ espaces, tabulation ou barre verticale
    const cells = line.split(/\s{2,}|\t|\|/).map(clean).filter(Boolean);
    const colon = line.match(/^([^:|]{2,60}?)\s*[:：]\s+(.+)$/);
    if (colon && !/^\d{1,2}$/.test(colon[1])) push(colon[1], colon[2].split(/\s{3,}|\|/)[0], 'colon', i);
    for (let k = 0; k + 1 < cells.length; k++) {
      if (cells[k].endsWith(':')) continue;
      push(cells[k], cells[k + 1], 'cell', i);
    }
    // libellé seul sur sa ligne, valeur sur la suivante
    const labelOnly = (cells.length === 1 && (/[:：]$/.test(line) || (line.length < 40 && words(line).length <= 5 && !/\d{3}/.test(line))));
    if (labelOnly) {
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      if (j < lines.length) push(line, lines[j].trim(), 'below', i);
    }
    prevText = line;
  }
  for (const c of out) c.feats = features(c);
  return out;
}

export function features(c: Pick<Candidate, 'ctx' | 'value' | 'kind' | 'head' | 'prev'>): string[] {
  const f: string[] = ['b', `k:${c.kind}`];
  const cw = words(c.ctx);
  const tail = cw.slice(-6);
  tail.forEach((w, i) => { f.push(`c:${w}`); if (i) f.push(`cb:${tail[i - 1]}_${w}`); });
  if (cw.length) { f.push(`cl:${cw[cw.length - 1]}`); f.push(`cf:${cw[0]}`); f.push(`cn:${Math.min(cw.length, 6)}`); }
  for (const w of cw) if (w.length >= 5 && !/\d/.test(w)) for (let i = 0; i + 4 <= w.length; i++) f.push(`cg:${w.slice(i, i + 4)}`);
  for (const w of words(c.head).slice(0, 4)) f.push(`h:${w}`);
  for (const w of words(c.prev).slice(-3)) f.push(`p:${w}`);
  const vw = words(c.value);
  vw.slice(0, 8).forEach((w) => f.push(`v:${/^\d+$/.test(w) ? '#' : w}`));
  f.push(`s:${shape(c.value)}`);
  f.push(`vn:${Math.min(vw.length, 8)}`);
  f.push(`vl:${Math.min(Math.floor(c.value.length / 8), 12)}`);
  if (/@/.test(c.value)) f.push('v@');
  if (/^\+?[\d\s().-]{8,}$/.test(c.value)) f.push('vtel');
  if (/\d{1,4}[/.\-]\d{1,2}[/.\-]\d{1,4}/.test(c.value)) f.push('vdate');
  if (/\b(19|20)\d{2}\b/.test(c.value)) f.push('vyear');
  if (/\b(dbm|dbi|dbd|db)\b/i.test(c.value)) f.push('vdb');
  if (/\b(khz|mhz|ghz)\b/i.test(c.value)) f.push('vhz');
  if (/\b\d+([.,]\d+)?\s*(w|watts?|kw|mw)\b/i.test(c.value)) f.push('vw');
  if (/\b(sarl|sa|ltd|limited|gmbh|inc|corp|sas|llc|suarl)\b/i.test(c.value)) f.push('vco');
  if (/\//.test(c.value) && /[A-Z]{2}/.test(c.value) && /\d/.test(c.value)) f.push('vref');
  return f;
}

export interface Prediction { field: FieldId; value: string; confidence: number; ctx: string; line: number }

function scores(m: LocalModel, feats: string[]): number[] {
  const z = m.bias.slice();
  for (const ft of feats) for (const [k, w] of m.weights[ft] ?? []) z[k] += w;
  const mx = Math.max(...z);
  const e = z.map((x) => Math.exp(x - mx));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
}

/** Contrôle de forme : une valeur qui ne ressemble pas à ce qu'elle est censée être est écartée, quelle que soit la confiance. */
/** Le libellé doit annoncer la rubrique : « Frequencies » ne peut pas être un espacement de canaux. */
const CTX_GATE: Partial<Record<string, RegExp>> = {
  espacement: /spacing|espacement|canal|channel|separation|bandwidth|raster|largeur/, gainAntenne: /gain|dbi/, puissance: /power|puissance|eirp|erp|rf|tx|output|max/,
  numeroAgrement: /agr|approval|certificate|homolog|licen|authori|decision|reference|ref|n$/, 'demandeur.email': /mail|courriel|email/, 'demandeur.telephone': /tel|phone|mobile|portable|contact|ligne/,
};
const VALID: Partial<Record<string, (v: string) => boolean>> = {
  'demandeur.email': (v) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v),
  'demandeur.telephone': (v) => /^\+?[\d\s().-]{8,20}$/.test(v) && (v.match(/\d/g) ?? []).length >= 8,
  dateDemande: (v) => !!isoDate(v),
  puissance: (v) => /\d/.test(v) && /\b(dbm|w|watts?|kw|mw)\b/i.test(v) && v.length <= 40,
  espacement: (v) => /\d/.test(v) && (/\bkhz\b/i.test(v) || /^\d{1,2}([.,]\d+)?\s*mhz\b/i.test(v)) && v.length <= 40,
  gainAntenne: (v) => /\d/.test(v) && /\bdb[id]?\b/i.test(v) && v.length <= 30,
  numeroAgrement: (v) => !/[:,]|\bV(?:dc|ac)\b/i.test(v) && /\d/.test(v) && v.length >= 4 && v.length <= 40 && !/\s{2,}/.test(v) && v.split(' ').length <= 4,
  modele: (v) => v.length <= 40 && /[A-Za-z0-9]/.test(v) && v.split(' ').length <= 4,
  marque: (v) => v.length <= 40 && v.split(' ').length <= 4,
  constructeur: (v) => v.length <= 80 && v.split(' ').length <= 9,
  'demandeur.societe': (v) => v.length <= 80 && v.split(' ').length <= 9,
  'demandeur.nom': (v) => v.length <= 50 && v.split(' ').length <= 5 && !/\d/.test(v),
  paysConstructeur: (v) => v.length <= 40 && v.split(' ').length <= 4 && !/\d/.test(v),
  typeAntenne: (v) => v.length <= 60,
  modulation: (v) => v.length <= 90 && v.split(' ').length <= 14,
  designation: (v) => v.length <= 120,
};

/** Pour chaque rubrique, le candidat le plus probable (au-dessus du seuil). */
export function predict(text: string, m: LocalModel, minConf = 0.5): Prediction[] {
  const best = new Map<string, Prediction>();
  for (const c of candidates(text)) {
    const p = scores(m, c.feats);
    const top = p.indexOf(Math.max(...p));
    for (let k = 1; k < p.length; k++) {
      if (k !== top) continue; // un candidat n'a qu'un seul rôle : celui où il est le plus probable
      const field = m.classes[k];
      const thr = Math.max(minConf, m.thresholds?.[field] ?? 0);
      if (p[k] < thr || VALID[field]?.(c.value) === false || words(c.ctx).length > 4) continue;
      if (CTX_GATE[field] && !CTX_GATE[field]!.test(words(c.ctx).join(' '))) continue;
      const cur = best.get(field);
      if (!cur || p[k] > cur.confidence) best.set(field, { field: field as FieldId, value: c.value, confidence: p[k], ctx: c.ctx, line: c.line });
    }
  }
  return [...best.values()].sort((a, b) => FIELDS.indexOf(a.field) - FIELDS.indexOf(b.field));
}

/** Convertit les prédictions en annexe partielle. */
export function toAnnexe(preds: Prediction[]): Partial<AnnexeData> {
  const g = (f: FieldId) => preds.find((p) => p.field === f)?.value ?? '';
  const iso = isoDate(g('dateDemande'));
  const d: Partial<AnnexeData> = {
    designation: g('designation'), marque: g('marque'), modele: g('modele'), constructeur: g('constructeur'), paysConstructeur: g('paysConstructeur'),
    espacement: g('espacement'), modulation: g('modulation'), typeAntenne: g('typeAntenne'), gainAntenne: g('gainAntenne'), puissance: g('puissance'),
    numeroAgrement: g('numeroAgrement'), dateDemande: iso,
    demandeur: { nom: g('demandeur.nom'), fonction: g('demandeur.fonction'), societe: g('demandeur.societe'), adresse: g('demandeur.adresse'), email: g('demandeur.email'), telephone: g('demandeur.telephone') },
  };
  return d;
}

const MONTHS: Record<string, number> = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
export function isoDate(s: string): string {
  if (!s) return '';
  const t = stripAccents(s).toLowerCase();
  let m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/(\d{1,2})(?:er)?\s+([a-z]+)\s+(\d{4})/);
  if (m && MONTHS[m[2]]) return `${m[3]}-${String(MONTHS[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/([a-z]+)\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && MONTHS[m[1]]) return `${m[3]}-${String(MONTHS[m[1]]).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return '';
}

let loaded: Promise<LocalModel | null> | null = null;
/** Charge le modèle entraîné (public/model-annexe.json), une seule fois. */
export function loadLocalModel(): Promise<LocalModel | null> {
  loaded ??= fetch('model-annexe.json').then((r) => (r.ok ? (r.json() as Promise<LocalModel>) : null)).catch(() => null);
  return loaded;
}

/** Lit un dossier : prédictions de chaque document (hors scans et documents très longs), la meilleure confiance l'emporte par rubrique. */
export function predictDossier(docs: { name: string; text: string; scanned?: boolean; error?: string }[], m: LocalModel, minConf = 0.65): Prediction[] {
  const best = new Map<string, Prediction>();
  for (const d of docs) {
    if (d.scanned || d.error) continue;
    const text = normalizeForms(scopeText(d.text, classify(d)));
    if (text.length > 20000) continue;
    for (const p of predict(text, m, minConf)) if (!best.has(p.field) || p.confidence > best.get(p.field)!.confidence) best.set(p.field, p);
  }
  return [...best.values()];
}
