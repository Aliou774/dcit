import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IfSource } from './if-source';
import { IfSpectre } from './if-spectre';

/** Analyse du spectre : deux outils sous un même menu. */
@Component({
  selector: 'if-analyse',
  imports: [IfSpectre, IfSource],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tabs" role="tablist" aria-label="Outils d'analyse">
      <button type="button" role="tab" [attr.aria-selected]="mode() === 'spectre'" [class.on]="mode() === 'spectre'" (click)="go('spectre')">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 12h3l2-6 4 12 3-9 2 3h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        Lire le spectre de l’analyseur
      </button>
      <button type="button" role="tab" [attr.aria-selected]="mode() === 'source'" [class.on]="mode() === 'source'" (click)="go('source')">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/></g></svg>
        Localiser un brouilleur (stations perturbées)
      </button>
    </div>
    <div [hidden]="mode() !== 'spectre'"><if-spectre /></div>
    @if (visited()) { <div [hidden]="mode() !== 'source'"><if-source #src /></div> }
  `,
  styles: `
    .tabs { display: flex; gap: 8px; padding: 14px 16px 0; flex-wrap: wrap; }
    .tabs button { display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-soft); border-radius: 12px; padding: 10px 16px; font: 700 13.5px var(--font-body); cursor: pointer; }
    .tabs button.on { background: var(--navy-800); color: #fff; border-color: var(--navy-800); box-shadow: 0 4px 14px rgba(13,45,97,.25); }
  `,
})
export class IfAnalyse {
  protected readonly mode = signal<'spectre' | 'source'>(inject(ActivatedRoute).snapshot.queryParamMap.get('mode') === 'source' ? 'source' : 'spectre');
  protected readonly visited = signal(this.mode() === 'source');
  private readonly src = viewChild<IfSource>('src');
  protected go(m: 'spectre' | 'source'): void {
    this.mode.set(m);
    if (m === 'source') { this.visited.set(true); setTimeout(() => this.src()?.refresh(), 0); }
  }
}
