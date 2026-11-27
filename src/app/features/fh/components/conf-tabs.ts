import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

/** Navigation interne du module « Conformité base / terrain ». */
@Component({
  selector: 'app-conf-tabs',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="tabs" aria-label="Conformité base / terrain">
      <a routerLink="/fh/analyse" routerLinkActive="on">Nouvelle analyse</a>
      <a routerLink="/fh/resultats" routerLinkActive="on">Résultats</a>
      <a routerLink="/fh/historique" routerLinkActive="on">Historique</a>
    </nav>
  `,
  styles: `
    .tabs { display: inline-flex; gap: 4px; padding: 4px; background: rgba(255,255,255,.75); border: 1px solid rgba(255,255,255,.9); border-radius: 14px; box-shadow: var(--shadow); }
    a { padding: 8px 18px; border-radius: 10px; font-weight: 700; font-size: 13.5px; color: var(--ink-soft); text-decoration: none; transition: background .15s, color .15s; }
    a:hover { background: var(--blue-100); color: var(--navy-800); }
    a.on { background: linear-gradient(135deg, var(--blue-500), var(--navy-700)); color: #fff; box-shadow: 0 4px 12px rgba(30, 100, 200, .35); }
  `,
})
export class ConfTabs {}
