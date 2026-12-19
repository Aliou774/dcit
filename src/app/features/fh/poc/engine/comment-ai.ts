import { stripAccents } from '../../engine/text-utils';
import { COMMENT_CATEGORY_LABEL, CommentAnalysis, CommentCategory } from '../poc.models';

/**
 * Module 4 : analyse des commentaires saisis par les agents.
 *
 * Deux couches, toutes deux exécutées dans le navigateur (aucune donnée ne quitte la machine) :
 *  1. des motifs linguistiques pondérés, avec gestion de la négation (« pas d'anomalie »),
 *     dont la confiance combine les indices trouvés (1 − Π(1 − poids)) ;
 *  2. un classifieur bayésien naïf entraîné au démarrage sur un petit corpus de phrases d'exemple,
 *     qui prend le relais quand aucun motif ne s'applique (formulations inattendues).
 * L'interface `CommentClassifier` permet de brancher plus tard un modèle hébergé (Cloud Function) sans toucher au reste.
 */
export interface CommentClassifier {
  classify(text: string): CommentAnalysis;
}

/** Catégories dont la présence rend un commentaire « critique » pour le score. */
export const CRITICAL_CATEGORIES: ReadonlySet<CommentCategory> = new Set<CommentCategory>([
  'SITE_INEXISTANT',
  'LIAISON_HORS_SERVICE',
  'SITE_MIGRE_FO',
  'ERREUR_GPS',
  'ERREUR_DOUBLON',
  'FREQUENCE_INCORRECTE',
]);

