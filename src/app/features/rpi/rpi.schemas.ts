import { RpiKind, RpiType } from './rpi.models';

/** Descriptions des formulaires, d'après les modèles papier de l'ARTP : le même schéma sert à la saisie et au PDF. */
export type FieldKind = 'text' | 'date' | 'textarea' | 'select' | 'radio' | 'checks' | 'lat' | 'lon';
export interface Opt { v: string; l: string }
export interface Field { key: string; label: string; kind?: FieldKind; s: number; options?: Opt[]; ph?: string; req?: boolean }
export interface Column { key: string; label: string; w: number }
export interface Section { title: string; fields?: Field[]; table?: { key: string; columns: Column[]; min: number; max: number } }
export interface FormDef { id: string; ref: string; title: string; created: string; updated: string; process: string; sections: Section[] }

const o = (...l: string[]): Opt[] => l.map((x) => ({ v: x, l: x }));
const STATUT: Opt[] = [{ v: 'CONFORME', l: 'Fonctionnel conforme' }, { v: 'NON_CONFORME', l: 'Fonctionnel non conforme' }, { v: 'NON_FONCTIONNEL', l: 'Non fonctionnel' }];
const result = (extra: Field[] = []): Section => ({
  title: 'Résultat du contrôle',
  fields: [
    { key: 'statut', label: 'État du réseau constaté', kind: 'select', s: 3, options: STATUT, req: true },
    ...extra,
    { key: 'commentaires', label: 'Commentaires', kind: 'textarea', s: 6 },
  ],
});
const signature: Section = { title: 'Signature', fields: [{ key: 'lieu', label: 'Fait à', s: 3 }, { key: 'datePv', label: 'Le', kind: 'date', s: 3, req: true }] };

const equip = (side: 'A' | 'B'): Section => ({
  title: `Caractéristiques équipement / antenne — extrémité ${side}`,
  fields: [
    { key: `marqueE${side}`, label: 'Marque équipement', s: 2 }, { key: `typeE${side}`, label: 'Type équipement', s: 2 }, { key: `p${side}`, label: 'Puissance (P)', s: 2 },
    { key: `marqueAnt${side}`, label: 'Marque antenne', s: 2 }, { key: `typeAnt${side}`, label: 'Type antenne', s: 2 }, { key: `hauteur${side}`, label: 'Hauteur', s: 2 },
    { key: `sensib${side}`, label: 'Sensibilité', s: 2 }, { key: `gain${side}`, label: 'Gain', s: 2 }, { key: `direct${side}`, label: 'Directivité', s: 2 },
  ],
});
const site = (side: 'A' | 'B'): Section => ({
  title: `Extrémité ${side}`,
  fields: [
    { key: `site${side}`, label: 'Nom du site', s: 3 }, { key: `adresse${side}`, label: 'Adresse du site', s: 3 },
    { key: `lat${side}`, label: 'Latitude', kind: 'lat', s: 2 }, { key: `lon${side}`, label: 'Longitude', kind: 'lon', s: 2 }, { key: `asml${side}`, label: 'ASML [m]', s: 2 },
  ],
});

