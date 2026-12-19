import {
  Anomaly, AnnexeData, AnnexeResult, DEFAULT_HOMOL_CONFIG, DocExtraction, DocKind, DOC_KIND_LABEL, DossierResult, DuplicateHit, FIELD_KEYS, FIELD_LABEL, FieldKey,
  FieldResult, HomolAnalysis, HomolConfig, HomolSummary, PieceStatus, RawDossier, RegistryEntry, RISK_LABEL, RiskLevel, RuleCode, Severity,
} from '../models';
import { mergeAnnexe } from './annexe';
import { scopeText } from './forms';
import { classify } from './classify';
import { extractDocument } from './extract';
import { daysBetween, editDistance, fmtDate, normKey, stripAccents, todayIso } from './text-utils';

/** Ordre de confiance par champ : le premier type de pièce qui contient la valeur l'emporte. */
const PRIORITY: Record<FieldKey, DocKind[]> = {
  marque: ['FORMULAIRE', 'FICHE_TECHNIQUE', 'CERTIFICAT', 'RAPPORT_TEST', 'AUTRE'],
  modele: ['FORMULAIRE', 'FICHE_TECHNIQUE', 'CERTIFICAT', 'RAPPORT_TEST', 'AUTRE'],
  technologie: ['FICHE_TECHNIQUE', 'FORMULAIRE', 'CERTIFICAT', 'RAPPORT_TEST', 'AUTRE'],
  bandes: ['FICHE_TECHNIQUE', 'FORMULAIRE', 'RAPPORT_TEST', 'CERTIFICAT', 'AUTRE'],
  puissance: ['FORMULAIRE', 'FICHE_TECHNIQUE', 'RAPPORT_TEST', 'CERTIFICAT', 'AUTRE'],
  certificat: ['CERTIFICAT', 'RAPPORT_TEST', 'FORMULAIRE', 'FICHE_TECHNIQUE', 'AUTRE'],
  fabricant: ['CERTIFICAT', 'FORMULAIRE', 'FICHE_TECHNIQUE', 'RAPPORT_TEST', 'AUTRE'],
};

const bandText = (e: DocExtraction) => [...e.bandes.map((b) => `${b} MHz`), ...e.bandLabels].join(', ');

function fieldValue(e: DocExtraction, k: FieldKey): string {
  switch (k) {
    case 'marque': return e.marque;
    case 'modele': return e.modele;
    case 'fabricant': return e.fabricant;
    case 'technologie': return e.technologies.join(' / ');
    case 'bandes': return bandText(e);
    case 'puissance': return e.annexe.puissance || (e.puissanceTexte[0] ?? '');
    case 'certificat': return e.certificats.map((c) => (c.reference === 'CE' ? 'Marquage CE (sans référence)' : `${c.type} ${c.reference}`)).join(', ');
  }
}

/** Deux noms de société sont identiques si l'un contient l'autre (« Huawei Technologies Co., Ltd » / « Huawei »). */
const LEGAL_WORDS = new Set(['ltd', 'limited', 'inc', 'llc', 'co', 'corp', 'corporation', 'sa', 'sas', 'gmbh', 'ag', 'plc', 'the', 'company', 'systems', 'system', 'technologies', 'technology', 'international', 'group']);
const nameTokens = (s: string) => stripAcc(s).toLowerCase().split(/[^a-z0-9]+/).filter((t) => t && !LEGAL_WORDS.has(t));
const stripAcc = stripAccents;
/** Deux noms de société sont identiques si l'un contient l'autre ou si leurs mots se recoupent (fautes de frappe tolérées). */
const sameName = (a: string, b: string) => {
  const x = normKey(a);
  const y = normKey(b);
  if (x === y || (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x)))) return true;
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  const [small, big] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (!small.length) return false;
  const hit = small.filter((t) => big.some((u) => t === u || (Math.min(t.length, u.length) >= 5 && editDistance(t, u) <= 2)));
  return hit.length / small.length >= 0.6;
};
/** Modèles compatibles : identiques, ou l'un est la famille de l'autre (« T6 » / « T6-RV »). */
const sameModel = (a: string, b: string) => {
  if (normKey(a) === normKey(b)) return true;
  const [s, l] = a.length <= b.length ? [a.toLowerCase(), b.toLowerCase()] : [b.toLowerCase(), a.toLowerCase()];
  return l.startsWith(s) && /^[\s\-/_]/.test(l.slice(s.length));
};

