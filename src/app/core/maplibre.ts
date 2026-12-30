import maplibregl from 'maplibre-gl';
import type { ControlPosition, GeoJSONSource, IControl, LayerSpecification, LngLatBoundsLike, Map as MlMap, MapMouseEvent, Marker, Popup } from 'maplibre-gl';

export { maplibregl };
export type { MlMap };
export type LatLon = [number, number];

/** Les niveaux de zoom MapLibre sont décalés de 1 par rapport aux tuiles de 256 px : `zl(10)` = niveau 10 d'une carte classique. */
export const zl = (z: number): number => z - 1;
export const niveau = (m: MlMap): number => m.getZoom() + 1;

const STYLE = {
  version: 8 as const,
  sources: {
    osm: { type: 'raster' as const, tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' },
    sat: { type: 'raster' as const, tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 18, attribution: 'Imagerie © Esri, Maxar' },
  },
  layers: [
    { id: 'fond-osm', type: 'raster' as const, source: 'osm' },
    { id: 'fond-sat', type: 'raster' as const, source: 'sat', layout: { visibility: 'none' as const } },
    { id: 'fond-ancre', type: 'background' as const, paint: { 'background-opacity': 0 } },
    { id: 'fond-ancre2', type: 'background' as const, paint: { 'background-opacity': 0 } },
  ],
};

export interface OptionsCarte {
  centre: LatLon;
  /** Niveau de zoom « carte classique » (convertit en niveau MapLibre). */
  zoom: number;
  zoomCtl?: ControlPosition | false;
  fonds?: ControlPosition | false;
  echelle?: ControlPosition | false;
}

/** Contrôle MapLibre qui héberge un élément HTML quelconque (légende, bouton, coordonnées…). */
export class CtlHtml implements IControl {
  constructor(private readonly el: HTMLElement) { if (!el.classList.contains('maplibregl-ctrl')) el.classList.add('maplibregl-ctrl'); }
  onAdd(): HTMLElement { return this.el; }
  onRemove(): void { this.el.remove(); }
}

const ICONE_FONDS = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>';

export type Fond = 'vec' | 'osm' | 'sat';
const STYLE_VEC = 'https://tiles.openfreemap.org/styles/liberty';
const VEC = new WeakMap<MlMap, { ids: string[]; fond: Fond; pret: () => void }>();

/** Choix du fond de carte (plan vectoriel / OpenStreetMap / satellite). */
export function choisirFond(map: MlMap, fond: Fond): void {
  const v = VEC.get(map);
  const set = (id: string, on: boolean) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); };
  set('fond-osm', fond === 'osm'); set('fond-sat', fond === 'sat');
  for (const id of v?.ids ?? []) set(id, fond === 'vec');
  if (v) v.fond = fond;
}

/** Charge le plan vectoriel (OpenFreeMap) ; en cas d'échec, le fond OpenStreetMap reste actif. */
async function plan(map: MlMap): Promise<void> {
  const v = VEC.get(map); if (!v) return;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    const st = await (await fetch(STYLE_VEC, { signal: ctl.signal })).json() as { sources: Record<string, unknown>; layers: { id: string; source?: string }[]; glyphs?: string; sprite?: string };
    clearTimeout(t);
    if (!map.getStyle()) return;
    if (!map.isStyleLoaded()) await new Promise<void>((r) => map.once('load', () => r()));
    if (st.glyphs) map.setGlyphs(st.glyphs);
    if (st.sprite) { try { map.setSprite(st.sprite); } catch { /* sans pictogrammes */ } }
    for (const [id, src] of Object.entries(st.sources)) if (!map.getSource('v-' + id)) map.addSource('v-' + id, src as never);
    for (const l of st.layers) {
      const nl = { ...l, id: 'v-' + l.id, ...(l.source ? { source: 'v-' + l.source } : {}) };
      map.addLayer(nl as unknown as LayerSpecification, 'fond-ancre'); v.ids.push(nl.id);
    }
    choisirFond(map, 'vec'); v.pret();
  } catch { /* plan indisponible : fond OpenStreetMap conservé */ }
}

