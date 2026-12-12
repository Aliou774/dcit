import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { BarList } from '../../fh/poc/components/bar-list';
import { Kpi } from '../../fh/poc/components/kpi';
import { IfCols, IfDonut } from '../../interferences/components/charts';
import { computeStats, monthLabel } from '../../interferences/engine/stats';
import { InterfStore } from '../../interferences/services/interf-store.service';
import { QosStore } from '../qos.store';
import { Ticket } from '../qos.models';

const resolu = (t: Ticket) => t.probleme === 'RESOLU' || t.statut === 'RESOLU' || t.statut === 'CLOTURE';

@Component({
  selector: 'qos-stats',
  imports: [Kpi, BarList, IfCols, IfDonut],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">QoS / QoE</div>
        <h1>Statistiques</h1>
        <p>Dossiers reçus des agents de contrôle, traitement sur le terrain et taux de résolution.</p>
      </div></header>

      <div class="card bar">
        <label>Du <input class="input" type="date" [value]="from()" (input)="from.set(val($event))" /></label>
        <label>Au <input class="input" type="date" [value]="to()" (input)="to.set(val($event))" /></label>
        <select class="select" aria-label="Localité" (change)="zone.set(val($event))"><option value="">Toutes localités</option>@for (z of zones(); track z) { <option [value]="z">{{ z }}</option> }</select>
        <select class="select" aria-label="Agent" (change)="agent.set(val($event))"><option value="">Tous agents</option>@for (a of agents(); track a) { <option [value]="a">{{ a }}</option> }</select>
        <button class="btn ghost sm" type="button" (click)="reset()">Réinitialiser</button>
      </div>

      @if (!k().total) {
        <div class="card empty"><h3>Aucune donnée pour ces critères</h3><p class="muted">Les statistiques se construisent à partir des dossiers de suivi.</p></div>
      } @else {
        <div class="grid kpis">
          <app-kpi label="PV reçus" [value]="k().total + ''" [sub]="k().transmis + ' dossiers transmis par e-mail'" icon="check" />
          <app-kpi label="En attente" [value]="k().attente + ''" sub="Non encore pris en charge" icon="alert" tone="warn" />
          <app-kpi label="En cours" [value]="k().cours + ''" sub="Traitement sur le terrain" icon="pin" />
          <app-kpi label="Résolus" [value]="k().resolus + ''" [sub]="'Taux de résolution : ' + k().taux + ' %'" icon="check" />
          <app-kpi label="Non résolus" [value]="k().nonResolus + ''" sub="Le problème persiste" icon="alert" tone="bad" />
        </div>
        <div class="cols">
          <section class="card"><h3>Répartition des dossiers</h3><if-donut [items]="repartition()" label="Statut des dossiers" unit="dossiers" /></section>
          <section class="card"><h3>PV reçus par mois</h3><if-cols [data]="months()" label="PV par mois" /></section>
          <section class="card"><h3>Localités les plus concernées</h3><app-bar-list [items]="zonesBars()" /></section>
          <section class="card"><h3>Dossiers par agent QoS/QoE</h3><app-bar-list [items]="agentBars()" /></section>
          <section class="card wide"><h3>Raisons d’installation</h3>
            @if (raisons().length) { <app-bar-list [items]="raisons()" /> } @else { <p class="muted">Aucune raison renseignée dans les PV de cette sélection.</p> }</section>
        </div>
      }
    </div>
  `,
  styles: `
    .bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; margin-bottom: 16px; } .bar label { display: grid; gap: 4px; font-size: 12px; color: var(--ink-faint); font-weight: 600; }
    .cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin: 16px 0; } .cols h3 { margin: 0 0 14px; font-size: 16px; } .wide { grid-column: 1 / -1; }
    .empty { text-align: center; padding: 48px; } @media (max-width: 900px) { .cols { grid-template-columns: 1fr; } }
  `,
})
export class QosStats {
  private readonly store = inject(QosStore);
  private readonly pvs = inject(InterfStore);
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly zone = signal('');
  protected readonly agent = signal('');

  protected readonly zones = computed(() => [...new Set(this.store.items().map((t) => t.zone).filter(Boolean))].sort());
  protected readonly agents = computed(() => [...new Set(this.store.items().map((t) => t.agentName ?? '').filter(Boolean))].sort());
  protected readonly list = computed(() => this.store.items().filter((t) =>
    (!this.from() || t.pvDate >= this.from()) && (!this.to() || t.pvDate <= this.to()) && (!this.zone() || t.zone === this.zone()) && (!this.agent() || t.agentName === this.agent())));
  protected readonly k = computed(() => {
    const l = this.list();
    const resolus = l.filter(resolu).length;
    return {
      total: l.length, transmis: l.filter((t) => t.notifie).length, attente: l.filter((t) => t.statut === 'EN_ATTENTE').length, cours: l.filter((t) => t.statut === 'EN_COURS').length,
      resolus, nonResolus: l.filter((t) => t.probleme === 'PERSISTE' && t.statut !== 'CLOTURE').length, taux: l.length ? Math.round((resolus / l.length) * 100) : 0,
    };
  });
  protected readonly repartition = computed(() => {
    const k = this.k();
    return [{ name: 'En attente', value: k.attente, color: '#ee8a2c' }, { name: 'En cours', value: k.cours, color: '#2f7ad0' }, { name: 'Résolus', value: k.resolus, color: '#1fa56d' }].filter((x) => x.value > 0);
  });
  protected readonly months = computed(() => {
    const m = new Map<string, number>();
    for (const t of this.list()) m.set(t.pvDate.slice(0, 7), (m.get(t.pvDate.slice(0, 7)) ?? 0) + 1);
    return [...m.entries()].sort().map(([ym, v]) => ({ label: monthLabel(ym), value: v }));
  });
  protected readonly zonesBars = computed(() => this.count((t) => t.zone).slice(0, 10).map((z) => ({ label: z.name, value: z.value, color: 'linear-gradient(90deg,#f28b8b,#c8202b)' })));
  protected readonly agentBars = computed(() => this.count((t) => t.agentName || 'Non assigné').slice(0, 8).map((z) => ({ label: z.name, value: z.value })));
  protected readonly raisons = computed(() => {
    const ids = new Set(this.list().map((t) => t.pvId));
    return computeStats(this.pvs.items().filter((p) => ids.has(p.id))).parRaison.map((r) => ({ label: r.name, value: r.value }));
  });

  private count(key: (t: Ticket) => string) {
    const m = new Map<string, number>();
    for (const t of this.list()) m.set(key(t), (m.get(key(t)) ?? 0) + 1);
    return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }
  protected val = (e: Event) => (e.target as HTMLInputElement).value;
  protected reset() { this.from.set(''); this.to.set(''); this.zone.set(''); this.agent.set(''); }
}