/** Une bande déclarée est couverte si elle figure dans la liste, ou tombe dans une plage. */
function covered(band: string, list: string[]): boolean {
  const [lo, hi] = band.split('-').map(Number);
  return list.some((o) => {
    const [a, b] = o.split('-').map(Number);
    if (hi === undefined) return b === undefined ? Math.abs(a - lo) <= 1 : lo >= a - 1 && lo <= b + 1;
    return b !== undefined && lo >= a - 1 && hi <= b + 1;
  });
}

const REC: Record<RuleCode, string> = {
  PIECE_FORMULAIRE: "Demander au requérant le formulaire de demande d'homologation complété.",
  PIECE_FICHE: 'Demander la fiche technique du constructeur.',
  PIECE_CERTIFICAT: 'Demander les certificats internationaux (CE, FCC…) avant toute instruction.',
  PIECE_RAPPORT: 'Demander les rapports de test émis par un laboratoire accrédité.',
  SIGNATURE: 'Faire signer le formulaire par le représentant légal du requérant.',
  CERT_EXPIRE: 'Rejeter ou suspendre le dossier tant qu’un certificat en cours de validité n’est pas fourni.',
  CERT_EXPIRE_BIENTOT: 'Informer le requérant de la fin de validité prochaine du certificat.',
  MODELE_DIFFERENT: 'Faire confirmer le modèle exact par le requérant et corriger les pièces concernées.',
  MARQUE_DIFFERENTE: 'Vérifier la marque commerciale auprès du requérant.',
  FABRICANT_DIFFERENT: 'Vérifier l’identité du fabricant sur les pièces.',
  SERIE_INCOHERENTE: 'Faire vérifier le numéro de série sur l’équipement présenté.',
  BANDE_ABSENTE: 'Demander les bandes de fréquence exactes de l’équipement.',
  BANDES_DIFFERENTES: 'Rapprocher les bandes déclarées de celles de la fiche technique et du rapport de test.',
  PUISSANCE_ECART: 'Comparer la puissance déclarée à celle du rapport de test.',
  TECHNO_DIFFERENTE: 'Vérifier les technologies radio réellement supportées par l’équipement.',
  DATES: 'Faire corriger ou justifier les dates des pièces.',
  EXTRACTION: 'Compléter à la main les champs que l’extraction n’a pas trouvés.',
  DOCUMENT_ILLISIBLE: 'Demander une version numérique lisible (le texte du document n’a pu être extrait).',
  DOUBLON_HOMOLOGUE: 'Vérifier la décision d’homologation existante avant d’instruire une nouvelle demande.',
  DOUBLON_DEMANDE: 'Rapprocher les deux demandes et ne conserver que la plus récente.',
  REFERENCE_PROCHE: 'Comparer la référence avec l’équipement déjà homologué pour exclure une variante déjà couverte.',
};

function make(code: RuleCode, severity: Severity, title: string, message: string, docs: string[] = []): Anomaly {
  return { code, severity, title, message, docs, recommendation: REC[code] };
}

