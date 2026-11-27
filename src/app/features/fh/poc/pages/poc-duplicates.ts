import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DataGrid, GridColumn } from '../components/data-grid';
import { Kpi } from '../components/kpi';
import { LinkDrawer } from '../components/link-drawer';
import { PocResult } from '../poc.models';
import { PocStateService } from '../services/poc-state.service';
import { BackLink } from '../components/back-link';
import { PocEmpty } from './poc-empty';

@Component({
  selector: 'app-poc-duplicates',
  imports: [BackLink, DataGrid, Kpi, LinkDrawer, PocEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <app-back-link />
          <h1>Détection des doublons</h1>
          <p>Confirmé : mêmes sites, polarisation et fréquences. Probable : même opérateur, fréquences et extrémités voisines.</p>
        </div>
      </header>
      @if (a(); as a) {
        <section class="grid kpis">
          <app-kpi label="Doublons confirmés" [value]="a.summary.doublonsConfirmes" sub="liaisons concernées" tone="bad" />
          <app-kpi label="Doublons probables" [value]="a.summary.doublonsProbables" sub="à vérifier" tone="warn" />
          <app-kpi label="Groupes confirmés" [value]="groups()" sub="liaisons déclarées plusieurs fois" />
          <app-kpi label="Liaisons sans doublon" [value]="a.summary.liaisons - dups().length" tone="ok" />
        </section>
        <section class="card">
          <div class="chips" role="group" aria-label="Filtrer">
            @for (o of opts; track o.v) { <button type="button" class="chip" [class.on]="filter() === o.v" (click)="filter.set(o.v)">{{ o.l }}</button> }
          </div>
          <app-data-grid [rows]="shown()" [columns]="cols" [pageSize]="12" [clickable]="true" [rowKey]="key" [selected]="state.selectedId()"
                         (rowClick)="state.selectedId.set($event.id)" emptyText="Aucun doublon détecté." placeholder="Rechercher un site, un groupe…" />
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
export class PocDuplicatesPage {
  protected readonly state = inject(PocStateService);
  protected readonly a = this.state.analysis;
  protected readonly cfg = this.state.config;
  protected readonly filter = signal<'all' | 'CONFIRME' | 'PROBABLE'>('all');
  protected readonly opts = [{ v: 'all', l: 'Tous' }, { v: 'CONFIRME', l: 'Confirmés' }, { v: 'PROBABLE', l: 'Probables' }] as const;
  protected readonly key = (r: PocResult) => r.id;
  protected readonly dups = computed(() => this.a()?.results.filter((r) => r.duplicate !== 'AUCUN') ?? []);
  protected readonly shown = computed(() => this.dups().filter((r) => this.filter() === 'all' || r.duplicate === this.filter()));
  protected readonly groups = computed(() => new Set(this.dups().filter((r) => r.duplicate === 'CONFIRME').map((r) => r.duplicateGroup)).size);
  protected readonly cols: GridColumn<PocResult>[] = [
    { key: 'g', header: 'Groupe', value: (r) => r.duplicateGroup },
    { key: 'd', header: 'Type', value: (r) => (r.duplicate === 'CONFIRME' ? 'Confirmé' : 'Probable'), badge: (r) => (r.duplicate === 'CONFIRME' ? 'both' : 'freq') },
    { key: 'id', header: 'Id', value: (r) => r.id },
    { key: 'op', header: 'Opérateur', value: (r) => r.operator, clip: 16 },
    { key: 'a', header: 'Site A', value: (r) => r.siteIdA },
    { key: 'b', header: 'Site B', value: (r) => r.siteIdB },
    { key: 'tx', header: 'Tx', value: (r) => r.tx, align: 'right' },
    { key: 'rx', header: 'Rx', value: (r) => r.rx, align: 'right' },
    { key: 'w', header: 'Avec', value: (r) => r.duplicateWith.join(', '), clip: 28 },
    { key: 'm', header: 'Motif', value: (r) => r.duplicateReason, clip: 70 },
  ];
}
