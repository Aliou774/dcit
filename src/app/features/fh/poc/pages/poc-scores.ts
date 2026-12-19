import { PRIORITY_LABEL, PRIORITY_TONE } from '../../ai/priority';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DataGrid, GridColumn } from '../components/data-grid';
import { Kpi } from '../components/kpi';
import { LinkDrawer } from '../components/link-drawer';
import { PocResult, PocStatus, PocStatusMeta } from '../poc.models';
import { PocStateService } from '../services/poc-state.service';
import { BackLink } from '../components/back-link';
import { PocEmpty } from './poc-empty';

@Component({
  selector: 'app-poc-scores',
  imports: [BackLink, DataGrid, Kpi, LinkDrawer, PocEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <app-back-link />
          <h1>Scores de conformité</h1>
          <p>100 points moins les pénalités applicables à chaque liaison.</p>
        </div>
      </header>
      @if (a(); as a) {
        <section class="grid kpis">
          @for (k of statuses; track k) {
            <app-kpi [label]="meta[k].label" [value]="a.summary.parStatut[k]" [sub]="pct(a.summary.parStatut[k], a.summary.liaisons) + ' %'" [tone]="tone[k]" />
          }
        </section>
        <section class="card">
          <div class="chips" role="group" aria-label="Filtrer par statut">
            <button type="button" class="chip" [class.on]="filter() === 'ALL'" (click)="filter.set('ALL')">Tous</button>
            @for (k of statuses; track k) { <button type="button" class="chip" [class.on]="filter() === k" (click)="filter.set(k)">{{ meta[k].label }}</button> }
          </div>
          <app-data-grid [rows]="shown()" [columns]="cols" [pageSize]="15" [clickable]="true" [rowKey]="key" [selected]="state.selectedId()"
                         (rowClick)="state.selectedId.set($event.id)" placeholder="Rechercher une liaison, un opérateur…" emptyText="Aucune liaison pour ce filtre." />
        </section>
      } @else { <app-poc-empty /> }
    </div>
    <app-link-drawer />
  `,
  styles: `
    .grid.kpis { margin-bottom: 16px; }
    .chips { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
    .chip { border: 1px solid var(--line); background: var(--surface); border-radius: 999px; padding: 4px 12px; cursor: pointer; font: inherit; }
    .chip.on { background: var(--navy-800); color: #fff; border-color: var(--navy-800); }
  `,
})
export class PocScoresPage {
  protected readonly state = inject(PocStateService);
  protected readonly a = this.state.analysis;
  protected readonly b = computed(() => this.a()?.config.bands ?? this.state.config().bands);
  protected readonly meta = PocStatusMeta;
  protected readonly statuses: PocStatus[] = ['CONFORME', 'ACCEPTABLE', 'A_SURVEILLER', 'NON_CONFORME'];
  protected readonly tone = { CONFORME: 'ok', ACCEPTABLE: '', A_SURVEILLER: 'warn', NON_CONFORME: 'bad' } as const;
  protected readonly filter = signal<'ALL' | PocStatus>('ALL');
  protected readonly key = (r: PocResult) => r.id;
  protected pct = (n: number, t: number) => (t ? Math.round((n / t) * 1000) / 10 : 0);
  protected readonly shown = computed(() => (this.a()?.results ?? []).filter((r) => this.filter() === 'ALL' || r.status === this.filter()));
  protected readonly cols: GridColumn<PocResult>[] = [
    { key: 'id', header: 'Id', value: (r) => r.id },
    { key: 'op', header: 'Opérateur', value: (r) => r.operator, clip: 16 },
    { key: 'rg', header: 'Région', value: (r) => r.region, clip: 14 },
    { key: 'a', header: 'Site A', value: (r) => r.siteIdA },
    { key: 'b', header: 'Site B', value: (r) => r.siteIdB },
    { key: 'sc', header: 'Score', value: (r) => r.score, align: 'right' },
    { key: 'st', header: 'Statut', value: (r) => PocStatusMeta[r.status].label, badge: (r) => PocStatusMeta[r.status].tone },
    { key: 'ia', header: 'Priorité IA', value: (r) => PRIORITY_LABEL[r.iaPriorite] + ' · ' + r.iaScore, badge: (r) => PRIORITY_TONE[r.iaPriorite] },
    { key: 'pe', header: 'Pénalités', value: (r) => r.penalties.map((p) => `${p.label} −${p.points}`).join(' ; ') || '—', clip: 70 },
  ];
}
