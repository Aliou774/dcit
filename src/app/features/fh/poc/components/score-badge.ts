import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PocStatus, PocStatusMeta } from '../poc.models';

@Component({
  selector: 'app-score-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="meta().tone">@if (score() !== null) {<b>{{ score() }}</b> · }{{ meta().label }}</span>`,
  styles: `b { font-variant-numeric: tabular-nums; }`,
})
export class ScoreBadge {
  readonly status = input.required<PocStatus>();
  readonly score = input<number | null>(null);
  protected readonly meta = computed(() => PocStatusMeta[this.status()]);
}
