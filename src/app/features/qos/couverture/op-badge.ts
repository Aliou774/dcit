import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Logo + nom d'un opérateur (Orange, Yas, Expresso). */
@Component({
  selector: 'op-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (logo()) { <img [src]="'/img/ops/' + op() + '.png'" alt="" width="22" height="22" /> }<span>{{ label() || op() }}</span>`,
  styles: `:host { display: inline-flex; align-items: center; gap: 7px; vertical-align: middle; } img { border-radius: 6px; object-fit: cover; box-shadow: 0 0 0 1px rgba(13,45,97,.15); }`,
})
export class OpBadge {
  readonly op = input.required<string>();
  readonly label = input('');
  readonly logo = input(true);
}
