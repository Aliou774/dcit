import { AnnexeData, EquipementRecord, RawDocument } from '../models';
import { stripAccents } from '../engine/text-utils';
import { LlmConfig } from './llm-config';

/**
 * Extraction de l'annexe par un modèle de langage (Claude) : il comprend le contexte (tableaux, phrases, deux langues)
 * là où les règles ne reconnaissent que des formes connues. Garde-fous :
 *  - sortie imposée par un outil à schéma JSON (pas de texte libre à interpréter) ;
 *  - chaque valeur « recopiée » (marque, modèle, constructeur, normes, n° d'agrément…) est revérifiée dans le texte source :
 *    si elle n'y figure pas, elle est écartée (anti-hallucination).
 */

export interface LlmOutcome {
  data: Partial<AnnexeData>;
  /** Rubriques écartées car introuvables dans les documents. */
  rejected: string[];
  remarks: string;
  ms: number;
  inputChars: number;
}

const BUDGET_TOTAL = 70000;
const KEYWORDS = /fr[ée]quenc|MHz|GHz|channel spacing|espacement|modulation|waveform|antenn|gain\b|output power|puissance|standards?\b|normes?\b|\bEN\s?\d{3}|FCC|RSS-|ICAO|manufactur|constructeur|fabricant|published by|specification|certificat|agr[ée]ment|demandeur|d[ée]signation|marque/gi;

/** Réduit un document long aux passages utiles : début + morceaux les plus riches en vocabulaire technique, dans l'ordre d'origine. */
export function condense(text: string, budget: number): string {
  if (text.length <= budget) return text;
  const size = 1500;
  const chunks: { i: number; s: string; score: number }[] = [];
  for (let i = 0, n = 0; i < text.length; i += size, n++) {
    const s = text.slice(i, i + size);
    chunks.push({ i: n, s, score: (s.match(KEYWORDS) ?? []).length });
  }
  const keep = new Set<number>([0, 1, 2]);
  let used = 3 * size;
  for (const c of [...chunks].sort((a, b) => b.score - a.score)) {
    if (used + size > budget) break;
    if (c.score && !keep.has(c.i)) { keep.add(c.i); used += size; }
  }
  return [...keep].sort((a, b) => a - b).map((i) => chunks[i].s).join('\n[…]\n');
}

const STR = { type: 'string' };
const LIST = { type: 'array', items: { type: 'string' } };
const SCHEMA = {
  type: 'object',
  properties: {
    designation: { ...STR, description: 'Nature de l’équipement, ex. « Équipement radio sol-air pour le contrôle du trafic aérien ».' },
    marque: { ...STR, description: 'Nom commercial / marque, ex. « Park Air ».' },
    modele: { ...STR, description: 'Référence du modèle ou de la famille, ex. « T6 ».' },
    modeles: { ...LIST, description: 'Variantes du modèle citées (ex. T6-TV, T6-RV, T6-TRV).' },
    constructeur: { ...STR, description: 'Société qui fabrique l’équipement (pas le demandeur ni le revendeur).' },
    paysConstructeur: STR,
    technologies: {
      type: 'array',
      description: 'Une ligne par technologie ou service (VHF, UHF, GSM, LTE…).',
      items: { type: 'object', properties: { technologie: STR, bandes: { ...STR, description: 'Bandes en MHz, ex. « 112 à 156 MHz ».' } }, required: ['technologie', 'bandes'] },
    },
    espacement: { ...STR, description: 'Espacement des canaux, ex. « 8,33 kHz/25 kHz ».' },
    modulation: { ...STR, description: 'Type(s) de modulation / formes d’onde / classes d’émission.' },
    typeAntenne: STR,
    gainAntenne: { ...STR, description: 'Gain avec unité, ex. « 2/6 dBi ».' },
    puissance: { ...STR, description: 'Puissance maximale d’émission en dBm, avec la valeur d’origine entre parenthèses si elle est en W.' },
    normes: {
      type: 'object',
      description: 'Normes citées, identifiant complet avec version et année.',
      properties: { emc: LIST, spectre: LIST, sante: LIST, autres: LIST },
      required: ['emc', 'spectre', 'sante', 'autres'],
    },
    numeroAgrement: STR,
    dateDemande: { ...STR, description: 'Date de la demande au format AAAA-MM-JJ.' },
    demandeur: { type: 'object', properties: { nom: STR, fonction: STR, societe: STR, adresse: STR, email: STR, telephone: STR } },
    remarques: { ...STR, description: 'Contradictions entre documents ou informations ambiguës, en une ou deux phrases.' },
  },
  required: ['designation', 'marque', 'modele', 'constructeur', 'technologies', 'normes'],
};

