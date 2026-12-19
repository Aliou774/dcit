import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { BackLink } from '../components/back-link';
import { DEFAULT_POC_CONFIG, PocConfig } from '../poc.models';
import { PocStateService } from '../services/poc-state.service';

type NumPath = string;

@Component({
  selector: 'app-poc-settings',
  imports: [BackLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <app-back-link />
          <h1>Paramètres</h1>
          <p>Seuils de détection et pondération du score.</p>
        </div>
        <div class="row">
          <button class="btn" type="button" (click)="defaults()">Valeurs par défaut</button>
          @if (editing()) {
            <button class="btn" type="button" (click)="cancel()">Annuler</button>
            <button class="btn primary" type="button" (click)="validate()">Valider</button>
          } @else {
            <button class="btn primary" type="button" (click)="edit()">Modifier</button>
          }
        </div>
      </header>
      @if (msg()) { <p class="ok" role="status">{{ msg() }}</p> }

      <div class="grid cfg">
        <section class="card">
          <h2>Pondération du score</h2>
          <p class="muted small">Points retirés d’un score de 100.</p>
          @for (w of weights; track w.path) {
            <div class="wrow">
              <label [for]="w.path">{{ w.label }}</label>
              <input class="input num" type="number" min="0" max="100" [id]="w.path" [value]="get(w.path)" [disabled]="!editing()" (change)="set(w.path, $event)" />
              @if (w.enable) { <label class="chk"><input type="checkbox" [checked]="en(w.enable)" [disabled]="!editing()" (change)="toggle(w.enable)" /> actif</label> } @else { <span></span> }
            </div>
          }
        </section>

        <section class="card">
          <h2>Statuts selon le score</h2>
          @for (b of bands; track b.path) {
            <div class="wrow">
              <label [for]="b.path">{{ b.label }} à partir de</label>
              <input class="input num" type="number" min="0" max="100" [id]="b.path" [value]="get(b.path)" [disabled]="!editing()" (change)="set(b.path, $event)" /><span></span>
            </div>
          }
          <p class="muted small">En dessous du dernier seuil : Non conforme.</p>
        </section>

        <section class="card">
          <h2>Doublons et commentaires</h2>
          @for (x of dup; track x.path) {
            <div class="wrow">
              <label [for]="x.path">{{ x.label }}</label>
              <input class="input num" type="number" min="0" step="any" [id]="x.path" [value]="get(x.path)" [disabled]="!editing()" (change)="set(x.path, $event)" /><span class="muted small">{{ x.unit }}</span>
            </div>
          }
        </section>
      </div>
    </div>
  `,
  styles: `
    .ok { background: var(--st-ok-bg); color: var(--st-ok); font-weight: 700; padding: 10px 14px; border-radius: 12px; }
    .input:disabled { background: var(--blue-50); color: var(--ink); opacity: 1; border-color: transparent; }
    .cfg { grid-template-columns: repeat(auto-fit, minmax(430px, 1fr)); }
    h2 { margin-top: 0; } section.card { min-width: 0; }
    .wrow { display: grid; grid-template-columns: 1fr 110px 80px; gap: 10px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--line); }
    .wrow:last-of-type { border-bottom: none; }
    .num { text-align: right; } .chk { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; }
  `,
})
export class PocSettingsPage {
  protected readonly state = inject(PocStateService);
  protected readonly weights = [
    { path: 'weights.doublonConfirme', label: 'Doublon confirmé', enable: 'doublon' },
    { path: 'weights.doublonProbable', label: 'Doublon probable', enable: '' },
    { path: 'weights.commentaire', label: 'Commentaire critique', enable: 'commentaire' },
    { path: 'weights.donneesManquantes', label: 'Données manquantes', enable: 'donneesManquantes' },
  ];
  protected readonly bands = [
    { path: 'bands.conforme', label: 'Conforme' },
    { path: 'bands.acceptable', label: 'Acceptable' },
    { path: 'bands.surveiller', label: 'À surveiller' },
  ];
  protected readonly dup = [
    { path: 'probableMeters', label: 'Doublon probable : distance entre extrémités', unit: 'm' },
    { path: 'probableFreqMhz', label: 'Doublon probable : écart de fréquence', unit: 'MHz' },
    { path: 'commentMinConfidence', label: 'Confiance minimale d’un commentaire (0 à 1)', unit: '' },
  ];

  protected readonly editing = signal(false);
  protected readonly msg = signal('');
  protected readonly draft = signal<PocConfig>(structuredClone(this.state.config()));

  protected edit() {
    this.draft.set(structuredClone(this.state.config()));
    this.msg.set('');
    this.editing.set(true);
  }
  protected cancel() {
    this.draft.set(structuredClone(this.state.config()));
    this.editing.set(false);
  }
  protected validate() {
    const d = structuredClone(this.draft());
    this.state.setConfig(() => d);
    this.editing.set(false);
    this.msg.set('✓ Paramètres enregistrés : l’analyse a été recalculée.');
  }
  protected defaults() {
    this.state.resetConfig();
    this.draft.set(structuredClone(DEFAULT_POC_CONFIG));
    this.editing.set(false);
    this.msg.set('✓ Valeurs par défaut rétablies.');
  }

  protected get(path: NumPath): number {
    return path.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], this.draft()) as number;
  }
  protected set(path: NumPath, e: Event) {
    const v = Number((e.target as HTMLInputElement).value);
    if (!Number.isFinite(v) || v < 0) return;
    this.draft.update((c) => {
      const copy = structuredClone(c);
      const keys = path.split('.');
      let o = copy as unknown as Record<string, unknown>;
      for (const k of keys.slice(0, -1)) o = o[k] as Record<string, unknown>;
      o[keys.at(-1)!] = v;
      return copy;
    });
  }
  protected en(k: string) {
    return this.draft().enabled[k as keyof PocConfig['enabled']];
  }
  protected toggle(k: string) {
    this.draft.update((c) => {
      const copy = structuredClone(c);
      copy.enabled[k as keyof PocConfig['enabled']] = !copy.enabled[k as keyof PocConfig['enabled']];
      return copy;
    });
  }
}