function analyzeOne(raw: RawDossier, cfg: HomolConfig, today: string, ai?: Partial<AnnexeData>, local?: Partial<AnnexeData>, manual?: Partial<AnnexeData>): { result: DossierResult; exts: DocExtraction[] } {
  const t0 = performance.now();
  const exts: DocExtraction[] = raw.documents.map((d) => { const k = classify(d); return extractDocument({ ...d, text: scopeText(d.text, k) }, k); });
  const readable = (name: string) => { const d = raw.documents.find((x) => x.name === name); return !!d && !d.scanned && !d.error; };
  const byKind = (k: DocKind) => exts.filter((e) => e.kind === k);
  const anomalies: Anomaly[] = [];
  const docNames = (list: DocExtraction[]) => list.map((e) => e.doc);

  // --- Pièces
  const pieceDefs: { kind: DocKind; required: boolean; code: RuleCode; sev: Severity }[] = [
    { kind: 'FORMULAIRE', required: cfg.required.formulaire, code: 'PIECE_FORMULAIRE', sev: 'rouge' },
    { kind: 'FICHE_TECHNIQUE', required: cfg.required.fiche, code: 'PIECE_FICHE', sev: 'orange' },
    { kind: 'CERTIFICAT', required: cfg.required.certificat, code: 'PIECE_CERTIFICAT', sev: 'rouge' },
    { kind: 'RAPPORT_TEST', required: cfg.required.rapport, code: 'PIECE_RAPPORT', sev: 'rouge' },
  ];
  const pieces: PieceStatus[] = pieceDefs.map((p) => ({
    kind: p.kind, label: DOC_KIND_LABEL[p.kind], required: p.required, present: byKind(p.kind).length > 0, docs: docNames(byKind(p.kind)),
  }));
  const single = raw.documents.length === 1; // un seul fichier : on présente ce qu'il contient, sans reprocher les pièces absentes
  for (const p of pieceDefs) {
    if (!single && p.required && !byKind(p.kind).length) {
      anomalies.push(make(p.code, p.sev, `${DOC_KIND_LABEL[p.kind]} absent`, `Aucune pièce de type « ${DOC_KIND_LABEL[p.kind].toLowerCase()} » n’a été reconnue dans le dossier.`));
    }
  }
  raw.documents.forEach((d) => {
    if (d.error || d.scanned) {
      anomalies.push(make('DOCUMENT_ILLISIBLE', 'orange', 'Document illisible', d.error ? `${d.name} : ${d.error}` : `${d.name} : aucun texte exploitable (PDF scanné ou image). Une reconnaissance de caractères (OCR) serait nécessaire.`, [d.name]));
    }
  });

  // --- Champs
  const fields = {} as Record<FieldKey, FieldResult>;
  for (const k of FIELD_KEYS) {
    const sources = exts
      .map((e) => ({ doc: e.doc, kind: e.kind, value: fieldValue(e, k) }))
      .filter((s) => s.value)
      .sort((a, b) => PRIORITY[k].indexOf(a.kind) - PRIORITY[k].indexOf(b.kind));
    fields[k] = { key: k, value: sources[0]?.value ?? '', found: sources.length > 0, sources, conflict: false };
  }
  // --- Extraction par IA : sa valeur (déjà vérifiée dans le texte source) prime sur celle des règles
  for (const ov of [ai, manual]) if (ov) {
    const over: Partial<Record<FieldKey, string>> = {
      marque: ov.marque, modele: ov.modele, fabricant: ov.constructeur, puissance: ov.puissance,
      technologie: (ov.technologies ?? []).map((t) => t.technologie).join(' / '),
      bandes: (ov.technologies ?? []).map((t) => t.bandes).join(', '),
    };
    for (const k of FIELD_KEYS) { const v = over[k]; if (v) { fields[k].value = v; fields[k].found = true; } }
  }

  // --- Cohérence entre pièces
  if (cfg.enabled.coherence) {
    const withVal = (k: FieldKey, fn: (e: DocExtraction) => string) => exts.filter((e) => fn(e));
    const distinct = (list: DocExtraction[], fn: (e: DocExtraction) => string, same: (a: string, b: string) => boolean) => {
      const groups: { v: string; docs: string[] }[] = [];
      for (const e of list) {
        const v = fn(e);
        const g = groups.find((x) => same(x.v, v));
        if (g) g.docs.push(e.doc);
        else groups.push({ v, docs: [e.doc] });
      }
      return groups;
    };
    const listing = (g: { v: string; docs: string[] }[]) => g.map((x) => `« ${x.v} » (${x.docs.join(', ')})`).join(' ; ');

    const mod = distinct(withVal('modele', (e) => e.modele), (e) => e.modele, sameModel);
    if (mod.length > 1) {
      fields.modele.conflict = true;
      anomalies.push(make('MODELE_DIFFERENT', 'rouge', 'Modèle différent selon les documents', `Le modèle n’est pas le même partout : ${listing(mod)}.`, mod.flatMap((g) => g.docs)));
    }
    const mar = distinct(withVal('marque', (e) => e.marque), (e) => e.marque, sameName);
    if (mar.length > 1) {
      fields.marque.conflict = true;
      anomalies.push(make('MARQUE_DIFFERENTE', 'orange', 'Marque différente selon les documents', `La marque varie : ${listing(mar)}.`, mar.flatMap((g) => g.docs)));
    }
    const fab = distinct(withVal('fabricant', (e) => e.fabricant), (e) => e.fabricant, sameName);
    if (fab.length > 1) {
      fields.fabricant.conflict = true;
      anomalies.push(make('FABRICANT_DIFFERENT', 'orange', 'Fabricant différent selon les documents', `Le fabricant varie : ${listing(fab)}.`, fab.flatMap((g) => g.docs)));
    }
    const ser = distinct(withVal('modele', (e) => e.serie), (e) => e.serie, (a, b) => normKey(a) === normKey(b));
    if (ser.length > 1) {
      anomalies.push(make('SERIE_INCOHERENTE', 'rouge', 'Numéro de série incohérent', `Plusieurs numéros de série : ${listing(ser)}.`, ser.flatMap((g) => g.docs)));
    }

    // Bandes
    const form = byKind('FORMULAIRE').filter((e) => readable(e.doc));
    const fiche = byKind('FICHE_TECHNIQUE');
    const allBands = exts.flatMap((e) => e.bandes);
    const anyBand = allBands.length > 0 || exts.some((e) => e.bandLabels.length);
    if (single) { /* pas de contrôle de présence des bandes sur un seul fichier */ } else if (!anyBand && exts.length) {
      anomalies.push(make('BANDE_ABSENTE', 'rouge', 'Bande de fréquence absente', 'Aucune bande de fréquence n’a été trouvée dans les documents du dossier.'));
    } else if (form.length && !form.some((e) => e.bandes.length || e.bandLabels.length)) {
      anomalies.push(make('BANDE_ABSENTE', 'orange', 'Bande de fréquence absente du formulaire', 'Le formulaire ne mentionne aucune bande de fréquence alors que d’autres pièces en indiquent.', docNames(form)));
    }
    const declared = [...form, ...byKind('CERTIFICAT').filter((e) => e.annexe.technologies.length)].flatMap((e) => e.bandes);
    const specified = fiche.flatMap((e) => e.bandes);
    if (declared.length && specified.length) {
      const missing = declared.filter((b) => !covered(b, specified));
      const extra = specified.filter((b) => !covered(b, declared));
      if (missing.length || extra.length) {
        fields.bandes.conflict = true;
        const parts = [
          missing.length ? `déclarées mais absentes de la fiche technique : ${missing.join(', ')} MHz` : '',
          extra.length ? `présentes dans la fiche technique mais non déclarées : ${extra.join(', ')} MHz` : '',
        ].filter(Boolean);
        anomalies.push(make('BANDES_DIFFERENTES', 'orange', 'Bandes de fréquence différentes', `Bandes ${parts.join(' ; ')}.`, [...docNames(form), ...docNames(byKind('CERTIFICAT').filter((e) => e.annexe.technologies.length)), ...docNames(fiche)]));
      }
    }

    // Puissance
    const pw = exts.filter((e) => e.puissances.length).map((e) => ({ doc: e.doc, v: Math.max(...e.puissances) }));
    if (pw.length > 1) {
      const lo = Math.min(...pw.map((p) => p.v));
      const hi = Math.max(...pw.map((p) => p.v));
      if (hi - lo > cfg.powerToleranceDb) {
        fields.puissance.conflict = true;
        anomalies.push(make('PUISSANCE_ECART', 'orange', 'Puissance différente selon les documents', `Écart de ${Math.round((hi - lo) * 10) / 10} dB : ${pw.map((p) => `${p.v} dBm (${p.doc})`).join(' ; ')}.`, pw.map((p) => p.doc)));
      }
    }

    // Technologies
    if (form.length && fiche.length) {
      const a = new Set(form.flatMap((e) => e.technologies));
      const b = new Set(fiche.flatMap((e) => e.technologies));
      const diff = [...a].filter((x) => !b.has(x)).concat([...b].filter((x) => !a.has(x)));
      if (a.size && b.size && diff.length) {
        fields.technologie.conflict = true;
        anomalies.push(make('TECHNO_DIFFERENTE', 'orange', 'Technologies différentes', `Technologies non concordantes entre le formulaire et la fiche technique : ${[...new Set(diff)].join(', ')}.`, [...docNames(form), ...docNames(fiche)]));
      }
    }
  }

  // --- Signature
  const formulaire = byKind('FORMULAIRE').filter((e) => readable(e.doc));
  if (cfg.signatureRequired && formulaire.length) {
    const signed = formulaire.some((e) => e.signature === 'PRESENTE' || e.signature === 'NUMERIQUE');
    if (!signed) {
      const empty = formulaire.some((e) => e.signature === 'VIDE');
      anomalies.push(make('SIGNATURE', 'orange', 'Formulaire non signé', empty ? 'Le champ de signature du formulaire est vide.' : 'Aucune signature n’a été trouvée sur le formulaire.', docNames(formulaire)));
    }
  }

  // --- Dates
  const certs = byKind('CERTIFICAT');
  const dateOf = (list: DocExtraction[], role: string) => list.flatMap((e) => e.dates.filter((d) => d.role === role));
  const demande = [...dateOf(formulaire, 'demande'), ...dateOf(formulaire, 'signature'), ...formulaire.flatMap((e) => e.dates.filter((d) => d.role === 'autre'))][0]?.iso ?? '';
  if (cfg.enabled.dates) {
    for (const e of certs) {
      const exp = e.dates.filter((d) => d.role === 'expiration').map((d) => d.iso).sort().pop();
      const em = e.dates.find((d) => d.role === 'emission')?.iso;
      if (exp && exp < today) {
        anomalies.push(make('CERT_EXPIRE', 'critique', 'Certificat expiré', `Le certificat ${e.doc} a expiré le ${fmtDate(exp)} (${daysBetween(exp, today)} jours).`, [e.doc]));
      } else if (exp && daysBetween(today, exp) <= cfg.expiryWarnDays) {
        anomalies.push(make('CERT_EXPIRE_BIENTOT', 'orange', 'Certificat bientôt expiré', `Le certificat ${e.doc} expire le ${fmtDate(exp)}, dans ${daysBetween(today, exp)} jours.`, [e.doc]));
      }
      if (exp && demande && exp < demande && exp >= today) {
        anomalies.push(make('DATES', 'orange', 'Dates incohérentes', `Le certificat expire (${fmtDate(exp)}) avant la date de la demande (${fmtDate(demande)}).`, [e.doc]));
      }
      if (em && exp && em > exp) {
        anomalies.push(make('DATES', 'orange', 'Dates incohérentes', `Dans ${e.doc}, la date d’émission (${fmtDate(em)}) est postérieure à la date d’expiration (${fmtDate(exp)}).`, [e.doc]));
      }
      if (em && demande && em > demande) {
        anomalies.push(make('DATES', 'orange', 'Dates incohérentes', `Le certificat ${e.doc} est daté du ${fmtDate(em)}, après la demande du ${fmtDate(demande)}.`, [e.doc]));
      }
    }
    for (const e of byKind('RAPPORT_TEST')) {
      const t = e.dates.find((d) => d.role === 'essai' || d.role === 'emission')?.iso;
      if (t && demande && t > demande) {
        anomalies.push(make('DATES', 'orange', 'Dates incohérentes', `Le rapport de test ${e.doc} (${fmtDate(t)}) est postérieur à la demande (${fmtDate(demande)}).`, [e.doc]));
      }
    }
    for (const e of exts) {
      const future = e.dates.find((d) => d.iso > today && d.role !== 'expiration');
      if (future) anomalies.push(make('DATES', 'orange', 'Date dans le futur', `${e.doc} contient une date postérieure à aujourd’hui : ${fmtDate(future.iso)}.`, [e.doc]));
    }
  }

  // --- Champs non trouvés
  const lacking = FIELD_KEYS.filter((k) => !fields[k].found && k !== 'puissance' && !(k === 'certificat' && !byKind('CERTIFICAT').length));
  if (lacking.length && exts.length) {
    anomalies.push(make('EXTRACTION', 'orange', 'Champs non extraits', `Non trouvés dans les documents : ${lacking.map((k) => FIELD_LABEL[k].toLowerCase()).join(', ')}.`));
  }

  const extracted = FIELD_KEYS.filter((k) => fields[k].found).length;
  const serie = exts.map((e) => e.serie).find(Boolean) ?? '';
  const annexe = mergeAnnexe(exts.map((e) => ({ doc: e.doc, data: e.annexe, kind: e.kind })));
  if (ai) applyAi(annexe, ai);
  if (local) applyLocal(annexe, local);
  if (manual) applyAi(annexe, manual, 'Saisie manuelle');
  const demandeur = exts.map((e) => e.demandeur).find(Boolean) ?? annexe.demandeur.societe;
  const result: DossierResult = {
    id: raw.id,
    name: raw.documents.length > 1 && (annexe.marque || annexe.modele) ? [annexe.marque, annexe.modele].filter(Boolean).join(' ') : raw.name,
    documents: raw.documents.map((d, i) => ({ name: d.name, kind: exts[i].kind, pages: d.pages, signature: exts[i].signature, scanned: d.scanned, error: d.error })),
    pieces,
    fields,
    serie,
    demandeur,
    dateDemande: demande || annexe.dateDemande,
    anomalies,
    duplicates: [],
    risk: 'FAIBLE',
    riskScore: 0,
    recommendations: [],
    annexe,
    extracted,
    summary: '',
    ms: raw.ingestMs + (performance.now() - t0),
  };
  return { result, exts };
}

