import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Kpi } from '../../fh/poc/components/kpi';
import { BarList } from '../../fh/poc/components/bar-list';
import { IfCols, IfDonut } from '../components/charts';
import { EQUIP_SHORT } from '../models';
import { NO_FILTER, StatFilter, applyFilter, computeStats, monthLabel } from '../engine/stats';
import { InterfStore } from '../services/interf-store.service';

@Component({
  selector: 'if-stats',
  imports: [Kpi, BarList, IfCols, IfDonut],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">Traitement des interférences</div>
        <h1>Statistiques</h1>
        <p>Zones les plus impactées, équipements saisis, opérateurs concernés et évolution dans le temps.</p>
      </div></header>

      <div class="card bar">
        <label>Du <input class="input" type="date" [value]="f().from" (input)="set('from', $event)" /></label>
        <label>Au <input class="input" type="date" [value]="f().to" (input)="set('to', $event)" /></label>
        <select class="select" aria-label="Opérateur" (change)="set('operateur', $event)"><option value="">Tous opérateurs</option>@for (o of ops; track o) { <option [value]="o">{{ o }}</option> }</select>
        <select class="select" aria-label="Type" (change)="set('type', $event)"><option value="">Tous équipements</option>@for (t of types; track t[0]) { <option [value]="t[0]">{{ t[1] }}</option> }</select>
        <select class="select" aria-label="Zone" (change)="set('zone', $event)"><option value="">Toutes zones</option>@for (z of zoneList(); track z) { <option [value]="z">{{ z }}</option> }</select>
        <button class="btn ghost sm" type="button" (click)="f.set(none)">Réinitialiser</button>
      </div>

      @if (!s().pv) {
        <div class="card empty"><h3>Aucune donnée pour ces critères</h3><p class="muted">Les statistiques se construisent à partir des PV enregistrés.</p></div>
      } @else {
        <div class="grid kpis">
          <app-kpi label="PV de démantèlement" [value]="s().pv + ''" [sub]="'Dernier : ' + s().derniere" icon="check" />
          <app-kpi label="Équipements saisis" [value]="s().equipements + ''" [sub]="s().actifs + ' actifs · ' + s().eteints + ' éteints'" icon="alert" tone="bad" />
          <app-kpi label="Zones touchées" [value]="s().zones + ''" [sub]="'Moyenne : ' + s().moyenneMois.toFixed(1) + ' PV / mois'" icon="pin" tone="warn" />
          <app-kpi label="Puissance moyenne" [value]="s().puissanceMoyW !== null ? s().puissanceMoyW!.toFixed(1) + ' W' : '—'" [sub]="s().hauteurMoy !== null ? 'Hauteur antenne moy. ' + s().hauteurMoy!.toFixed(1) + ' m' : 'Hauteur n.c.'" icon="score" tone="ok" />
        </div>

        <div class="cols">
          <section class="card"><h3>Zones les plus impactées</h3><app-bar-list [items]="zonesBars()" /></section>
          <section class="card"><h3>Évolution mensuelle des PV</h3><if-cols [data]="months()" label="PV par mois" /></section>
          <section class="card"><h3>Type d’équipement</h3><if-donut [items]="s().parType" label="Types d’équipement" unit="équipements" /></section>
          <section class="card"><h3>Opérateurs affectés</h3><if-donut [items]="s().parOperateur" label="Opérateurs" unit="mentions" /></section>
          <section class="card"><h3>Raisons d’installation</h3><app-bar-list [items]="bars(s().parRaison)" /></section>
          <section class="card"><h3>Secteur d’activité de l’utilisateur</h3><app-bar-list [items]="bars(s().parSecteur)" /></section>
          <section class="card"><h3>Jour de la semaine</h3><app-bar-list [items]="bars(s().parJour)" /></section>
          <section class="card"><h3>Bandes de fréquences concernées</h3><app-bar-list [items]="bars(s().parBande)" /></section>
        </div>

        <section class="card">
          <h3>Sites récidivistes</h3>
          @if (s().recidives.length) {
            <div class="table-wrap"><table class="data"><thead><tr><th>Raison sociale</th><th>Nombre de PV</th></tr></thead><tbody>@for (r of s().recidives; track r.name) { <tr><td>{{ r.name }}</td><td><span class="badge both">{{ r.n }}</span></td></tr> }</tbody></table></div>
          } @else { <p class="muted">Aucune raison sociale n’apparaît dans plusieurs PV.</p> }
        </section>
      }
    </div>
  `,
  styles: `
    .bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; margin-bottom: 16px; } .bar label { display: grid; gap: 4px; font-size: 12px; color: var(--ink-faint); font-weight: 600; }
    .cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin: 16px 0; } .cols h3, section h3 { margin: 0 0 14px; font-size: 16px; }
    .empty { text-align: center; padding: 48px; }
    @media (max-width: 900px) { .cols { grid-template-columns: 1fr; } }
  `,
})
export class IfStats {
  private readonly store = inject(InterfStore);
  protected readonly none = NO_FILTER;
  protected readonly f = signal<StatFilter>({ ...NO_FILTER });
  protected readonly ops = ['Sonatel', 'Yas (ex Free)', 'Expresso'];
  protected readonly types = Object.entries(EQUIP_SHORT);
  protected readonly zoneList = computed(() => [...new Set(this.store.items().map((d) => d.zone).filter(Boolean))].sort());
  protected readonly s = computed(() => computeStats(applyFilter(this.store.items(), this.f())));
  protected readonly zonesBars = computed(() => this.s().parZone.slice(0, 10).map((z) => ({ label: z.name, value: z.pv, color: 'linear-gradient(90deg,#f28b8b,#c8202b)' })));
  protected readonly months = computed(() => this.s().parMois.map((m) => ({ label: monthLabel(m.ym), value: m.pv })));
  protected bars = (c: { name: string; value: number }[]) => c.slice(0, 8).map((x) => ({ label: x.name, value: x.value }));
  protected set(k: keyof StatFilter, e: Event) { const v = (e.target as HTMLInputElement).value; this.f.update((f) => ({ ...f, [k]: v })); }
}
