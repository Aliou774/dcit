/** Modèles du POC « Surveillance et détection d'anomalies sur les liaisons FH » (cahier des charges, modules 1 à 6). */

export type PocStatus = 'CONFORME' | 'ACCEPTABLE' | 'A_SURVEILLER' | 'NON_CONFORME';
export type DuplicateStatus = 'CONFIRME' | 'PROBABLE' | 'AUCUN';
export type AlertSeverity = 'critique' | 'moyenne' | 'info';
export type AlertType = 'DOUBLON' | 'COMMENTAIRE' | 'DONNEES';

export type CommentCategory =
  | 'DONNEES_MANQUANTES'
  | 'ERREUR_GPS'
  | 'ERREUR_DOUBLON'
  | 'SITE_INEXISTANT'
  | 'FREQUENCE_INCORRECTE'
  | 'LIAISON_HORS_SERVICE'
  | 'SITE_MIGRE_FO'
  | 'AUCUNE_ANOMALIE'
  | 'AUTRE';

export const COMMENT_CATEGORY_LABEL: Record<CommentCategory, string> = {
  DONNEES_MANQUANTES: 'Données manquantes',
  ERREUR_GPS: 'Erreur GPS',
  ERREUR_DOUBLON: 'Erreur doublon',
  SITE_INEXISTANT: 'Site inexistant',
  FREQUENCE_INCORRECTE: 'Fréquence incorrecte',
  LIAISON_HORS_SERVICE: 'Liaison hors service',
  SITE_MIGRE_FO: 'Site migré sur la fibre',
  AUCUNE_ANOMALIE: 'Aucune anomalie',
  AUTRE: 'Non classé',
};

export const PocStatusMeta: Record<PocStatus, { label: string; tone: string }> = {
  CONFORME: { label: 'Conforme', tone: 'ok' },
  ACCEPTABLE: { label: 'Acceptable', tone: 'lb' },
  A_SURVEILLER: { label: 'À surveiller', tone: 'freq' },
  NON_CONFORME: { label: 'Non conforme', tone: 'both' },
};

export interface PocConfig {
  country: { minLat: number; maxLat: number; minLon: number; maxLon: number };
  /** Distance maximale plausible d'une liaison (km). */
  maxLinkKm: number;
  /** Distance A-B en dessous de laquelle les deux sites ont les mêmes coordonnées (mètres). */
  minLinkMeters: number;
  /** Deux sites distincts à moins de cette distance partagent les mêmes coordonnées (mètres). */
  sameGpsMeters: number;
  /** Un même site avec des coordonnées qui s'écartent de plus de cette distance est incohérent (mètres). */
  siteConflictMeters: number;
  /** Doublon probable : distance maximale entre extrémités (mètres). */
  probableMeters: number;
  /** Doublon probable : écart maximal de fréquence (MHz). */
  probableFreqMhz: number;
  /** Confiance minimale pour qu'un commentaire compte (0 à 1). */
  commentMinConfidence: number;
  weights: {
    doublonConfirme: number;
    doublonProbable: number;
    commentaire: number;
    donneesManquantes: number;
  };
  enabled: {
    doublon: boolean;
    commentaire: boolean;
    donneesManquantes: boolean;
  };
  /** Seuils de statut : score ≥ conforme → Conforme, etc. */
  bands: { conforme: number; acceptable: number; surveiller: number };
}

export const DEFAULT_POC_CONFIG: PocConfig = {
  country: { minLat: 12.0, maxLat: 16.8, minLon: -17.8, maxLon: -11.3 },
  maxLinkKm: 100,
  minLinkMeters: 50,
  sameGpsMeters: 30,
  siteConflictMeters: 300,
  probableMeters: 150,
  probableFreqMhz: 7,
  commentMinConfidence: 0.6,
  weights: {
    doublonConfirme: 20,
    doublonProbable: 10,
    commentaire: 15,
    donneesManquantes: 15,
  },
  enabled: { doublon: true, commentaire: true, donneesManquantes: true },
  bands: { conforme: 90, acceptable: 70, surveiller: 50 },
};

/** Ligne du fichier FH après lecture et nettoyage. */
/** Origine d'une coordonnée : fichier importé, autre ligne du même import (registre) ou référentiel mémorisé des sites. */
export type CoordSource = 'fichier' | 'registre' | 'référentiel' | null;

