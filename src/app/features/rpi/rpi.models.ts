/** Réseaux privés indépendants (RPI) : procès-verbaux de contrôle et de mise sous scellé (résiliation). */
export type RpiType = 'VSAT' | 'BLR' | 'PMR';
export type RpiKind = 'CONTROLE' | 'RESILIATION';
/** Catégories de la synthèse (rapport de campagne) : le PMR se subdivise en trois services. */
export type RpiCat = 'PMR_T' | 'PMR_M' | 'PMR_A' | 'VSAT' | 'BLR';
export type RpiStatut = 'CONFORME' | 'NON_CONFORME' | 'NON_FONCTIONNEL';

export const TYPE_LABEL: Record<RpiType, string> = { VSAT: 'VSAT', BLR: 'Boucle locale radio (BLR)', PMR: 'PMR' };
export const CATS: RpiCat[] = ['PMR_T', 'PMR_M', 'PMR_A', 'VSAT', 'BLR'];
export const CAT_LABEL: Record<RpiCat, string> = { PMR_T: 'PMR Terrestre', PMR_M: 'PMR Maritime', PMR_A: 'PMR Aéronautique', VSAT: 'VSAT', BLR: 'BLR' };
export const STATUT_LABEL: Record<RpiStatut, string> = { CONFORME: 'Fonctionnel conforme', NON_CONFORME: 'Fonctionnel non conforme', NON_FONCTIONNEL: 'Non fonctionnel' };
export const KIND_LABEL: Record<RpiKind, string> = { CONTROLE: 'PV de contrôle', RESILIATION: 'PV de résiliation (mise sous scellé)' };

export type Row = Record<string, string>;
export type Val = string | string[] | Row[];

export interface RpiPv {
  id: string;
  numero: string;
  /** Libellé choisi par l'agent à l'enregistrement. */
  libelle?: string;
  kind: RpiKind;
  type: RpiType;
  /** Catégorie de synthèse (PMR : choisie dans le formulaire). */
  cat: RpiCat;
  uid: string;
  ownerName: string;
  createdAt: string;
  updatedAt: string;
  datePv: string;
  raisonSociale: string;
  autorisation: string;
  statut: RpiStatut | '';
  lieu: string;
  data: Record<string, Val>;
}

export type Planning = Partial<Record<RpiCat, number>>;

export const catOf = (type: RpiType, data: Record<string, Val>): RpiCat => {
  if (type !== 'PMR') return type;
  const c = data['cat'];
  return c === 'PMR_M' || c === 'PMR_A' ? c : 'PMR_T';
};
