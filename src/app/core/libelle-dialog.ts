import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Libelle } from './libelle.service';

@Component({
  selector: 'app-libelle-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (svc.demande(); as d) {
      <div class="ov" (mousedown)="fermer($event)" (keydown.escape)="svc.fermer(null)">
        <form class="dlg" role="dialog" aria-modal="true" [attr.aria-label]="d.titre" (submit)="$event.preventDefault(); valider()">
          <h3>{{ d.titre }}</h3>
          <label for="lib-in">{{ d.invite }}</label>
          <input #champ id="lib-in" class="input" type="text" maxlength="120" [value]="texte()" (input)="texte.set($any($event.target).value)" autocomplete="off" />
          <div class="act">
            <button type="button" class="btn ghost" (click)="svc.fermer(null)">Annuler</button>
            <button type="submit" class="btn primary" [disabled]="!valide()">{{ d.bouton }}</button>
          </div>
        </form>
      </div>
    }
  `,
  styles: `
    .ov { position: fixed; inset: 0; z-index: 3000; display: grid; place-items: center; padding: 16px; background: rgba(6, 18, 44, .55); backdrop-filter: blur(2px); }
    .dlg { width: min(460px, 100%); background: #fbfaf7; border-radius: 18px; padding: 22px 24px 20px; box-shadow: 0 24px 60px rgba(6, 18, 44, .35); border-top: 6px solid transparent; border-image: linear-gradient(90deg, #1f5fb0, #0d2d61 55%, #050f24) 1; display: grid; gap: 10px; }
    h3 { margin: 0; font-size: 18px; color: var(--navy-800, #0d2d61); } label { font-size: 13px; font-weight: 600; color: var(--ink-soft); }
    .act { display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px; }
  `,
})
export class LibelleDialog {
  protected readonly svc = inject(Libelle);
  protected readonly texte = signal('');
  protected readonly valide = computed(() => this.texte().trim().length > 0);
  private readonly champ = viewChild<ElementRef<HTMLInputElement>>('champ');
  constructor() {
    effect(() => { const d = this.svc.demande(); if (d) { this.texte.set(d.valeur); setTimeout(() => { const c = this.champ()?.nativeElement; c?.focus(); c?.select(); }, 30); } });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.svc.demande()) this.svc.fermer(null); });
  }
  protected valider() { if (this.valide()) this.svc.fermer(this.texte().trim()); }
  protected fermer(e: MouseEvent) { if (e.target === e.currentTarget) this.svc.fermer(null); }
}
