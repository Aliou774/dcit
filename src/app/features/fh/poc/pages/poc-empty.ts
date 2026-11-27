import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-poc-empty',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card empty">
      <svg class="ico big" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 16V4m0 0L8 8m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/></svg>
      <h2>Aucune donnée importée</h2>
      <p class="muted">Importez un fichier Excel de liaisons FH pour lancer les contrôles, ou chargez le jeu de démonstration pour découvrir l’application.</p>
      <a class="btn primary" routerLink="/fh/import">Importer des données</a>
    </section>
  `,
  styles: `.empty { text-align: center; padding: 48px 24px; display: flex; flex-direction: column; align-items: center; gap: 10px; } .big { width: 44px; height: 44px; color: var(--blue-500); } h2 { margin: 0; }`,
})
export class PocEmpty {}