function commutateurFonds(map: MlMap): CtlHtml {
  const d = document.createElement('div'); d.className = 'maplibregl-ctrl maplibregl-ctrl-group cfond';
  const b = document.createElement('button'); b.type = 'button'; b.title = 'Fond de carte'; b.setAttribute('aria-label', 'Fond de carte'); b.innerHTML = ICONE_FONDS;
  const menu = document.createElement('div'); menu.className = 'cfond-menu'; menu.hidden = true;
  const opts: [Fond, string][] = [['vec', 'Plan'], ['osm', 'OpenStreetMap'], ['sat', 'Satellite']];
  const radios = new Map<Fond, HTMLInputElement>();
  for (const [k, l] of opts) {
    const lab = document.createElement('label'); const r = document.createElement('input'); r.type = 'radio'; r.name = 'fond' + Math.random().toString(36).slice(2, 6); r.checked = k === 'osm'; radios.set(k, r); if (k === 'vec') lab.hidden = true;
    r.addEventListener('change', () => { choisirFond(map, k); menu.hidden = true; });
    lab.append(r, document.createTextNode(' ' + l)); menu.appendChild(lab);
  }
  b.addEventListener('click', () => { menu.hidden = !menu.hidden; });
  map.on('click', () => { menu.hidden = true; });
  d.append(b, menu);
  const v = VEC.get(map); if (v) v.pret = () => { const r = radios.get('vec'); if (r) { r.checked = true; (r.parentElement as HTMLElement).hidden = false; } };
  return new CtlHtml(d);
}

/** Crée une carte MapLibre avec fond OpenStreetMap / satellite, zoom, échelle métrique ; la rotation est désactivée. */
export function creerCarte(el: HTMLElement, o: OptionsCarte): MlMap {
  const map = new maplibregl.Map({
    container: el, style: STYLE, center: [o.centre[1], o.centre[0]], zoom: zl(o.zoom), maxZoom: 19.5, attributionControl: { compact: true },
    canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true }, dragRotate: false, pitchWithRotate: false, maxPitch: 0, fadeDuration: 0,
  } as maplibregl.MapOptions);
  VEC.set(map, { ids: [], fond: 'osm', pret: () => undefined });
  map.touchZoomRotate.disableRotation();
  if (o.zoomCtl !== false) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), o.zoomCtl ?? 'top-left');
  if (o.fonds !== false) map.addControl(commutateurFonds(map), o.fonds ?? 'top-right');
  if (o.echelle !== false) map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), o.echelle ?? 'bottom-left');
  void plan(map);
  return map;
}

/** Appelle `f` dès que le style de la carte est chargé (immédiatement s'il l'est déjà). */
export function quandPrete(map: MlMap, f: () => void): void {
  if (map.isStyleLoaded()) f(); else map.once('load', f);
}

/** Cadre la carte sur des points [lat, lon]. */
export function cadrer(map: MlMap, pts: LatLon[], o: { padding?: number | { top: number; bottom: number; left: number; right: number }; maxZoom?: number; animer?: boolean } = {}): void {
  if (!pts.length) return;
  const b = new maplibregl.LngLatBounds();
  for (const [la, lo] of pts) b.extend([lo, la]);
  const pad = o.padding ?? 24; const c = map.getContainer();
  const p = typeof pad === 'number' ? pad * 2 : Math.max(pad.left + pad.right, pad.top + pad.bottom);
  if (c.clientWidth <= p + 1 || c.clientHeight <= p + 1) { map.once('resize', () => cadrer(map, pts, o)); return; }
  map.fitBounds(b as LngLatBoundsLike, { padding: pad, ...(o.maxZoom !== undefined ? { maxZoom: zl(o.maxZoom) } : {}), animate: o.animer ?? true, duration: 500 });
}

/** Polygone approchant un cercle de rayon `r` mètres autour d'un point [lat, lon]. */
export function cercle(lat: number, lon: number, r: number, n = 56): number[][][] {
  const dLat = r / 111320, dLon = r / (111320 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  const ring: number[][] = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) * 2 * Math.PI; ring.push([lon + dLon * Math.cos(t), lat + dLat * Math.sin(t)]); }
  return [ring];
}

export type Feat = GeoJSON.Feature<GeoJSON.Geometry, Record<string, unknown>>;
export const fc = (features: Feat[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
export const feat = (geometry: GeoJSON.Geometry, properties: Record<string, unknown> = {}): Feat => ({ type: 'Feature', properties, geometry });

/** Habillage commun des fenêtres d'info-bulle (survol). */
export function infoBulle(): Popup {
  return new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'map-tip', offset: 10, maxWidth: '320px' });
}

/**
 * Groupe de couches : sources GeoJSON, couches, repères HTML et écouteurs qu'on peut effacer d'un coup
 * (équivalent d'un `layerGroup` : on vide, puis on redessine).
 */
export class Couches {
  private n = 0;
  private couches: string[] = [];
  private sources: string[] = [];
  private marqueurs: Marker[] = [];
  private ecouteurs: { type: string; layer: string; fn: (e: MapMouseEvent) => void }[] = [];
  private bulle: Popup | null = null;
  constructor(readonly map: MlMap, private readonly prefixe = 'g') {}

