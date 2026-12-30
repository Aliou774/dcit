/** Profils des agents ARTP, choisis à l'inscription et enregistrés dans Firestore (`agents/{uid}.role`). */
export type Role = 'CONTROLE' | 'QOS' | 'HOMOLOGATION' | 'DIRECTEUR';

export const ROLES: Role[] = ['CONTROLE', 'QOS', 'HOMOLOGATION', 'DIRECTEUR'];

/** Fonctions proposées à l'inscription (premier choix libre) ; tout changement ultérieur exige l'accord de l'administrateur. */
export const SELF_ROLES: Role[] = ['CONTROLE', 'QOS', 'HOMOLOGATION', 'DIRECTEUR'];

export const ROLE_LABEL: Record<Role, string> = {
  CONTROLE: 'Agent de contrôle',
  QOS: 'Agent QoS/QoE',
  HOMOLOGATION: 'Agent Homologation',
  DIRECTEUR: 'Directeur de département',
};

/** Fonctionnalités soumises à un contrôle d'accès. */
export type Feature = 'fh' | 'homologation' | 'interf' | 'interfWrite' | 'qos' | 'rpi';

/**
 * Tous les agents voient et utilisent tous les modules ; la fonction sert aux notifications
 * (plaintes → agents de contrôle, PV → agents QoS/QoE). Restreindre un module = retirer des rôles ci-dessous.
 * Ancienne matrice :
 *  - Agent de contrôle : faisceaux hertziens, interférences (plaintes, PV, analyse du spectre) ;
 *  - Agent QoS/QoE : module QoS/QoE + consultation des interférences (tableau de bord, registre, carte, statistiques) ;
 *  - Agent Homologation : module Homologation ;
 *  - Directeur de département : tous les modules.
 */
export const ACCESS: Record<Feature, Role[]> = {
  fh: ROLES,
  homologation: ROLES,
  interf: ROLES,
  interfWrite: ROLES,
  qos: ROLES,
  rpi: ROLES,
};

export const isRole = (v: unknown): v is Role => typeof v === 'string' && (ROLES as string[]).includes(v);
