import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DataGrid, GridColumn } from '../../fh/poc/components/data-grid';
import { AnnexeTable } from '../components/annexe-table';
import { downloadAnnexe } from '../io/annexe-docx';
import { downloadCertificat } from '../io/certificat-docx';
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

      <p class="info seed">Prochain numéro de certificat : <b>{{ state.nextCert() }}</b> · dernier numéro déjà émis avant l’application :
        <input class="input num" type="number" min="0" [value]="state.certSeed()" (change)="seedChange($event)" aria-label="Dernier numéro de certificat déjà émis" />
        <span class="muted small">(la numérotation continue ensuite automatiquement à partir du plus grand numéro du registre)</span></p>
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
              <p class="muted small">@if (r.numeroCertificat) { Certificat d’agrément n° <b>{{ r.numeroCertificat }}</b> · } Enregistré le {{ when(r.savedAtIso) }} par {{ r.savedBy || '—' }} · documents : {{ r.documents.join(', ') }}</p></div>
            <button class="btn primary" type="button" (click)="fiche(r)">Générer le Word (Homologation)</button>
            <button class="btn" type="button" (click)="word(r)">Certificat d’agrément (Word)</button>
            <button class="btn" type="button" (click)="startEdit(r)">Modifier</button>
            <button class="btn danger" type="button" (click)="del(r)">Supprimer</button>
          </header>
          @if (draft(); as d) {
            <div class="edit">
              @for (f of simple; track f.k) { <label>{{ f.l }}<input class="input" type="text" [value]="d[f.k]" (input)="setField(f.k, $any($event.target).value)" /></label> }
              <div class="full"><strong>Bandes de fréquences et technologies (MHz)</strong>
                @for (t of d.technologies; track $index) {
                  <div class="trow"><input class="input" type="text" placeholder="Technologie" [value]="t.technologie" (input)="setTech($index, 'technologie', $any($event.target).value)" />
                    <input class="input" type="text" placeholder="2402 – 2480" [value]="t.bandes" (input)="setTech($index, 'bandes', $any($event.target).value)" />
                    <button class="btn ghost sm" type="button" (click)="delTech($index)" aria-label="Supprimer la ligne">✕</button></div>
                }
                <button class="btn sm" type="button" (click)="addTech()">+ Ajouter une technologie</button></div>
              @for (n of normKeys; track n.k) { <label class="full">{{ n.l }} (une norme par ligne)<textarea class="input" rows="3" [value]="d.normes[n.k].join('\n')" (input)="setNormes(n.k, $any($event.target).value)"></textarea></label> }
              <div class="row full"><button class="btn primary" type="button" (click)="saveEdit(r)">Enregistrer les modifications</button><button class="btn ghost" type="button" (click)="draft.set(null)">Annuler</button></div>
            </div>
          }
          <app-annexe-table [a]="r" />
        </section>
      }
    </div>
  `,
  styles: `
    .error { color: var(--st-both); font-weight: 500; } .info { background: var(--blue-50); border-radius: 12px; padding: 10px 14px; }
    label.btn { cursor: pointer; } .link { all: unset; color: var(--blue-600); text-decoration: underline; cursor: pointer; margin-left: 8px; }
    .seed { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; } .seed .num { width: 110px; padding: 4px 8px; }
    .detail { margin-top: 16px; } .detail > header { margin-bottom: 12px; flex-wrap: wrap; } .detail h2 { margin: 0; font-size: 18px; }
    .empty { text-align: center; display: grid; gap: 10px; justify-items: center; padding: 24px; } .empty h2 { margin: 0; }
    .edit { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px 16px; margin: 0 0 16px; padding: 14px; background: var(--blue-50); border-radius: 12px; } .edit label { display: grid; gap: 4px; font-size: 12px; font-weight: 600; color: var(--ink-soft); } .edit .full { grid-column: 1 / -1; display: grid; gap: 6px; }
    .trow { display: grid; grid-template-columns: 1fr 2fr auto; gap: 8px; }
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
    { key: 'cert', header: 'N° certificat d’agrément', value: (r) => r.numeroCertificat ?? '' },
    { key: 'ag', header: 'N° agrément (demande)', value: (r) => r.numeroAgrement },
    { key: 'risk', header: 'Risque', value: (r) => RISK_LABEL[r.risk], badge: (r) => RISK_TONE[r.risk] },
    { key: 'date', header: 'Enregistré le', value: (r) => this.when(r.savedAtIso) },
  ];

  protected readonly draft = signal<EquipementRecord | null>(null);
  protected readonly simple: { k: 'designation' | 'marque' | 'modele' | 'constructeur' | 'paysConstructeur' | 'espacement' | 'modulation' | 'typeAntenne' | 'gainAntenne' | 'puissance' | 'numeroAgrement' | 'numeroCertificat'; l: string }[] = [
    { k: 'designation', l: 'Désignation' }, { k: 'marque', l: 'Marque' }, { k: 'modele', l: 'Modèle' }, { k: 'constructeur', l: 'Constructeur' }, { k: 'paysConstructeur', l: 'Pays' },
    { k: 'espacement', l: 'Espacement des canaux' }, { k: 'modulation', l: 'Modulation' }, { k: 'typeAntenne', l: 'Type d’antenne' }, { k: 'gainAntenne', l: 'Gain de l’antenne' }, { k: 'puissance', l: 'Puissance' }, { k: 'numeroAgrement', l: 'N° d’agrément' }, { k: 'numeroCertificat', l: 'N° du certificat d’agrément ARTP' },
  ];
  protected readonly normKeys: { k: 'emc' | 'spectre' | 'sante' | 'autres'; l: string }[] = [{ k: 'emc', l: 'EMC' }, { k: 'spectre', l: 'Spectre radioélectrique' }, { k: 'sante', l: 'Santé et sécurité' }, { k: 'autres', l: 'Autres références' }];
  protected startEdit(r: EquipementRecord) { this.draft.set(structuredClone(r)); }
  protected setField(k: string, v: string) { this.draft.update((d) => (d ? { ...d, [k]: v } : d)); }
  protected setTech(i: number, k: 'technologie' | 'bandes', v: string) { this.draft.update((d) => (d ? { ...d, technologies: d.technologies.map((t, j) => (j === i ? { ...t, [k]: v } : t)) } : d)); }
  protected addTech() { this.draft.update((d) => (d ? { ...d, technologies: [...d.technologies, { technologie: '', bandes: '' }] } : d)); }
  protected delTech(i: number) { this.draft.update((d) => (d ? { ...d, technologies: d.technologies.filter((_, j) => j !== i) } : d)); }
  protected setNormes(k: 'emc' | 'spectre' | 'sante' | 'autres', v: string) { this.draft.update((d) => (d ? { ...d, normes: { ...d.normes, [k]: v.split('\n').map((x) => x.trim()).filter(Boolean) } } : d)); }
  protected async saveEdit(r: EquipementRecord) {
    const d = this.draft(); if (!d) return;
    const rec = { ...d, technologies: d.technologies.filter((t) => t.technologie.trim() || t.bandes.trim()) };
    if (await this.state.updateSaved(rec, r.id)) { this.selectedId.set(this.state.saved().find((x) => x.marque === rec.marque && x.modele === rec.modele)?.id ?? ''); this.draft.set(null); }
  }

  constructor() { void this.state.loadSaved(); }

  protected when(iso: string) { return iso ? new Date(iso).toLocaleDateString('fr-FR') : '—'; }
  protected fiche(r: EquipementRecord) { void downloadAnnexe(r, r.documents); }
  protected async word(r: EquipementRecord) {
    const rec = await this.state.ensureCertificat(r);
    if (rec) await downloadCertificat(rec, rec.numeroCertificat ?? '', rec.dateCertificat ?? '');
  }
  protected seedChange(e: Event) { this.state.setCertSeed(Number((e.target as HTMLInputElement).value)); }
  protected async del(r: EquipementRecord) {
    if (!confirm(`Supprimer ${r.marque} ${r.modele} du registre ?`)) return;
    await this.state.removeSaved(r.id);
    if (this.selectedId() === r.id) this.selectedId.set('');
  }
  protected pick(e: Event) { const i = e.target as HTMLInputElement; const f = i.files?.[0]; if (f) void this.state.importList(f); i.value = ''; }
}