  vider(): void {
    const m = this.map;
    for (const e of this.ecouteurs) m.off(e.type as 'click', e.layer, e.fn);
    this.ecouteurs = [];
    for (const id of this.couches) if (m.getLayer(id)) m.removeLayer(id);
    for (const id of this.sources) if (m.getSource(id)) m.removeSource(id);
    this.couches = []; this.sources = [];
    this.marqueurs.forEach((x) => x.remove()); this.marqueurs = [];
    this.bulle?.remove(); this.bulle = null;
    m.getCanvas().style.cursor = '';
  }

  /** Ajoute une source GeoJSON ; renvoie son identifiant. */
  source(data: GeoJSON.FeatureCollection, opts: { promoteId?: string } = {}): string {
    const id = `${this.prefixe}${++this.n}`;
    this.map.addSource(id, { type: 'geojson', data, ...(opts.promoteId ? { promoteId: opts.promoteId } : {}) });
    this.sources.push(id); return id;
  }

  /** Ajoute une couche (le type et les propriétés suivent la spécification MapLibre) ; renvoie son identifiant. */
  couche(source: string, spec: { type: LayerSpecification['type'] } & Record<string, unknown>, avant?: string): string {
    const id = `${this.prefixe}l${++this.n}`;
    this.map.addLayer({ ...spec, id, source } as unknown as LayerSpecification, avant);
    this.couches.push(id); return id;
  }

  /** Polygones : remplissage + contour. `fill`/`line` peuvent être des expressions (ex. ['get', 'c']). */
  polygones(feats: Feat[], s: { fill?: unknown; fillOpacity?: unknown; line?: unknown; lineWidth?: unknown; lineOpacity?: unknown; dash?: number[] }): { source: string; fill: string; line: string } {
    const src = this.source(fc(feats));
    const fill = this.couche(src, { type: 'fill', paint: { 'fill-color': s.fill ?? '#0d2d61', 'fill-opacity': s.fillOpacity ?? 0.2 } });
    const line = this.couche(src, { type: 'line', paint: { 'line-color': s.line ?? s.fill ?? '#0d2d61', 'line-width': s.lineWidth ?? 1, 'line-opacity': s.lineOpacity ?? 1, ...(s.dash ? { 'line-dasharray': s.dash } : {}) }, layout: { 'line-join': 'round' } });
    return { source: src, fill, line };
  }

  lignes(feats: Feat[], s: { color?: unknown; width?: unknown; opacity?: unknown; dash?: number[]; cap?: 'round' | 'butt' }): { source: string; layer: string } {
    const src = this.source(fc(feats));
    const layer = this.couche(src, { type: 'line', paint: { 'line-color': s.color ?? '#0d2d61', 'line-width': s.width ?? 2, 'line-opacity': s.opacity ?? 1, ...(s.dash ? { 'line-dasharray': s.dash } : {}) }, layout: { 'line-cap': s.cap ?? 'round', 'line-join': 'round' } });
    return { source: src, layer };
  }

  points(feats: Feat[], s: { radius?: unknown; color?: unknown; stroke?: unknown; strokeWidth?: unknown; opacity?: unknown }): { source: string; layer: string } {
    const src = this.source(fc(feats));
    const layer = this.couche(src, { type: 'circle', paint: { 'circle-radius': s.radius ?? 4, 'circle-color': s.color ?? '#0d2d61', 'circle-stroke-color': s.stroke ?? '#ffffff', 'circle-stroke-width': s.strokeWidth ?? 1, 'circle-opacity': s.opacity ?? 0.95, 'circle-pitch-alignment': 'map' } });
    return { source: src, layer };
  }

  /** Repère HTML (équivalent d'un `divIcon`) ; renvoie le marqueur. */
  repere(lat: number, lon: number, el: HTMLElement, o: { popup?: HTMLElement | string; ouvert?: boolean; titre?: string; tip?: string; surClic?: () => void } = {}): Marker {
    const mk = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([lon, lat]);
    if (o.titre) el.title = o.titre;
    if (o.surClic) { el.style.cursor = 'pointer'; el.addEventListener('click', (e) => { e.stopPropagation(); o.surClic!(); }); }
    if (o.tip) {
      const bulle = this.bulle ?? (this.bulle = infoBulle());
      el.addEventListener('mouseenter', () => bulle.setLngLat([lon, lat]).setHTML(o.tip!).addTo(this.map));
      el.addEventListener('mouseleave', () => bulle.remove());
    }
    if (o.popup) {
      const p = new maplibregl.Popup({ offset: 14, className: 'map-pop', maxWidth: '320px' });
      if (typeof o.popup === 'string') p.setHTML(o.popup); else p.setDOMContent(o.popup);
      mk.setPopup(p);
    }
    mk.addTo(this.map); if (o.ouvert && o.popup) mk.togglePopup();
    this.marqueurs.push(mk); return mk;
  }

