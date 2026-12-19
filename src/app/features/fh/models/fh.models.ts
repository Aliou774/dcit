/** Statut d'une liaison FH mesurée sur le terrain, comparée à la base de l'ARTP. */
export type FhStatus =
  | 'CONFORME'
  | 'NC_FREQUENCE'
  | 'NC_LB'
  | 'NC_FREQUENCE_LB'
  | 'NON_TROUVEE'
  | 'NON_MESUREE'
  | 'COUPLE_ILLICITE'
  | 'RESILIEE';

/* Vocabulaire ARTP : NON_TROUVEE = « New Link » (mesurée, absente de la base) ; NON_MESUREE = « FH non trouvée » (Tx/Rx vides) ;
   RESILIEE = Tx/Rx marqués « R » ; COUPLE_ILLICITE = couple de fréquences additionnel non attribué sur une liaison dont un autre couple est conforme. */

/** Qualité du rapprochement d'un identifiant de site avec la base. */
export type IdQuality = 'exact' | 'corrige' | 'approche' | 'inconnu';

export type IdMatchMode = 'strict' | 'intelligent';

export interface FhStatusMeta {
  readonly status: FhStatus;
  readonly label: string;
  readonly short: string;
  readonly tone: 'ok' | 'freq' | 'lb' | 'both' | 'missing' | 'neutral';
}

export const FH_STATUS_META: Record<FhStatus, FhStatusMeta> = {
  CONFORME: { status: 'CONFORME', label: 'Conforme', short: 'Conforme', tone: 'ok' },
  NC_FREQUENCE: {
    status: 'NC_FREQUENCE',
    label: 'Non conforme en fréquence',
    short: 'NC fréquence',
    tone: 'freq',
  },
  NC_LB: {
    status: 'NC_LB',
    label: 'Non conforme en largeur de bande',
    short: 'NC largeur de bande',
    tone: 'lb',
  },
  NC_FREQUENCE_LB: {
    status: 'NC_FREQUENCE_LB',
    label: 'Non conforme en fréquence et largeur de bande',
    short: 'NC fréquence + LB',
    tone: 'both',
  },
  NON_TROUVEE: {
    status: 'NON_TROUVEE',
    label: 'New Link (absente de la base ARTP)',
    short: 'New Link',
    tone: 'missing',
  },
  NON_MESUREE: {
    status: 'NON_MESUREE',
    label: 'FH non trouvée (aucune fréquence relevée)',
    short: 'FH non trouvée',
    tone: 'neutral',
  },
  COUPLE_ILLICITE: {
    status: 'COUPLE_ILLICITE',
    label: 'Couple de fréquences additionnel illicite',
    short: 'Couple Freq Add illicite',
    tone: 'both',
  },
  RESILIEE: { status: 'RESILIEE', label: 'Résiliation', short: 'Résiliation', tone: 'neutral' },
};

export const NON_CONFORM_STATUSES: readonly FhStatus[] = ['NC_FREQUENCE', 'NC_LB', 'NC_FREQUENCE_LB'];

/** Une ligne de la base de données de l'ARTP (référence). */
export interface BaseLink {
  rowNumber: number;
  idLiaison: string;
  region: string;
  siteIdA: string;
  siteIdB: string;
  nomA: string;
  nomB: string;
  txRaw: string;
  rxRaw: string;
  lbRaw: string;
  tx: number[];
  rx: number[];
  lb: number[];
  comment: string;
  keyA: string;
  keyB: string;
  resiliee: boolean;
}

/** Une ligne mesurée sur le terrain (à vérifier). */
export interface FieldLink {
  rowNumber: number;
  region: string;
  siteIdA: string;
  siteIdB: string;
  nomA: string;
  nomB: string;
  txRaw: string;
  rxRaw: string;
  lbRaw: string;
  tx: number[];
  rx: number[];
  lb: number[];
  date: string;
  comment: string;
}

export interface FhResult {
  /** Numéro séquentiel dans le résultat. */
  n: number;
  fieldRow: number;
  region: string;
  siteIdA: string;
  siteIdB: string;
  nomA: string;
  nomB: string;
  tx: string;
  rx: string;
  lb: string;
  date: string;
  fieldComment: string;
  /** Identifiants de site utilisés pour la recherche (après normalisation). */
  keyA: string;
  keyB: string;
  idQuality: IdQuality;
  status: FhStatus;
  freqOk: boolean | null;
  lbOk: boolean | null;
  /** « direct » : Tx = Tx de la base ; « inverse » : Tx = Rx de la base (liaison vue de l'autre extrémité). */
  orientation: 'direct' | 'inverse' | null;
  baseRow: number | null;
  baseId: string;
  baseRegion: string;
  baseTx: string;
  baseRx: string;
  baseLb: string;
  baseComment: string;
  /** Nombre de lignes de la base pour cette paire de sites. */
  baseCandidates: number;
  doublonTerrain: boolean;
  detail: string;
  /** Analyse IA (Isolation Forest) : score d'atypie 0-100, atypique ou non, priorité de vérification. */
  iaScore?: number;
  iaAtypique?: boolean;
  iaPriorite?: 'CRITIQUE' | 'ELEVEE' | 'MOYENNE' | 'FAIBLE';
  iaMotif?: string;
}

export interface RegionStat {
  region: string;
  controlees: number;
  conformes: number;
  ncFrequence: number;
  ncLb: number;
  ncFrequenceLb: number;
  nonTrouvees: number;
  nonMesurees: number;
  couplesIllicites?: number;
  resiliationsTerrain?: number;
}

export interface FhSummary {
  /** Lignes de la base (liaisons planifiées). */
  planifiees: number;
  resiliees: number;
  /** Lignes du fichier de mesures terrain. */
  controlees: number;
  /** « New Link » : mesurées sur le terrain et absentes de la base ARTP. */
  nonTrouvees: number;
  /** « FH non trouvées » : lignes du terrain sans Tx/Rx. */
  nonMesurees: number;
  /** Couples de fréquences additionnels illicites. */
  couplesIllicites: number;
  /** Liaisons comparées à la base (conformes + non conformes) : base du taux de conformité. */
  evaluees?: number;
  /** Lignes du terrain marquées « R » (résiliations). */
  resiliationsTerrain: number;
  /** FH fonctionnelles : liaisons contrôlées hors résiliations et FH non trouvées. */
  fonctionnelles: number;
  conformes: number;
  nonConformes: number;
  ncFrequence: number;
  ncLb: number;
  ncFrequenceLb: number;
  /** Conformes / fonctionnelles, en pourcentage (0 à 100). */
  tauxConformite: number;
  doublonsTerrain: number;
  idsCorriges: number;
  idsApproches: number;
  /** Lignes de la base dont la paire de sites n'apparaît dans aucune mesure. */
  baseNonControlees: number;
  parRegion: RegionStat[];
}

export interface FhAnalysisOptions {
  idMatch: IdMatchMode;
  /** Écart de fréquence toléré, en MHz (0 = égalité stricte). */
  toleranceMhz: number;
}

export const DEFAULT_OPTIONS: FhAnalysisOptions = { idMatch: 'intelligent', toleranceMhz: 0 };

export interface FhAnalysis {
  options: FhAnalysisOptions;
  results: FhResult[];
  summary: FhSummary;
  baseFileName: string;
  fieldFileName: string;
  createdAt: string;
}
