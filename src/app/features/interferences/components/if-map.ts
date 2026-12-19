import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, input, output, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { ajouterExportCarte } from '../../../core/map-export';
import { Demantelement, EQUIP_SHORT, totalEquipements, typesOf } from '../models';
import { Hotspot } from '../engine/predict';
import { ZONES } from '../engine/geo';

export interface MapLayers { couverture: boolean; zones: boolean; prevision: boolean; points: boolean }
const cover = (d: Demantelement) => Math.min(900, 280 + 140 * Math.sqrt(Math.max(1, totalEquipements(d))) + (d.equipements.some((e) => typesOf(e).includes('REPETEUR_MOBILE')) ? 120 : 0));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

/** Carte des démantèlements : point rouge pulsé, disque de couverture, intensité par zone et zones à risque prévues. */
@Component({
  selector: 'if-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #host class="map" role="application" aria-label="Carte des équipements démantelés"></div>`,
  styles: `
    :host { display: block; height: 100%; }
    .map { height: 100%; min-height: 560px; border-radius: 16px; background: #dfe9f7; z-index: 0; }
    :host ::ng-deep .pv-dot { position: relative; width: 18px; height: 18px; }
    :host ::ng-deep .pv-dot b { position: absolute; inset: 3px; border-radius: 50%; background: #e0222e; border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,.4); }
    :host ::ng-deep .pv-dot i { position: absolute; inset: -6px; border-radius: 50%; border: 2px solid rgba(224,34,46,.7); animation: pvp 2.2s ease-out infinite; }
    :host ::ng-deep .pv-dot.sel b { background: #0d2d61; }
    @keyframes pvp { 0% { transform: scale(.4); opacity: .95; } 100% { transform: scale(1.6); opacity: 0; } }
    :host ::ng-deep .pv-pop h4 { margin: 0 0 4px; font-size: 14px; color: #0d2d61; } :host ::ng-deep .pv-pop p { margin: 2px 0; font-size: 12px; }
    :host ::ng-deep .pv-pop a { color: #1c5fb5; font-weight: 700; cursor: pointer; }
    :host ::ng-deep .zone-lbl { background: rgba(255,255,255,.92); border: 0; border-radius: 6px; font: 700 11px var(--font-body); color: #0d2d61; box-shadow: 0 1px 4px rgba(0,0,0,.25); }
    @media (prefers-reduced-motion: reduce) { :host ::ng-deep .pv-dot i { animation: none; } }
  `,
})
export class IfMap implements OnDestroy {
  readonly items = input.required<Demantelement[]>();
  readonly layers = input<MapLayers>({ couverture: true, zones: false, prevision: false, points: true });
  readonly hotspots = input<Hotspot[]>([]);
  readonly selectedId = input<string | null>(null);
  readonly open = output<string>();

  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private map: L.Map | null = null;
  private group = L.layerGroup();
  private ready = false;
  private fitted = false;

  constructor() {
    afterNextRender(() => {
      const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { crossOrigin: true, maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
      const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { crossOrigin: true, maxZoom: 18, attribution: 'Imagerie © Esri, Maxar' });
      const map = L.map(this.host().nativeElement, { preferCanvas: false, zoomControl: false, layers: [osm] }).setView([14.72, -17.45], 11);
      ajouterExportCarte(map, 'interferences');
      this.map = map;
      L.control.zoom({ position: 'topleft', zoomInTitle: 'Zoom avant', zoomOutTitle: 'Zoom arrière' }).addTo(map);
      L.control.layers({ OpenStreetMap: osm, Satellite: sat }, undefined, { position: 'topright', collapsed: true }).addTo(map);
      L.control.scale({ metric: true, imperial: false, position: 'bottomleft' }).addTo(map);
      this.group.addTo(map);
      const legend = new (L.Control.extend({
        onAdd: () => {
          const d = L.DomUtil.create('div', 'map-legend');
          d.innerHTML = `<b>Légende</b><span><i style="background:#e0222e"></i>Équipement démantelé</span><span><i style="background:rgba(224,34,46,.25);border:1px solid #e0222e"></i>Zone de couverture brouillée</span><span><i style="background:rgba(238,138,44,.25);border:1px dashed #ee8a2c"></i>Zone à risque prévue</span>`;
          return d;
        },
      }))({ position: 'bottomright' });
      legend.addTo(map);
      this.ready = true;
      this.draw();
    });
    effect(() => { this.items(); this.layers(); this.hotspots(); this.selectedId(); if (this.ready) this.draw(); });
  }

