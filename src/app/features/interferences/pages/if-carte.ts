import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IfMap, MapLayers } from '../components/if-map';
import { predict } from '../engine/predict';
import { EQUIP_SHORT, EquipType, typesOf } from '../models';
import { InterfStore } from '../services/interf-store.service';

@Component({
  selector: 'if-carte',
  imports: [IfMap, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Traitement des interférences</div>
          <h1>Carte des démantèlements</h1>
          <p>Chaque équipement saisi est localisé par un point rouge et son rayon d’influence estimé. Les zones les plus impactées ressortent par intensité.</p>
        </div>
      </header>
      <div class="card bar">
        @for (l of layerDefs; track l[0]) {
          <button type="button" class="chip" role="switch" [attr.aria-checked]="layers()[l[0]]" [class.on]="layers()[l[0]]" (click)="toggle(l[0])">{{ l[1] }}</button>
        }
        <select class="select" aria-label="Type" (change)="type.set($any($event.target).value)">
          <option value="">Tous les équipements</option>
          @for (t of types; track t[0]) { <option [value]="t[0]">{{ t[1] }}</option> }
        </select>
        <span class="muted small">{{ items().length }} PV géolocalisé(s)</span>
      </div>
      <div class="grid2">
        <div class="mapbox card"><if-map [items]="items()" [layers]="layers()" [hotspots]="hot()" [selectedId]="selId()" (open)="open($event)" /></div>
        <aside class="card">
          <h3>Zones les plus impactées</h3>
          <ol class="top">
            @for (z of top(); track z.name) { <li><span>{{ z.name }}</span><i [style.width.%]="z.pct"></i><b>{{ z.n }}</b></li> } @empty { <li class="muted">Aucun PV géolocalisé.</li> }
          </ol>
          <p class="muted small">Disque rouge : rayon d’influence estimé (≈ 300 à 900 m selon le nombre et le type d’équipements). Zones à risque (couche « Prévision IA ») : voir la page Prévisions IA.</p>
          <a class="btn" routerLink="/interferences/nouveau">+ Nouveau PV</a>
        </aside>
      </div>
    </div>
  `,
  styles: `
    .bar { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-bottom: 16px; }
    .chip { border: 1px solid var(--line); background: var(--surface); border-radius: 999px; padding: 7px 14px; cursor: pointer; font: 600 13px var(--font-body); color: var(--ink-soft); }
    .chip.on { background: var(--navy-800); color: #fff; border-color: var(--navy-800); }
    .grid2 { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; } .mapbox { padding: 8px; height: max(760px, calc(100vh - 150px)); } .mapbox if-map { display: block; height: 100%; }
    .top { list-style: none; margin: 0 0 12px; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px 28px; } .top li { display: grid; grid-template-columns: 1fr 30px; gap: 4px 8px; font-size: 13px; position: relative; }
    .top i { grid-column: 1 / 3; grid-row: 2; height: 6px; border-radius: 4px; background: linear-gradient(90deg, #f06b6b, #c8202b); } .top b { text-align: right; }
    @media (max-width: 1000px) { .mapbox { height: 600px; } }
  `,
})
export class IfCarte {
  private readonly store = inject(InterfStore);
  private readonly router = inject(Router);
  protected readonly types = Object.entries(EQUIP_SHORT);
  protected readonly layerDefs: [keyof MapLayers, string][] = [['points', 'Points rouges'], ['couverture', 'Rayon d’influence'], ['zones', 'Intensité par zone'], ['prevision', 'Prévision IA']];
  protected readonly layers = signal<MapLayers>({ couverture: true, zones: true, prevision: false, points: true });
  protected readonly type = signal('');
  protected readonly selId = signal<string | null>(inject(ActivatedRoute).snapshot.queryParamMap.get('pv'));
  protected readonly items = computed(() => this.store.items().filter((d) => d.lat !== null && d.lon !== null && (!this.type() || d.equipements.some((e) => typesOf(e).includes(this.type() as EquipType)))));
  protected readonly hot = computed(() => (this.layers().prevision ? predict(this.store.items()).hotspots : []));
  protected readonly top = computed(() => {
    const m = new Map<string, number>();
    for (const d of this.items()) m.set(d.zone || 'Non localisée', (m.get(d.zone || 'Non localisée') ?? 0) + 1);
    const a = [...m].map(([name, n]) => ({ name, n })).sort((x, y) => y.n - x.n).slice(0, 8);
    const mx = Math.max(1, ...a.map((x) => x.n));
    return a.map((x) => ({ ...x, pct: (x.n / mx) * 100 }));
  });
  protected toggle(k: keyof MapLayers) { this.layers.update((l) => ({ ...l, [k]: !l[k] })); }
  protected open(id: string) { void this.router.navigate(['/interferences/registre'], { queryParams: { pv: id } }); }
}