const SYSTEM = `Tu es un agent d'extraction d'informations pour l'ARTP, le régulateur des télécommunications du Sénégal. Tu reçois le texte des documents d'un dossier d'homologation d'équipement radio (français ou anglais, parfois un manuel de plusieurs dizaines de pages) et tu remplis l'annexe technique en appelant l'outil enregistrer_annexe.

Règles strictes :
- Ne recopie que ce qui est écrit dans les documents. Si une information n'y figure pas, laisse la chaîne ou la liste vide : n'invente rien et ne déduis rien.
- Bandes de fréquences en MHz, une ligne par technologie ; puissance maximale d'émission en dBm (valeur d'origine entre parenthèses si elle est en W) ; espacement des canaux sous la forme « 8,33 kHz/25 kHz » ; date de demande au format AAAA-MM-JJ.
- Normes : identifiant complet avec version et année quand elles sont données, classées en EMC, spectre radioélectrique, santé et sécurité, ou autres (ICAO, EUROCAE…).
- Constructeur = fabricant de l'équipement ; demandeur = société qui dépose la demande en Sénégal.
- Si deux documents se contredisent, retiens la valeur du document le plus précis et signale la contradiction dans « remarques ».`;

function examples(saved: EquipementRecord[]): string {
  const ex = saved.slice(0, 2).map((r) => {
    const { marque, modele, designation, constructeur, paysConstructeur, technologies, espacement, modulation, typeAntenne, gainAntenne, puissance, normes } = r;
    return JSON.stringify({ designation, marque, modele, constructeur, paysConstructeur, technologies, espacement, modulation, typeAntenne, gainAntenne, puissance, normes });
  });
  return ex.length ? `Exemples d'annexes déjà validées par les agents (même format de sortie, équipements différents) :\n${ex.join('\n')}\n\n` : '';
}

const norm = (s: string) => stripAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const nums = (s: string) => (s.replace(/,/g, '.').match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n)));

const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const list = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

