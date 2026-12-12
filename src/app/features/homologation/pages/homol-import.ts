import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HomolStateService } from '../services/homol-state.service';
import { DOC_KIND_LABEL } from '../models';
import { classify } from '../engine/classify';

@Component({
  selector: 'app-homol-import',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Homologation des équipements</div>
          <h1>Import des dossiers</h1>
          <p>Déposez des PDF, des documents Word, ou une archive ZIP : un ZIP avec un sous-dossier par équipement crée un dossier par sous-dossier.</p>
        </div>
        @if (state.dossiers().length) { <button class="btn" type="button" (click)="state.clear()">Tout effacer</button> }
      </header>

      <section class="card up">
        <label class="drop" [class.over]="over()" tabindex="0" (dragover)="drag($event)" (dragleave)="over.set(false)" (drop)="drop($event)" (keydown.enter)="f.click()" (keydown.space)="f.click(); $event.preventDefault()">
          <svg class="big" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 16V4m0 0L8 8m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/></svg>
          <strong>Déposez les documents du dossier ici</strong>
          <span class="muted small">PDF, Word (.docx), texte ou ZIP — plusieurs fichiers à la fois, de n'importe quelle longueur</span>
          <input #f type="file" multiple accept=".pdf,.docx,.txt,.zip" hidden (change)="pick($event)" />
        </label>
        <p class="muted small">Tout ce que vous déposez en une fois forme <b>un seul dossier d'homologation</b> : chaque fichier peut contenir des informations différentes (fréquences, puissance, antenne, normes…), l'application les rassemble dans une seule annexe. Un fichier isolé est traité seul, avec ce qu'il contient.</p>
        @if (state.loading()) { <p role="status"><span class="spin"></span> Lecture des documents…</p> }
        @if (state.error()) { <p class="error" role="alert">{{ state.error() }}</p> }
        @if (state.notice()) { <p class="muted small">{{ state.notice() }}</p> }
        <p class="muted small">Les PDF scannés (images) sont signalés « illisibles » : la reconnaissance de caractères (OCR) n'est pas incluse dans ce POC.</p>
      </section>

      @for (d of state.dossiers(); track d.id) {
        <section class="card file">
          <header>
            <div class="grow"><h2>{{ d.id }} · {{ state.result(d.id)?.name ?? d.name }}</h2><p class="muted small">{{ d.origin }} · {{ d.documents.length }} document(s)</p></div>
            @if (homologue(d.id)) { <span class="badge both">Déjà homologué</span> }
            <label class="btn sm">Ajouter des documents<input type="file" multiple accept=".pdf,.docx,.txt,.zip" hidden (change)="more($event, d.id)" /></label>
            <a class="btn sm" [routerLink]="['/homologation/dossiers', d.id]">Voir l'annexe</a>
            <button class="btn ghost sm" type="button" (click)="state.removeDossier(d.id)">Retirer</button>
          </header>
          @if (state.aiStatus()[d.id]; as st) {
            <p [class]="st.state === 'error' ? 'error' : 'muted small'" role="status">@if (st.state === 'run') { <span class="spin"></span> } {{ st.msg }}
              @if (st.state === 'error') { <button class="btn sm" type="button" (click)="state.runAi(d.id)">Réessayer</button> }</p>
          } @else if (state.aiResults()[d.id]; as ai) {
            <p class="muted small"><span class="badge ok">IA</span> Annexe lue par l'IA en {{ (ai.ms / 1000).toFixed(1) }} s@if (ai.rejected.length) { · {{ ai.rejected.length }} valeur(s) écartée(s) car absentes des documents }.</p>
          }
          <div class="table-wrap"><table class="data">
            <thead><tr><th>Document</th><th>Type reconnu</th><th class="r">Pages</th><th>Lecture</th></tr></thead>
            <tbody>
              @for (x of d.documents; track x.path) {
                <tr><td>{{ x.name }}</td><td>{{ kind(x) }}</td><td class="r">{{ x.pages }}</td>
                  <td>@if (x.error) { <span class="badge both">Erreur</span> } @else if (x.scanned) { <span class="badge freq">Illisible (scan)</span> } @else { <span class="badge ok">Texte lu</span> }</td></tr>
              }
            </tbody></table></div>
        </section>
      }
      @if (state.dossiers().length) { <div class="row end"><a class="btn primary" routerLink="/homologation/tableau-de-bord">Voir le tableau de bord →</a></div> }
    </div>
  `,
  styles: `
    .up { display: grid; gap: 12px; }
    .drop { border: 2px dashed var(--blue-300); border-radius: var(--radius); background: var(--blue-50); padding: 28px; display: flex; flex-direction: column; align-items: center; gap: 4px; cursor: pointer; text-align: center; }
    .drop:hover, .drop.over, .drop:focus-visible { border-color: var(--blue-500); background: var(--blue-100); outline: none; }
    .big { width: 36px; height: 36px; color: var(--blue-500); }
    .grp { display: flex; gap: 8px; align-items: center; cursor: pointer; }
    .file { margin-top: 16px; } .file > header { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 12px; } .file h2 { margin: 0; font-size: 17px; }
    .r { text-align: right; } .error { color: var(--st-both); font-weight: 500; } .end { justify-content: flex-end; margin-top: 16px; }
  `,
})
export class HomolImportPage {
  protected readonly state = inject(HomolStateService);
  protected readonly over = signal(false);
  protected kind(d: { name: string; text: string }) { return DOC_KIND_LABEL[classify(d)]; }
  protected drag(e: DragEvent) { e.preventDefault(); this.over.set(true); }
  protected drop(e: DragEvent) { e.preventDefault(); this.over.set(false); void this.state.addFiles([...(e.dataTransfer?.files ?? [])]); }
  protected homologue(id: string) { return this.state.result(id)?.duplicates.find((h) => h.type === 'HOMOLOGUE'); }
  protected more(e: Event, id: string) { const i = e.target as HTMLInputElement; void this.state.addToDossier(id, [...(i.files ?? [])]); i.value = ''; }
  protected pick(e: Event) { const i = e.target as HTMLInputElement; void this.state.addFiles([...(i.files ?? [])]); i.value = ''; }
}
