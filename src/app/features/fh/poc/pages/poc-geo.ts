import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DataGrid, GridColumn } from '../components/data-grid';
import { LinkDrawer } from '../components/link-drawer';
import { SiteDrawer } from '../components/site-drawer';
import { PocMap, MapLayers } from '../components/poc-map';
import { PocResult } from '../poc.models';
import { PocStateService } from '../services/poc-state.service';
import { PocEmpty } from './poc-empty';


@Component({
  selector: 'app-poc-geo',
  imports: [DataGrid, LinkDrawer, SiteDrawer, PocMap, PocEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Faisceaux hertziens</div>
          <h1>Cartographie et contrôle géographique</h1>
          <p>Position des sites et des liaisons.</p>
        </div>
      </header>
      @if (a(); as a) {
        <div class="tabs" role="tablist">
          <button role="tab" type="button" [attr.aria-selected]="tab() === 'carte'" [class.on]="tab() === 'carte'" (click)="tab.set('carte')">Carte</button>
          <button role="tab" type="button" [attr.aria-selected]="tab() === 'table'" [class.on]="tab() === 'table'" (click)="tab.set('table')">Tableau</button>
        </div>

        @if (tab() === 'carte') {
          <section class="card mapcard">
            <div class="layers">
              <input class="input find" type="search" placeholder="Aller à un site ou une liaison…" aria-label="Aller à un site ou une liaison" (keydown.enter)="find($any($event.target).value)" />
              <label><input type="checkbox" [checked]="layers().sites" (change)="toggle('sites')" /> Sites</label>
              <label><input type="checkbox" [checked]="layers().links" (change)="toggle('links')" /> Liaisons</label>
              <label><input type="checkbox" [checked]="layers().onlyAlerts" (change)="toggle('onlyAlerts')" /> Alertes seulement</label>
            </div>
            <div class="map"><app-poc-map [results]="a.results" [layers]="layers()" [selectedId]="state.selectedId()" [selectedSite]="state.selectedSiteId()" (pick)="state.selectedId.set($event)" (pickSite)="state.selectedSiteId.set($event)" /></div>
            <p class="muted small">{{ drawn() }} liaison(s) sur {{ a.results.length }} ont des coordonnées aux deux extrémités. Les noms des sites s'affichent en zoomant.</p>
            @if (missing().length) {
              <p class="muted small">Liaison(s) non tracée(s), coordonnées introuvables : {{ missing().join(' ; ') }}. Renseignez les coordonnées du site dans le fichier ou vérifiez son identifiant.</p>
            }
          </section>
        } @else {
          <section class="card">
            <app-data-grid [rows]="shown()" [columns]="cols" [pageSize]="12" [clickable]="true" [rowKey]="key" [selected]="state.selectedId()"
                           (rowClick)="state.selectedId.set($event.id)" placeholder="Rechercher un site, un message…" emptyText="Aucune liaison pour ce filtre." />
          </section>
        }
      } @else { <app-poc-empty /> }
    </div>
    <app-site-drawer />
    <app-link-drawer />
  `,
  styles: `
    .grid.kpis { margin-bottom: 16px; }
    .tabs { display: flex; gap: 4px; margin-bottom: 12px; }
    .tabs button { border: 1px solid var(--line); background: var(--surface); padding: 8px 18px; border-radius: 8px 8px 0 0; cursor: pointer; font: inherit; font-weight: 600; color: var(--ink-soft); }
    .tabs button.on { background: var(--navy-800); border-color: var(--navy-800); color: #fff; }
    .map { height: 620px; border-radius: 16px; overflow: hidden; }
    .find { max-width: 300px; flex: 1 1 220px; }
    .layers { display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: center; margin-bottom: 12px; }
    .layers label { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; }
    .legend { margin-left: auto; display: inline-flex; gap: 6px; align-items: center; color: var(--ink-soft); font-size: 12px; }
    .legend i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; margin-left: 8px; }
    .legend i.ok { background: #1b8a5a; } .legend i.lb { background: #b58a05; } .legend i.freq { background: #d9731a; } .legend i.both { background: #c8323a; }
    .chips { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
    .chip { border: 1px solid var(--line); background: var(--surface); border-radius: 999px; padding: 4px 12px; cursor: pointer; font: inherit; }
    .chip.on { background: var(--navy-800); color: #fff; border-color: var(--navy-800); }
  `,
})
export class PocGeoPage {
  protected readonly state = inject(PocStateService);
  protected readonly a = this.state.analysis;
  protected readonly cfg = this.state.config;
  protected readonly tab = signal<'carte' | 'table'>('carte');
  protected readonly layers = signal<MapLayers>({ sites: true, links: true, onlyAlerts: false });
  protected readonly key = (r: PocResult) => r.id;
  protected readonly drawn = computed(() => this.a()?.results.filter((r) => r.latA !== null && r.latB !== null && r.lonA !== null && r.lonB !== null).length ?? 0);
  protected readonly missing = computed(() => (this.a()?.results ?? []).filter((r) => r.latA === null || r.lonA === null || r.latB === null || r.lonB === null).slice(0, 12).map((r) => `${r.siteIdA} → ${r.siteIdB}`));
  protected readonly shown = computed(() => this.a()?.results ?? []);
  protected find(q: string) {
    const t = q.trim().toLowerCase();
    if (!t) return;
    const results = this.a()?.results ?? [];
    const link = results.find((r) => r.id.toLowerCase().includes(t));
    if (link) { this.state.selectedId.set(link.id); return; }
    for (const r of results) {
      if (r.siteIdA.toLowerCase().includes(t) || r.nomA.toLowerCase().includes(t)) { this.state.selectedSiteId.set(r.siteIdA); return; }
      if (r.siteIdB.toLowerCase().includes(t) || r.nomB.toLowerCase().includes(t)) { this.state.selectedSiteId.set(r.siteIdB); return; }
    }
  }
  protected toggle(k: keyof MapLayers) {
    this.layers.update((l) => ({ ...l, [k]: !l[k] }));
  }
  protected readonly cols: GridColumn<PocResult>[] = [
    { key: 'id', header: 'Id', value: (r) => r.id },
    { key: 'a', header: 'Site A', value: (r) => r.siteIdA },
    { key: 'b', header: 'Site B', value: (r) => r.siteIdB },
    { key: 'km', header: 'Distance (km)', value: (r) => r.distanceKm, align: 'right' },
  ];
}