/** Nettoie la sortie du modèle et écarte toute valeur recopiée qui n'apparaît pas dans les documents. */
export function sanitize(raw: any, source: string): { data: Partial<AnnexeData>; rejected: string[]; remarks: string } {
  const src = ' ' + norm(source) + ' ';
  const srcNums = new Set(nums(source));
  const rejected: string[] = [];
  const grounded = (label: string, v: string) => {
    if (!v) return '';
    if (src.includes(' ' + norm(v) + ' ')) return v;
    rejected.push(`${label} : « ${v} »`);
    return '';
  };
  const hasNumber = (label: string, v: string) => {
    if (!v) return '';
    const n = nums(v);
    if (!n.length || n.some((x) => srcNums.has(x))) return v;
    rejected.push(`${label} : « ${v} »`);
    return '';
  };
  const d: Partial<AnnexeData> = {};
  d.designation = str(raw?.designation);
  d.marque = grounded('marque', str(raw?.marque));
  d.modele = grounded('modèle', str(raw?.modele));
  d.modeles = list(raw?.modeles).filter((m) => grounded('référence', m));
  d.constructeur = grounded('constructeur', str(raw?.constructeur));
  d.paysConstructeur = str(raw?.paysConstructeur);
  d.technologies = (Array.isArray(raw?.technologies) ? raw.technologies : [])
    .map((t: any) => ({ technologie: str(t?.technologie), bandes: hasNumber('bandes', str(t?.bandes)) }))
    .filter((t: { technologie: string; bandes: string }) => t.technologie && t.bandes);
  d.espacement = hasNumber('espacement', str(raw?.espacement));
  d.modulation = str(raw?.modulation);
  d.typeAntenne = str(raw?.typeAntenne);
  d.gainAntenne = hasNumber('gain', str(raw?.gainAntenne));
  d.puissance = hasNumber('puissance', str(raw?.puissance));
  const n = raw?.normes ?? {};
  d.normes = {
    emc: list(n.emc).filter((s) => grounded('norme', s)),
    spectre: list(n.spectre).filter((s) => grounded('norme', s)),
    sante: list(n.sante).filter((s) => grounded('norme', s)),
    autres: list(n.autres).filter((s) => grounded('norme', s)),
  };
  d.numeroAgrement = grounded('n° d’agrément', str(raw?.numeroAgrement));
  const date = str(raw?.dateDemande);
  d.dateDemande = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
  const dm = raw?.demandeur ?? {};
  d.demandeur = { nom: str(dm.nom), fonction: str(dm.fonction), societe: str(dm.societe), adresse: str(dm.adresse), email: grounded('courriel', str(dm.email)), telephone: str(dm.telephone) };
  return { data: d, rejected, remarks: str(raw?.remarques) };
}

export function buildPrompt(docs: RawDocument[], saved: EquipementRecord[]): string {
  const per = Math.max(9000, Math.floor(BUDGET_TOTAL / Math.max(1, docs.length)));
  const parts = docs
    .filter((d) => !d.scanned && !d.error && d.text.trim())
    .map((d) => `=== DOCUMENT : ${d.name} (${d.format.toUpperCase()}, ${d.pages} page(s)) ===\n${condense(d.text, per)}`);
  return `${examples(saved)}Documents du dossier :\n\n${parts.join('\n\n')}`;
}

export async function extractWithLlm(docs: RawDocument[], cfg: LlmConfig, saved: EquipementRecord[] = [], signal?: AbortSignal): Promise<LlmOutcome> {
  const t0 = Date.now();
  const prompt = buildPrompt(docs, saved);
  if (!prompt.includes('=== DOCUMENT')) throw new Error('Aucun document lisible à transmettre à l’IA.');
  const res = await fetch(`${cfg.endpoint.replace(/\/+$/, '')}/v1/messages`, {
    method: 'POST',
    signal,
    headers: {
      'content-type': 'application/json',
      'x-api-key': cfg.apiKey.trim(),
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: 3000,
      system: SYSTEM,
      tools: [{ name: 'enregistrer_annexe', description: 'Enregistre l’annexe technique extraite des documents.', input_schema: SCHEMA }],
      tool_choice: { type: 'tool', name: 'enregistrer_annexe' },
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
    }),
  });
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json())?.error?.message ?? ''; } catch { /* corps non JSON */ }
    if (res.status === 401) throw new Error('Clé API refusée (401). Vérifiez la clé dans Paramètres.');
    if (res.status === 429) throw new Error('Limite d’utilisation de l’API atteinte (429). Réessayez dans un instant.');
    throw new Error(`L’API a répondu ${res.status}${detail ? ` : ${detail}` : ''}`);
  }
  const json = await res.json();
  const block = (json?.content ?? []).find((b: any) => b?.type === 'tool_use');
  if (!block) throw new Error('Réponse de l’IA inattendue (aucune annexe renvoyée).');
  const source = docs.map((d) => d.text).join('\n');
  const { data, rejected, remarks } = sanitize(block.input, source);
  return { data, rejected, remarks, ms: Date.now() - t0, inputChars: prompt.length };
}
