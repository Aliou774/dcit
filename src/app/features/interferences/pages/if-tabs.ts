import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../../core/auth.service';

export interface TabDef { path: string; label: string; perm?: 'interfWrite'; icon: string }

/** Regroupe plusieurs pages sous un même menu : barre d'onglets + sous-route. Les liens et paramètres existants restent valides. */
@Component({
  selector: 'if-tabs',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="tabs" aria-label="Sections">
      @for (t of tabs; track t.path) {
        @if (!t.perm || auth.can(t.perm)) {
          <a [routerLink]="'/interferences/' + t.path" routerLinkActive="on">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path [attr.d]="t.icon" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
            {{ t.label }}
          </a>
        }
      }
    </nav>
    <router-outlet />
  `,
  styles: `
    .tabs { display: flex; gap: 8px; padding: 14px 16px 0; flex-wrap: wrap; }
    .tabs a { display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-soft); border-radius: 12px; padding: 10px 16px; font: 700 13.5px var(--font-body); text-decoration: none; }
    .tabs a.on { background: var(--navy-800); color: #fff; border-color: var(--navy-800); box-shadow: 0 4px 14px rgba(13,45,97,.25); }
  `,
})
export class IfTabs {
  protected readonly auth = inject(AuthService);
  protected readonly tabs: TabDef[] = inject(ActivatedRoute).snapshot.data['tabs'] ?? [];
}