  private draw(): void {
    const map = this.map;
    if (!map) return;
    this.group.clearLayers();
    const ly = this.layers();
    const pts: L.LatLngTuple[] = [];
    const items = this.items().filter((d) => d.lat !== null && d.lon !== null);
    if (ly.zones) {
      const by = new Map<string, number>();
      items.forEach((d) => by.set(d.zone, (by.get(d.zone) ?? 0) + totalEquipements(d)));
      const mx = Math.max(1, ...by.values());
      for (const [z, n] of by) {
        const c = ZONES.find((x) => x[0] === z);
        const g = items.filter((d) => d.zone === z);
        const la = g.reduce((s, d) => s + (d.lat as number), 0) / g.length;
        const lo = g.reduce((s, d) => s + (d.lon as number), 0) / g.length;
        const pos: L.LatLngTuple = [la ?? c?.[1] ?? 0, lo ?? c?.[2] ?? 0];
        const t = n / mx;
        L.circle(pos, { radius: 700 + t * 1100, color: '#c8323a', weight: 1, fillColor: t > 0.66 ? '#c8323a' : t > 0.33 ? '#ee8a2c' : '#f2c14e', fillOpacity: 0.25 + t * 0.25 }).bindTooltip(`${z} : ${n} équipement(s)`, { className: 'zone-lbl', direction: 'center', permanent: false }).addTo(this.group);
      }
    }
    for (const d of items) {
      const pos: L.LatLngTuple = [d.lat as number, d.lon as number];
      pts.push(pos);
      if (ly.couverture) L.circle(pos, { radius: cover(d), color: '#e0222e', weight: 1.2, fillColor: '#e0222e', fillOpacity: 0.16 }).addTo(this.group);
      if (ly.points) {
        const sel = d.id === this.selectedId();
        const icon = L.divIcon({ className: '', html: `<div class="pv-dot ${sel ? 'sel' : ''}"><i></i><b></b></div>`, iconSize: [18, 18], iconAnchor: [9, 9] });
        const m = L.marker(pos, { icon, riseOnHover: true }).addTo(this.group);
        const eq = d.equipements.map((e) => `${e.nombre} × ${esc(e.designation || typesOf(e).map((t) => EQUIP_SHORT[t]).join(' + '))}`).join(', ');
        const html = document.createElement('div');
        html.className = 'pv-pop';
        html.innerHTML = `<h4>${esc(d.raisonSociale || 'Utilisateur')}</h4><p><b>${esc(d.zone)}</b> · ${d.faitLe.split('-').reverse().join('/')}</p><p>${eq}</p><p><a>Ouvrir le PV ${esc(d.numero)} →</a></p>`;
        html.querySelector('a')?.addEventListener('click', () => this.open.emit(d.id));
        m.bindPopup(html);
        if (sel) m.openPopup();
      }
    }
    if (ly.prevision) {
      for (const h of this.hotspots()) {
        L.circle([h.lat, h.lon], { radius: h.radiusM, color: '#ee8a2c', weight: 2, dashArray: '6 6', fillColor: '#ee8a2c', fillOpacity: 0.14 }).bindTooltip(`${h.connu ? 'Foyer actif' : 'Extension probable'} — ${h.zone} · risque ${h.score}/100`, { className: 'zone-lbl' }).addTo(this.group);
        pts.push([h.lat, h.lon]);
      }
    }
    if (!this.fitted && pts.length) { map.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 14 }); this.fitted = true; }
    const sel = this.selectedId();
    const s = items.find((d) => d.id === sel);
    if (s) map.setView([s.lat as number, s.lon as number], Math.max(map.getZoom(), 15), { animate: true });
  }

  fit(): void {
    const pts = this.items().filter((d) => d.lat !== null && d.lon !== null).map((d) => [d.lat, d.lon] as L.LatLngTuple);
    if (this.map && pts.length) this.map.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 14 });
  }

  ngOnDestroy(): void { this.map?.remove(); }
}
