import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DataGrid, GridColumn } from '../../fh/poc/components/data-grid';
import { AnnexeTable } from '../components/annexe-table';
import { downloadAnnexe } from '../io/annexe-docx';
import { EquipementRecord, RISK_LABEL, RISK_TONE } from '../models';
import { HomolStateService } from '../services/homol-state.service';

@Component({
  selector: 'app-homol-registry',
  imports: [DataGrid, AnnexeTable, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div><div class="eyebrow">Homologation des équipements</div><h1>Registre des équipements</h1>
          <p>Équipements étudiés puis enregistrés dans la base Firestore. Ils servent de référence pour détecter les doublons dans les futures demandes.</p></div>
        <div class="row">
          <button class="btn" type="button" (click)="state.loadSaved(true)" [disabled]="state.savedLoading()">Actualiser</button>
          <label class="btn">Importer une liste (Excel/CSV)<input type="file" accept=".xlsx,.xls,.xlsm,.csv" hidden (change)="pick($event)" /></label>
        </div>
      </header>

      @if (state.savedError()) { <p class="error" role="alert">{{ state.savedError() }}</p> }
      @if (state.error()) { <p class="error" role="alert">{{ state.error() }}</p> }
      @if (state.importedName()) {
        <p class="info">Liste « {{ state.importedName() }} » : {{ state.imported().length }} équipement(s) utilisé(s) comme référence de doublons pendant cette session. <button class="link" type="button" (click)="state.clearImported()">Retirer</button></p>
      }

      <section class="card">
        @if (state.savedLoading()) { <p role="status"><span class="spin"></span> Chargement du registre…</p> }
        @else if (!state.saved().length && !state.savedError()) {
          <div class="empty"><h2>Aucun équipement enregistré</h2><p class="muted">Importez les documents d'un équipement, vérifiez l'annexe extraite, puis cliquez sur « Enregistrer dans le registre ».</p>
            <a class="btn primary" routerLink="/homologation/import">Importer des documents</a></div>
        } @else {
          <app-data-grid [rows]="state.saved()" [columns]="cols" [pageSize]="10" [clickable]="true" [rowKey]="key" [selected]="selectedId()" (rowClick)="selectedId.set($event.id)" placeholder="Rechercher marque, modèle, constructeur…" />
        }
      </section>

      @if (sel(); as r) {
        <section class="card detail">
          <header class="row">
            <div class="grow"><h2>{{ r.marque }} {{ r.modele }}</h2>
              <p class="muted small">Enregistré le {{ when(r.savedAtIso) }} par {{ r.savedBy || '—' }} · documents : {{ r.documents.join(', ') }}</p></div>
            <button class="btn primary" type="button" (click)="word(r)">Générer le Word</button>
            <button class="btn danger" type="button" (click)="del(r)">Supprimer</button>
          </header>
          <app-annexe-table [a]="r" />
        </section>
      }
    </div>
  `,
  styles: `
    .error { color: var(--st-both); font-weight: 500; } .info { background: var(--blue-50); border-radius: 12px; padding: 10px 14px; }
    label.btn { cursor: pointer; } .link { all: unset; color: var(--blue-600); text-decoration: underline; cursor: pointer; margin-left: 8px; }
    .detail { margin-top: 16px; } .detail > header { margin-bottom: 12px; flex-wrap: wrap; } .detail h2 { margin: 0; font-size: 18px; }
    .empty { text-align: center; display: grid; gap: 10px; justify-items: center; padding: 24px; } .empty h2 { margin: 0; }
    .danger { color: var(--st-both); border-color: var(--st-both); }
  `,
})
export class HomolRegistryPage {
  protected readonly state = inject(HomolStateService);
  protected readonly selectedId = signal('');
  protected readonly sel = computed(() => this.state.saved().find((r) => r.id === this.selectedId()));
  protected readonly key = (r: EquipementRecord) => r.id;
  protected readonly cols: GridColumn<EquipementRecord>[] = [
    { key: 'marque', header: 'Marque', value: (r) => r.marque },
    { key: 'modele', header: 'Modèle', value: (r) => r.modele },
    { key: 'des', header: 'Désignation', value: (r) => r.designation, clip: 36 },
    { key: 'fab', header: 'Constructeur', value: (r) => r.constructeur, clip: 30 },
    { key: 'bandes', header: 'Bandes', value: (r) => r.technologies.map((t) => `${t.technologie} ${t.bandes}`).join(' · '), clip: 34 },
    { key: 'pw', header: 'Puissance', value: (r) => r.puissance },
    { key: 'ag', header: 'N° agrément', value: (r) => r.numeroAgrement },
    { key: 'risk', header: 'Risque', value: (r) => RISK_LABEL[r.risk], badge: (r) => RISK_TONE[r.risk] },
    { key: 'date', header: 'Enregistré le', value: (r) => this.when(r.savedAtIso) },
  ];

  constructor() { void this.state.loadSaved(); }

  protected when(iso: string) { return iso ? new Date(iso).toLocaleDateString('fr-FR') : '—'; }
  protected word(r: EquipementRecord) { downloadAnnexe(r, r.documents); }
  protected async del(r: EquipementRecord) {
    if (!confirm(`Supprimer ${r.marque} ${r.modele} du registre ?`)) return;
    await this.state.removeSaved(r.id);
    if (this.selectedId() === r.id) this.selectedId.set('');
  }
  protected pick(e: Event) { const i = e.target as HTMLInputElement; const f = i.files?.[0]; if (f) void this.state.importList(f); i.value = ''; }
}
