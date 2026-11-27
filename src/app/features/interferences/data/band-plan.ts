type SigClass = 'GSM' | 'LTE' | 'NR' | 'FM' | 'TNT' | 'FH' | 'SAT' | 'AUTRE';

/**
 * Plan de fréquences de RÉFÉRENCE (indicatif) utilisé pour savoir quel service est attendu à une fréquence donnée.
 * Il est fondé sur les attributions usuelles de la Région 1 de l'UIT et doit être remplacé par le plan national
 * (TNRBF de l'ARTP) pour un usage opérationnel.
 */
export interface Band {
  id: string;
  name: string;
  f1: number;
  f2: number;
  services: SigClass[];
  /** Service de sécurité (aéronautique, maritime, secours) : criticité renforcée en cas de brouillage. */
  critical?: boolean;
  /** Largeur d'un canal en kHz (sert à compter les canaux occupés). */
  chan: number;
}

export const BAND_PLAN: Band[] = [
  { id: 'FM', name: 'Radiodiffusion FM', f1: 87.5, f2: 108, services: ['FM'], chan: 200 },
  { id: 'AERO-NAV', name: 'Aéronautique (radionavigation)', f1: 108, f2: 118, services: ['AUTRE'], critical: true, chan: 50 },
  { id: 'AERO-COM', name: 'Aéronautique (communications)', f1: 118, f2: 137, services: ['AUTRE'], critical: true, chan: 25 },
  { id: 'VHF-MOB', name: 'Mobile terrestre VHF', f1: 138, f2: 156, services: ['AUTRE'], chan: 25 },
  { id: 'MARIT', name: 'Mobile maritime VHF', f1: 156, f2: 162.05, services: ['AUTRE'], critical: true, chan: 25 },
  { id: 'VHF-MOB2', name: 'Mobile terrestre VHF (haut)', f1: 162.05, f2: 174, services: ['AUTRE'], chan: 25 },
  { id: 'TETRA', name: 'Radiocommunications professionnelles (PMR/TETRA)', f1: 380, f2: 430, services: ['AUTRE'], critical: true, chan: 25 },
  { id: 'TNT', name: 'Télévision numérique terrestre (UHF)', f1: 470, f2: 694, services: ['TNT'], chan: 8000 },
  { id: 'LTE700', name: 'Mobile 700 MHz', f1: 694, f2: 803, services: ['LTE'], chan: 5000 },
  { id: 'LTE800', name: 'Mobile 800 MHz', f1: 791, f2: 862, services: ['LTE'], chan: 5000 },
  { id: 'GSM900', name: 'Mobile 900 MHz (GSM/UMTS)', f1: 880, f2: 960, services: ['GSM', 'LTE'], chan: 200 },
  { id: 'GSM1800', name: 'Mobile 1800 MHz (GSM/LTE)', f1: 1710, f2: 1880, services: ['GSM', 'LTE'], chan: 200 },
  { id: 'LTE2100', name: 'Mobile 2100 MHz (UMTS/LTE)', f1: 1920, f2: 2170, services: ['LTE'], chan: 5000 },
  { id: 'ISM2400', name: 'ISM 2,4 GHz', f1: 2400, f2: 2483.5, services: ['AUTRE'], chan: 1000 },
  { id: 'LTE2600', name: 'Mobile 2600 MHz', f1: 2500, f2: 2690, services: ['LTE', 'NR'], chan: 5000 },
  { id: 'NR3500', name: 'Mobile 3,5 GHz (5G NR)', f1: 3300, f2: 3700, services: ['NR'], chan: 10000 },
  { id: 'SAT-C', name: 'Satellite bande C (descendante)', f1: 3700, f2: 4200, services: ['SAT'], chan: 4000 },
  { id: 'FH-6', name: 'Faisceaux hertziens 6 GHz', f1: 5925, f2: 7125, services: ['FH'], chan: 14000 },
  { id: 'FH-7-8', name: 'Faisceaux hertziens 7-8 GHz', f1: 7125, f2: 8500, services: ['FH'], chan: 14000 },
  { id: 'FH-11', name: 'Faisceaux hertziens 11 GHz', f1: 10700, f2: 11700, services: ['FH', 'SAT'], chan: 28000 },
  { id: 'SAT-KU', name: 'Satellite bande Ku (descendante)', f1: 11700, f2: 12750, services: ['SAT'], chan: 36000 },
  { id: 'FH-13-15', name: 'Faisceaux hertziens 13-15 GHz', f1: 12750, f2: 15350, services: ['FH'], chan: 28000 },
  { id: 'FH-18', name: 'Faisceaux hertziens 18 GHz', f1: 17700, f2: 19700, services: ['FH', 'SAT'], chan: 27500 },
  { id: 'FH-23', name: 'Faisceaux hertziens 23 GHz', f1: 21200, f2: 23600, services: ['FH'], chan: 28000 },
  { id: 'FH-26-38', name: 'Faisceaux hertziens 26-38 GHz', f1: 24500, f2: 39500, services: ['FH'], chan: 28000 },
];

export function bandAt(fMHz: number): Band | null {
  for (const b of BAND_PLAN) if (fMHz >= b.f1 && fMHz <= b.f2) return b;
  return null;
}

/** Bande qui contient le plus de la largeur [f ± bw/2] (en MHz) ; sert aux émissions à cheval sur deux bandes. */
export function bandOf(fMHz: number): Band | null {
  return bandAt(fMHz);
}

const CITIES: [string, number, number][] = [
  ['Dakar', 14.7167, -17.4677], ['Pikine', 14.7549, -17.3985], ['Rufisque', 14.7167, -17.2667], ['Diamniadio', 14.7197, -17.1836],
  ['Thiès', 14.791, -16.9359], ['Mbour', 14.4198, -16.9648], ['Saly', 14.4478, -17.0], ['Touba', 14.85, -15.8833], ['Diourbel', 14.6553, -16.2314],
  ['Kaolack', 14.147, -16.0726], ['Kaffrine', 14.1059, -15.5508], ['Fatick', 14.339, -16.4111], ['Louga', 15.6144, -16.2287],
  ['Saint-Louis', 16.0179, -16.4896], ['Richard-Toll', 16.4625, -15.7], ['Matam', 15.6559, -13.2554], ['Tambacounda', 13.7707, -13.6673],
  ['Kédougou', 12.5579, -12.1743], ['Kolda', 12.8939, -14.9411], ['Sédhiou', 12.7081, -15.5569], ['Ziguinchor', 12.5833, -16.2719],
];

const rad = (d: number) => (d * Math.PI) / 180;
export function distKm(la1: number, lo1: number, la2: number, lo2: number): number {
  const dLa = rad(la2 - la1);
  const dLo = rad(lo2 - lo1);
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(dLo / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

/** Zone géographique : ville de référence la plus proche (ou « Hors Sénégal » si le point est trop éloigné). */
export function zoneOf(lat: number | null, lon: number | null): string {
  if (lat === null || lon === null) return 'Zone non localisée';
  let best = '';
  let d = Infinity;
  for (const [n, a, o] of CITIES) {
    const k = distKm(lat, lon, a, o);
    if (k < d) { d = k; best = n; }
  }
  return d > 150 ? 'Hors zone de référence' : best;
}
