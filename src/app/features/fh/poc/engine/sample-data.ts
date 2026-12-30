
export const TEMPLATE_HEADERS = [
  'Id Liaison',
  'Opérateur',
  'Région',
  'Site_ID A',
  'Nom site émission',
  'Latitude A',
  'Longitude A',
  'Site_ID B',
  'Nom site réception',
  'Latitude B',
  'Longitude B',
  'Tx (MHz)',
  'Rx (MHz)',
  'Polarisation',
  'Commentaire',
];

/** Modèle de fichier à remplir : en-têtes et deux lignes d'exemple. */
export function templateMatrix(): unknown[][] {
  return [
    TEMPLATE_HEADERS,
    ['FH-0001', 'Opérateur X', 'DAKAR', 'DKR001', 'Plateau', 14.6937, -17.4441, 'DKR002', 'Almadies', 14.7447, -17.5116, 7450.5, 7710.5, 'V', ''],
    ['FH-0002', 'Opérateur X', 'THIES', 'THS010', 'Thiès Nord', 14.7910, -16.9359, 'THS011', 'Mbour Centre', 14.4198, -16.9650, 7600, 7860, 'H', 'RAS'],
  ];
}
