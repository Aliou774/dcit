import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, effect, input, output, viewChild } from '@angular/core';
import { ajouterExportCarte } from '../../../core/map-export';
import { CtlHtml, Couches, MlMap, cadrer, cercle, creerCarte, feat, quandPrete, zl, legendeRepliable } from '../../../core/maplibre';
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
  private map: MlMap | null = null;
  private couches: Couches | null = null;
  private ready = false;
  private fitted = false;

  constructor() {
    afterNextRender(() => {
      const map = creerCarte(this.host().nativeElement, { centre: [14.72, -17.45], zoom: 11 });
      ajouterExportCarte(map, 'interferences');
      this.map = map; this.couches = new Couches(map, 'im');
      const d = document.createElement('div'); d.className = 'map-legend';
      d.innerHTML = `<b>Légende</b><span><i style="background:#e0222e"></i>Équipement démantelé</span><span><i style="background:rgba(224,34,46,.25);border:1px solid #e0222e"></i>Zone de couverture brouillée</span><span><i style="background:rgba(238,138,44,.25);border:1px dashed #ee8a2c"></i>Zone à risque prévue</span>`;
      legendeRepliable(d, 'droite'); map.addControl(new CtlHtml(d), 'bottom-right');
      quandPrete(map, () => { this.ready = true; this.draw(); });
    });
    effect(() => { this.items(); this.layers(); this.hotspots(); this.selectedId(); if (this.ready) this.draw(); });
  }

  private draw(): void {
    const map = this.map, cs = this.couches;
    if (!map || !cs) return;
    cs.vider();
    const ly = this.layers();
    const pts: [number, number][] = [];
    const items = this.items().filter((d) => d.lat !== null && d.lon !== null);
    if (ly.zones) {
      const by = new Map<string, number>();
      items.forEach((d) => by.set(d.zone, (by.get(d.zone) ?? 0) + totalEquipements(d)));
      const mx = Math.max(1, ...by.values());
      const fz = [];
      for (const [z, n] of by) {
        const c = ZONES.find((x) => x[0] === z);
        const g = items.filter((d) => d.zone === z);
        const la = g.reduce((s, d) => s + (d.lat as number), 0) / g.length;
        const lo = g.reduce((s, d) => s + (d.lon as number), 0) / g.length;
        const t = n / mx;
        fz.push(feat({ type: 'Polygon', coordinates: cercle(la ?? c?.[1] ?? 0, lo ?? c?.[2] ?? 0, 700 + t * 1100) }, { f: t > 0.66 ? '#c8323a' : t > 0.33 ? '#ee8a2c' : '#f2c14e', o: 0.25 + t * 0.25, tip: `${esc(z)} : ${n} équipement(s)` }));
      }
      const { fill } = cs.polygones(fz, { fill: ['get', 'f'], fillOpacity: ['get', 'o'], line: '#c8323a', lineWidth: 1 });
      cs.infoBulle(fill, (p) => `<b>${String(p['tip'])}</b>`);
    }
    const cov: ReturnType<typeof feat>[] = [];
    for (const d of items) {
      pts.push([d.lat as number, d.lon as number]);
      if (ly.couverture) cov.push(feat({ type: 'Polygon', coordinates: cercle(d.lat as number, d.lon as number, cover(d)) }));
    }
    if (cov.length) cs.polygones(cov, { fill: '#e0222e', fillOpacity: 0.16, line: '#e0222e', lineWidth: 1.2 });
    if (ly.prevision) {
      const fh = [];
      for (const h of this.hotspots()) {
        fh.push(feat({ type: 'Polygon', coordinates: cercle(h.lat, h.lon, h.radiusM) }, { tip: `${h.connu ? 'Foyer actif' : 'Extension probable'} — ${esc(h.zone)} · risque ${h.score}/100` }));
        pts.push([h.lat, h.lon]);
      }
      if (fh.length) { const { fill } = cs.polygones(fh, { fill: '#ee8a2c', fillOpacity: 0.14, line: '#ee8a2c', lineWidth: 2, dash: [3, 3] }); cs.infoBulle(fill, (p) => String(p['tip'])); }
    }
    if (ly.points) {
      for (const d of items) {
        const sel = d.id === this.selectedId();
        const el = document.createElement('div'); el.style.cssText = 'width:18px;height:18px'; el.innerHTML = `<div class="pv-dot ${sel ? 'sel' : ''}"><i></i><b></b></div>`;
        const eq = d.equipements.map((e) => `${e.nombre} × ${esc(e.designation || typesOf(e).map((t) => EQUIP_SHORT[t]).join(' + '))}`).join(', ');
        const html = document.createElement('div');
        html.className = 'pv-pop';
        html.innerHTML = `<h4>${esc(d.raisonSociale || 'Utilisateur')}</h4><p><b>${esc(d.zone)}</b> · ${d.faitLe.split('-').reverse().join('/')}</p><p>${eq}</p><p><a>Ouvrir le PV ${esc(d.numero)} →</a></p>`;
        html.querySelector('a')?.addEventListener('click', () => this.open.emit(d.id));
        cs.repere(d.lat as number, d.lon as number, el, { popup: html, ouvert: sel });
      }
    }
    if (!this.fitted && pts.length) { cadrer(map, pts, { padding: 50, maxZoom: 14, animer: false }); this.fitted = true; }
    const sel = this.selectedId();
    const s = items.find((d) => d.id === sel);
    if (s) map.easeTo({ center: [s.lon as number, s.lat as number], zoom: Math.max(map.getZoom(), zl(15)), duration: 500 });
  }

  fit(): void {
    const pts = this.items().filter((d) => d.lat !== null && d.lon !== null).map((d) => [d.lat as number, d.lon as number] as [number, number]);
    if (this.map && pts.length) cadrer(this.map, pts, { padding: 50, maxZoom: 14 });
  }

  ngOnDestroy(): void { this.couches?.vider(); this.map?.remove(); }
}
