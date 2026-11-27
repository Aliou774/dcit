import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { BarList, BarItem } from '../components/bar-list';
import { DataGrid, GridColumn } from '../components/data-grid';
import { DonutChart, DonutSegment } from '../../components/donut-chart';
import { Kpi } from '../components/kpi';
import { LinkDrawer } from '../components/link-drawer';
import { PocStateService } from '../services/poc-state.service';
import { COMMENT_CATEGORY_LABEL, OperatorStat, PocResult, PocStatusMeta } from '../poc.models';
import { PocEmpty } from './poc-empty';

@Component({
  selector: 'app-poc-dashboard',
  imports: [DecimalPipe, RouterLink, Kpi, DonutChart, BarList, DataGrid, LinkDrawer, PocEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Faisceaux hertziens</div>
          <h1>Tableau de bord</h1>
          <p>Conformité, anomalies et priorités de vérification.</p>
        </div>
        <div class="row">
          <a class="btn" routerLink="/fh/parametres">
            <svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6"/></svg>Paramètres</a>
          <a class="btn" routerLink="/fh/import">
            <svg viewBox="0 0 24 24"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M4 15v3.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V15"/></svg>Importer</a>
          @if (a()) { <a class="btn primary" routerLink="/fh/rapport">Rapport</a> }
        </div>
      </header>

      @if (state.snapshot()) {
        <p class="note">Vous consultez une analyse archivée. <button type="button" class="inline" (click)="state.closeSnapshot()">Revenir aux données importées</button></p>
      }

      @if (a(); as a) {
        @let s = a.summary;
        <section class="grid kpis" aria-label="Indicateurs clés">
          <app-kpi icon="link" label="Liaisons analysées" [value]="s.liaisons" [sub]="s.sites + ' sites · ' + (s.operateurs ? s.operateurs + ' opérateur(s)' : 'opérateur non renseigné')" />
          <app-kpi icon="score" label="Score moyen" [value]="(s.scoreMoyen | number: '1.0-1') ?? ''" [sub]="'sur 100 · ' + (s.tauxAcceptable | number: '1.0-1') + ' % au moins acceptables'" tone="ok" />
          <app-kpi icon="check" label="Conformes" [value]="s.parStatut.CONFORME" [sub]="(s.tauxConformite | number: '1.0-1') + ' % des liaisons'" tone="ok" />
          <app-kpi icon="alert" label="Liaisons en anomalie" [value]="s.anomalies" [sub]="s.alertes + ' alertes dont ' + s.alertesCritiques + ' critiques'" tone="warn" />
          <app-kpi icon="copy" label="Doublons" [value]="s.doublonsConfirmes + s.doublonsProbables" [sub]="s.doublonsConfirmes + ' confirmés · ' + s.doublonsProbables + ' probables'" tone="bad" />
          <app-kpi icon="alert" label="Liaisons atypiques (IA)" [value]="s.atypiques" [sub]="s.prioritesCritiques + ' à vérifier en priorité'" tone="warn" />
        </section>

        <section class="tiles" aria-label="Analyses détaillées">
          <a class="tile" routerLink="/fh/doublons"><span class="ti bad"><svg viewBox="0 0 24 24"><path d="M8 8h11v11H8zM5 16V5h11"/></svg></span>
            <div><b>Doublons</b><span>{{ s.doublonsConfirmes + s.doublonsProbables }} liaison(s) concernée(s)</span></div><i>Voir le détail →</i></a>
          <a class="tile" routerLink="/fh/commentaires"><span class="ti"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5"/></svg></span>
            <div><b>Commentaires IA</b><span>{{ s.commentairesCritiques }} critique(s) sur {{ s.commentairesAnalyses }}</span></div><i>Voir le détail →</i></a>
          <a class="tile" routerLink="/fh/scores"><span class="ti ok"><svg viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/></svg></span>
            <div><b>Scores de conformité</b><span>{{ s.parStatut.A_SURVEILLER + s.parStatut.NON_CONFORME }} à surveiller ou non conformes</span></div><i>Voir le détail →</i></a>
          <a class="tile" routerLink="/fh/geographie"><span class="ti warn"><svg viewBox="0 0 24 24"><path d="M12 21s7-6.1 7-11.2A7 7 0 005 9.8C5 14.9 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.5"/></svg></span>
            <div><b>Cartographie</b><span>Sites et liaisons sur la carte</span></div><i>Ouvrir la carte →</i></a>
        </section>

        @if (a.systemicMissing.length) {
          <p class="note warn">
            <b>Champ{{ a.systemicMissing.length > 1 ? 's' : '' }} absent{{ a.systemicMissing.length > 1 ? 's' : '' }} de tout le fichier :</b>
            {{ a.systemicMissing.join(', ') }}.
            Ce défaut est signalé ici une seule fois et n’est pas retiré du score de chaque liaison.
          </p>
        }

        <div class="grid cols-2">
          <section class="card">
            <h2>Répartition par statut</h2>
            <app-donut-chart [segments]="statusSegments()" [centerValue]="'' + s.liaisons" centerLabel="liaisons" />
          </section>
          <section class="card">
            <h2>Distribution des scores</h2>
            <app-bar-list [items]="histogram()" />
          </section>
          <section class="card">
            <h2>Alertes par type</h2>
            <app-bar-list [items]="alertBars()" />
          </section>
          <section class="card">
            <h2>Données manquantes</h2>
            <app-bar-list [items]="missingBars()" />
          </section>
          @if (s.commentairesAnalyses) {
            <section class="card">
              <h2>Commentaires analysés par l’IA</h2>
              <app-bar-list [items]="commentBars()" />
            </section>
          }
        </div>

        <section class="card">
          <h2>Résultats par opérateur</h2>
          <app-data-grid [rows]="s.parOperateur" [columns]="opCols" [pageSize]="8" placeholder="Rechercher un opérateur…" />
        </section>

        <section class="card">
          <h2>Liaisons à vérifier en priorité</h2>
          <app-data-grid [rows]="worst()" [columns]="worstCols" [pageSize]="10" [clickable]="true" [rowKey]="key" [selected]="state.selectedId()"
                         (rowClick)="state.selectedId.set($event.id)" placeholder="Rechercher une liaison, un site…" />
        </section>
      } @else {
        <app-poc-empty />
      }
    </div>
    <app-link-drawer />
  `,
  styles: `
    .btn svg { fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
    .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 14px; margin: 16px 0; }
    .tile { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; align-items: center; padding: 16px 18px; border-radius: 18px; text-decoration: none; color: inherit;
      background: linear-gradient(135deg, rgba(255,255,255,.97), rgba(238,245,255,.95)); border: 1px solid rgba(255,255,255,.9); box-shadow: var(--shadow); transition: transform .2s, box-shadow .2s; }
    .tile:hover { transform: translateY(-3px); box-shadow: 0 18px 40px rgba(14,60,140,.16); }
    .tile b { display: block; font-size: 15px; font-weight: 800; color: var(--navy-900); }
    .tile div span { font-size: 12.5px; color: var(--ink-soft); }
    .tile i { grid-column: 1 / -1; font-style: normal; font-weight: 700; font-size: 12.5px; color: var(--blue-600); }
    .ti { width: 42px; height: 42px; border-radius: 13px; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, #2f7ad0, #123b7a); }
    .ti.bad { background: linear-gradient(135deg, #e0474f, #a21f27); } .ti.ok { background: linear-gradient(135deg, #1fa56d, #0e6b44); } .ti.warn { background: linear-gradient(135deg, #ee8a2c, #b3560d); }
    .ti svg { width: 21px; height: 21px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
    .note { background: var(--blue-100); border: 1px solid var(--blue-200); border-radius: 10px; padding: 10px 14px; margin: 0 0 16px; }
    .note.warn { background: var(--st-lb-bg); border-color: #ecd98b; }
    .inline { all: unset; cursor: pointer; color: var(--blue-600); text-decoration: underline; }
    section.card { min-width: 0; }
    .page > .card { margin-top: 4px; }
    .grid.cols-2 { margin: 16px 0; }
    .grid.kpis { margin-bottom: 16px; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); }
    h2 { margin-top: 0; }
  `,
})
export class PocDashboardPage {
  protected readonly state = inject(PocStateService);
  protected readonly a = this.state.analysis;
  protected readonly key = (r: PocResult) => r.id;

  protected readonly statusSegments = computed<DonutSegment[]>(() => {
    const s = this.a()!.summary.parStatut;
    return [
      { label: 'Conforme', value: s.CONFORME, color: 'var(--st-ok)' },
      { label: 'Acceptable', value: s.ACCEPTABLE, color: 'var(--st-lb)' },
      { label: 'À surveiller', value: s.A_SURVEILLER, color: 'var(--st-freq)' },
      { label: 'Non conforme', value: s.NON_CONFORME, color: 'var(--st-both)' },
    ];
  });
  protected readonly histogram = computed<BarItem[]>(() =>
    this.a()!.summary.histogramme.map((h) => ({ label: h.label, value: h.value, color: `var(--st-${h.tone})` })),
  );
  protected readonly alertBars = computed<BarItem[]>(() => {
    const t = this.a()!.summary.alertesParType;
    return [
      { label: 'Doublons', value: t.DOUBLON, color: 'var(--st-both)' },
      { label: 'Commentaires critiques', value: t.COMMENTAIRE, color: 'var(--navy-700)' },
      { label: 'Données manquantes', value: t.DONNEES, color: 'var(--st-missing)' },
    ];
  });
  protected readonly missingBars = computed<BarItem[]>(() => this.a()!.summary.donneesManquantes.map((m) => ({ label: m.label, value: m.count, color: 'var(--st-missing)' })));
  protected readonly commentBars = computed<BarItem[]>(() => this.a()!.summary.commentairesParCategorie.map((c) => ({ label: COMMENT_CATEGORY_LABEL[c.category], value: c.count, color: 'var(--blue-600)' })));
  protected readonly worst = computed(() => [...this.a()!.results].sort((x, y) => x.score - y.score || y.alerts.length - x.alerts.length));

  protected readonly opCols: GridColumn<OperatorStat>[] = [
    { key: 'op', header: 'Opérateur', value: (o) => o.operator },
    { key: 'n', header: 'Liaisons', value: (o) => o.liaisons, align: 'right' },
    { key: 's', header: 'Score moyen', value: (o) => o.scoreMoyen, align: 'right' },
    { key: 'c', header: 'Conformes', value: (o) => o.conformes, align: 'right' },
    { key: 'a', header: 'En anomalie', value: (o) => o.anomalies, align: 'right' },
  ];
  protected readonly worstCols: GridColumn<PocResult>[] = [
    { key: 'id', header: 'Id', value: (r) => r.id },
    { key: 'op', header: 'Opérateur', value: (r) => r.operator, clip: 18 },
    { key: 'a', header: 'Site A', value: (r) => r.siteIdA },
    { key: 'b', header: 'Site B', value: (r) => r.siteIdB },
    { key: 'sc', header: 'Score', value: (r) => r.score, align: 'right' },
    { key: 'st', header: 'Statut', value: (r) => PocStatusMeta[r.status].label, badge: (r) => PocStatusMeta[r.status].tone },
    { key: 'al', header: 'Alertes', value: (r) => r.alerts.map((x) => x.message).join(' ; '), clip: 70 },
  ];
}