const normalize = (t: string): string =>
  stripAccents(t)
    .toLowerCase()
    .replace(/[’'`´]/g, ' ')
    .replace(/\bf0\b/g, 'fo') // « F0 » (zéro) saisi à la place de « FO »
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

type Rule = { re: RegExp; w: number; why: string };

const RULES: Partial<Record<CommentCategory, Rule[]>> = {
  SITE_INEXISTANT: [
    { re: /\bn existe (plus|pas)\b/, w: 0.95, why: 'n’existe plus / n’existe pas' },
    { re: /\b(inexistant|introuvable|disparu|demoli|demonte|detruit|rase)\b/, w: 0.9, why: 'site inexistant, introuvable ou démonté' },
    { re: /\b(pas|aucun|aucune) (de )?(site|pylone)\b/, w: 0.8, why: 'pas de site' },
    { re: /\bsite (absent|supprime|ferme)\b/, w: 0.8, why: 'site absent ou supprimé' },
  ],
  LIAISON_HORS_SERVICE: [
    { re: /\bplus fonctionnel(le|les|s)?\b/, w: 0.92, why: 'n’est plus fonctionnelle' },
    { re: /\b(hors service|hors d usage|desactive(e|es|s)?|ne fonctionne (plus|pas)|non fonctionnel(le)?|en panne|coupee?)\b/, w: 0.9, why: 'hors service / désactivée' },
    { re: /\b(liaison|fh|faisceau)s? (demontee?s?|supprimee?s?|resiliee?s?)\b/, w: 0.85, why: 'liaison démontée ou résiliée' },
  ],
  SITE_MIGRE_FO: [
    { re: /\bmigr\w*( \w+){0,3} (fo|fibre)\b/, w: 0.93, why: 'site migré sur la fibre optique' },
    { re: /\b(fibre optique|fibre)\b/, w: 0.45, why: 'mention de la fibre' },
  ],
  ERREUR_GPS: [
    { re: /\b(coordonnees?|gps|latitude|longitude|position)\b.{0,40}\b(errone\w*|incorrect\w*|faux|fausse\w*|invalide\w*|incoherent\w*|inverse\w*|mauvais\w*|mal saisi\w*|decale\w*|differ\w*)\b/, w: 0.9, why: 'coordonnées erronées' },
    { re: /\b(erreur|probleme|anomalie|ecart)\b.{0,20}\b(gps|coordonnees?|position|latitude|longitude)\b/, w: 0.9, why: 'erreur sur les coordonnées' },
    { re: /\b(memes|identiques?) (coordonnees?|gps)\b/, w: 0.85, why: 'coordonnées identiques' },
  ],
  ERREUR_DOUBLON: [
    { re: /\b(doublons?|en double|double saisie|deja saisie?|saisie?s? deux fois|dupliquee?s?|duplication|meme liaison)\b/, w: 0.93, why: 'doublon' },
  ],
  FREQUENCE_INCORRECTE: [
    { re: /\b(frequences?|tx|rx|canal|canaux)\b.{0,40}\b(incorrect\w*|errone\w*|differ\w*|faux|fausse\w*|ne correspond\w* pas|non conforme|ecart|mauvais\w*|inverse\w*|non autorise\w*)\b/, w: 0.9, why: 'fréquence incorrecte' },
    { re: /\b(erreur|probleme|ecart|anomalie)\b.{0,20}\b(frequences?|tx|rx)\b/, w: 0.9, why: 'erreur sur la fréquence' },
  ],
  DONNEES_MANQUANTES: [
    { re: /\b(manquants?|manquantes?|manque|non renseigne\w*|pas renseigne\w*|incomplet\w*|a completer|non communique\w*|non fourni\w*|absent\w*)\b/, w: 0.88, why: 'donnée manquante ou non renseignée' },
    { re: /\b(pas|sans|aucune?) (de )?(coordonnees?|frequences?|donnees?|informations?)\b/, w: 0.82, why: 'absence de donnée' },
  ],
};

const NO_ANOMALY: Rule[] = [
  { re: /\b(rien a signaler|ras|aucune anomalie|aucun probleme|tout est (ok|bon|conforme)|conforme|normal)\b/, w: 0.88, why: 'rien à signaler' },
];

/** « pas d'erreur », « aucune anomalie GPS » : on retire ces segments avant de chercher des problèmes. */
const NEGATION = /\b(pas|aucun|aucune|sans)\s+(d |de |)(erreur|anomalie|probleme|ecart|incoherence)s?(\s+\w+){0,3}/g;

// ---- Classifieur bayésien naïf (couche de repli) ----

const SEED: Partial<Record<CommentCategory, string[]>> = {
  SITE_INEXISTANT: [
    'le site n existe plus sur le terrain', 'site introuvable a cette position', 'le pylone a ete demonte', 'aucun site a cet endroit',
    'site detruit', 'le site a disparu', 'on ne trouve pas le site sur place', 'site inexistant',
  ],
  LIAISON_HORS_SERVICE: [
    'la liaison n est plus fonctionnelle', 'liaison hors service', 'faisceau coupe', 'la liaison est desactivee', 'pas de signal la liaison est eteinte',
    'liaison en panne', 'equipement eteint sans emission',
  ],
  SITE_MIGRE_FO: [
    'le site est migre sur la fibre', 'site migre sur la fo', 'passage en fibre optique', 'migration vers la fibre', 'trafic bascule sur fibre',
  ],
  ERREUR_GPS: [
    'coordonnees gps erronees', 'erreur de position gps', 'les coordonnees ne correspondent pas au site', 'latitude et longitude inversees', 'gps incoherent avec la localisation',
    'position du site fausse', 'coordonnees decalees de plusieurs kilometres',
  ],
  ERREUR_DOUBLON: [
    'cette liaison est en double', 'doublon dans la base', 'deja saisie deux fois', 'meme liaison enregistree plusieurs fois', 'ligne dupliquee',
  ],
  FREQUENCE_INCORRECTE: [
    'frequence incorrecte', 'la frequence mesuree ne correspond pas a la frequence declaree', 'erreur sur la frequence tx', 'frequence rx differente de l assignation',
    'canal different de celui autorise', 'tx et rx inverses par rapport a la base',
  ],
  DONNEES_MANQUANTES: [
    'donnees manquantes', 'coordonnees absentes', 'informations incompletes a completer', 'frequence non communiquee', 'champ vide a renseigner',
  ],
  AUCUNE_ANOMALIE: [
    'rien a signaler', 'aucune anomalie constatee', 'tout est conforme', 'liaison conforme a la declaration', 'controle effectue sans probleme', 'ras',
  ],
};

class NaiveBayes {
  private readonly vocab = new Set<string>();
  private readonly counts = new Map<CommentCategory, Map<string, number>>();
  private readonly totals = new Map<CommentCategory, number>();
  private readonly docs = new Map<CommentCategory, number>();
  private docTotal = 0;

  constructor(corpus: Partial<Record<CommentCategory, string[]>>) {
    for (const [cat, sentences] of Object.entries(corpus) as [CommentCategory, string[]][]) {
      const c = new Map<string, number>();
      let t = 0;
      for (const s of sentences) {
        this.docs.set(cat, (this.docs.get(cat) ?? 0) + 1);
        this.docTotal++;
        for (const tok of this.tokens(s)) {
          c.set(tok, (c.get(tok) ?? 0) + 1);
          this.vocab.add(tok);
          t++;
        }
      }
      this.counts.set(cat, c);
      this.totals.set(cat, t);
    }
  }

  private tokens(text: string): string[] {
    const words = normalize(text)
      .split(' ')
      .filter((w) => w.length > 1)
      .map((w) => (w.length > 5 ? w.slice(0, 6) : w)); // racinisation grossière
    const grams = words.slice(1).map((w, i) => `${words[i]}_${w}`);
    return [...words, ...grams];
  }

  predict(text: string): { category: CommentCategory; p: number }[] {
    const toks = this.tokens(text);
    const logs: [CommentCategory, number][] = [];
    for (const cat of this.counts.keys()) {
      let lp = Math.log((this.docs.get(cat) ?? 1) / this.docTotal);
      const c = this.counts.get(cat)!;
      const denom = (this.totals.get(cat) ?? 0) + this.vocab.size + 1;
      for (const tok of toks) lp += Math.log(((c.get(tok) ?? 0) + 1) / denom);
      logs.push([cat, lp]);
    }
    const max = Math.max(...logs.map((l) => l[1]));
    const exps = logs.map(([cat, lp]) => ({ category: cat, e: Math.exp(lp - max) }));
    const sum = exps.reduce((s, x) => s + x.e, 0);
    return exps.map((x) => ({ category: x.category, p: x.e / sum })).sort((a, b) => b.p - a.p);
  }
}

export class LocalCommentClassifier implements CommentClassifier {
  private readonly nb = new NaiveBayes(SEED);

  classify(text: string): CommentAnalysis {
    const clean = normalize(text);
    const hits = new Map<CommentCategory, { ws: number[]; why: Set<string> }>();
    const addHit = (cat: CommentCategory, r: Rule) => {
      const e = hits.get(cat) ?? { ws: [], why: new Set<string>() };
      e.ws.push(r.w);
      e.why.add(r.why);
      hits.set(cat, e);
    };

    const negated = NEGATION.test(clean);
    NEGATION.lastIndex = 0;
    const positive = clean.replace(NEGATION, ' ');
    for (const [cat, rules] of Object.entries(RULES) as [CommentCategory, Rule[]][]) {
      for (const r of rules) if (r.re.test(positive)) addHit(cat, r);
    }
    if (negated || !hits.size) for (const r of NO_ANOMALY) if (r.re.test(clean)) addHit('AUCUNE_ANOMALIE', r);

    let categories = [...hits.entries()]
      .map(([category, e]) => ({
        category,
        confidence: Math.min(0.99, 1 - e.ws.reduce((p, w) => p * (1 - w), 1)),
        why: [...e.why],
      }))
      .sort((a, b) => b.confidence - a.confidence);

    let method: CommentAnalysis['method'] = 'règles';
    const evidence = categories.flatMap((c) => c.why);

    const ranked = this.nb.predict(text);
    if (!categories.length || categories[0].confidence < 0.5) {
      const top = ranked[0];
      const conf = Math.min(0.85, top.p * 0.9);
      if (top.p >= 0.45) {
        categories = [{ category: top.category, confidence: conf, why: ['formulation proche d’exemples connus'] }];
        evidence.push('formulation proche d’exemples connus');
        method = 'modèle';
      } else {
        categories = [{ category: 'AUTRE', confidence: Math.max(0.3, 1 - top.p), why: [] }];
        method = 'modèle';
      }
    } else if (ranked[0].category === categories[0].category) {
      categories[0].confidence = Math.min(0.99, categories[0].confidence + (1 - categories[0].confidence) * 0.3);
      method = 'règles + modèle';
    }

    const primary = categories[0];
    return {
      text,
      category: primary.category,
      confidence: Math.round(primary.confidence * 100) / 100,
      method,
      categories: categories.map((c) => ({ category: c.category, confidence: Math.round(c.confidence * 100) / 100 })),
      critical: false, // fixé par le moteur selon le seuil de confiance configuré
      evidence,
    };
  }
}

export const defaultClassifier: CommentClassifier = new LocalCommentClassifier();
export const categoryLabel = (c: CommentCategory) => COMMENT_CATEGORY_LABEL[c];
