import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DataGrid, GridColumn } from '../../fh/poc/components/data-grid';
import { downloadHomolExcel } from '../io/homol-export';
import { DossierResult, RISK_LABEL, RISK_TONE, RiskLevel } from '../models';
import { HomolStateService } from '../services/homol-state.service';
import { HomolEmpty } from './homol-empty';

@Component({
  selector: 'app-homol-dossiers',
  imports: [DataGrid, HomolEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div><div class="eyebrow">Homologation des équipements</div><h1>Dossiers</h1><p>Cliquez sur un dossier pour ouvrir sa fiche de synthèse.</p></div>
        @if (state.analysis()) { <button class="btn primary" type="button" (click)="xl()">Exporter en Excel</button> }
      </header>
      @if (state.analysis(); as a) {
        <div class="chips" role="group" aria-label="Filtrer par risque">
          @for (o of opts; track o.v) { <button type="button" class="chip" [class.on]="f() === o.v" (click)="f.set(o.v)">{{ o.l }}</button> }
        </div>
        <section class="card"><app-data-grid [rows]="shown()" [columns]="cols" [pageSize]="12" [clickable]="true" [rowKey]="key" (rowClick)="open($event)" placeholder="Rechercher marque, modèle, anomalie…" emptyText="Aucun dossier pour ce filtre." /></section>
      } @else { <app-homol-empty /> }
    </div>
  `,
  styles: `.chips { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; } .chip { border: 1px solid var(--line); background: var(--surface); border-radius: 999px; padding: 4px 12px; cursor: pointer; font: inherit; } .chip.on { background: var(--navy-800); color: #fff; border-color: var(--navy-800); }`,
})
export class HomolDossiersPage {
  protected readonly state = inject(HomolStateService);
  private readonly router = inject(Router);
  protected readonly f = signal<'all' | RiskLevel>('all');
  protected readonly opts = [{ v: 'all', l: 'Tous' }, { v: 'CRITIQUE', l: 'Critique' }, { v: 'ELEVE', l: 'Élevé' }, { v: 'MOYEN', l: 'Moyen' }, { v: 'FAIBLE', l: 'Faible' }] as const;
  protected readonly shown = computed(() => (this.state.analysis()?.results ?? []).filter((r) => this.f() === 'all' || r.risk === this.f()));
  protected readonly key = (r: DossierResult) => r.id;
  protected readonly cols: GridColumn<DossierResult>[] = [
    { key: 'id', header: 'N°', value: (r) => r.id, width: '70px' },
    { key: 'name', header: 'Équipement', value: (r) => r.name, clip: 38 },
    { key: 'risk', header: 'Risque', value: (r) => RISK_LABEL[r.risk], badge: (r) => RISK_TONE[r.risk] },
    { key: 'pieces', header: 'Pièces manquantes', value: (r) => r.pieces.filter((p) => p.required && !p.present).length, align: 'right' },
    { key: 'an', header: 'Anomalies', value: (r) => r.anomalies.length, align: 'right' },
    { key: 'dup', header: 'Doublons', value: (r) => r.duplicates.length, align: 'right' },
    { key: 'main', header: 'Principale anomalie', value: (r) => r.anomalies[0]?.title ?? '—', clip: 46 },
  ];
  protected open(r: DossierResult) { void this.router.navigate(['/homologation/dossiers', r.id]); }
  protected xl() { const a = this.state.analysis(); if (a) downloadHomolExcel(a); }
}
