/** Outils géographiques : coordonnées saisies à la main, distance, quartier de référence le plus proche. */

const rad = (d: number) => (d * Math.PI) / 180;
export function distKm(la1: number, lo1: number, la2: number, lo2: number): number {
  const a = Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

export interface ParsedCoord { value: number | null; note: string }

/**
 * Lit une latitude ou une longitude écrite en degrés décimaux (14.7433), en degrés-minutes-secondes
 * (17°27'36" W, 14°41'46,9" N) ou en degrés-minutes décimales. Au Sénégal, une longitude positive saisie
 * sans hémisphère est interprétée comme Ouest (les PV papier l'omettent le plus souvent).
 */
export function parseCoord(raw: string, axis: 'lat' | 'lon'): ParsedCoord {
  const s = raw.trim().replace(/[′’`´]/g, "'").replace(/[″”“]/g, '"').replace(/''/g, '"').replace(/,/g, '.').replace(/º|˚/g, '°');
  if (!s) return { value: null, note: '' };
  const hemi = /([NSEWO])\s*$|^\s*([NSEWO])(?=[\s\d-])/i.exec(s);
  const h = (hemi?.[1] ?? hemi?.[2] ?? '').toUpperCase();
  const nums = (s.replace(/[NSEWO]/gi, ' ').match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (!nums.length) return { value: null, note: 'Format non reconnu' };
  let v = Math.abs(nums[0]);
  if (nums.length >= 2) v += Math.abs(nums[1]) / 60;
  if (nums.length >= 3) v += Math.abs(nums[2]) / 3600;
  const negative = nums[0] < 0 || /^-/.test(s) || h === 'S' || h === 'W' || h === 'O';
  let note = '';
  if (negative) v = -v;
  if (axis === 'lon' && !negative && h !== 'E' && v > 10 && v < 19) { v = -v; note = 'Longitude interprétée comme Ouest'; }
  const max = axis === 'lat' ? 90 : 180;
  if (Math.abs(v) > max) return { value: null, note: axis === 'lat' ? 'Latitude hors limites' : 'Longitude hors limites' };
  return { value: Math.round(v * 1e6) / 1e6, note };
}

export function fmtDms(v: number, axis: 'lat' | 'lon'): string {
  let t = Math.round(Math.abs(v) * 36000); // dixièmes de seconde, pour que l'arrondi se reporte sur les minutes et les degrés
  const d = Math.floor(t / 36000); t -= d * 36000;
  const m = Math.floor(t / 600); t -= m * 600;
  const sec = t / 10;
  const h = axis === 'lat' ? (v >= 0 ? 'N' : 'S') : v >= 0 ? 'E' : 'O';
  return `${d}°${String(m).padStart(2, '0')}'${Number.isInteger(sec) ? sec : sec.toFixed(1).replace('.', ',')}" ${h}`;
}

/** Quartiers et localités de référence (positions approximatives) pour rattacher un démantèlement à une zone. */
export const ZONES: [string, number, number][] = [
  ['Dakar Plateau', 14.6708, -17.438], ['Médina', 14.682, -17.451], ['Colobane', 14.69, -17.4385], ['Fann / Point E', 14.6955, -17.4625], ['Mermoz', 14.709, -17.472],
  ['Sacré-Cœur', 14.716, -17.468], ['Liberté', 14.724, -17.46], ['HLM', 14.709, -17.443], ['Grand Dakar', 14.704, -17.45], ['Dieuppeul-Derklé', 14.714, -17.453],
  ['Patte d’Oie', 14.734, -17.444], ['Grand Yoff', 14.733, -17.457], ['Hann / Bel-Air', 14.715, -17.429], ['Ouakam', 14.719, -17.49], ['Mamelles', 14.726, -17.499],
  ['Almadies', 14.743, -17.523], ['Ngor', 14.75, -17.511], ['Yoff', 14.754, -17.472], ['Parcelles Assainies', 14.76, -17.442], ['Cambérène', 14.775, -17.45],
  ['Pikine', 14.7549, -17.3985], ['Guédiawaye', 14.775, -17.41], ['Thiaroye', 14.76, -17.35], ['Keur Massar', 14.78, -17.31], ['Rufisque', 14.7167, -17.2667],
  ['Bargny', 14.696, -17.23], ['Diamniadio', 14.7197, -17.1836], ['Thiès', 14.791, -16.9359], ['Mbour', 14.4198, -16.9648], ['Saly', 14.4478, -17.0],
  ['Touba', 14.85, -15.8833], ['Diourbel', 14.6553, -16.2314], ['Kaolack', 14.147, -16.0726], ['Kaffrine', 14.1059, -15.5508], ['Fatick', 14.339, -16.4111],
  ['Louga', 15.6144, -16.2287], ['Saint-Louis', 16.0179, -16.4896], ['Richard-Toll', 16.4625, -15.7], ['Matam', 15.6559, -13.2554], ['Tambacounda', 13.7707, -13.6673],
  ['Kédougou', 12.5579, -12.1743], ['Kolda', 12.8939, -14.9411], ['Sédhiou', 12.7081, -15.5569], ['Ziguinchor', 12.5833, -16.2719],
];

export function nearestZone(lat: number | null, lon: number | null): { name: string; km: number } | null {
  if (lat === null || lon === null) return null;
  let best: { name: string; km: number } | null = null;
  for (const [n, a, o] of ZONES) {
    const k = distKm(lat, lon, a, o);
    if (!best || k < best.km) best = { name: n, km: k };
  }
  return best && best.km <= 30 ? best : { name: 'Autre localité', km: best?.km ?? 0 };
}

export function zoneCentre(name: string): [number, number] | null {
  const z = ZONES.find((x) => x[0] === name);
  return z ? [z[1], z[2]] : null;
}
