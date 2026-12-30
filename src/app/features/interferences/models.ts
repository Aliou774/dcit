/** Modèles du module « Traitement des interférences ». */

export type EquipType = 'REPETEUR_MOBILE' | 'AMPLI_TV' | 'RECEPTEUR_CATV' | 'AUTRE';
export const EQUIP_LABEL: Record<EquipType, string> = {
  REPETEUR_MOBILE: 'Répéteur mobile', AMPLI_TV: 'Amplificateur TV / Booster TV', RECEPTEUR_CATV: 'Récepteur optique CATV', AUTRE: 'Autre équipement',
};
export const EQUIP_SHORT: Record<EquipType, string> = { REPETEUR_MOBILE: 'Répéteur mobile', AMPLI_TV: 'Booster TV', RECEPTEUR_CATV: 'Récepteur CATV', AUTRE: 'Autre' };

export type Statut = 'ACTIF' | 'ETEINT';
export type PuissanceUnit = 'W' | 'mW' | 'dBm';

export interface EquipLine {
  /** Rôle principal (premier rôle coché), conservé pour les anciens PV. */
  type: EquipType;
  /** Rôles cumulés de l'équipement (répéteur, booster TV…). */
  types?: EquipType[];
  autre: string;
  designation: string;
  nombre: number;
  puissance: number | null;
  puissanceUnit: PuissanceUnit;
  /** Fréquence(s) telles que saisies (ex. « 900, 1800 MHz »). */
  frequences: string;
  /** Fréquences en MHz extraites du texte saisi (statistiques). */
  freqMHz: number[];
  lon: number | null;
  lat: number | null;
  /** Altitude du site (m) et hauteur de l'antenne (m). */
  altitude: number | null;
  hauteur: number | null;
  statut: Statut;
  observation: string;
}

export type Raison = 'INDOOR' | 'DATA' | 'APPEL' | 'COUPURE' | 'AUTRE_QOS' | 'AUTRE';
export const RAISON_LABEL: Record<Raison, string> = {
  INDOOR: 'Défaut de couverture indoor', DATA: 'Service de données mobiles indisponible', APPEL: 'Réception / émission d’appel impossible', COUPURE: 'Coupure d’appels', AUTRE_QOS: 'Autre problème de qualité de service des opérateurs', AUTRE: 'Autres',
};

/** Raisons qui affectent les services des opérateurs (appels, données, couverture) : seuls ces PV sont transmis à l’équipe QoS/QoE. */
export const RAISONS_QOS: Raison[] = ['INDOOR', 'DATA', 'APPEL', 'COUPURE', 'AUTRE_QOS'];
export const concerneQos = (d: { raisons: Raison[] }): boolean => d.raisons.some((r) => RAISONS_QOS.includes(r));

export const OPERATEURS = ['Sonatel', 'Yas (ex Free)', 'Expresso'] as const;

export interface Demantelement {
  id: string;
  numero: string;
  /** Libellé choisi par l'agent à l'enregistrement. */
  libelle?: string;
  createdAt: string;
  uid: string;
  ownerName: string;
  ownerEmail: string;
  raisonSociale: string;
  adresse: string;
  prenomNom: string;
  telephone: string;
  email: string;
  equipements: EquipLine[];
  raisons: Raison[];
  raisonAutre: string;
  installation: string;
  operateurs: string[];
  operateurAutre: string;
  faitA: string;
  /** Date du démantèlement au format AAAA-MM-JJ. */
  faitLe: string;
  agents: string[];
  concerne: string;
  /** Signature électronique (PNG en data-URL) de la personne concernée. */
  signatureConcerne?: string;
  /** Agents ARTP signataires, avec leur signature électronique (PNG en data-URL). */
  signataires?: { nom: string; signature: string }[];
  /** Plainte à l'origine de l'intervention (traçabilité plainte → PV). */
  plainteId?: string;
  plainteNumero?: string;
  zone: string;
  lat: number | null;
  lon: number | null;
  /** Secteur d'activité déduit de la raison sociale. */
  secteur: string;
  notes: string;
}

export function emptyLine(): EquipLine {
  return { type: 'REPETEUR_MOBILE', types: ['REPETEUR_MOBILE'], autre: '', designation: '', nombre: 1, puissance: null, puissanceUnit: 'dBm', frequences: '', freqMHz: [], lon: null, lat: null, altitude: null, hauteur: null, statut: 'ETEINT', observation: 'Appareil confisqué et mis sous scellé' };
}

export function totalEquipements(d: Demantelement): number {
  return d.equipements.reduce((s, e) => s + (e.nombre || 0), 0);
}

/** Rôles d'un équipement (compatible avec les PV saisis avant l'ajout des rôles multiples). */
export const typesOf = (e: EquipLine): EquipType[] => (e.types && e.types.length ? e.types : [e.type]);

// ------------------------------------------------------------------ plaintes de brouillage

export type PlainteStatut = 'NOUVELLE' | 'EN_COURS' | 'PV_ETABLI';
export const PLAINTE_LABEL: Record<PlainteStatut, string> = { NOUVELLE: 'Nouvelle', EN_COURS: 'Intervention en cours', PV_ETABLI: 'PV établi' };

/** Plainte relative à des interférences, saisie par un agent habilité dès réception à l'ARTP. */
export interface Plainte {
  /** Libellé choisi par l'agent à l'enregistrement. */
  libelle?: string;
  id: string;
  numero: string;
  createdAt: string;
  uid: string;
  ownerName: string;
  ownerEmail: string;
  /** Opérateur ou structure qui se plaint. */
  structure: string;
  localite: string;
  adresse: string;
  lat: number | null;
  lon: number | null;
  zone: string;
  description: string;
  /** Informations complémentaires utiles au traitement. */
  dateConstat: string;
  frequence: string;
  stationConcernee: string;
  contactNom: string;
  contactTel: string;
  contactEmail: string;
  complements: string;
  statut: PlainteStatut;
  /** PV de démantèlement établis suite à la plainte. */
  pvIds: string[];
  priseEnChargePar?: string;
  /** E-mail envoyé aux agents de contrôle : nombre de destinataires. */
  notifies?: number;
}
