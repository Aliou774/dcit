import { Demantelement } from '../interferences/models';

export type SuiviStatut = 'EN_ATTENTE' | 'EN_COURS' | 'RESOLU' | 'CLOTURE';
export type Probleme = 'NON_EVALUE' | 'PERSISTE' | 'RESOLU';

export const STATUT_LABEL: Record<SuiviStatut, string> = { EN_ATTENTE: 'En attente de traitement', EN_COURS: 'En cours de traitement', RESOLU: 'Résolu — à clôturer', CLOTURE: 'Clôturé' };
export const PROBLEME_LABEL: Record<Probleme, string> = { NON_EVALUE: 'Non évalué', PERSISTE: 'Le problème persiste', RESOLU: 'Problème résolu' };

export interface Prelevement { id: string; date: string; agent: string; lieu: string; mesure: string; constat: string }
export interface JournalEntry { date: string; agent: string; texte: string }

/** Ticket de suivi QoS/QoE : un par PV de démantèlement reçu. Son identifiant est celui du PV. */
export interface Ticket {
  id: string;
  pvId: string;
  pvNumero: string;
  pvDate: string;
  zone: string;
  lat: number | null;
  lon: number | null;
  raisonSociale: string;
  operateurs: string[];
  equipements: number;
  createdAt: string;
  /** Agent de contrôle qui a établi le PV. */
  transmisPar: string;
  /** Vrai quand l'e-mail avec le PV en PDF est parti vers les agents QoS/QoE. */
  notifie: boolean;
  statut: SuiviStatut;
  probleme: Probleme;
  prelevements: Prelevement[];
  journal: JournalEntry[];
  agentUid?: string;
  agentName?: string;
  resoluAt?: string;
  clotureAt?: string;
  clotureBy?: string;
}

export function ticketFromPv(d: Demantelement, notifie: boolean): Ticket {
  return {
    id: d.id, pvId: d.id, pvNumero: d.numero, pvDate: d.faitLe, zone: d.zone, lat: d.lat, lon: d.lon, raisonSociale: d.raisonSociale,
    operateurs: [...d.operateurs, d.operateurAutre].filter(Boolean), equipements: d.equipements.reduce((s, e) => s + e.nombre, 0),
    createdAt: new Date().toISOString(), transmisPar: d.ownerName, notifie, statut: 'EN_ATTENTE', probleme: 'NON_EVALUE', prelevements: [], journal: [],
  };
}
