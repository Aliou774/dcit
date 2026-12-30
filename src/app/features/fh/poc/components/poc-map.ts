import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, input, output, viewChild } from '@angular/core';
import { ajouterExportCarte } from '../../../../core/map-export';
import { Couches, CtlHtml, LatLon, MlMap, cadrer, creerCarte, feat, niveau, quandPrete, legendeRepliable } from '../../../../core/maplibre';
import { PocResult, PocStatusMeta } from '../poc.models';

const COLORS: Record<string, string> = { ok: '#17a06a', lb: '#d4a017', freq: '#ee7d1d', both: '#d93a44' };
const RANK: Record<string, number> = { CONFORME: 0, ACCEPTABLE: 1, A_SURVEILLER: 2, NON_CONFORME: 3 };
const TONES = ['ok', 'lb', 'freq', 'both'];

export type MapLayers = { sites: boolean; links: boolean; onlyAlerts: boolean };

/** Carte MapLibre : fonds OpenStreetMap / clair / satellite, sites, liaisons, échelle, coordonnées au curseur. */
@Component({
  selector: 'app-poc-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #host class="map" role="application" aria-label="Carte des liaisons FH"></div>`,
  styles: `:host { display: block; height: 100%; } .map { height: 100%; min-height: 460px; border-radius: 16px; z-index: 0; background: #dfe9f7; }`,
})
export class PocMap implements OnDestroy {
  readonly results = input.required<PocResult[]>();
  readonly layers = input<MapLayers>({ sites: true, links: true, onlyAlerts: false });
  readonly selectedId = input<string | null>(null);
  readonly selectedSite = input<string | null>(null);
  readonly pick = output<string>();
  readonly pickSite = output<string>();

  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private map: MlMap | null = null;
  private couches: Couches | null = null;
  private ready = false;
  private fitted = '';
  private lastSel: string | null = null;
  private bounds: LatLon[] = [];

  constructor() {
    afterNextRender(() => {
      const map = creerCarte(this.host().nativeElement, { centre: [14.5, -14.5], zoom: 7 });
      this.map = map; this.couches = new Couches(map, 'pm');
      ajouterExportCarte(map, 'faisceaux-hertziens');

      // Bouton « tout voir »
      const b = document.createElement('button'); b.type = 'button'; b.className = 'map-fit'; b.title = 'Tout voir';
      b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
      b.onclick = () => this.fitAll();
      map.addControl(new CtlHtml(b), 'top-left');

      // Légende
      const lg = document.createElement('div'); lg.className = 'map-legend';
      lg.innerHTML = `<b>Score de conformité</b>` + [['ok', 'Conforme'], ['lb', 'Acceptable'], ['freq', 'À surveiller'], ['both', 'Non conforme']]
        .map(([t, l]) => `<span><i style="background:${COLORS[t]}"></i>${l}</span>`).join('') + `<span class="dir">➤ sens émetteur (A) → récepteur (B)</span>`;
      legendeRepliable(lg, 'droite'); map.addControl(new CtlHtml(lg), 'bottom-right');

      // Coordonnées sous le curseur
      const co = document.createElement('div'); co.className = 'map-coords'; co.textContent = 'Survolez la carte';
      map.on('mousemove', (e) => (co.textContent = `${e.lngLat.lat.toFixed(5)}° N · ${e.lngLat.lng.toFixed(5)}° E`));
      map.addControl(new CtlHtml(co), 'bottom-left');

      map.on('zoomend', () => { if (this.ready) this.draw(); });
      quandPrete(map, () => { this.ready = true; this.draw(); });
    });
    effect(() => {
      this.results();
      this.layers();
      this.selectedId();
      this.selectedSite();
      if (this.ready) this.draw();
    });
  }

  private fitAll(): void {
    if (this.map && this.bounds.length) cadrer(this.map, this.bounds, { padding: 40, maxZoom: 11 });
  }

