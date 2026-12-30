import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FH_STATUS_META, FhStatus } from '../models/fh.models';

@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="meta().tone" [title]="meta().label">{{ compact() ? meta().short : meta().label }}</span>`,
})
export class StatusBadge {
  readonly status = input.required<FhStatus>();
  readonly compact = input(true);
  protected readonly meta = computed(() => FH_STATUS_META[this.status()]);
}
