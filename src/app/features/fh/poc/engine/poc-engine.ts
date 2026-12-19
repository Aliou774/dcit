import {
  AlertSeverity,
  COMMENT_CATEGORY_LABEL,
  CommentAnalysis,
  DEFAULT_POC_CONFIG,
  ImportedFile,
  OperatorStat,
  Penalty,
  PocAlert,
  PocAnalysis,
  PocConfig,
  PocRecord,
  PocResult,
  PocStatus,
  PocSummary,
} from '../poc.models';
import { CRITICAL_CATEGORIES, CommentClassifier, defaultClassifier } from './comment-ai';
import { DuplicateInfo, detectDuplicates } from './duplicates';
import { distanceKm, inCountry } from './geo';
import { fillMedian, isolationForest, topDeviation } from '../../ai/isolation-forest';
import { priorityOf } from '../../ai/priority';
import { SiteInfo, resolveCoordinates } from './poc-sites';

const r1 = (n: number) => Math.round(n * 10) / 10;

export function statusFromScore(score: number, bands: PocConfig['bands']): PocStatus {
  if (score >= bands.conforme) return 'CONFORME';
  if (score >= bands.acceptable) return 'ACCEPTABLE';
  if (score >= bands.surveiller) return 'A_SURVEILLER';
  return 'NON_CONFORME';
}


export function missingFields(rec: PocRecord, skip: Set<string> = new Set()): string[] {
  const m: string[] = [];
  if (!rec.siteIdA) m.push('Site A');
  if (!rec.siteIdB) m.push('Site B');
  if (rec.latA === null || rec.lonA === null) m.push('Coordonnées A');
  if (rec.latB === null || rec.lonB === null) m.push('Coordonnées B');
  if (!rec.tx.length) m.push('Fréquence Tx');
  if (!rec.rx.length) m.push('Fréquence Rx');
  if (!rec.operator) m.push('Opérateur');
  return m.filter((x) => !skip.has(x));
}

const sev = (s: AlertSeverity) => s;

