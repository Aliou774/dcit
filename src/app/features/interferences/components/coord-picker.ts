import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, input, output, viewChild } from '@angular/core';
import type { Marker } from 'maplibre-gl';
import { MlMap, creerCarte, maplibregl, zl } from '../../../core/maplibre';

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
  private map: MlMap | null = null;
  private marker: Marker | null = null;

  constructor() {
    afterNextRender(() => {
      const map = creerCarte(this.host().nativeElement, { centre: [14.72, -17.45], zoom: 11, fonds: false, echelle: false });
      this.map = map;
      map.on('click', (e) => this.picked.emit({ lat: Math.round(e.lngLat.lat * 1e6) / 1e6, lon: Math.round(e.lngLat.lng * 1e6) / 1e6 }));
      map.once('load', () => this.sync(true));
    });
    effect(() => { this.lat(); this.lon(); this.sync(false); });
  }

  private sync(first: boolean): void {
    const map = this.map;
    const la = this.lat();
    const lo = this.lon();
    if (!map) return;
    if (la === null || lo === null) { this.marker?.remove(); this.marker = null; return; }
    if (!this.marker) {
      const el = document.createElement('div');
      el.style.cssText = 'width:20px;height:20px;border-radius:50%;background:#e0222e;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.45)';
      this.marker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat([lo, la]).addTo(map);
      this.marker.on('dragend', () => { const p = this.marker!.getLngLat(); this.picked.emit({ lat: Math.round(p.lat * 1e6) / 1e6, lon: Math.round(p.lng * 1e6) / 1e6 }); });
    } else this.marker.setLngLat([lo, la]);
    map.easeTo({ center: [lo, la], zoom: first ? zl(15) : Math.max(map.getZoom(), zl(14)), duration: first ? 0 : 400 });
  }

  ngOnDestroy(): void { this.map?.remove(); }
}
