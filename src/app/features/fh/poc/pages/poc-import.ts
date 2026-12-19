import { ACCEPTED_EXT } from '../../io/file-reader';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DataGrid, GridColumn } from '../components/data-grid';
import { downloadIssues, downloadTemplate } from '../io/poc-export';
import { ImportIssue } from '../poc.models';
import { PocStateService } from '../services/poc-state.service';

@Component({
  selector: 'app-poc-import',
  imports: [DecimalPipe, RouterLink, DataGrid],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Faisceaux hertziens</div>
          <h1>Import des données</h1>
          <p>Importez les fichiers Excel des liaisons FH : les données manquantes sont signalées sans bloquer l'analyse.</p>
        </div>
        <div class="row">
          <button class="btn" type="button" (click)="template()">Télécharger le modèle</button>
          @if (state.files().length) { <button class="btn" type="button" (click)="state.clear()">Tout effacer</button> }
        </div>
      </header>

      <section class="card up">
        <div class="field op">
          <label for="op">Opérateur de ce fichier</label>
          <input id="op" class="input" type="text" placeholder="Ex. : Orange, Free, Expresso…" [value]="operator()" (input)="operator.set($any($event.target).value)" />
          <span class="muted small">Utilisé quand le fichier n’a pas de colonne « Opérateur ».</span>
        </div>
        <label class="drop" [class.over]="over()" tabindex="0" (dragover)="drag($event)" (dragleave)="over.set(false)" (drop)="drop($event)"
               (keydown.enter)="f.click()" (keydown.space)="f.click(); $event.preventDefault()">
          <svg class="ico big" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 16V4m0 0L8 8m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/></svg>
          <strong>Déposez un fichier ici</strong>
          <span class="muted small">ou cliquez pour le choisir (.xlsx, .xls, .csv, .docx, .pptx)</span>
          <input #f type="file" [accept]="accept" hidden (change)="pick($event)" />
        </label>
        @if (state.loading()) { <p role="status" class="loading"><span class="spin"></span> Lecture et validation du fichier…</p> }
        @if (state.error()) { <p class="error" role="alert">{{ state.error() }}</p> }
      </section>

      @for (f of state.files(); track $index; let i = $index) {
        <section class="card file" [class.bad]="f.blocking.length">
          <header>
            <div class="grow">
              <h2>{{ f.fileName }}</h2>
              <p class="muted small">Feuille « {{ f.sheet }} » · {{ f.totalRows | number }} liaisons lues</p>
            </div>
            @if (f.sheets.length > 1) {
              <div class="field"><label [for]="'sh' + i">Feuille</label>
                <select class="select" [id]="'sh' + i" (change)="state.setSheet(i, $any($event.target).value)">
                  @for (s of f.sheets; track s) { <option [value]="s" [selected]="s === f.sheet">{{ s }}</option> }
                </select></div>
            }
            <div class="field"><label [for]="'op' + i">Opérateur</label>
              <input class="input" [id]="'op' + i" type="text" [value]="f.operator" [disabled]="f.operatorColumn" (change)="state.setOperator(i, $any($event.target).value)" />
            </div>
            <button class="btn ghost sm" type="button" (click)="state.removeFile(i)">Retirer</button>
          </header>

          @if (f.blocking.length) {
            <p class="error" role="alert">Fichier non exploitable : colonne(s) indispensable(s) introuvable(s) — {{ f.blocking.join(', ') }}. Vérifiez la feuille choisie ou utilisez le modèle.</p>
          }

          <div class="table-wrap">
            <table class="data">
              <thead><tr><th>Champ attendu</th><th>Colonne du fichier</th><th class="r">Lignes renseignées</th><th>État</th></tr></thead>
              <tbody>
                @for (c of f.columns; track c.key) {
                  <tr>
                    <td>{{ c.label }} @if (!c.required) { <span class="faint small">(facultatif)</span> }</td>
                    <td>{{ c.found ? c.header : '—' }}</td>
                    <td class="r">{{ c.found ? (c.filled | number) + ' / ' + (f.totalRows | number) : '—' }}</td>
                    <td>
                      @if (!c.found) { <span class="badge both">Absente</span> }
                      @else if (c.filled === 0) { <span class="badge freq">Vide</span> }
                      @else if (c.filled < f.totalRows) { <span class="badge lb">Partielle</span> }
                      @else { <span class="badge ok">Complète</span> }
                      @if (c.note) { <span class="badge neutral">{{ c.note }}</span> }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (state.files().length) {
        <section class="card">
          <header class="row">
            <h2 class="grow">Erreurs et avertissements d’import</h2>
            <button class="btn sm" type="button" (click)="exportIssues()">Exporter en Excel</button>
          </header>
          <div class="counts">
            <span class="badge both">{{ count('erreur') | number }} erreurs</span>
            <span class="badge freq">{{ count('avertissement') | number }} avertissements</span>
            <span class="badge neutral">{{ count('info') | number }} informations</span>
          </div>
          <div class="chips" role="group" aria-label="Filtrer par gravité">
            @for (o of sev; track o.v) {
              <button type="button" class="chip" [class.on]="filter() === o.v" (click)="filter.set(o.v)">{{ o.l }}</button>
            }
          </div>
          <app-data-grid [rows]="shown()" [columns]="cols" [pageSize]="12" placeholder="Rechercher un champ, un message…" emptyText="Aucune erreur pour ce filtre." />
        </section>
        <div class="row end">
          <a class="btn primary" routerLink="/fh/tableau-de-bord">Voir le tableau de bord →</a>
        </div>
      }
    </div>
  `,
  styles: `
    .up { display: grid; gap: 14px; }
    .op { max-width: 380px; }
    .drop { border: 2px dashed var(--blue-300); border-radius: var(--radius); background: var(--blue-50); padding: 28px; display: flex; flex-direction: column; align-items: center; gap: 4px; cursor: pointer; text-align: center; }
    .drop:hover, .drop.over, .drop:focus-visible { border-color: var(--blue-500); background: var(--blue-100); outline: none; }
    .big { width: 36px; height: 36px; color: var(--blue-500); }
    .or { margin: 0; color: var(--ink-soft); } .inline { all: unset; cursor: pointer; color: var(--blue-600); text-decoration: underline; }
    .file { margin-top: 16px; } .file.bad { border-color: var(--st-both); }
    .file > header { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-end; margin-bottom: 14px; }
    .file h2 { margin: 0; font-size: 17px; }
    .r { text-align: right; }
    .error { color: var(--st-both); font-weight: 500; }
    .counts { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0; }
    .chips { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
    .chip { border: 1px solid var(--line); background: var(--surface); border-radius: 999px; padding: 4px 12px; cursor: pointer; font: inherit; }
    .chip.on { background: var(--navy-800); color: #fff; border-color: var(--navy-800); }
    .end { justify-content: flex-end; margin-top: 16px; }
    .card + .card { margin-top: 16px; }
  `,
})
export class PocImportPage {
  protected readonly accept = ACCEPTED_EXT;
  protected readonly state = inject(PocStateService);
  protected readonly operator = signal('');
  protected readonly over = signal(false);
  protected readonly filter = signal<'all' | 'erreur' | 'avertissement' | 'info'>('all');
  protected readonly sev = [
    { v: 'all', l: 'Tout' }, { v: 'erreur', l: 'Erreurs' }, { v: 'avertissement', l: 'Avertissements' }, { v: 'info', l: 'Informations' },
  ] as const;

  protected readonly shown = computed(() => {
    const f = this.filter();
    return this.state.issues().filter((i) => f === 'all' || i.severity === f);
  });
  protected count = (s: ImportIssue['severity']) => this.state.issues().filter((i) => i.severity === s).length;
  protected readonly cols: GridColumn<ImportIssue>[] = [
    { key: 'file', header: 'Fichier', value: (i) => i.fileName, clip: 26 },
    { key: 'row', header: 'Ligne', value: (i) => i.row || null, align: 'right' },
    { key: 'id', header: 'Liaison', value: (i) => i.id },
    { key: 'field', header: 'Champ', value: (i) => i.field },
    { key: 'sev', header: 'Gravité', value: (i) => i.severity, badge: (i) => (i.severity === 'erreur' ? 'both' : i.severity === 'avertissement' ? 'freq' : 'neutral') },
    { key: 'msg', header: 'Message', value: (i) => i.message, clip: 90 },
  ];

  protected pick(e: Event) {
    const input = e.target as HTMLInputElement;
    for (const f of Array.from(input.files ?? [])) void this.state.addFile(f, this.operator().trim());
    input.value = '';
  }
  protected drag(e: DragEvent) {
    e.preventDefault();
    this.over.set(true);
  }
  protected drop(e: DragEvent) {
    e.preventDefault();
    this.over.set(false);
    for (const f of Array.from(e.dataTransfer?.files ?? [])) void this.state.addFile(f, this.operator().trim());
  }
  protected exportIssues() {
    downloadIssues(this.state.issues());
  }
  protected template() {
    downloadTemplate();
  }
}