export function runPocAnalysis(
  files: ImportedFile[],
  config: PocConfig = DEFAULT_POC_CONFIG,
  classifier: CommentClassifier = defaultClassifier,
): PocAnalysis {
  // 1. Union des fichiers, identifiants et opérateurs
  let n = 0;
  const merged: PocRecord[] = [];
  for (const f of files) {
    for (const r of f.records) {
      n++;
      merged.push({ ...r, n, id: r.id || `FH${String(n).padStart(3, '0')}`, operator: r.operator || f.operator });
    }
  }
  // 2. Coordonnées complétées par le registre des sites
  const { records, registry } = resolveCoordinates(merged, config);
  // 3. Doublons
  const dups = detectDuplicates(records, config);
  // Champ absent de toutes les lignes : défaut du fichier (signalé une fois), pas de pénalité ligne par ligne.
  const systemicMissing = ['Opérateur', 'Fréquence Tx', 'Fréquence Rx', 'Coordonnées A', 'Coordonnées B'].filter(
    (f) => records.length > 0 && records.every((r) => missingFields(r).includes(f)),
  );
  const skip = new Set(systemicMissing);

  const results: PocResult[] = records.map((rec) => {
    const haveGeo = rec.latA !== null && rec.lonA !== null && rec.latB !== null && rec.lonB !== null;
    const dist = haveGeo ? distanceKm(rec.latA!, rec.lonA!, rec.latB!, rec.lonB!) : null;
    const dup: DuplicateInfo = dups.get(rec.n) ?? { status: 'AUCUN', group: '', with: [], reason: '' };

    let comment: CommentAnalysis | null = null;
    if (rec.comment.trim()) {
      comment = classifier.classify(rec.comment);
      comment.critical = CRITICAL_CATEGORIES.has(comment.category) && comment.confidence >= config.commentMinConfidence;
    }
    const missing = missingFields(rec, skip);

    // Score : 100 moins les pénalités activées
    const penalties: Penalty[] = [];
    const w = config.weights;
    const en = config.enabled;
    if (en.doublon && dup.status === 'CONFIRME' && w.doublonConfirme) penalties.push({ code: 'DOUBLON', label: 'Doublon confirmé', points: w.doublonConfirme, detail: dup.reason });
    if (en.doublon && dup.status === 'PROBABLE' && w.doublonProbable) penalties.push({ code: 'DOUBLON', label: 'Doublon probable', points: w.doublonProbable, detail: dup.reason });
    if (en.commentaire && comment?.critical && w.commentaire) penalties.push({ code: 'COMMENTAIRE', label: 'Commentaire critique', points: w.commentaire, detail: `${COMMENT_CATEGORY_LABEL[comment.category]} (${Math.round(comment.confidence * 100)} %)` });
    if (en.donneesManquantes && missing.length && w.donneesManquantes) penalties.push({ code: 'DONNEES', label: 'Données manquantes', points: w.donneesManquantes, detail: missing.join(', ') });
    const score = Math.max(0, 100 - penalties.reduce((s, p) => s + p.points, 0));

    // Alertes (indépendantes des pondérations)
    const alerts: PocAlert[] = [];
    if (dup.status === 'CONFIRME') alerts.push({ type: 'DOUBLON', severity: sev('critique'), message: `Doublon confirmé avec ${dup.with.join(', ')}` });
    if (dup.status === 'PROBABLE') alerts.push({ type: 'DOUBLON', severity: sev('moyenne'), message: `Doublon probable avec ${dup.with.join(', ')}` });
    if (comment && comment.critical) alerts.push({ type: 'COMMENTAIRE', severity: 'critique', message: `Commentaire : ${COMMENT_CATEGORY_LABEL[comment.category]} (${Math.round(comment.confidence * 100)} %)` });
    if (missing.length) alerts.push({ type: 'DONNEES', severity: 'moyenne', message: `Données manquantes : ${missing.join(', ')}` });

    return {
      id: rec.id,
      n: rec.n,
      fileName: rec.fileName,
      row: rec.row,
      operator: rec.operator,
      region: rec.region,
      siteIdA: rec.siteIdA,
      siteIdB: rec.siteIdB,
      nomA: rec.nomA,
      nomB: rec.nomB,
      latA: rec.latA,
      lonA: rec.lonA,
      latB: rec.latB,
      lonB: rec.lonB,
      coordSourceB: rec.coordSource.B ?? '',
      coordNotes: rec.coordNotes,
      tx: rec.txRaw,
      rx: rec.rxRaw,
      pol: rec.pol,
      distanceKm: dist === null ? null : Math.round(dist * 100) / 100,
      duplicate: dup.status,
      duplicateGroup: dup.group,
      duplicateWith: dup.with,
      duplicateReason: dup.reason,
      comment,
      missing,
      penalties,
      iaScore: 0,
      iaAtypique: false,
      iaPriorite: 'FAIBLE',
      iaMotif: '',
      score,
      status: statusFromScore(score, config.bands),
      alerts,
    };
  });

  enrichPocAi(results);

  return {
    config,
    results,
    summary: summarize(results, registry.size, config),
    files: files.map((f) => ({ fileName: f.fileName, operator: f.operator, rows: f.records.length })),
    systemicMissing,
    createdAt: new Date().toISOString(),
  };
}

const IA_FEATURES = ['distance', 'fréquence Tx', 'fréquence Rx', 'écart duplex'];

/** Isolation Forest sur les caractéristiques radio/géographiques : repère les liaisons inhabituelles pour le lot. */
export function enrichPocAi(results: PocResult[]): void {
  const first = (t: string) => {
    const m = /\d+(?:[.,]\d+)?/.exec(t ?? '');
    return m ? Number(m[0].replace(',', '.')) : NaN;
  };
  const raw = results.map((r) => {
    const tx = first(r.tx);
    const rx = first(r.rx);
    return [r.distanceKm ?? NaN, tx, rx, Math.abs(tx - rx)];
  });
  const X = fillMedian(raw);
  const ia = isolationForest(X);
  results.forEach((r, i) => {
    r.iaScore = Math.round(ia.score[i]);
    r.iaAtypique = ia.atypical[i];
    r.iaPriorite = priorityOf(r.status === 'NON_CONFORME' || r.status === 'A_SURVEILLER', r.iaAtypique);
    r.iaMotif = r.iaAtypique ? `Valeurs inhabituelles pour ce lot (surtout : ${topDeviation(X[i], X, IA_FEATURES)?.name ?? 'combinaison de valeurs'}).` : '';
  });
}

