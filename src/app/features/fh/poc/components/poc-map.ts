import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, input, output, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { ajouterExportCarte } from '../../../../core/map-export';
import { PocResult, PocStatusMeta } from '../poc.models';

const COLORS: Record<string, string> = { ok: '#17a06a', lb: '#d4a017', freq: '#ee7d1d', both: '#d93a44' };
const RANK: Record<string, number> = { CONFORME: 0, ACCEPTABLE: 1, A_SURVEILLER: 2, NON_CONFORME: 3 };
const TONES = ['ok', 'lb', 'freq', 'both'];

export type MapLayers = { sites: boolean; links: boolean; onlyAlerts: boolean };

/** Carte Leaflet : fonds OpenStreetMap / clair / satellite, sites, liaisons, échelle, coordonnées au curseur. */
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
  readonly pick = output<string>();

  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private map: L.Map | null = null;
  private group = L.layerGroup();
  private ready = false;
  private fitted = '';
  private lastSel: string | null = null;
  private bounds: L.LatLngBounds | null = null;

  constructor() {
    afterNextRender(() => {
      const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { crossOrigin: true,
        maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      });
      const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { crossOrigin: true,
        maxZoom: 18, attribution: 'Imagerie © Esri, Maxar, Earthstar Geographics',
      });
      const map = L.map(this.host().nativeElement, { preferCanvas: true, zoomControl: false, layers: [osm] }).setView([14.5, -14.5], 7);
      this.map = map;
      ajouterExportCarte(map, 'faisceaux-hertziens');
      L.control.zoom({ position: 'topleft', zoomInTitle: 'Zoom avant', zoomOutTitle: 'Zoom arrière' }).addTo(map);
      L.control.layers({ 'OpenStreetMap': osm, 'Satellite': sat }, undefined, { position: 'topright', collapsed: true }).addTo(map);
      L.control.scale({ metric: true, imperial: false, position: 'bottomleft' }).addTo(map);
      this.group.addTo(map);

      // Bouton « tout voir »
      const fit = new (L.Control.extend({
        onAdd: () => {
          const b = L.DomUtil.create('button', 'map-fit');
          b.type = 'button';
          b.title = 'Tout voir';
          b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
          L.DomEvent.disableClickPropagation(b);
          b.onclick = () => this.fitAll();
          return b;
        },
      }))({ position: 'topleft' });
      fit.addTo(map);

      // Légende
      const legend = new (L.Control.extend({
        onAdd: () => {
          const d = L.DomUtil.create('div', 'map-legend');
          d.innerHTML = `<b>Score de conformité</b>` + [['ok', 'Conforme'], ['lb', 'Acceptable'], ['freq', 'À surveiller'], ['both', 'Non conforme']]
            .map(([t, l]) => `<span><i style="background:${COLORS[t]}"></i>${l}</span>`).join('') + `<span class="dir">➤ sens émetteur (A) → récepteur (B)</span>`;
          return d;
        },
      }))({ position: 'bottomright' });
      legend.addTo(map);

      // Coordonnées sous le curseur
      const coords = new (L.Control.extend({
        onAdd: () => {
          const d = L.DomUtil.create('div', 'map-coords');
          d.textContent = 'Survolez la carte';
          map.on('mousemove', (e: L.LeafletMouseEvent) => (d.textContent = `${e.latlng.lat.toFixed(5)}° N · ${e.latlng.lng.toFixed(5)}° E`));
          return d;
        },
      }))({ position: 'bottomleft' });
      coords.addTo(map);

      map.on('zoomend', () => this.draw());
      this.ready = true;
      this.draw();
    });
    effect(() => {
      this.results();
      this.layers();
      this.selectedId();
      if (this.ready) this.draw();
    });
  }

  private fitAll(): void {
    if (this.map && this.bounds?.isValid()) this.map.fitBounds(this.bounds, { padding: [40, 40], maxZoom: 11 });
  }

  private draw(): void {
    const map = this.map;
    if (!map) return;
    this.group.clearLayers();
    const { sites, links, onlyAlerts } = this.layers();
    const sel = this.selectedId();
    const zoom = map.getZoom();
    const pts: L.LatLngTuple[] = [];
    const siteMap = new Map<string, { lat: number; lon: number; name: string; worst: number; ids: string[] }>();
    let selBounds: L.LatLngBounds | null = null;

    for (const r of this.results()) {
      if (onlyAlerts && !r.alerts.length) continue;
      const ok = r.latA !== null && r.lonA !== null && r.latB !== null && r.lonB !== null;
      const tone = PocStatusMeta[r.status].tone;
      if (ok && links) {
        const path: L.LatLngTuple[] = [[r.latA!, r.lonA!], [r.latB!, r.lonB!]];
        const isSel = r.id === sel;
        if (isSel) {
          L.polyline(path, { color: '#ffffff', weight: 10, opacity: 0.95 }).addTo(this.group);
          selBounds = L.latLngBounds(path);
        }
        const line = L.polyline(path, { color: COLORS[tone], weight: isSel ? 5 : 3, opacity: isSel ? 1 : 0.8, lineCap: 'round' });
        line.bindTooltip(
          `<b>${r.id}</b> · ${r.siteIdA} → ${r.siteIdB}<br>` +
          `${r.distanceKm !== null ? r.distanceKm + ' km' : 'distance inconnue'}<br>` +
          `Tx ${r.tx || '—'} / Rx ${r.rx || '—'} MHz<br>Score <b>${r.score}</b> · ${PocStatusMeta[r.status].label}`,
          { sticky: true, className: 'map-tip' },
        );
        line.on('click', () => this.pick.emit(r.id));
        line.addTo(this.group);
        // Sens de la liaison : flèche du site émetteur (A) vers le site récepteur (B)
        const pa = map.latLngToContainerPoint(path[0]);
        const pb = map.latLngToContainerPoint(path[1]);
        if (Math.hypot(pb.x - pa.x, pb.y - pa.y) > 40) {
          const ang = (Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180) / Math.PI;
          const mid: L.LatLngTuple = [path[0][0] + (path[1][0] - path[0][0]) * 0.6, path[0][1] + (path[1][1] - path[0][1]) * 0.6];
          L.marker(mid, {
            interactive: false,
            icon: L.divIcon({ className: 'fh-arrow', iconSize: [14, 14], iconAnchor: [7, 7], html: `<svg viewBox="0 0 14 14" width="14" height="14" style="transform:rotate(${ang}deg)"><path d="M2 2l10 5-10 5 3-5z" fill="${COLORS[tone]}" stroke="#fff" stroke-width="1"/></svg>` }),
          }).addTo(this.group);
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

    if (sites) {
      for (const [id, s] of siteMap) {
        const m = L.circleMarker([s.lat, s.lon], {
          radius: zoom >= 9 ? 8 : 6, color: '#ffffff', weight: 2.5, fillColor: COLORS[TONES[s.worst]], fillOpacity: 1,
        });
        const label = `${id}${s.name ? ' · ' + s.name : ''}`;
        if (zoom >= 10) m.bindTooltip(label, { permanent: true, direction: 'right', offset: [8, 0], className: 'site-label' });
        else m.bindTooltip(`${label}<br>${s.ids.length} liaison${s.ids.length > 1 ? 's' : ''} · ${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}`, { className: 'map-tip' });
        m.on('click', () => this.pick.emit(s.ids[0]));
        m.addTo(this.group);
      }
    }

    // L'étendue ignore les points aberrants (hors zone Sénégal élargie) pour ne pas écraser la carte.
    const inZone = pts.filter(([la, lo]) => la > 11 && la < 18 && lo > -19 && lo < -10);
    if (pts.length) this.bounds = L.latLngBounds(inZone.length ? inZone : pts);
    const sig = String(pts.length);
    if (pts.length && sig !== this.fitted) {
      this.fitted = sig;
      this.fitAll();
    }
    if (sel && sel !== this.lastSel && selBounds) map.fitBounds(selBounds, { padding: [90, 90], maxZoom: 13 });
    this.lastSel = sel;
  }

  ngOnDestroy(): void {
    this.map?.remove();
    this.map = null;
  }
}
