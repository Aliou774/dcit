import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-homol-empty',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="card empty"><h2>Aucun dossier à analyser</h2><p class="muted">Déposez des dossiers (PDF, Word ou ZIP) ou chargez le jeu de démonstration pour voir le module à l'œuvre.</p><a class="btn primary" routerLink="/homologation/import">Importer des dossiers</a></section>`,
  styles: `.empty { text-align: center; padding: 40px 20px; display: grid; gap: 12px; justify-items: center; } h2 { margin: 0; }`,
})
export class HomolEmpty {}