/** Superpose l'annexe lue par l'IA : toute valeur non vide remplace celle des règles et est signalée « IA ». */
function applyAi(a: AnnexeResult, ai: Partial<AnnexeData>, label = 'IA'): void {
  const simple = ['designation', 'marque', 'modele', 'constructeur', 'paysConstructeur', 'espacement', 'modulation', 'typeAntenne', 'gainAntenne', 'puissance', 'numeroAgrement', 'dateDemande'] as const;
  for (const k of simple) { const v = ai[k]; if (v) { a[k] = v; a.sources[k] = label; } }
  if (ai.technologies?.length) { a.technologies = ai.technologies; a.sources.technologies = label; }
  if (ai.modeles?.length) a.modeles = [...new Set([...ai.modeles, ...a.modeles])];
  if (ai.normes) {
    for (const c of ['emc', 'spectre', 'sante', 'autres'] as const) {
      const merged = [...ai.normes[c]];
      for (const x of a.normes[c]) if (!merged.some((y) => y.toLowerCase() === x.toLowerCase() || y.toLowerCase().startsWith(x.toLowerCase()))) merged.push(x);
      if (ai.normes[c].length) { a.normes[c] = merged; a.sources.normes = label; }
    }
  }
  const d = ai.demandeur;
  if (d && (d.nom || d.societe)) { a.demandeur = { ...a.demandeur, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v)) } as AnnexeData['demandeur']; a.sources.demandeur = label; }
}

