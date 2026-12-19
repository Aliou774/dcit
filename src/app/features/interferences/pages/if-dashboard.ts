import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Kpi } from '../../fh/poc/components/kpi';
import { IfCols } from '../components/charts';
import { predict } from '../engine/predict';
import { computeStats, monthLabel } from '../engine/stats';
import { EQUIP_SHORT, totalEquipements, typesOf } from '../models';
import { InterfStore } from '../services/interf-store.service';

@Component({
  selector: 'if-dashboard',
  imports: [RouterLink, Kpi, IfCols],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Module</div>
          <h1>Traitement des interférences</h1>
          <p>Du constat terrain à l’archive : PV de démantèlement des équipements illicites (répéteurs, boosters TV…), cartographie des zones impactées, statistiques et anticipation.</p>
        </div>
        <a class="btn primary" routerLink="/interferences/nouveau">+ Nouveau PV</a>
      </header>

      <div class="grid kpis">
        <app-kpi label="PV enregistrés" [value]="s().pv + ''" [sub]="s().pv ? 'Dernier : ' + s().derniere : 'Aucun PV pour le moment'" icon="check" />
        <app-kpi label="Équipements démantelés" [value]="s().equipements + ''" [sub]="'dont ' + s().eteints + ' éteints à la saisie'" icon="alert" tone="bad" />
        <app-kpi label="Zones touchées" [value]="s().zones + ''" [sub]="s().parZone[0] ? 'Plus impactée : ' + s().parZone[0].name : '—'" icon="pin" tone="warn" />
        <app-kpi label="Prévision mois prochain" [value]="p().nbPv ? '≈ ' + p().prochainMois : '—'" [sub]="'Fiabilité : ' + p().confiance" icon="chat" tone="ok" />
      </div>

      <div class="two">
        <section class="card"><h3>PV par mois</h3><if-cols [data]="months()" label="PV par mois" />
          <h3 class="sp">Accès rapide</h3>
          <div class="quick">
            <a routerLink="/interferences/registre">Registre</a><a routerLink="/interferences/statistiques">Statistiques</a><a routerLink="/interferences/previsions">Prévisions IA</a><a routerLink="/interferences/spectre">Analyse du spectre et Interférences</a>
          </div></section>
      </div>

      <section class="card">
        <div class="h"><h3>Derniers PV</h3><a class="btn sm" routerLink="/interferences/registre">Tout voir</a></div>
        <div class="table-wrap"><table class="data"><thead><tr><th>N° PV</th><th>Date</th><th>Raison sociale</th><th>Zone</th><th>Équipements</th></tr></thead>
          <tbody>@for (d of recent(); track d.id) { <tr><td><a [routerLink]="['/interferences/registre']" [queryParams]="{ pv: d.id }"><b>{{ d.numero }}</b></a></td><td>{{ d.faitLe }}</td><td>{{ d.raisonSociale }}</td><td>{{ d.zone || '—' }}</td><td>{{ n(d) }}</td></tr> }
            @empty { <tr><td colspan="5" class="muted empty">Aucun PV enregistré. <a routerLink="/interferences/nouveau">Saisir le premier</a>.</td></tr> }</tbody></table></div>
      </section>
    </div>
  `,
  styles: `
    .two { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; margin: 16px 0; } .two section { margin: 0; } section { margin-bottom: 16px; }
    h3 { margin: 0 0 12px; font-size: 16px; } .h { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; } .h h3 { margin: 0; } .sp { margin-top: 18px; }
    .two if-cols { display: block; max-width: 760px; }
    .quick { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .quick a { padding: 11px; border-radius: 12px; background: var(--blue-50); border: 1px solid var(--line); text-align: center; font-weight: 700; color: var(--navy-800); text-decoration: none; } .quick a:hover { background: var(--blue-100); }
    .empty { text-align: center; padding: 24px; }
    @media (max-width: 900px) { .two { grid-template-columns: 1fr; } }
  `,
})
export class IfDashboard {
  private readonly store = inject(InterfStore);
  protected readonly s = computed(() => computeStats(this.store.items()));
  protected readonly p = computed(() => predict(this.store.items()));
  protected readonly months = computed(() => this.s().parMois.slice(-8).map((m) => ({ label: monthLabel(m.ym), value: m.pv })));
  protected readonly recent = computed(() => this.store.items().slice(0, 6));
  protected n = (d: Parameters<typeof totalEquipements>[0]) => `${totalEquipements(d)} · ${[...new Set(d.equipements.flatMap((e) => typesOf(e).map((t) => EQUIP_SHORT[t])))].join(', ')}`;
}
