import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { BarItem, BarList } from '../components/bar-list';
import { DataGrid, GridColumn } from '../components/data-grid';
import { Kpi } from '../components/kpi';
import { LinkDrawer } from '../components/link-drawer';
import { CRITICAL_CATEGORIES, defaultClassifier } from '../engine/comment-ai';
import { COMMENT_CATEGORY_LABEL, CommentAnalysis, PocResult } from '../poc.models';
import { PocStateService } from '../services/poc-state.service';
import { BackLink } from '../components/back-link';
import { PocEmpty } from './poc-empty';

@Component({
  selector: 'app-poc-comments',
  imports: [BackLink, DataGrid, Kpi, BarList, LinkDrawer, PocEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <app-back-link />
          <h1>Commentaires analysés par l’IA</h1>
          <p>Classement automatique des commentaires par catégorie, avec niveau de confiance.</p>
        </div>
      </header>

      <section class="card tester">
        <h2>Tester le classifieur</h2>
        <div class="field">
          <label for="t">Saisissez un commentaire</label>
          <input id="t" class="input" type="text" placeholder="Ex. : liaison hors service depuis la migration" [value]="text()" (input)="text.set($any($event.target).value)" />
        </div>
        @if (test(); as t) {
          <p class="res"><span class="badge" [class]="t.critical ? 'both' : 'neutral'">{{ cat(t.category) }}</span>
            confiance <b>{{ pct(t.confidence) }} %</b> · méthode : {{ t.method }}@if (t.critical) { · <b class="crit">critique</b> }</p>
          @if (t.evidence.length) { <p class="muted small">Indices détectés : {{ t.evidence.join(', ') }}</p> }
          @if (t.categories.length > 1) { <p class="muted small">Autres hypothèses : @for (c of t.categories.slice(1, 4); track c.category) { {{ cat(c.category) }} ({{ pct(c.confidence) }} %)@if (!$last) {, } }</p> }
        }
      </section>

      @if (a(); as a) {
        <section class="grid kpis">
          <app-kpi label="Commentaires analysés" [value]="a.summary.commentairesAnalyses" [sub]="'sur ' + a.summary.liaisons + ' liaisons'" />
          <app-kpi label="Commentaires critiques" [value]="a.summary.commentairesCritiques" sub="pénalisent le score" tone="bad" />
          <app-kpi label="Catégories détectées" [value]="a.summary.commentairesParCategorie.length" tone="neutral" />
        </section>
        <div class="grid cols-2">
          <section class="card"><h2>Répartition par catégorie</h2><app-bar-list [items]="bars()" /></section>
          <section class="card">
            <h2>Liaisons avec commentaire</h2>
            <app-data-grid [rows]="rows()" [columns]="cols" [pageSize]="8" [clickable]="true" [rowKey]="key" [selected]="state.selectedId()"
                           (rowClick)="state.selectedId.set($event.id)" emptyText="Aucun commentaire dans les fichiers importés." placeholder="Rechercher…" />
          </section>
        </div>
      } @else { <app-poc-empty /> }
    </div>
    <app-link-drawer />
  `,
  styles: `
    .tester { margin-bottom: 16px; } .tester h2 { margin-top: 0; } .res { margin: 12px 0 4px; } .crit { color: var(--st-both); }
    .grid.kpis { margin-bottom: 16px; } section.card { min-width: 0; } h2 { margin-top: 0; }
  `,
})
export class PocCommentsPage {
  protected readonly state = inject(PocStateService);
  protected readonly a = this.state.analysis;
  protected readonly cfg = this.state.config;
  protected readonly text = signal('');
  protected readonly test = computed<CommentAnalysis | null>(() => {
    const t = this.text().trim();
    if (!t) return null;
    const r = defaultClassifier.classify(t);
    return { ...r, critical: CRITICAL_CATEGORIES.has(r.category) && r.confidence >= this.cfg().commentMinConfidence };
  });
  protected readonly key = (r: PocResult) => r.id;
  protected readonly rows = computed(() => this.a()?.results.filter((r) => r.comment) ?? []);
  protected readonly bars = computed<BarItem[]>(() =>
    (this.a()?.summary.commentairesParCategorie ?? []).map((c) => ({ label: COMMENT_CATEGORY_LABEL[c.category], value: c.count, color: 'var(--blue-600)' })),
  );
  protected cat = (c: keyof typeof COMMENT_CATEGORY_LABEL) => COMMENT_CATEGORY_LABEL[c];
  protected pct = (v: number) => Math.round(v * 100);
  protected readonly cols: GridColumn<PocResult>[] = [
    { key: 'id', header: 'Id', value: (r) => r.id },
    { key: 'c', header: 'Commentaire', value: (r) => r.comment!.text, clip: 36 },
    { key: 'k', header: 'Catégorie', value: (r) => COMMENT_CATEGORY_LABEL[r.comment!.category], badge: (r) => (r.comment!.critical ? 'both' : 'neutral') },
    { key: 'p', header: 'Confiance', value: (r) => Math.round(r.comment!.confidence * 100), align: 'right' },
  ];
}
