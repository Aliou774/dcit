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

export type Raison = 'INDOOR' | 'DATA' | 'APPEL' | 'COUPURE' | 'AUTRE';
export const RAISON_LABEL: Record<Raison, string> = {
  INDOOR: 'Défaut de couverture indoor', DATA: 'Service de données mobiles indisponible', APPEL: 'Réception / émission d’appel impossible', COUPURE: 'Coupure d’appels', AUTRE: 'Autres',
};

export const OPERATEURS = ['Sonatel', 'Yas (ex Free)', 'Expresso'] as const;

export interface Demantelement {
  id: string;
  numero: string;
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
  zone: string;
  lat: number | null;
  lon: number | null;
  /** Secteur d'activité déduit de la raison sociale. */
  secteur: string;
  notes: string;
}

export function emptyLine(): EquipLine {
  return { type: 'REPETEUR_MOBILE', types: ['REPETEUR_MOBILE'], autre: '', designation: '', nombre: 1, puissance: null, puissanceUnit: 'W', frequences: '', freqMHz: [], lon: null, lat: null, altitude: null, hauteur: null, statut: 'ETEINT', observation: 'Appareil confisqué et mis sous scellé' };
}

export function totalEquipements(d: Demantelement): number {
  return d.equipements.reduce((s, e) => s + (e.nombre || 0), 0);
}

/** Rôles d'un équipement (compatible avec les PV saisis avant l'ajout des rôles multiples). */
export const typesOf = (e: EquipLine): EquipType[] => (e.types && e.types.length ? e.types : [e.type]);
