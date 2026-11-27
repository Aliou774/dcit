import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ConfTabs } from '../components/conf-tabs';
import { FileSlot } from '../components/file-slot';
import { FhStateService } from '../services/fh-state.service';
import { IdMatchMode } from '../models/fh.models';

@Component({
  selector: 'app-fh-analyse',
  imports: [FileSlot, ConfTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <app-conf-tabs />
          <h1 class="t">Nouvelle analyse de conformité</h1>
          <p>Comparez les mesures de terrain à la base de l'ARTP.</p>
        </div>
      </header>

      <div class="grid cols-2">
        <app-file-slot kind="base" [step]="1" title="Base de données ARTP"
          hint="Liaisons octroyées à l'opérateur (référence)." />
        <app-file-slot kind="field" [step]="2" title="Mesures de terrain"
          hint="Liaisons relevées sur les sites (à vérifier)." />
      </div>

      <div class="grid">
        <section class="card">
          <h2>Options de comparaison</h2>
          <div class="opts">
            <fieldset>
              <legend class="label">Rapprochement des identifiants de site</legend>
              <label class="radio">
                <input type="radio" name="idmode" value="intelligent" [checked]="state.options().idMatch === 'intelligent'" (change)="setMode('intelligent')" />
                <span><b>Intelligent</b> (recommandé)<br /><small class="muted">Tolère les préfixes et formats d'identifiants différents.</small></span>
              </label>
              <label class="radio">
                <input type="radio" name="idmode" value="strict" [checked]="state.options().idMatch === 'strict'" (change)="setMode('strict')" />
                <span><b>Strict</b><br /><small class="muted">Identifiants strictement identiques.</small></span>
              </label>
            </fieldset>

            <div class="field tol">
              <label for="tol">Tolérance sur les fréquences (MHz)</label>
              <input id="tol" class="input" type="number" min="0" step="0.5" [value]="state.options().toleranceMhz" (change)="setTol($event)" />
              <small class="muted">0 = égalité exacte.</small>
            </div>
          </div>
        </section>
      </div>

      <div class="actions">
        <button class="btn primary" type="button" [disabled]="!state.canRun()" (click)="run()">
          @if (state.running()) { <span class="spin"></span> Analyse en cours… } @else { Lancer l'analyse }
        </button>
        @if (!state.canRun() && !state.running()) {
          <span class="muted small">Importez les deux fichiers pour continuer.</span>
        }
        @if (state.runError()) { <span class="err" role="alert">{{ state.runError() }}</span> }
      </div>
    </div>
  `,
  styles: `
    .opts { display: flex; flex-direction: column; gap: 18px; margin-top: 12px; }
    fieldset { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 12px; }
    legend { padding: 0; margin-bottom: 8px; }
    .radio { display: flex; gap: 10px; align-items: flex-start; cursor: pointer; line-height: 1.45; }
    .radio input { margin-top: 3px; accent-color: var(--blue-600); }
    .tol { max-width: 260px; }
    .rules ul { margin: 12px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 8px; color: var(--ink-soft); }
    .rules b { color: var(--navy-800); }
    .actions { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
    .err { color: var(--st-both); font-weight: 500; }
    .spin { width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(255,255,255,.4); border-top-color: #fff; animation: spin .8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
  `,
})
export class FhAnalysePage {
  protected readonly state = inject(FhStateService);
  private readonly router = inject(Router);

  protected setMode(mode: IdMatchMode): void {
    this.state.setOptions({ idMatch: mode });
  }

  protected setTol(e: Event): void {
    const v = Number((e.target as HTMLInputElement).value);
    this.state.setOptions({ toleranceMhz: Number.isFinite(v) && v >= 0 ? v : 0 });
  }

  protected async run(): Promise<void> {
    if (await this.state.run()) await this.router.navigateByUrl('/fh/resultats');
  }
}
