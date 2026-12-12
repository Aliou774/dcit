import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BarItem, BarList } from '../../fh/poc/components/bar-list';
import { DataGrid, GridColumn } from '../../fh/poc/components/data-grid';
import { Kpi } from '../../fh/poc/components/kpi';
import { downloadHomolExcel } from '../io/homol-export';
import { DossierResult, RISK_LABEL, RISK_TONE, RiskLevel } from '../models';
import { HomolStateService } from '../services/homol-state.service';
import { HomolEmpty } from './homol-empty';

@Component({
  selector: 'app-homol-dashboard',
  imports: [RouterLink, Kpi, BarList, DataGrid, HomolEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Homologation des équipements</div>
          <h1>Tableau de bord</h1>
          <p>Complétude, cohérence et doublons des dossiers d'homologation, classés par niveau de risque.</p>
        </div>
        <div class="row">
          <a class="btn" routerLink="/homologation/parametres">Paramètres</a>
          <a class="btn" routerLink="/homologation/import">Importer</a>
          @if (a()) { <button class="btn primary" type="button" (click)="xl()">Exporter en Excel</button> }
        </div>
      </header>

      @if (a(); as a) {
        @let s = a.summary;
        <section class="grid kpis" aria-label="Indicateurs clés">
          <app-kpi icon="check" label="Dossiers analysés" [value]="s.dossiers" [sub]="s.documents + ' documents lus'" />
          <app-kpi icon="alert" label="Risque critique ou élevé" [value]="s.parRisque.CRITIQUE + s.parRisque.ELEVE" [sub]="s.parRisque.CRITIQUE + ' critique(s)'" tone="bad" />
          <app-kpi icon="copy" label="Doublons" [value]="s.doublons" sub="déjà homologués, déjà demandés ou proches" tone="warn" />
          <app-kpi icon="link" label="Dossiers incomplets" [value]="s.dossiersIncomplets" [sub]="s.piecesManquantes + ' pièce(s) manquante(s)'" tone="warn" />
          <app-kpi icon="score" label="Champs extraits" [value]="s.tauxExtraction + ' %'" sub="sur 7 champs attendus" tone="ok" />
          <app-kpi icon="star" label="Temps moyen" [value]="s.msMoyen + ' ms'" sub="par dossier (analyse)" tone="ok" />
        </section>

        <div class="grid cols-2 mid">
          <section class="card"><h2>Répartition par niveau de risque</h2><app-bar-list [items]="bars()" /></section>
          <section class="card"><h2>Anomalies par gravité</h2><app-bar-list [items]="sev()" /></section>
        </div>

        <section class="card list">
          <header class="row"><h2 class="grow">Dossiers à traiter en priorité</h2><a class="btn sm" routerLink="/homologation/dossiers">Tous les dossiers →</a></header>
          <app-data-grid [rows]="a.results" [columns]="cols" [pageSize]="8" [clickable]="true" [rowKey]="key" (rowClick)="open($event)" placeholder="Rechercher un dossier…" />
        </section>
      } @else { <app-homol-empty /> }
    </div>
  `,
  styles: `.mid { margin-top: 16px; } .list { margin-top: 16px; } h2 { margin-top: 0; font-size: 17px; } .grid.cols-2 { grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); }`,
})
export class HomolDashboardPage {
  protected readonly state = inject(HomolStateService);
  protected readonly a = this.state.analysis;
  protected readonly key = (r: DossierResult) => r.id;
  protected readonly cols: GridColumn<DossierResult>[] = [
    { key: 'id', header: 'N°', value: (r) => r.id, width: '70px' },
    { key: 'name', header: 'Équipement', value: (r) => r.name, clip: 40 },
    { key: 'risk', header: 'Risque', value: (r) => RISK_LABEL[r.risk], badge: (r) => RISK_TONE[r.risk] },
    { key: 'score', header: 'Score', value: (r) => r.riskScore, align: 'right' },
    { key: 'an', header: 'Anomalies', value: (r) => r.anomalies.length, align: 'right' },
    { key: 'dup', header: 'Doublons', value: (r) => r.duplicates.length, align: 'right' },
    { key: 'ex', header: 'Champs', value: (r) => r.extracted + ' / 7', align: 'right' },
  ];
  protected readonly bars = computed<BarItem[]>(() => {
    const p = this.a()?.summary.parRisque;
    const c: Record<RiskLevel, string> = { CRITIQUE: '#c8323a', ELEVE: '#d9731a', MOYEN: '#e0b020', FAIBLE: '#1b8a5a' };
    return (['CRITIQUE', 'ELEVE', 'MOYEN', 'FAIBLE'] as RiskLevel[]).map((k) => ({ label: RISK_LABEL[k], value: p?.[k] ?? 0, color: c[k] }));
  });
  protected readonly sev = computed<BarItem[]>(() => {
    const p = this.a()?.summary.parSeverite;
    return [
      { label: 'Critiques', value: p?.critique ?? 0, color: '#c8323a' }, { label: 'Rouges', value: p?.rouge ?? 0, color: '#e2554d' },
      { label: 'Doublons', value: p?.doublon ?? 0, color: '#b58900' }, { label: 'À vérifier', value: p?.orange ?? 0, color: '#d9731a' },
      { label: 'Informations', value: p?.info ?? 0, color: '#2f7ad0' },
    ];
  });
  protected open(r: DossierResult) { this.router.navigate(['/homologation/dossiers', r.id]); }
  private readonly router = inject(Router);
  protected xl() { const a = this.a(); if (a) downloadHomolExcel(a); }
}
import { Router } from '@angular/router';