  private draw(): void {
    const map = this.map, cs = this.couches;
    if (!map || !cs) return;
    cs.vider();
    const { sites, links, onlyAlerts } = this.layers();
    const sel = this.selectedId();
    const selSite = this.selectedSite();
    const zoom = niveau(map);
    const pts: LatLon[] = [];
    const siteMap = new Map<string, { lat: number; lon: number; name: string; worst: number; ids: string[] }>();
    const selPts: LatLon[] = [];
    const halos: ReturnType<typeof feat>[] = [], lignes: ReturnType<typeof feat>[] = [];
    const fleches: { lat: number; lon: number; ang: number; c: string }[] = [];

    for (const r of this.results()) {
      if (onlyAlerts && !r.alerts.length) continue;
      const ok = r.latA !== null && r.lonA !== null && r.latB !== null && r.lonB !== null;
      const tone = PocStatusMeta[r.status].tone;
      if (ok && links) {
        const path: LatLon[] = [[r.latA!, r.lonA!], [r.latB!, r.lonB!]];
        // Liaison choisie, ou, sans liaison choisie, toutes celles du site ouvert
        const isSel = sel ? r.id === sel : !!selSite && (r.siteIdA === selSite || r.siteIdB === selSite);
        const geom: GeoJSON.Geometry = { type: 'LineString', coordinates: path.map(([la, lo]) => [lo, la]) };
        if (isSel) { halos.push(feat(geom)); selPts.push(...path); }
        const tip = `<b>${r.id}</b> · ${r.siteIdA} → ${r.siteIdB}<br>` +
          `${r.distanceKm !== null ? r.distanceKm + ' km' : 'distance inconnue'}<br>` +
          `Tx ${r.tx || '—'} / Rx ${r.rx || '—'} MHz<br>Score <b>${r.score}</b> · ${PocStatusMeta[r.status].label}`;
        lignes.push(feat(geom, { id: r.id, c: COLORS[tone], w: isSel ? 5 : 3, o: isSel ? 1 : 0.8, tip }));
        // Sens de la liaison : flèche du site émetteur (A) vers le site récepteur (B)
        const pa = map.project([path[0][1], path[0][0]]);
        const pb = map.project([path[1][1], path[1][0]]);
        if (Math.hypot(pb.x - pa.x, pb.y - pa.y) > 40) {
          fleches.push({ lat: path[0][0] + (path[1][0] - path[0][0]) * 0.6, lon: path[0][1] + (path[1][1] - path[0][1]) * 0.6, ang: (Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180) / Math.PI, c: COLORS[tone] });
        }
      }
      const add = (key: string, lat: number | null, lon: number | null, name: string) => {
        if (lat === null || lon === null) return;
        const e = siteMap.get(key) ?? { lat, lon, name, worst: 0, ids: [] };
        e.worst = Math.max(e.worst, RANK[r.status]);
        e.ids.push(r.id);
        siteMap.set(key, e);
        pts.push([lat, lon]);
      };
      add(r.siteIdA, r.latA, r.lonA, r.nomA);
      add(r.siteIdB, r.latB, r.lonB, r.nomB);
    }

    if (halos.length) cs.lignes(halos, { color: '#ffffff', width: 10, opacity: 0.95 });
    if (lignes.length) {
      cs.lignes(lignes, { color: ['get', 'c'], width: ['get', 'w'], opacity: ['get', 'o'] });
      const { layer } = cs.lignes(lignes, { color: '#000000', width: 14, opacity: 0.001 });
      cs.infoBulle(layer, (p) => String(p['tip']));
      cs.clic(layer, (p) => this.pick.emit(String(p['id'])));
    }
    for (const f of fleches) {
      const el = document.createElement('div'); el.style.cssText = 'width:14px;height:14px;pointer-events:none';
      el.innerHTML = `<svg viewBox="0 0 14 14" width="14" height="14" style="transform:rotate(${f.ang}deg)"><path d="M2 2l10 5-10 5 3-5z" fill="${f.c}" stroke="#fff" stroke-width="1"/></svg>`;
      cs.repere(f.lat, f.lon, el);
    }

    if (sites && siteMap.size) {
      const fs = [...siteMap].map(([id, s]) => feat({ type: 'Point', coordinates: [s.lon, s.lat] }, { id, c: COLORS[TONES[s.worst]], sel: id === selSite ? 1 : 0, tip: `${id}${s.name ? ' · ' + s.name : ''}<br>${s.ids.length} liaison${s.ids.length > 1 ? 's' : ''} · ${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}` }));
      const { source, layer } = cs.points(fs, { radius: zoom >= 9 ? 8 : 6, color: ['get', 'c'], strokeWidth: 2.5, opacity: 1 });
      cs.couche(source, { type: 'circle', filter: ['==', ['get', 'sel'], 1], paint: { 'circle-radius': 15, 'circle-color': '#000000', 'circle-opacity': 0, 'circle-stroke-color': '#0b2a5b', 'circle-stroke-width': 3 } });
      cs.clic(layer, (p) => this.pickSite.emit(String(p['id'])));
      if (zoom >= 10) { for (const [id, s] of siteMap) cs.etiquette(s.lat, s.lon, `${id}${s.name ? ' · ' + s.name : ''}`, { ancre: 'droite', decal: [10, 0], classe: 'site-label' }); }
      else cs.infoBulle(layer, (p) => String(p['tip']));
    }

    // L'étendue ignore les points aberrants (hors zone Sénégal élargie) pour ne pas écraser la carte.
    const inZone = pts.filter(([la, lo]) => la > 11 && la < 18 && lo > -19 && lo < -10);
    if (pts.length) this.bounds = inZone.length ? inZone : pts;
    const sig = String(pts.length);
    if (pts.length && sig !== this.fitted) {
      this.fitted = sig;
      this.fitAll();
    }
    const focus = sel ?? (selSite ? 'site:' + selSite : null);
    if (focus && focus !== this.lastSel && selPts.length) cadrer(map, selPts, { padding: { top: 60, left: 60, bottom: 60, right: 490 }, maxZoom: 13 });
    this.lastSel = focus;
  }

  ngOnDestroy(): void {
    this.couches?.vider();
    this.map?.remove();
    this.map = null;
  }
}
