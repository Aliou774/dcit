import { ACCEPTED_EXT } from '../io/file-reader';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { SheetKind } from '../engine/column-mapper';
import { FhStateService } from '../services/fh-state.service';

@Component({
  selector: 'app-file-slot',
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card slot" [class.ok]="state().report?.ok">
      <header>
        <span class="step">{{ step() }}</span>
        <div>
          <h2>{{ title() }}</h2>
          <p class="muted small">{{ hint() }}</p>
        </div>
      </header>

      @if (!state().fileName) {
        <label class="drop" [class.over]="over()" tabindex="0"
               (dragover)="onDragOver($event)" (dragleave)="over.set(false)" (drop)="onDrop($event)"
               (keydown.enter)="input.click()" (keydown.space)="input.click(); $event.preventDefault()">
          <svg class="ico big" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 16V4m0 0L8 8m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/></svg>
          <strong>Déposez le fichier ici</strong>
          <span class="muted small">ou cliquez pour le choisir (.xlsx, .xls, .csv, .docx, .pptx)</span>
          <input #input type="file" [accept]="accept" hidden (change)="onPick($event)" />
        </label>
      } @else {
        <div class="file">
          <div class="file-head">
            <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3h8l4 4v14H6zM14 3v4h4"/></svg>
            <div class="grow">
              <strong class="name" [title]="state().fileName">{{ state().fileName }}</strong>
              <span class="muted small">{{ sizeText() }}</span>
            </div>
            <button type="button" class="btn ghost sm" (click)="state_.clear(kind())">Changer</button>
          </div>

          @if (state().loading) {
            <p class="loading" role="status"><span class="spin"></span> Lecture du fichier…</p>
          }

          @if (state().sheets.length > 1 && !state().loading) {
            <div class="field">
              <label [for]="'sheet-' + kind()">Feuille à analyser</label>
              <select class="select" [id]="'sheet-' + kind()" [value]="state().sheet"
                      (change)="onSheet($event)">
                @for (s of state().sheets; track s) {
                  <option [value]="s" [selected]="s === state().sheet">{{ s }}</option>
                }
              </select>
            </div>
          }

          @if (state().error) {
            <p class="error" role="alert">{{ state().error }}</p>
          }

          @if (state().report?.ok && !state().loading) {
            <p class="found"><b>{{ state().rowCount | number }}</b> liaisons lues dans la feuille « {{ state().sheet }} ».</p>
            <ul class="cols" aria-label="Colonnes reconnues">
              @for (c of state().report!.detected; track c.label) {
                <li [class.req]="c.required" [title]="'Colonne « ' + c.header + ' »'">✓ {{ c.label }}</li>
              }
            </ul>
          }
        </div>
      }
    </section>
  `,
  styles: `
    .slot { display: flex; flex-direction: column; gap: 16px; }
    .slot.ok { border-color: var(--blue-400); }
    header { display: flex; gap: 12px; align-items: flex-start; }
    .step { width: 28px; height: 28px; border-radius: 50%; background: var(--navy-800); color: #fff; font: 700 13px var(--font-display); display: grid; place-items: center; flex: none; }
    .drop { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; padding: 30px 16px; border: 2px dashed var(--blue-300); border-radius: 12px; background: var(--blue-50); color: var(--navy-800); cursor: pointer; transition: background .15s, border-color .15s; }
    .drop:hover, .drop.over { background: var(--blue-100); border-color: var(--blue-500); }
    .ico.big { width: 34px; height: 34px; color: var(--blue-500); }
    .file { display: flex; flex-direction: column; gap: 14px; }
    .file-head { display: flex; align-items: center; gap: 10px; }
    .file-head .name { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .file-head > .ico { color: var(--blue-600); width: 24px; height: 24px; }
    .loading { display: flex; align-items: center; gap: 10px; color: var(--blue-600); font-weight: 600; }
    .spin { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--blue-200); border-top-color: var(--blue-600); animation: spin .8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .error { color: var(--st-both); background: var(--st-both-bg); padding: 10px 12px; border-radius: 8px; }
    .found { color: var(--navy-800); }
    .cols { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
    .cols li { font-size: 12px; padding: 3px 9px; border-radius: 999px; background: var(--blue-50); color: var(--ink-soft); border: 1px solid var(--line); }
    .cols li.req { background: var(--st-ok-bg); color: var(--st-ok); border-color: transparent; font-weight: 600; }
    @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
  `,
})
export class FileSlot {
  protected readonly accept = ACCEPTED_EXT;
  readonly kind = input.required<SheetKind>();
  readonly title = input.required<string>();
  readonly hint = input('');
  readonly step = input(1);

  protected readonly state_ = inject(FhStateService);
  protected readonly over = signal(false);
  protected readonly state = computed(() => this.state_.slot(this.kind())());
  protected readonly sizeText = computed(() => {
    const kb = this.state().size / 1024;
    return kb > 1024 ? `${(kb / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(kb))} Ko`;
  });

  protected onDragOver(e: DragEvent): void {
    e.preventDefault();
    this.over.set(true);
  }

  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    this.over.set(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) void this.state_.loadFile(this.kind(), file);
  }

  protected onPick(e: Event): void {
    const el = e.target as HTMLInputElement;
    const file = el.files?.[0];
    if (file) void this.state_.loadFile(this.kind(), file);
    el.value = '';
  }

  protected onSheet(e: Event): void {
    void this.state_.selectSheet(this.kind(), (e.target as HTMLSelectElement).value);
  }
}
