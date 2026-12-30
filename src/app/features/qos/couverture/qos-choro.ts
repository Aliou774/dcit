import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, inject, input, output, viewChild, signal } from '@angular/core';
import { ajouterExportCarte } from '../../../core/map-export';
import { Couches, MlMap, creerCarte, feat, maplibregl, quandPrete } from '../../../core/maplibre';

export interface Zone { cle: string; geom: GeoJSON.Geometry; c: string; tip: string }
export interface ZoneLeg { c: string; l: string }

/** Carte de zones colorées (communes, hexagones) avec sélection au clic. */
@Component({
  selector: 'qos-choro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #host class="map" role="application" [attr.aria-label]="label()"></div>
    @if (legend().length) { <div class="lg lgx" [class.red]="rep()"><b><span class="lgn">Légende</span><button type="button" class="lgb" (click)="rep.set(!rep())" [attr.aria-expanded]="!rep()" [attr.aria-label]="rep() ? 'Afficher la légende' : 'Réduire la légende'"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path [attr.d]="rep() ? 'm9 6 6 6-6 6' : 'm15 6-6 6 6 6'" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button></b>@for (x of legend(); track x.l) { <span><i [style.background]="x.c"></i>{{ x.l }}</span> }</div> }`,
  styles: `
    :host { display: block; position: relative; }
    .map { height: var(--h, 520px); border-radius: 14px; background: #dfe9f7; z-index: 0; }
    .lg { position: absolute; left: 10px; bottom: 10px; z-index: 500; background: rgba(255,255,255,.94); border-radius: 10px; padding: 7px 10px; display: grid; gap: 3px; font: 600 11.5px var(--font-body); color: #0d2d61; box-shadow: 0 2px 8px rgba(0,0,0,.2); }
    .lg i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; }
  `,
})
export class QosChoro implements OnDestroy {
  readonly zones = input.required<Zone[]>();
  protected readonly rep = signal(false);
  readonly legend = input<ZoneLeg[]>([]);
  readonly label = input('Carte');
  readonly selection = input<string | null>(null);
  readonly vide = input('#aab3c3');
  readonly traits = input<GeoJSON.Geometry[]>([]);
  readonly pick = output<string>();
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly root = inject(ElementRef<HTMLElement>);
  private map: MlMap | null = null;
  private couches: Couches | null = null;
  private ready = false;
  private sig = -1;
  private selVue: string | null = null;

  constructor() {
    afterNextRender(() => {
      const map = creerCarte(this.host().nativeElement, { centre: [14.4, -14.6], zoom: 7, fonds: false, zoomCtl: 'top-left', echelle: 'bottom-right' });
      this.map = map; ajouterExportCarte(map, () => this.label(), () => this.root.nativeElement);
      this.couches = new Couches(map, 'qc');
      quandPrete(map, () => { this.ready = true; this.dessiner(); });
    });
    effect(() => { this.zones(); this.selection(); this.traits(); if (this.ready) this.dessiner(); });
  }

  private dessiner(): void {
    const map = this.map, cs = this.couches; if (!map || !cs) return;
    cs.vider(); const zs = this.zones(), sel = this.selection();
    const feats = zs.map((z) => feat(z.geom, { k: z.cle, c: z.c, t: z.tip, s: z.cle === sel ? 1 : 0 }));
    const { source, fill } = cs.polygones(feats, { fill: ['get', 'c'], fillOpacity: 0.78, line: ['case', ['==', ['get', 's'], 1], '#0d2d61', '#ffffff'], lineWidth: ['case', ['==', ['get', 's'], 1], 2.5, 0.6] });
    cs.couche(source, { type: 'line', filter: ['==', ['get', 's'], 1], paint: { 'line-color': '#0d2d61', 'line-width': 2.8 } });
    if (this.traits().length) cs.lignes(this.traits().map((g) => feat(g, {})), { color: '#0d2d61', width: 2, opacity: 0.85, cap: 'butt' });
    if (sel !== this.selVue) {
      this.selVue = sel; const z = sel ? zs.find((x) => x.cle === sel) : null;
      if (z) { const bb = new maplibregl.LngLatBounds(); const aj = (c: unknown): void => { if (Array.isArray(c) && typeof c[0] === 'number') bb.extend(c as [number, number]); else if (Array.isArray(c)) c.forEach(aj); }; aj((z.geom as GeoJSON.Polygon).coordinates); if (!bb.isEmpty()) map.fitBounds(bb, { padding: 40, maxZoom: 10, duration: 500 }); }
    }
    cs.infoBulle(fill, (p) => String(p['t'] ?? ''));
    cs.clic(fill, (p) => this.pick.emit(String(p['k'])));
    if (zs.length && zs.length !== this.sig) {
      this.sig = zs.length; const actifs = zs.filter((z) => z.c !== this.vide()); const b = new maplibregl.LngLatBounds();
      const ajoute = (c: unknown): void => { if (Array.isArray(c) && typeof c[0] === 'number') b.extend(c as [number, number]); else if (Array.isArray(c)) c.forEach(ajoute); };
      (actifs.length ? actifs : zs).forEach((z) => ajoute((z.geom as GeoJSON.Polygon).coordinates));
      if (!b.isEmpty()) map.fitBounds(b, { padding: 24, maxZoom: 10, duration: 0 });
    }
  }

  ngOnDestroy(): void { this.couches?.vider(); this.map?.remove(); }
}
