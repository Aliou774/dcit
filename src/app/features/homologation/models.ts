/** Modèles du POC Homologation : analyse assistée des dossiers d'homologation d'équipements. */

export type DocKind = 'FORMULAIRE' | 'FICHE_TECHNIQUE' | 'CERTIFICAT' | 'RAPPORT_TEST' | 'AUTRE';

export const DOC_KIND_LABEL: Record<DocKind, string> = {
  FORMULAIRE: "Formulaire d'homologation",
  FICHE_TECHNIQUE: 'Fiche technique',
  CERTIFICAT: 'Certificat international',
  RAPPORT_TEST: 'Rapport de test',
  AUTRE: 'Autre document',
};

export type FieldKey = 'marque' | 'modele' | 'technologie' | 'bandes' | 'puissance' | 'certificat' | 'fabricant';
export const FIELD_KEYS: FieldKey[] = ['marque', 'modele', 'technologie', 'bandes', 'puissance', 'certificat', 'fabricant'];
export const FIELD_LABEL: Record<FieldKey, string> = {
  marque: 'Marque',
  modele: 'Modèle',
  technologie: 'Technologie',
  bandes: 'Bandes de fréquence',
  puissance: 'Puissance',
  certificat: 'Référence certificat',
  fabricant: 'Fabricant',
};

/** Document lu : texte extrait et indices techniques. */
export interface RawDocument {
  name: string;
  path: string;
  format: 'pdf' | 'docx' | 'txt' | 'autre';
  size: number;
  text: string;
  pages: number;
  /** Champs de signature numérique trouvés (PDF). */
  signatureFields: number;
  /** Images intégrées (Word) : une signature manuscrite scannée en fait partie. */
  images: number;
  /** PDF scanné ou vide : aucun texte exploitable sans OCR. */
  scanned: boolean;
  error?: string;
}

export interface RawDossier {
  id: string;
  name: string;
  origin: string;
  documents: RawDocument[];
  /** Temps de lecture des fichiers (ms). */
  ingestMs: number;
}

export interface CertRef {
  type: 'CE' | 'FCC' | 'IC' | 'CB' | 'AUTRE';
  reference: string;
}

export type SignatureState = 'PRESENTE' | 'VIDE' | 'ABSENTE' | 'NUMERIQUE';

export interface DatedItem {
  role: 'emission' | 'expiration' | 'demande' | 'essai' | 'signature' | 'autre';
  iso: string;
  label: string;
}

/** Fiche « annexe » : caractéristiques radioélectriques relevées dans les documents. */
export interface AnnexeData {
  designation: string;
  marque: string;
  modele: string;
  /** Variantes du modèle citées (ex. T6-TV, T6-RV, T6-TRV). */
  modeles: string[];
  constructeur: string;
  paysConstructeur: string;
  technologies: { technologie: string; bandes: string }[];
  /** Plages en MHz (« 112-156 ») pour les comparaisons. */
  plagesMhz: string[];
  espacement: string;
  modulation: string;
  typeAntenne: string;
  gainAntenne: string;
  puissance: string;
  normes: { emc: string[]; spectre: string[]; sante: string[]; autres: string[] };
  numeroAgrement: string;
  dateDemande: string;
  demandeur: { nom: string; fonction: string; societe: string; adresse: string; email: string; telephone: string; mandataire?: boolean };
}

export type AnnexeKey = 'designation' | 'marque' | 'modele' | 'constructeur' | 'paysConstructeur' | 'technologies' | 'espacement' | 'modulation' | 'typeAntenne' | 'gainAntenne' | 'puissance' | 'normes' | 'numeroAgrement' | 'dateDemande' | 'demandeur';

/** Annexe fusionnée d'un dossier : valeur retenue + document source de chaque rubrique. */
export interface AnnexeResult extends AnnexeData {
  sources: Partial<Record<AnnexeKey, string>>;
  /** Valeurs techniques différentes selon les documents (puissance, gain) : la fiche du constructeur est retenue. */
  divergences?: { champ: string; valeurs: { doc: string; valeur: string }[] }[];
}

/** Ce qu'on lit dans UN document. */
export interface DocExtraction {
  doc: string;
  kind: DocKind;
  marque: string;
  modele: string;
  fabricant: string;
  demandeur: string;
  serie: string;
  technologies: string[];
  /** Bandes en MHz, normalisées ("700", "2400-2483.5"). */
  bandes: string[];
  /** Désignations de bandes (B20, n78…). */
  bandLabels: string[];
  /** Puissances en dBm. */
  puissances: number[];
  puissanceTexte: string[];
  certificats: CertRef[];
  dates: DatedItem[];
  signature: SignatureState;
  annexe: AnnexeData;
}

export type Severity = 'critique' | 'rouge' | 'doublon' | 'orange' | 'info';
export const SEVERITY_LABEL: Record<Severity, string> = {
  critique: 'Alerte critique',
  rouge: 'Alerte rouge',
  doublon: 'Alerte doublon',
  orange: 'À vérifier',
  info: 'Information',
};
export const SEVERITY_TONE: Record<Severity, string> = {
  critique: 'both',
  rouge: 'both',
  doublon: 'lb',
  orange: 'freq',
  info: 'neutral',
};

export type RuleCode =
  | 'PIECE_FORMULAIRE' | 'PIECE_FICHE' | 'PIECE_CERTIFICAT' | 'PIECE_RAPPORT'
  | 'SIGNATURE' | 'CERT_EXPIRE' | 'CERT_EXPIRE_BIENTOT'
  | 'MODELE_DIFFERENT' | 'MARQUE_DIFFERENTE' | 'FABRICANT_DIFFERENT' | 'SERIE_INCOHERENTE'
  | 'BANDE_ABSENTE' | 'BANDES_DIFFERENTES' | 'PUISSANCE_ECART' | 'TECHNO_DIFFERENTE'
  | 'DATES' | 'EXTRACTION' | 'DOCUMENT_ILLISIBLE'
  | 'DOUBLON_HOMOLOGUE' | 'DOUBLON_DEMANDE' | 'REFERENCE_PROCHE';