const VSAT: FormDef = {
  id: 'VSAT', ref: 'R-CONCONF-cir-ENR/25-00', title: 'PROCÈS-VERBAL DE CONTRÔLE DE STATION VSAT', created: '11/03/2025', updated: 'néant', process: 'CONTRÔLE DE LA CONFORMITÉ',
  sections: [
    { title: 'Identification du permissionnaire', fields: [
      { key: 'raisonSociale', label: 'Raison sociale / personne morale (titre)', s: 6, req: true },
      { key: 'adresse', label: 'Adresse', s: 3 }, { key: 'bp', label: 'BP', s: 1 }, { key: 'ville', label: 'Ville', s: 2 },
      { key: 'telephone', label: 'Téléphone', s: 2 }, { key: 'contact', label: 'Contact technique (nom et tél.)', s: 2 }, { key: 'email', label: 'E-mail', s: 2 },
      { key: 'autorisation', label: 'N° de l’autorisation', s: 3 },
    ] },
    { title: 'Service et transmission', fields: [
      { key: 'typeService', label: 'Type de service', kind: 'checks', s: 2, options: o('Données', 'Images', 'Voix', 'Son') },
      { key: 'typeStation', label: 'Type de station', kind: 'radio', s: 2, options: o('Principale', 'Dépendante') },
      { key: 'typeTransmission', label: 'Type de transmission', kind: 'radio', s: 2, options: o('Émission', 'Réception', 'Émission et réception') },
    ] },
    { title: 'Station terrestre et équipement', fields: [
      { key: 'typeStationTerre', label: 'Type de station', s: 3 }, { key: 'exploitant', label: 'Nom de l’exploitant', s: 3 },
      { key: 'diametre', label: 'Diamètre d’antenne [m]', s: 3 }, { key: 'modem', label: 'Modem (marque et type)', s: 3 },
      { key: 'nomStation', label: 'Nom de la station', s: 3 }, { key: 'installateur', label: 'Raison sociale de l’installateur', s: 3 },
      { key: 'lon', label: 'Longitude', kind: 'lon', s: 3, ph: '17°18\'49.8"O ou -17.313833' }, { key: 'lat', label: 'Latitude', kind: 'lat', s: 3, ph: '14°44\'18.6"N ou 14.738500' },
    ] },
    { title: 'Station spatiale associée', fields: [
      { key: 'nomSpatiale', label: 'Nom de la station spatiale', s: 3 }, { key: 'exploitantSpatiale', label: 'Nom de l’exploitant', s: 3 },
      { key: 'administration', label: 'Administration responsable de la station spatiale associée', s: 6 },
      { key: 'elevMinGS', label: 'Angle d’élévation minimale (GS) [°]', s: 3 }, { key: 'longOrbitale', label: 'Longitude orbitale nominale (si GSO) [°] E/O', s: 3 },
      { key: 'azimutDe', label: 'Angle d’azimut (GSO) de [°]', s: 2 }, { key: 'azimutA', label: 'à [°]', s: 2 }, { key: 'azimut', label: 'Azimut', s: 2 },
      { key: 'elevation', label: 'Élévation', s: 3 }, { key: 'elevMinNGSO', label: 'Angle d’élévation minimale (NGSO) [°]', s: 3 },
    ] },
    { title: 'Caractéristiques d’émission de la station terrestre', fields: [
      { key: 'faisceauEm', label: 'Nom du faisceau du satellite', s: 3 }, { key: 'freqEm', label: 'Fréquence d’émission utilisée [MHz]', s: 3 },
      { key: 'emInf', label: 'Largeur de bande assignée : limite inférieure [MHz]', s: 3 }, { key: 'emSup', label: 'Limite supérieure [MHz]', s: 3 },
      { key: 'gain', label: 'Gain isotrope [dBi]', s: 2 }, { key: 'polar', label: 'Polarisation', s: 2 }, { key: 'puissance', label: 'Puissance totale en crête [dBW]', s: 2 },
      { key: 'debit', label: 'Débit [kbit/s]', s: 3 },
    ] },
    { title: 'Caractéristiques de réception de la station terrestre', fields: [
      { key: 'faisceauRx', label: 'Nom du faisceau du satellite', s: 3 }, { key: 'freqRx', label: 'Fréquence de réception utilisée [MHz]', s: 3 },
      { key: 'rxInf', label: 'Limite inférieure [MHz]', s: 3 }, { key: 'rxSup', label: 'Limite supérieure [MHz]', s: 3 },
    ] },
    result(), signature,
  ],
};

const BLR: FormDef = {
  id: 'BLR', ref: 'R-CONCONF-cir-ENR/01-00', title: 'FICHE DE CONTRÔLE BLR', created: '12/10/2023', updated: '25/03/2024', process: 'CONTRÔLE DE LA CONFORMITÉ',
  sections: [
    { title: 'Cadre administratif', fields: [
      { key: 'raisonSociale', label: 'Raison sociale / personne morale (titre)', s: 3, req: true }, { key: 'adresseTel', label: 'Adresse / tél.', s: 3 },
      { key: 'autorisation', label: 'N° d’autorisation', s: 2 }, { key: 'contact', label: 'Contact technique', s: 2 }, { key: 'contactTel', label: 'Tél. du contact', s: 2 },
      { key: 'contactEmail', label: 'E-mail du contact', s: 3 }, { key: 'installateur', label: 'Installateur', s: 3 },
      { key: 'installateurTel', label: 'Tél. de l’installateur', s: 3 }, { key: 'installateurEmail', label: 'E-mail de l’installateur', s: 3 },
    ] },
    site('A'), site('B'),
    { title: 'Liaison', fields: [
      { key: 'tx', label: 'Fréquence Tx [MHz]', s: 2 }, { key: 'rx', label: 'Fréquence Rx [MHz]', s: 2 }, { key: 'debit', label: 'Débit utilisé [Mbit/s]', s: 2 },
      { key: 'bande', label: 'Largeur de bande [MHz]', s: 2 }, { key: 'miseService', label: 'Date de mise en service', kind: 'date', s: 2 }, { key: 'nbLiaisons', label: 'Nombre de liaisons existantes (total)', s: 2 },
    ] },
    equip('A'), equip('B'), result(), signature,
  ],
};

