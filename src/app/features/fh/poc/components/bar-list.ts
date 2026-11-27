import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface BarItem {
  label: string;
  value: number;
  /** Variable CSS ou couleur. */
  color?: string;
}

@Component({
  selector: 'app-bar-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul>
      @for (b of items(); track b.label) {
        <li>
          <span class="name" [title]="b.label">{{ b.label }}</span>
          <div class="track" role="img" [attr.aria-label]="b.label + ' : ' + b.value"><i [style.width.%]="pct(b)" [style.background]="b.color || 'var(--blue-500)'"></i></div>
          <b>{{ b.value }}</b>
        </li>
      } @empty {
        <li class="empty">Aucune donnée.</li>
      }
    </ul>
  `,
  styles: `
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 9px; }
    li { display: grid; grid-template-columns: minmax(90px, 170px) 1fr 40px; align-items: center; gap: 12px; }
    .name { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .track { height: 12px; background: var(--blue-100); border-radius: 6px; overflow: hidden; }
    .track i { display: block; height: 100%; border-radius: 6px; min-width: 2px; }
    b { text-align: right; font-variant-numeric: tabular-nums; }
    .empty { display: block; color: var(--ink-faint); }
  `,
})
export class BarList {
  readonly items = input.required<BarItem[]>();
  private readonly max = computed(() => Math.max(1, ...this.items().map((i) => i.value)));
  protected pct(b: BarItem) {
    return b.value ? Math.max(2, (b.value / this.max()) * 100) : 0;
  }
}