  /** Étiquette de texte permanente (équivalent d'une info-bulle « permanent »). `ancre` = côté du point où se trouve l'étiquette. */
  etiquette(lat: number, lon: number, texte: string, o: { ancre?: 'haut' | 'bas' | 'gauche' | 'droite'; decal?: [number, number]; classe?: string } = {}): Marker {
    const el = document.createElement('div'); el.className = 'map-etq ' + (o.classe ?? ''); el.textContent = texte;
    const anchor = ({ haut: 'bottom', bas: 'top', gauche: 'right', droite: 'left' } as const)[o.ancre ?? 'haut'];
    const mk = new maplibregl.Marker({ element: el, anchor, offset: o.decal ?? [0, 0] }).setLngLat([lon, lat]).addTo(this.map);
    this.marqueurs.push(mk); return mk;
  }

  /** Info-bulle qui suit le curseur au survol d'une couche. */
  infoBulle(layer: string, html: (p: Record<string, unknown>) => string): void {
    const m = this.map; const bulle = this.bulle ?? (this.bulle = infoBulle());
    const bouge = (e: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
      const f = e.features?.[0]; if (!f) return;
      m.getCanvas().style.cursor = 'pointer';
      bulle.setLngLat(e.lngLat).setHTML(html((f.properties ?? {}) as Record<string, unknown>)).addTo(m);
    };
    const sort = () => { bulle.remove(); m.getCanvas().style.cursor = ''; };
    m.on('mousemove', layer, bouge); m.on('mouseleave', layer, sort);
    this.ecouteurs.push({ type: 'mousemove', layer, fn: bouge as never }, { type: 'mouseleave', layer, fn: sort as never });
  }

  /** Clic sur une couche (le curseur devient une main). */
  clic(layer: string, f: (p: Record<string, unknown>, e: MapMouseEvent) => void): void {
    const m = this.map;
    const fn = (e: MapMouseEvent & { features?: GeoJSON.Feature[] }) => { const ft = e.features?.[0]; if (ft) f((ft.properties ?? {}) as Record<string, unknown>, e); };
    m.on('click', layer, fn);
    this.ecouteurs.push({ type: 'click', layer, fn: fn as never });
  }

  /** Image géoréférencée posée sous les autres couches (carte de chaleur). `coins` = [haut-gauche, haut-droite, bas-droite, bas-gauche] en [lon, lat]. */
  image(url: string, coins: [number, number][], opacite = 1): void {
    const m = this.map; const id = `${this.prefixe}${++this.n}`;
    m.addSource(id, { type: 'image', url, coordinates: coins as [[number, number], [number, number], [number, number], [number, number]] }); this.sources.push(id);
    
    const lid = `${this.prefixe}l${++this.n}`;
    m.addLayer({ id: lid, type: 'raster', source: id, paint: { 'raster-opacity': opacite, 'raster-fade-duration': 0 } }, m.getLayer('fond-ancre2') ? 'fond-ancre2' : undefined); this.couches.push(lid);
  }

  maj(source: string, data: GeoJSON.FeatureCollection): void { (this.map.getSource(source) as GeoJSONSource | undefined)?.setData(data); }
}

/** Rend une légende DOM repliable : le panneau se réduit vers son bord (gauche ou droite) et ne garde que les pastilles. */
export function legendeRepliable(el: HTMLElement, cote: 'gauche' | 'droite'): void {
  const t = el.querySelector('b'); if (!t) return;
  const nom = document.createElement('span'); nom.className = 'lgn'; nom.textContent = t.textContent; t.textContent = ''; t.append(nom);
  const b = document.createElement('button'); b.type = 'button'; b.className = 'lgb'; t.append(b);
  const dessin = () => {
    const r = el.classList.contains('red'); const vers = (cote === 'gauche') !== r ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6';
    b.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="${vers}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    b.setAttribute('aria-expanded', String(!r)); b.setAttribute('aria-label', r ? 'Afficher la légende' : 'Réduire la légende');
  };
  b.addEventListener('click', () => { el.classList.toggle('red'); dessin(); }); dessin();
}
