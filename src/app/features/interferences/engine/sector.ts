/** Secteur d'activité déduit de la raison sociale (mots-clés) : sert aux statistiques. */
const RULES: [string, RegExp][] = [
  ['Banque et microfinance', /banque|bank|baobab|microfinance|cauris|credit|crédit|finance|caisse|ucec|pamecas|bicis|cbao|coris|ecobank|orabank/i],
  ['Assurance', /assurance|assur|amsa|nsia|axa|saham|allianz|sunu|mutuelle/i],
  ['Santé', /clinique|hopital|hôpital|polyclinique|pharmacie|laboratoire|centre de sant|medical|médical/i],
  ['Éducation', /ecole|école|lycee|lycée|universit|institut|college|collège|academie|académie|campus/i],
  ['Hôtellerie et restauration', /hotel|hôtel|residence|résidence|auberge|restaurant|lodge|motel/i],
  ['Administration et institutions', /ministere|ministère|direction|agence|mairie|prefecture|préfecture|ambassade|tribunal|assemblee|assemblée|onu|office/i],
  ['Commerce et distribution', /electronic|électronique|commerce|boutique|market|marché|supermarch|shop|store|centre commercial|magasin|auchan|casino/i],
  ['Immobilier et bâtiment', /immobili|residence|bâtiment|batiment|promotion|construction|btp|tour |immeuble|syndic/i],
  ['Transport et logistique', /transport|logistique|aeroport|aéroport|port |douane|bus|taxi/i],
  ['Médias et télécoms', /telecom|télécom|media|média|television|télévision|radio|canal|tnt|internet|isp/i],
  ['Industrie et énergie', /industrie|usine|energie|énergie|senelec|petrol|pétrole|total|shell|sococim/i],
];
export function sectorOf(raisonSociale: string): string {
  for (const [name, re] of RULES) if (re.test(raisonSociale)) return name;
  return raisonSociale.trim() ? 'Autres secteurs' : 'Non renseigné';
}

/** Extrait des fréquences (MHz) d'un texte libre : « 900, 1800 MHz », « 2,1 GHz », « 800 / 2100 ». */
export function parseFreqs(text: string): number[] {
  const out: number[] = [];
  const re = /(\d+(?:[.,]\d+)?)\s*(ghz|mhz|khz)?/gi;
  let m: RegExpExecArray | null;
  const unitAfter = /(ghz|mhz|khz)/i.exec(text)?.[1]?.toLowerCase();
  while ((m = re.exec(text))) {
    const v = Number(m[1].replace(',', '.'));
    const u = (m[2] ?? unitAfter ?? (v < 30 ? 'ghz' : 'mhz')).toLowerCase();
    const mhz = u === 'ghz' ? v * 1000 : u === 'khz' ? v / 1000 : v;
    if (mhz >= 30 && mhz <= 30000) out.push(Math.round(mhz * 1000) / 1000);
  }
  return out;
}
