import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, inject, input, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { ajouterExportCarte } from '../../../core/map-export';

export interface MapPt { lat: number; lon: number; c: string; r?: number; tip?: string }
export interface MapLegend { c: string; l: string }

/** Carte légère (rendu canvas) pour plusieurs dizaines de milliers de points : localités ANSD, mesures, statuts. */
@Component({
  selector: 'qos-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #host class="map" role="application" [attr.aria-label]="label()"></div>
    @if (legend().length) { <div class="lg">@for (x of legend(); track x.l) { <span><i [style.background]="x.c"></i>{{ x.l }}</span> }</div> }`,
  styles: `
    :host { display: block; position: relative; }
    .map { height: var(--h, 520px); border-radius: 14px; background: #dfe9f7; z-index: 0; }
    .lg { position: absolute; left: 10px; bottom: 10px; z-index: 500; background: rgba(255,255,255,.94); border-radius: 10px; padding: 7px 10px; display: grid; gap: 3px; font: 600 11.5px var(--font-body); color: #0d2d61; box-shadow: 0 2px 8px rgba(0,0,0,.2); }
    .lg i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; }
    :host ::ng-deep .qp h4 { margin: 0 0 3px; font-size: 13px; color: #0d2d61; } :host ::ng-deep .qp p { margin: 1px 0; font-size: 12px; }
  `,
})
export class QosMap implements OnDestroy {
  readonly points = input.required<MapPt[]>();
  readonly legend = input<MapLegend[]>([]);
  readonly label = input('Carte');
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly root = inject(ElementRef<HTMLElement>);
  private map: L.Map | null = null;
  private layer = L.layerGroup();
  private canvas = L.canvas({ padding: 0.3 });
  private ready = false;
  private fitted = false;

  constructor() {
    afterNextRender(() => {
      const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { crossOrigin: true, maxZoom: 18, attribution: '© OpenStreetMap' });
      const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { crossOrigin: true, maxZoom: 18, attribution: 'Imagerie © Esri' });
      this.map = L.map(this.host().nativeElement, { preferCanvas: true, layers: [osm] }).setView([14.4, -14.6], 7);
      ajouterExportCarte(this.map, () => this.label(), () => this.root.nativeElement);
      L.control.layers({ OpenStreetMap: osm, Satellite: sat }, undefined, { collapsed: true }).addTo(this.map);
      L.control.scale({ metric: true, imperial: false }).addTo(this.map);
      this.layer.addTo(this.map); this.ready = true; this.draw();
    });
    effect(() => { this.points(); if (this.ready) this.draw(); });
  }

  private draw(): void {
    this.layer.clearLayers();
    const pts = this.points();
    for (const p of pts) {
      const m = L.circleMarker([p.lat, p.lon], { renderer: this.canvas, radius: p.r ?? 2.5, color: p.c, weight: 0, fillColor: p.c, fillOpacity: 0.85 });
      if (p.tip) m.bindPopup(() => `<div class="qp">${p.tip}</div>`);
      m.addTo(this.layer);
    }
    if (!this.fitted && pts.length) { this.fitted = true; this.map?.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lon] as L.LatLngTuple)), { padding: [20, 20] }); }
  }

  ngOnDestroy(): void { this.map?.remove(); }
}