/** Le modèle entraîné localement ne fait que COMPLÉTER : il remplit les rubriques que les règles n'ont pas trouvées. */
function applyLocal(a: AnnexeResult, m: Partial<AnnexeData>): void {
  const simple = ['designation', 'marque', 'modele', 'constructeur', 'paysConstructeur', 'espacement', 'modulation', 'typeAntenne', 'gainAntenne', 'puissance', 'numeroAgrement', 'dateDemande'] as const;
  for (const k of simple) { const v = m[k]; if (v && !a[k]) { a[k] = v; a.sources[k] = 'Modèle local'; } }
  const d = m.demandeur;
  if (d) {
    const cur = a.demandeur;
    let used = false;
    if (cur.mandataire) return;
    for (const k of ['nom', 'fonction', 'societe', 'adresse', 'email', 'telephone'] as const) if (d[k] && !cur[k]) { cur[k] = d[k]; used = true; }
    if (used && !a.sources.demandeur) a.sources.demandeur = 'Modèle local';
  }
}

function finalize(r: DossierResult, cfg: HomolConfig): void {
  const w = cfg.weights;
  r.riskScore = Math.min(100, r.anomalies.reduce((s, a) => s + w[a.severity], 0));
  const has = (s: Severity) => r.anomalies.some((a) => a.severity === s);
  let risk: RiskLevel = 'FAIBLE';
  if (has('critique') || r.riskScore >= cfg.thresholds.critique) risk = 'CRITIQUE';
  else if (has('rouge') || has('doublon') || r.riskScore >= cfg.thresholds.eleve) risk = 'ELEVE';
  else if (r.riskScore >= cfg.thresholds.moyen) risk = 'MOYEN';
  r.risk = risk;
  const order: Record<Severity, number> = { critique: 0, rouge: 1, doublon: 2, orange: 3, info: 4 };
  r.anomalies.sort((a, b) => order[a.severity] - order[b.severity]);
  const recs = [...new Set(r.anomalies.map((a) => a.recommendation))];
  if (risk === 'FAIBLE') recs.push('Dossier prêt pour instruction : aucune anomalie bloquante détectée.');
  if (risk === 'CRITIQUE') recs.unshift('Analyse approfondie prioritaire : ne pas poursuivre l’instruction avant régularisation.');
  r.recommendations = recs;
  const f = r.fields;
  const eq = [f.marque.value, f.modele.value].filter(Boolean).join(' ') || r.name;
  const present = r.pieces.filter((p) => p.present).length;
  r.summary =
    `${eq}${f.technologie.value ? ` (${f.technologie.value})` : ''} : ${present} pièce(s) obligatoire(s) sur ${r.pieces.length} reçue(s), ` +
    `${r.anomalies.filter((a) => a.severity !== 'info').length} anomalie(s), risque ${RISK_LABEL[risk].toLowerCase()}.`;
}

