import { PocConfig } from '../poc.models';

const R_EARTH_KM = 6371.0088;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Distance entre deux points GPS, en kilomètres (formule de haversine). */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export interface ParsedCoordinate {
  /** Degrés décimaux ; null si absent ou illisible. */
  value: number | null;
  /** Vrai si la cellule contenait quelque chose mais que rien n'a pu être lu. */
  invalid: boolean;
  notes: string[];
}

/**
 * Lit une latitude ou longitude saisie à la main.
 * Accepte les degrés décimaux (« 14.7167 », « 14,7167 »), les degrés-minutes-secondes
 * (« 15°21'52" », « 16°23 3.8" ») et les hémisphères N/S/E/W/O.
 * Corrections appliquées et signalées :
 *   - secondes ≥ 60 (« 16°45'93" ») : lues comme minutes décimales (45,93') ;
 *   - deux nombres seulement (« 15°6.87" ») : lus comme degrés et minutes décimales ;
 *   - longitude positive dans un pays situé à l'ouest de Greenwich : signe ouest supposé.
 */
export function parseCoordinate(raw: unknown, kind: 'lat' | 'lon', country: PocConfig['country']): ParsedCoordinate {
  const notes: string[] = [];
  if (raw === null || raw === undefined) return { value: null, invalid: false, notes };
  let value: number | null = null;
  let explicitSign = false;

  if (typeof raw === 'number') {
    value = Number.isFinite(raw) ? raw : null;
    explicitSign = raw < 0;
  } else {
    const text = String(raw).trim();
    if (!text) return { value: null, invalid: false, notes };
    const upper = text.toUpperCase();
    const hemi = /(^|[\s\d°'"’′″])([NSEWO])\s*$/.exec(upper) ?? /^\s*([NSEWO])[\s\d]/.exec(upper);
    const hemiLetter = hemi ? hemi[hemi.length - 1] : '';
    let sign = 1;
    if (/^\s*-/.test(text) || ['S', 'W', 'O'].includes(hemiLetter)) sign = -1;
    explicitSign = sign < 0 || !!hemiLetter;
    const nums = (text.replace(/,/g, '.').match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (!nums.length) return { value: null, invalid: true, notes: ['Coordonnée illisible'] };

    if (nums.length === 1) {
      value = nums[0];
    } else if (nums.length === 2) {
      const [d, m] = nums;
      if (m >= 60) return { value: null, invalid: true, notes: ['Minutes supérieures à 59'] };
      value = d + m / 60;
      if (/["”″]/.test(text)) notes.push('Lue comme degrés et minutes décimales');
    } else {
      const [d, m] = nums;
      let s = nums[2];
      if (m >= 60) return { value: null, invalid: true, notes: ['Minutes supérieures à 59'] };
      let minutes = m;
      if (s >= 60) {
        const intDigits = String(Math.trunc(s)).length;
        minutes = m + s / 10 ** intDigits;
        s = 0;
        notes.push('Secondes supérieures à 59 lues comme minutes décimales');
      }
      value = d + minutes / 60 + s / 3600;
    }
    if (value !== null) value *= sign;
  }

  if (value === null) return { value: null, invalid: true, notes: ['Coordonnée illisible'] };
  const limit = kind === 'lat' ? 90 : 180;
  if (Math.abs(value) > limit) return { value: null, invalid: true, notes: [`Valeur hors limites (±${limit}°)`] };

  if (kind === 'lon' && !explicitSign && value > 0 && country.maxLon < 0 && value >= -country.maxLon && value <= -country.minLon) {
    value = -value;
    notes.push('Longitude supposée Ouest (signe absent)');
  }
  if (kind === 'lat' && !explicitSign && value > 0 && country.maxLat < 0) {
    value = -value;
    notes.push('Latitude supposée Sud (signe absent)');
  }
  return { value, invalid: false, notes };
}

export function inCountry(lat: number, lon: number, c: PocConfig['country']): boolean {
  return lat >= c.minLat && lat <= c.maxLat && lon >= c.minLon && lon <= c.maxLon;
}