export interface PocRecord {
  /** Position dans l'ensemble des fichiers importés (1, 2, 3…). */
  n: number;
  fileName: string;
  row: number;
  /** Identifiant affiché : Id Liaison du fichier, sinon FH001, FH002… */
  id: string;
  operator: string;
  region: string;
  siteIdA: string;
  siteIdB: string;
  nomA: string;
  nomB: string;
  keyA: string;
  keyB: string;
  latA: number | null;
  lonA: number | null;
  latB: number | null;
  lonB: number | null;
  /** Origine des coordonnées de B (et de A le cas échéant) : fichier ou registre des sites. */
  coordSource: { A: CoordSource; B: CoordSource };
  coordRaw: { latA: string; lonA: string; latB: string; lonB: string };
  coordNotes: string[];
  /** Coordonnées présentes mais illisibles. */
  coordInvalid: { A: boolean; B: boolean };
  txRaw: string;
  rxRaw: string;
  tx: number[];
  rx: number[];
  pol: string;
  comment: string;
  date: string;
}

export interface CommentAnalysis {
  text: string;
  category: CommentCategory;
  confidence: number;
  method: 'règles' | 'modèle' | 'règles + modèle';
  /** Toutes les catégories détectées, de la plus à la moins probable. */
  categories: { category: CommentCategory; confidence: number }[];
  critical: boolean;
  evidence: string[];
}

export interface Penalty {
  code: string;
  label: string;
  points: number;
  detail: string;
}

export interface PocAlert {
  type: AlertType;
  severity: AlertSeverity;
  message: string;
}

export interface PocResult {
  id: string;
  n: number;
  fileName: string;
  row: number;
  operator: string;
  region: string;
  siteIdA: string;
  siteIdB: string;
  nomA: string;
  nomB: string;
  latA: number | null;
  lonA: number | null;
  latB: number | null;
  lonB: number | null;
  coordSourceB: string;
  coordNotes: string[];
  tx: string;
  rx: string;
  pol: string;
  distanceKm: number | null;
  duplicate: DuplicateStatus;
  duplicateGroup: string;
  duplicateWith: string[];
  duplicateReason: string;
  comment: CommentAnalysis | null;
  missing: string[];
  penalties: Penalty[];
  /** Isolation Forest : score d'atypie 0-100, atypique ou non, priorité de vérification. */
  iaScore: number;
  iaAtypique: boolean;
  iaPriorite: 'CRITIQUE' | 'ELEVEE' | 'MOYENNE' | 'FAIBLE';
  iaMotif: string;
  score: number;
  status: PocStatus;
  alerts: PocAlert[];
}

export interface OperatorStat {
  operator: string;
  liaisons: number;
  scoreMoyen: number;
  conformes: number;
  anomalies: number;
}

export interface PocSummary {
  liaisons: number;
  operateurs: number;
  sites: number;
  /** Part des liaisons au statut Conforme (0 à 100). */
  tauxConformite: number;
  /** Part des liaisons Conforme ou Acceptable (0 à 100). */
  tauxAcceptable: number;
  scoreMoyen: number;
  /** Liaisons ayant au moins une alerte. */
  anomalies: number;
  alertes: number;
  alertesCritiques: number;
  doublonsConfirmes: number;
  doublonsProbables: number;
  commentairesAnalyses: number;
  commentairesCritiques: number;
  parStatut: Record<PocStatus, number>;
  /** Liaisons atypiques selon l'Isolation Forest, dont celles aussi en anomalie selon les règles. */
  atypiques: number;
  prioritesCritiques: number;
  alertesParType: Record<AlertType, number>;
  commentairesParCategorie: { category: CommentCategory; count: number }[];
  donneesManquantes: { label: string; count: number }[];
  histogramme: { label: string; value: number; tone: string }[];
  parOperateur: OperatorStat[];
  distanceMoyenneKm: number;
}

export interface ImportIssue {
  fileName: string;
  row: number;
  id: string;
  field: string;
  severity: 'erreur' | 'avertissement' | 'info';
  message: string;
}

export interface ImportColumn {
  key: string;
  label: string;
  required: boolean;
  found: boolean;
  header: string;
  filled: number;
  note?: string;
}

export interface ImportedFile {
  fileName: string;
  size: number;
  sheet: string;
  sheets: string[];
  operator: string;
  operatorColumn: boolean;
  totalRows: number;
  columns: ImportColumn[];
  /** Colonnes indispensables absentes du fichier. */
  blocking: string[];
  records: PocRecord[];
  issues: ImportIssue[];
}

export interface PocAnalysis {
  config: PocConfig;
  results: PocResult[];
  summary: PocSummary;
  files: { fileName: string; operator: string; rows: number }[];
  /** Champs absents de toutes les lignes (défaut du fichier, signalé une fois). */
  systemicMissing: string[];
  createdAt: string;
}