/** Analyse tous les dossiers : extraction, pièces, incohérences, doublons, risque. */
export function analyzeDossiers(dossiers: RawDossier[], registry: RegistryEntry[], config: HomolConfig = DEFAULT_HOMOL_CONFIG, today = todayIso(), ai: Record<string, Partial<AnnexeData>> = {}, local: Record<string, Partial<AnnexeData>> = {}, manual: Record<string, Partial<AnnexeData>> = {}): HomolAnalysis {
  const done = dossiers.map((d) => analyzeOne(d, config, today, ai[d.id], local[d.id], manual[d.id]));
  const results = done.map((d) => d.result);

  if (config.enabled.doublons) {
    results.forEach((r, i) => {
      const hits: DuplicateHit[] = [];
      const mk = normKey(r.fields.marque.value);
      const mo = normKey(r.fields.modele.value);
      const certRefs = done[i].exts.flatMap((e) => e.certificats.map((c) => c.reference).filter((x) => x !== 'CE').map(normKey));
      // Autres dossiers de la session
      results.forEach((o, j) => {
        if (j === i) return;
        const omo = normKey(o.fields.modele.value);
        const sameModel = mo && omo === mo && (!mk || !normKey(o.fields.marque.value) || normKey(o.fields.marque.value) === mk);
        const oRefs = done[j].exts.flatMap((e) => e.certificats.map((c) => c.reference).filter((x) => x !== 'CE').map(normKey));
        const sameCert = certRefs.some((c) => c && oRefs.includes(c));
        if (sameModel || sameCert) hits.push({ type: 'DEMANDE', with: o.name, detail: sameModel ? `Même modèle (${o.fields.modele.value}) déjà présent dans le dossier « ${o.name} ».` : `Même référence de certificat que le dossier « ${o.name} ».` });
      });
      // Registre des équipements homologués
      if (mo) {
        for (const e of registry) {
          if (e.owner === r.id) continue;
          const brandOk = !mk || !e.marque || normKey(e.marque) === mk;
          if (e.key === mo && brandOk) hits.push({ type: 'HOMOLOGUE', with: `${e.marque} ${e.modele}`.trim(), detail: `Modèle déjà homologué${e.reference ? ` (${e.reference}` : ''}${e.date ? `, ${e.date.slice(0, 10)}` : ''}${e.reference ? ')' : ''}.` });
          else if (e.key !== mo && brandOk && mo.length >= 5 && e.key.length >= 5 && editDistance(mo, e.key) <= config.fuzzyDistance) {
            hits.push({ type: 'PROCHE', with: `${e.marque} ${e.modele}`.trim(), detail: `Référence proche de « ${e.modele} »${e.reference ? ` déjà homologué (${e.reference})` : ' déjà homologué'}.` });
          }
        }
      }
      for (const c of certRefs) {
        const e = registry.find((x) => x.owner !== r.id && x.reference && normKey(x.reference) === c);
        if (e && !hits.some((h) => h.type === 'HOMOLOGUE' && h.with.includes(e.modele))) hits.push({ type: 'HOMOLOGUE', with: `${e.marque} ${e.modele}`.trim(), detail: `Référence ${e.reference} déjà enregistrée.` });
      }
      r.duplicates = hits;
      for (const h of hits) {
        if (h.type === 'HOMOLOGUE') r.anomalies.push(make('DOUBLON_HOMOLOGUE', 'doublon', 'Modèle déjà homologué', h.detail, []));
        else if (h.type === 'DEMANDE') r.anomalies.push(make('DOUBLON_DEMANDE', 'doublon', 'Demande déjà enregistrée', h.detail, []));
        else r.anomalies.push(make('REFERENCE_PROCHE', 'orange', 'Référence proche d’un équipement homologué', h.detail, []));
      }
    });
  }
  results.forEach((r) => finalize(r, config));
  // File de priorité : le risque d'abord, le score ensuite.
  const rank: Record<RiskLevel, number> = { CRITIQUE: 0, ELEVE: 1, MOYEN: 2, FAIBLE: 3 };
  results.sort((a, b) => rank[a.risk] - rank[b.risk] || b.riskScore - a.riskScore);
  return { config, results, summary: summarize(results, dossiers), createdAt: new Date().toISOString() };
}

function summarize(results: DossierResult[], raw: RawDossier[]): HomolSummary {
  const parRisque: Record<RiskLevel, number> = { CRITIQUE: 0, ELEVE: 0, MOYEN: 0, FAIBLE: 0 };
  const parSeverite: Record<Severity, number> = { critique: 0, rouge: 0, doublon: 0, orange: 0, info: 0 };
  let manquantes = 0;
  let incomplets = 0;
  let extracted = 0;
  results.forEach((r) => {
    parRisque[r.risk]++;
    r.anomalies.forEach((a) => parSeverite[a.severity]++);
    const miss = r.pieces.filter((p) => p.required && !p.present).length;
    manquantes += miss;
    if (miss) incomplets++;
    extracted += r.extracted;
  });
  return {
    dossiers: results.length,
    documents: raw.reduce((s, d) => s + d.documents.length, 0),
    parRisque,
    piecesManquantes: manquantes,
    dossiersIncomplets: incomplets,
    doublons: results.filter((r) => r.duplicates.length).length,
    anomalies: results.reduce((s, r) => s + r.anomalies.length, 0),
    parSeverite,
    tauxExtraction: results.length ? Math.round((extracted / (results.length * FIELD_KEYS.length)) * 1000) / 10 : 0,
    msMoyen: results.length ? Math.round(results.reduce((s, r) => s + r.ms, 0) / results.length) : 0,
  };
}
