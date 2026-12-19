import { PocConfig, PocRecord } from '../poc.models';
import { distanceKm } from './geo';

/** Référentiel des sites (sites des opérateurs + positions apprises) : recherche par identifiant ou par nom. */
export type SiteLookup = (siteId: string, name: string) => { lat: number; lon: number } | null;
let reference: SiteLookup | null = null;
export const setSiteReference = (fn: SiteLookup | null): void => { reference = fn; };

export interface SiteInfo {
  key: string;
  lat: number;
  lon: number;
  names: string[];
  observations: number;
  /** Plus grand écart (mètres) entre la position retenue et une autre position saisie pour ce site. */
  conflictMeters: number;
}

/**
 * Registre des sites : une position par identifiant de site, construite sur toutes les lignes.
 * La position retenue est la plus fréquemment saisie (à 10 m près). Si un site apparaît avec des
 * positions éloignées, l'écart est conservé pour signaler une incohérence GPS.
 */
export function buildSiteRegistry(records: PocRecord[]): Map<string, SiteInfo> {
  const obs = new Map<string, { lat: number; lon: number; name: string }[]>();
  const add = (key: string, lat: number | null, lon: number | null, name: string) => {
    if (!key || lat === null || lon === null) return;
    const list = obs.get(key) ?? [];
    list.push({ lat, lon, name });
    obs.set(key, list);
  };
  for (const r of records) {
    if (r.coordSource.A === 'fichier') add(r.keyA, r.latA, r.lonA, r.nomA);
    if (r.coordSource.B === 'fichier') add(r.keyB, r.latB, r.lonB, r.nomB);
  }
  const registry = new Map<string, SiteInfo>();
  for (const [key, list] of obs) {
    const groups = new Map<string, { lat: number; lon: number; n: number }>();
    for (const o of list) {
      const g = `${o.lat.toFixed(4)}|${o.lon.toFixed(4)}`;
      const e = groups.get(g);
      if (e) e.n++;
      else groups.set(g, { lat: o.lat, lon: o.lon, n: 1 });
    }
    const best = [...groups.values()].sort((a, b) => b.n - a.n)[0];
    let conflict = 0;
    for (const g of groups.values()) conflict = Math.max(conflict, distanceKm(best.lat, best.lon, g.lat, g.lon) * 1000);
    registry.set(key, {
      key,
      lat: best.lat,
      lon: best.lon,
      names: [...new Set(list.map((o) => o.name).filter(Boolean))],
      observations: list.length,
      conflictMeters: Math.round(conflict),
    });
  }
  return registry;
}

/**
 * Complète les coordonnées manquantes avec celles du registre : un site B sans coordonnées reprend
 * celles qu'il a sur une autre ligne (où il est le site A). Renvoie de nouvelles lignes ; l'entrée n'est pas modifiée.
 */
export function resolveCoordinates(records: PocRecord[], _config: PocConfig): { records: PocRecord[]; registry: Map<string, SiteInfo> } {
  const registry = buildSiteRegistry(records);
  const out = records.map((r) => {
    const c: PocRecord = { ...r, coordSource: { ...r.coordSource }, coordNotes: [...r.coordNotes] };
    if ((c.latA === null || c.lonA === null) && !c.coordInvalid.A) {
      const s = registry.get(c.keyA);
      if (s) {
        c.latA = s.lat;
        c.lonA = s.lon;
        c.coordSource.A = 'registre';
      } else {
        const ref = reference?.(c.siteIdA, c.nomA);
        if (ref) { c.latA = ref.lat; c.lonA = ref.lon; c.coordSource.A = 'référentiel'; }
      }
    }
    if ((c.latB === null || c.lonB === null) && !c.coordInvalid.B) {
      const s = registry.get(c.keyB);
      if (s) {
        c.latB = s.lat;
        c.lonB = s.lon;
        c.coordSource.B = 'registre';
      } else {
        const ref = reference?.(c.siteIdB, c.nomB);
        if (ref) { c.latB = ref.lat; c.lonB = ref.lon; c.coordSource.B = 'référentiel'; }
      }
    }
    return c;
  });
  return { records: out, registry };
}
