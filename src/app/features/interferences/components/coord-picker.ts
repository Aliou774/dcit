import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, input, output, viewChild } from '@angular/core';
import * as L from 'leaflet';

/** Mini-carte pour choisir l'emplacement d'un équipement : un clic place le repère, qui peut aussi être déplacé. */
@Component({
  selector: 'if-coord-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #host class="m" role="application" aria-label="Choisir l'emplacement sur la carte"></div>`,
  styles: `:host { display: block; } .m { height: 260px; border-radius: 12px; border: 1px solid var(--line); z-index: 0; }`,
})
export class CoordPicker implements OnDestroy {
  readonly lat = input<number | null>(null);
  readonly lon = input<number | null>(null);
  readonly picked = output<{ lat: number; lon: number }>();
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private map: L.Map | null = null;
  private marker: L.Marker | null = null;

  constructor() {
    afterNextRender(() => {
      const map = L.map(this.host().nativeElement, { zoomControl: true }).setView([14.72, -17.45], 11);
      this.map = map;
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      map.on('click', (e: L.LeafletMouseEvent) => this.picked.emit({ lat: Math.round(e.latlng.lat * 1e6) / 1e6, lon: Math.round(e.latlng.lng * 1e6) / 1e6 }));
      setTimeout(() => map.invalidateSize(), 80);
      this.sync(true);
    });
    effect(() => { this.lat(); this.lon(); this.sync(false); });
  }

  private sync(first: boolean): void {
    const map = this.map;
    const la = this.lat();
    const lo = this.lon();
    if (!map) return;
    if (la === null || lo === null) { this.marker?.remove(); this.marker = null; return; }
    const icon = L.divIcon({ className: '', html: '<div style="width:20px;height:20px;border-radius:50%;background:#e0222e;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.45)"></div>', iconSize: [20, 20], iconAnchor: [10, 10] });
    if (!this.marker) {
      this.marker = L.marker([la, lo], { icon, draggable: true }).addTo(map);
      this.marker.on('dragend', () => { const p = this.marker!.getLatLng(); this.picked.emit({ lat: Math.round(p.lat * 1e6) / 1e6, lon: Math.round(p.lng * 1e6) / 1e6 }); });
    } else this.marker.setLatLng([la, lo]);
    map.setView([la, lo], first ? 15 : Math.max(map.getZoom(), 14));
  }

  ngOnDestroy(): void { this.map?.remove(); }
}
