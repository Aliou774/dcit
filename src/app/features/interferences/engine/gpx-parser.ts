/** Lecture d'un fichier GPX (parcours GPS d'une campagne de mesure) : points, distance, durée et, si l'appareil les a écrits, niveaux de signal. */
export interface GpxPoint { lat: number; lon: number; ele: number | null; time: string | null; level: number | null }
export interface GpxTrack { name: string; points: GpxPoint[]; waypoints: { name: string; lat: number; lon: number }[]; levelName: string; distanceKm: number; durationMin: number | null }

const LEVEL_KEY = /(level|niveau|rssi|rsrp|rsrq|power|puissance|dbm|dbuv|signal|rxlev|field|champ|strength)/i;
const hav = (a: GpxPoint, b: GpxPoint) => {
  const R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};

export function parseGpx(text: string): GpxTrack {
  const xml = new DOMParser().parseFromString(text, 'application/xml');
  if (xml.querySelector('parsererror') || !/gpx/i.test(xml.documentElement.nodeName)) throw new Error('Fichier GPX invalide : le XML est illisible.');
  const local = (el: Element) => el.localName.toLowerCase();
  const kids = (el: Element, n: string) => [...el.children].filter((c) => local(c) === n);
  const trkpts = [...xml.getElementsByTagNameNS('*', 'trkpt')];
  const rtepts = trkpts.length ? [] : [...xml.getElementsByTagNameNS('*', 'rtept')];
  const nodes = trkpts.length ? trkpts : rtepts;
  const levelKeys = new Map<string, number>();
  const raw = nodes.map((n) => {
    const lat = Number(n.getAttribute('lat')), lon = Number(n.getAttribute('lon'));
    const ele = Number(kids(n, 'ele')[0]?.textContent ?? NaN);
    const time = kids(n, 'time')[0]?.textContent?.trim() ?? null;
    const extra: Record<string, number> = {};
    for (const ext of kids(n, 'extensions')) for (const d of ext.getElementsByTagName('*')) {
      const v = Number((d.textContent ?? '').replace(',', '.'));
      if (d.children.length === 0 && Number.isFinite(v) && LEVEL_KEY.test(d.localName)) { extra[d.localName] = v; levelKeys.set(d.localName, (levelKeys.get(d.localName) ?? 0) + 1); }
    }
    return { lat, lon, ele: Number.isFinite(ele) ? ele : null, time, extra };
  }).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (!raw.length) throw new Error('Aucun point de trace (trkpt) dans ce fichier GPX.');
  const levelName = [...levelKeys.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  const points: GpxPoint[] = raw.map((p) => ({ lat: p.lat, lon: p.lon, ele: p.ele, time: p.time, level: levelName && levelName in p.extra ? p.extra[levelName] : null }));
  let d = 0;
  for (let i = 1; i < points.length; i++) d += hav(points[i - 1], points[i]);
  const t0 = points.find((p) => p.time)?.time, t1 = [...points].reverse().find((p) => p.time)?.time;
  const dur = t0 && t1 ? (Date.parse(t1) - Date.parse(t0)) / 60000 : NaN;
  const waypoints = [...xml.getElementsByTagNameNS('*', 'wpt')].map((w) => ({ name: kids(w, 'name')[0]?.textContent?.trim() ?? '', lat: Number(w.getAttribute('lat')), lon: Number(w.getAttribute('lon')) })).filter((w) => Number.isFinite(w.lat) && Number.isFinite(w.lon));
  return { name: xml.getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim() ?? '', points, waypoints, levelName, distanceKm: d, durationMin: Number.isFinite(dur) ? dur : null };
}

export function gpxCsv(t: GpxTrack): string {
  return ['latitude;longitude;altitude_m;heure;niveau', ...t.points.map((p) => [p.lat, p.lon, p.ele ?? '', p.time ?? '', p.level ?? ''].join(';'))].join('\n');
}