const PMR: FormDef = {
  id: 'PMR', ref: 'R-CONCONF-cir-ENR/08-00', title: 'PROCÈS-VERBAL DE CONTRÔLE DE RÉSEAU PMR', created: '12/10/2023', updated: '25/03/2024', process: 'CONTRÔLE DE LA CONFORMITÉ',
  sections: [
    { title: 'I — Cadre administratif', fields: [
      { key: 'raisonSociale', label: 'Nom ou raison sociale', s: 6, req: true },
      { key: 'adresse', label: 'Adresse', s: 3 }, { key: 'bp', label: 'BP', s: 1 }, { key: 'ville', label: 'Ville', s: 2 },
      { key: 'telephone', label: 'Téléphone', s: 3 }, { key: 'contact', label: 'Contact du technicien', s: 3 },
    ] },
    { title: 'II — Description du réseau radioélectrique', fields: [
      { key: 'autorisation', label: 'N° et date de l’autorisation', s: 3 }, { key: 'cat', label: 'Service PMR', kind: 'select', s: 3, options: [{ v: 'PMR_T', l: 'PMR Terrestre' }, { v: 'PMR_M', l: 'PMR Maritime' }, { v: 'PMR_A', l: 'PMR Aéronautique' }] },
      { key: 'site', label: 'Site d’exploitation', s: 6 },
    ], table: { key: 'equipements', min: 4, max: 60, columns: [
      { key: 'nbr', label: 'Nbr', w: 0.6 }, { key: 'marque', label: 'Marque et type', w: 1.6 }, { key: 'fonction', label: 'Fonction', w: 1.2 }, { key: 'hauteur', label: 'Hauteur de l’antenne', w: 1 },
      { key: 'serie', label: 'N° de série', w: 1.2 }, { key: 'frequences', label: 'Fréquences', w: 1.3 }, { key: 'puissance', label: 'Puissance', w: 1 }, { key: 'longitude', label: 'Longitude', w: 1.4 }, { key: 'latitude', label: 'Latitude', w: 1.4 },
    ] } },
    { title: 'Constats et observations', fields: [
      { key: 'statut', label: 'État du réseau constaté', kind: 'select', s: 3, options: STATUT, req: true },
      { key: 'commentaires', label: 'Constats et observations', kind: 'textarea', s: 6 },
    ] },
    signature,
  ],
};

/** « Résiliation » : procès-verbal de mise sous scellé des équipements (modèle R-CONCONF-cir-ENR/09-00), commun aux trois types de réseau. */
const RESIL: FormDef = {
  id: 'RESIL', ref: 'R-CONCONF-cir-ENR/09-00', title: 'PROCÈS-VERBAL DE MISE SOUS SCELLÉ', created: '12/10/2023', updated: '25/03/2024', process: 'CONTRÔLE DE LA CONFORMITÉ',
  sections: [
    { title: 'Permissionnaire', fields: [
      { key: 'raisonSociale', label: 'Nom et prénom ou raison sociale', s: 6, req: true },
      { key: 'adresse', label: 'Adresse', s: 4 }, { key: 'telephone', label: 'Tél.', s: 2 },
      { key: 'autorisation', label: 'N° et date de l’autorisation', s: 6 },
      { key: 'liquidateur', label: 'Liquidateur de compte', s: 3 }, { key: 'liquidateurEmail', label: 'E-mail', s: 3 },
    ] },
    { title: 'Désignation et lieu d’implantation des équipements radioélectriques', table: { key: 'equipements', min: 6, max: 60, columns: [
      { key: 'nbr', label: 'Nombre', w: 0.7 }, { key: 'designation', label: 'Désignation', w: 1.6 }, { key: 'serie', label: 'Numéro de série', w: 1.4 }, { key: 'emplacement', label: 'Emplacement', w: 1.5 }, { key: 'marque', label: 'Marque et type', w: 1.5 },
    ] } },
    { title: 'Observations', fields: [{ key: 'motif', label: 'Motif de la résiliation / observations', kind: 'textarea', s: 6 }] },
    signature,
  ],
};

export const DEFS: Record<string, FormDef> = { VSAT, BLR, PMR, RESIL };
export const defFor = (type: RpiType, kind: RpiKind): FormDef => (kind === 'RESILIATION' ? RESIL : DEFS[type]);