export interface Anomaly {
  code: RuleCode;
  severity: Severity;
  title: string;
  message: string;
  docs: string[];
  recommendation: string;
}

export interface FieldResult {
  key: FieldKey;
  /** Valeur retenue (la plus fiable) ; vide si non trouvée. */
  value: string;
  found: boolean;
  /** Une valeur par document où le champ a été lu. */
  sources: { doc: string; kind: DocKind; value: string }[];
  conflict: boolean;
}

export interface PieceStatus {
  kind: DocKind;
  label: string;
  required: boolean;
  present: boolean;
  docs: string[];
}

export type RiskLevel = 'CRITIQUE' | 'ELEVE' | 'MOYEN' | 'FAIBLE';
export const RISK_LABEL: Record<RiskLevel, string> = { CRITIQUE: 'Critique', ELEVE: 'Élevé', MOYEN: 'Moyen', FAIBLE: 'Faible' };
export const RISK_TONE: Record<RiskLevel, string> = { CRITIQUE: 'both', ELEVE: 'both', MOYEN: 'freq', FAIBLE: 'ok' };

export interface DuplicateHit {
  type: 'HOMOLOGUE' | 'DEMANDE' | 'PROCHE';
  /** Dossier de la session ou ligne du registre. */
  with: string;
  detail: string;
}

export interface DossierResult {
  id: string;
  name: string;
  documents: { name: string; kind: DocKind; pages: number; signature: SignatureState; scanned: boolean; error?: string }[];
  pieces: PieceStatus[];
  fields: Record<FieldKey, FieldResult>;
  serie: string;
  demandeur: string;
  dateDemande: string;
  anomalies: Anomaly[];
  duplicates: DuplicateHit[];
  risk: RiskLevel;
  /** 0 à 100 : sert à classer les dossiers. */
  riskScore: number;
  recommendations: string[];
  annexe: AnnexeResult;
  /** Champs extraits sur 7. */
  extracted: number;
  summary: string;
  /** Temps de lecture + d'analyse (ms). */
  ms: number;
}

export interface RegistryEntry {
  marque: string;
  modele: string;
  reference: string;
  date: string;
  fabricant: string;
  /** Pour les doublons : normalisés. */
  key: string;
  /** Dossier de la session qui a enregistré cet équipement (il ne compte pas comme doublon de lui-même). */
  owner?: string;
}

export interface HomolConfig {
  required: { formulaire: boolean; fiche: boolean; certificat: boolean; rapport: boolean };
  signatureRequired: boolean;
  /** Alerte quand un certificat expire dans moins de N jours. */
  expiryWarnDays: number;
  /** Écart de puissance toléré entre documents (dB). */
  powerToleranceDb: number;
  /** Distance d'édition maximale pour une référence « proche ». */
  fuzzyDistance: number;
  enabled: { coherence: boolean; dates: boolean; doublons: boolean };
  weights: { critique: number; rouge: number; doublon: number; orange: number; info: number };
  /** Seuils de niveau de risque (score). */
  thresholds: { critique: number; eleve: number; moyen: number };
}

export const DEFAULT_HOMOL_CONFIG: HomolConfig = {
  required: { formulaire: true, fiche: true, certificat: true, rapport: true },
  signatureRequired: true,
  expiryWarnDays: 90,
  powerToleranceDb: 1.5,
  fuzzyDistance: 1,
  enabled: { coherence: true, dates: true, doublons: true },
  weights: { critique: 40, rouge: 30, doublon: 25, orange: 10, info: 2 },
  thresholds: { critique: 70, eleve: 40, moyen: 12 },
};

export interface HomolSummary {
  dossiers: number;
  documents: number;
  parRisque: Record<RiskLevel, number>;
  piecesManquantes: number;
  dossiersIncomplets: number;
  doublons: number;
  anomalies: number;
  parSeverite: Record<Severity, number>;
  tauxExtraction: number;
  msMoyen: number;
}

export interface HomolAnalysis {
  config: HomolConfig;
  results: DossierResult[];
  summary: HomolSummary;
  createdAt: string;
}

/** Équipement étudié et enregistré dans la base (Firestore, collection « homologations »). */
export interface EquipementRecord {
  id: string;
  /** Libellé choisi par l'agent à l'enregistrement. */
  libelle?: string;
  uid: string;
  savedBy: string;
  savedAtIso: string;
  marque: string;
  modele: string;
  modeles: string[];
  designation: string;
  constructeur: string;
  paysConstructeur: string;
  technologies: { technologie: string; bandes: string }[];
  espacement: string;
  modulation: string;
  typeAntenne: string;
  gainAntenne: string;
  puissance: string;
  normes: { emc: string[]; spectre: string[]; sante: string[]; autres: string[] };
  numeroAgrement: string;
  dateDemande: string;
  demandeur: { nom: string; fonction: string; societe: string; adresse: string; email: string; telephone: string };
  certificat: string;
  /** Numéro du certificat d'agrément délivré par l'ARTP (« 073501/AG/ER »), attribué à l'enregistrement. */
  numeroCertificat?: string;
  /** Date d'attribution du numéro (ISO). */
  dateCertificat?: string;
  risk: RiskLevel;
  riskScore: number;
  anomalies: { severity: Severity; title: string }[];
  documents: string[];
}
