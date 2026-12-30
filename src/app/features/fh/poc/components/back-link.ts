import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-back-link',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a [routerLink]="to()"><svg viewBox="0 0 24 24"><path d="M19 12H5m6-6l-6 6 6 6"/></svg>{{ label() }}</a>`,
  styles: `
    a { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; font-size: 13px; color: var(--blue-600); text-decoration: none; margin-bottom: 10px; padding: 4px 10px 4px 6px; border-radius: 8px; transition: background .15s; }
    a:hover { background: rgba(255,255,255,.7); }
    svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  `,
})
export class BackLink {
  readonly to = input('/fh/tableau-de-bord');
  readonly label = input('Tableau de bord');
}
