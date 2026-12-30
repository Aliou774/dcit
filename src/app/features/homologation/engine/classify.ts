import { DocKind, RawDocument } from '../models';
import { stripAccents } from './text-utils';

/** Expressions qui suffisent à elles seules, où qu'elles soient dans le premier tiers du document. */
const STRONG: Partial<Record<DocKind, RegExp>> = {
  CERTIFICAT: /declaration of conformity|eu declaration|declaration ue|declaration de conformite|certificate of conformity/,
  FORMULAIRE: /product identification|your values corresponding/,
  FICHE_TECHNIQUE: /technical details of equipment|key specifications|functional description|description fonctionnelle|technical specifications|caracteristiques techniques|specifications? (?:table|sheet)/,
  RAPPORT_TEST: /test report|rapport d.?essais?/,
};

const RULES: { kind: DocKind; words: RegExp[] }[] = [
  {
    kind: 'FORMULAIRE',
    words: [/product identification/, /formulaire/, /demande d.?homologation/, /demande d.?agrement/, /application form/, /type approval (?:request|application)/, /requerant/, /demandeur/, /request for (?:type )?approval/],
  },
  {
    kind: 'RAPPORT_TEST',
    words: [/rapport d.?essais?/, /rapport de tests?/, /test report/, /test results?/, /\bsar\b/, /\ben ?30[01] ?\d{3}/, /\ben ?(?:62311|50566|62479)/, /laborator/, /resultats? (?:des )?(?:mesures|essais)/, /measurement report/],
  },
  {
    kind: 'CERTIFICAT',
    words: [/certificat/, /certificate/, /declaration (?:de conformite|of conformity)/, /\bdoc\b/, /(?:^|[_\- .])doc(?:[_\- .]|$)/, /grant of equipment authorization/, /fcc id/, /marquage ce/, /attestation/, /notified body/, /organisme notifie/],
  },
  {
    kind: 'FICHE_TECHNIQUE',
    words: [/fiche technique/, /data ?sheet/, /user (?:documentation|manual|guide)/, /functional description/, /manuel (?:d.?utilisation|utilisateur|technique)/, /installation (?:guide|manual)/, /specifications?/, /caracteristiques techniques/, /technical (?:data|specification|details)/, /product (?:brief|overview)/],
  },
];

/** Type de pièce, d'après le nom du fichier et le début du contenu (le titre pèse triple). */
export function classify(doc: Pick<RawDocument, 'name' | 'text'>): DocKind {
  const name = stripAccents(doc.name).toLowerCase();
  const head = stripAccents(doc.text.slice(0, 400)).toLowerCase();
  const body = stripAccents(doc.text.slice(400, 6000)).toLowerCase();
  const wide = stripAccents(doc.text.slice(0, 15000)).toLowerCase();
  if (/product identification|your values corresponding/.test(head + ' ' + name + ' ' + wide.slice(0, 3000))) return 'FORMULAIRE';
  if (/technical details of equipment/.test(head + ' ' + wide.slice(0, 1200))) return 'FICHE_TECHNIQUE';
  let best: DocKind = 'AUTRE';
  let bestScore = 0;
  for (const r of RULES) {
    let s = 0;
    for (const w of r.words) {
      if (w.test(name)) s += 4;
      if (w.test(head)) s += 3;
      const m = body.match(new RegExp(w.source, 'g'));
      if (m) s += Math.min(m.length, 3) * 0.5;
    }
    const strong = STRONG[r.kind];
    if (strong && strong.test(wide)) s += 2.5;
    if (s > bestScore) {
      best = r.kind;
      bestScore = s;
    }
  }
  return bestScore >= 2 ? best : 'AUTRE';
}
