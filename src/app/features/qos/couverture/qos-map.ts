import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, inject, input, viewChild, signal } from '@angular/core';
import { ajouterExportCarte } from '../../../core/map-export';
import { Couches, MlMap, cadrer, creerCarte, feat, maplibregl, quandPrete } from '../../../core/maplibre';

export interface MapPt { lat: number; lon: number; c: string; r?: number; tip?: string; i?: number }
export interface MapLegend { c: string; l: string }

/** Carte légère (rendu canvas) pour plusieurs dizaines de milliers de points : localités ANSD, mesures, statuts. */
@Component({
  selector: 'qos-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #host class="map" role="application" [attr.aria-label]="label()"></div>
    @if (legend().length) { <div class="lg lgx" [class.red]="rep()"><b><span class="lgn">Légende</span><button type="button" class="lgb" (click)="rep.set(!rep())" [attr.aria-expanded]="!rep()" [attr.aria-label]="rep() ? 'Afficher la légende' : 'Réduire la légende'"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path [attr.d]="rep() ? 'm9 6 6 6-6 6' : 'm15 6-6 6 6 6'" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button></b>@for (x of legend(); track x.l) { <span><i [style.background]="x.c"></i>{{ x.l }}</span> }</div> }`,
  styles: `
    :host { display: block; position: relative; }
    .map { height: var(--h, 520px); border-radius: 14px; background: #dfe9f7; z-index: 0; }
    .lg { position: absolute; left: 10px; bottom: 10px; z-index: 500; background: rgba(255,255,255,.94); border-radius: 10px; padding: 7px 10px; display: grid; gap: 3px; font: 600 11.5px var(--font-body); color: #0d2d61; box-shadow: 0 2px 8px rgba(0,0,0,.2); }
    .lg i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; }
    :host ::ng-deep .qp h4 { margin: 0 0 3px; font-size: 13px; color: #0d2d61; } :host ::ng-deep .qp p { margin: 1px 0; font-size: 12px; } :host ::ng-deep .qpt { border-collapse: collapse; font-size: 12px; } :host ::ng-deep .qpt th { text-align: left; font-weight: 500; color: #55637d; padding: 2px 12px 2px 0; } :host ::ng-deep .qpt td { font-weight: 700; color: #0d2d61; padding: 2px 0; }
  `,
})
export class QosMap implements OnDestroy {
  readonly points = input.required<MapPt[]>();
  protected readonly rep = signal(false);
  readonly legend = input<MapLegend[]>([]);
  readonly label = input('Carte');
  /** Infobulle construite au clic à partir de `MapPt.i` (évite de préparer des milliers de textes). */
  readonly tipDe = input<((i: number) => string) | null>(null);
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly root = inject(ElementRef<HTMLElement>);
  private map: MlMap | null = null;
  private couches: Couches | null = null;
  private ready = false;
  private fitted = false;

  constructor() {
    afterNextRender(() => {
      const map = creerCarte(this.host().nativeElement, { centre: [14.4, -14.6], zoom: 7, zoomCtl: 'top-left', echelle: 'bottom-right' });
      this.map = map; ajouterExportCarte(map, () => this.label(), () => this.root.nativeElement);
      this.couches = new Couches(map, 'qm');
      quandPrete(map, () => { this.ready = true; this.draw(); });
    });
    effect(() => { this.points(); if (this.ready) this.draw(); });
  }

  private draw(): void {
    const map = this.map, cs = this.couches; if (!map || !cs) return;
    cs.vider();
    const pts = this.points();
    const { layer } = cs.points(pts.map((p) => feat({ type: 'Point', coordinates: [p.lon, p.lat] }, { c: p.c, r: p.r ?? 2.5, tip: p.tip ?? '', i: p.i ?? -1 })), { radius: ['get', 'r'], color: ['get', 'c'], strokeWidth: 0, opacity: 0.85 });
    cs.clic(layer, (p, e) => { const f = this.tipDe(); const tip = f && Number(p['i']) >= 0 ? f(Number(p['i'])) : String(p['tip'] ?? ''); if (!tip) return; new maplibregl.Popup({ className: 'map-pop', maxWidth: '320px' }).setLngLat(e.lngLat).setHTML(`<div class="qp">${tip}</div>`).addTo(map); });
    if (!this.fitted && pts.length) { this.fitted = true; cadrer(map, pts.map((p) => [p.lat, p.lon]), { padding: 20, animer: false }); }
  }

  ngOnDestroy(): void { this.couches?.vider(); this.map?.remove(); }
}
