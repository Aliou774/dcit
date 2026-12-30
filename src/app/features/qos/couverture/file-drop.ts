import { ChangeDetectionStrategy, Component, ElementRef, OnInit, input, output, signal, viewChild } from '@angular/core';

const taille = (n: number) => (n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko');

/** Zone de dépôt de fichiers : glisser-déposer ou « Parcourir », avec la liste des fichiers choisis. */
@Component({
  selector: 'file-drop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="zone" [class.over]="over()" [class.off]="disabled()"
      (dragover)="$event.preventDefault(); over.set(!disabled())" (dragleave)="over.set(false)" (drop)="deposer($event)">
      <h3>{{ titre() }}</h3>
      <p class="sub">{{ sousTitre() }}</p>
      <button type="button" class="btn primary" [disabled]="disabled()" (click)="ouvrir()">{{ multiple() ? 'Choisir des fichiers' : 'Choisir un fichier' }}</button>
      <input #f type="file" hidden [accept]="accept()" [multiple]="multiple()" [disabled]="disabled()" (change)="choisi($event)" />
    </div>
    @if (liste().length) {
      <button type="button" class="lh" (click)="ouvert.set(!ouvert())" [attr.aria-expanded]="ouvert()">
        <b>{{ liste().length }} fichier{{ liste().length > 1 ? 's' : '' }} sélectionné{{ liste().length > 1 ? 's' : '' }}</b>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" [class.up]="ouvert()"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    }
    @if (liste().length && ouvert()) {
      <ul class="liste" aria-label="Fichiers choisis">
        @for (x of liste(); track x.name + x.size) {
          <li><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v4h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>
            <span class="nom">{{ x.name }}</span><span class="tl">{{ taille(x.size) }}</span>
            <button type="button" class="rm" [disabled]="disabled()" (click)="retirer(x)" [attr.aria-label]="'Retirer ' + x.name">✕</button></li>
        }
      </ul>
    }
  `,
  styles: `
    :host { display: block; }
    .zone { padding: 22px 26px 24px; border: 2px dashed #b7c8e6; border-radius: 24px; background: #f3f7ff; transition: border-color .15s, background .15s; }
    .zone.over { border-color: var(--navy-700, #1d4a9a); background: #e3eeff; } .zone.off { opacity: .6; }
    h3 { margin: 0 0 8px; font-size: 16px; font-weight: 700; color: var(--navy-900, #0a2250); } .sub { margin: 0 0 16px; font-size: 14.5px; line-height: 1.5; color: var(--ink-soft, #55637d); max-width: 110ch; }
    .lh { display: flex; width: 100%; align-items: center; justify-content: space-between; margin-top: 10px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface, #fff); cursor: pointer; font: 600 13px var(--font-body, inherit); color: var(--navy-800, #0d2d61); } .lh svg { transition: transform .15s; } .lh svg.up { transform: rotate(180deg); }
    .liste { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 6px; }
    .liste li { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface, #fff); font-size: 13px; color: var(--navy-800, #0d2d61); }
    .nom { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; } .tl { color: var(--ink-soft, #55637d); font-size: 12px; }
    .rm { border: 0; background: none; cursor: pointer; color: var(--ink-soft, #55637d); font-size: 13px; padding: 2px 6px; border-radius: 6px; } .rm:hover { background: #fde8e8; color: #b42318; }
  `,
})
export class FileDrop implements OnInit {
  readonly valeur = input<File[]>([]);
  ngOnInit() { this.liste.set(this.valeur()); }
  readonly accept = input('');
  readonly multiple = input(false);
  readonly disabled = input(false);
  readonly titre = input('Déposez un fichier');
  readonly sousTitre = input('');
  readonly picked = output<File[]>();
  protected readonly over = signal(false);
  protected readonly liste = signal<File[]>([]);
  protected readonly ouvert = signal(false);
  protected readonly taille = taille;
  private readonly f = viewChild.required<ElementRef<HTMLInputElement>>('f');

  protected ouvrir() { if (!this.disabled()) this.f().nativeElement.click(); }
  protected choisi(e: Event) { const el = e.target as HTMLInputElement; this.set([...(el.files ?? [])]); el.value = ''; }
  protected deposer(e: DragEvent) {
    e.preventDefault(); this.over.set(false); if (this.disabled()) return;
    const ok = this.accept().split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    const fs = [...(e.dataTransfer?.files ?? [])].filter((f) => !ok.length || ok.some((x) => f.name.toLowerCase().endsWith(x)));
    if (fs.length) this.set(fs);
  }
  private set(fs: File[]) { const l = this.multiple() ? [...this.liste(), ...fs.filter((n) => !this.liste().some((o) => o.name === n.name && o.size === n.size))] : fs.slice(0, 1); this.liste.set(l); this.ouvert.set(false); this.picked.emit(l); }
  protected retirer(x: File) { const l = this.liste().filter((y) => y !== x); this.liste.set(l); this.picked.emit(l); }
  reset() { this.liste.set([]); }
}
