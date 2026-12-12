/** Colonnes du fichier Excel de référence (feuille « FH CONTROLEES »), dans l'ordre. */
export interface SaisieCol { key: keyof SaisieRow; header: string; width: number; type?: 'text' | 'number' | 'date' | 'area' }

export interface SaisieRow {
  id: string;
  n: number;
  region: string;
  siteIdA: string;
  nomA: string;
  communeA: string;
  longitude: string;
  latitude: string;
  asml: string;
  siteIdB: string;
  nomB: string;
  communeB: string;
  tx: string;
  rx: string;
  debit: string;
  largeurBande: string;
  equipement: string;
  antenne: string;
  dateControle: string;
  supports: string;
  technologies: string;
  commentaires: string;
}

export const SAISIE_COLS: SaisieCol[] = [
  { key: 'n', header: 'N°', width: 6 },
  { key: 'region', header: 'Régions', width: 14 },
  { key: 'siteIdA', header: 'Site_ID A', width: 14 },
  { key: 'nomA', header: 'Nom_Site  Emission', width: 22 },
  { key: 'communeA', header: 'Commune', width: 16 },
  { key: 'longitude', header: 'Longitude', width: 14 },
  { key: 'latitude', header: 'Latitude', width: 14 },
  { key: 'asml', header: 'ASML (m)', width: 10, type: 'number' },
  { key: 'siteIdB', header: 'Site_ID B', width: 14 },
  { key: 'nomB', header: 'Nom_Site Réception', width: 22 },
  { key: 'communeB', header: 'Commune', width: 16 },
  { key: 'tx', header: 'Tx (MHz)', width: 11, type: 'number' },
  { key: 'rx', header: 'Rx (MHz)', width: 11, type: 'number' },
  { key: 'debit', header: 'Débit Configuré (s) (Mbit/s)', width: 14, type: 'number' },
  { key: 'largeurBande', header: 'Largeur de Bande (MHz)', width: 12, type: 'number' },
  { key: 'equipement', header: 'Caractéristiques de l’équipement', width: 30, type: 'area' },
  { key: 'antenne', header: 'Caractéristiques de l’Antenne', width: 30, type: 'area' },
  { key: 'dateControle', header: 'Date du Contrôle', width: 14, type: 'date' },
  { key: 'supports', header: 'Supports transmissions additionnels', width: 20 },
  { key: 'technologies', header: 'Technologies disponibles', width: 16 },
  { key: 'commentaires', header: 'Commentaires', width: 28, type: 'area' },
];

export const EQUIP_TEMPLATE = 'Marque: \nModèle: \nP(dBm) :';
export const ANTENNE_TEMPLATE = 'Marque: \nModèle: \nHauteur(m): \nAzimut(°): \nPOL: ';

export function emptyRow(n: number): SaisieRow {
  return {
    id: crypto.randomUUID(), n, region: '', siteIdA: '', nomA: '', communeA: '', longitude: '', latitude: '', asml: '', siteIdB: '', nomB: '', communeB: '',
    tx: '', rx: '', debit: '', largeurBande: '', equipement: EQUIP_TEMPLATE, antenne: ANTENNE_TEMPLATE, dateControle: new Date().toISOString().slice(0, 10),
    supports: '', technologies: '', commentaires: '',
  };
}

/** Une ligne est « vide » quand seuls les modèles pré-remplis subsistent. */
export const isBlank = (r: SaisieRow) =>
  !(r.region || r.siteIdA || r.nomA || r.siteIdB || r.nomB || r.tx || r.rx || r.longitude || r.latitude || r.commentaires || r.supports || r.technologies || r.debit || r.largeurBande);