export function summarize(results: PocResult[], sites: number, config: PocConfig): PocSummary {
  const total = results.length;
  const pct = (n: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);
  const parStatut: Record<PocStatus, number> = { CONFORME: 0, ACCEPTABLE: 0, A_SURVEILLER: 0, NON_CONFORME: 0 };
  const alertesParType = { DOUBLON: 0, COMMENTAIRE: 0, DONNEES: 0 };
  const cats = new Map<string, number>();
  const missing = new Map<string, number>();
  const ops = new Map<string, { n: number; score: number; ok: number; anom: number }>();
  let alertes = 0;
  let critiques = 0;
  let anomalies = 0;
  let commentaires = 0;
  let commentairesCritiques = 0;
  let dupC = 0;
  let dupP = 0;
  let dsum = 0;
  let dn = 0;
  let scoreSum = 0;
  const bins = new Array<number>(10).fill(0);

  for (const r of results) {
    parStatut[r.status]++;
    scoreSum += r.score;
    bins[Math.min(9, Math.floor(r.score / 10))]++;
    if (r.alerts.length) anomalies++;
    for (const a of r.alerts) {
      alertes++;
      alertesParType[a.type]++;
      if (a.severity === 'critique') critiques++;
    }
    if (r.comment) {
      commentaires++;
      if (r.comment.critical) commentairesCritiques++;
      cats.set(r.comment.category, (cats.get(r.comment.category) ?? 0) + 1);
    }
    for (const m of r.missing) missing.set(m, (missing.get(m) ?? 0) + 1);
    if (r.duplicate === 'CONFIRME') dupC++;
    if (r.duplicate === 'PROBABLE') dupP++;
    if (r.distanceKm !== null) {
      dsum += r.distanceKm;
      dn++;
    }
    const key = r.operator || 'Non renseigné';
    const o = ops.get(key) ?? { n: 0, score: 0, ok: 0, anom: 0 };
    o.n++;
    o.score += r.score;
    if (r.status === 'CONFORME') o.ok++;
    if (r.alerts.length) o.anom++;
    ops.set(key, o);
  }

  const tones = ['both', 'both', 'both', 'both', 'both', 'freq', 'freq', 'lb', 'ok', 'ok'];
  const parOperateur: OperatorStat[] = [...ops.entries()]
    .map(([operator, o]) => ({ operator, liaisons: o.n, scoreMoyen: r1(o.score / o.n), conformes: o.ok, anomalies: o.anom }))
    .sort((a, b) => b.liaisons - a.liaisons);

  return {
    liaisons: total,
    operateurs: [...ops.keys()].filter((k) => k !== 'Non renseigné').length,
    sites,
    tauxConformite: pct(parStatut.CONFORME),
    tauxAcceptable: pct(parStatut.CONFORME + parStatut.ACCEPTABLE),
    scoreMoyen: total ? r1(scoreSum / total) : 0,
    anomalies,
    alertes,
    alertesCritiques: critiques,
    doublonsConfirmes: dupC,
    doublonsProbables: dupP,
    commentairesAnalyses: commentaires,
    commentairesCritiques,
    parStatut,
    atypiques: results.filter((r) => r.iaAtypique).length,
    prioritesCritiques: results.filter((r) => r.iaPriorite === 'CRITIQUE').length,
    alertesParType,
    commentairesParCategorie: [...cats.entries()].map(([category, count]) => ({ category: category as never, count })).sort((a, b) => b.count - a.count),
    donneesManquantes: [...missing.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
    histogramme: bins.map((value, i) => ({ label: i === 9 ? '90-100' : `${i * 10}-${i * 10 + 9}`, value, tone: tones[i] })),
    parOperateur,
    distanceMoyenneKm: dn ? r1(dsum / dn) : 0,
  };
}
