import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface DonutSegment {
  label: string;
  value: number;
  /** Variable CSS ou couleur, par exemple « var(--st-ok) ». */
  color: string;
}

const R = 70;
const C = 2 * Math.PI * R;

@Component({
  selector: 'app-donut-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure class="wrap">
      <svg viewBox="0 0 180 180" role="img" [attr.aria-label]="ariaLabel()">
        <circle cx="90" cy="90" [attr.r]="r" fill="none" stroke="var(--blue-100)" stroke-width="22" />
        @for (a of arcs(); track a.label) {
          <circle cx="90" cy="90" [attr.r]="r" fill="none" stroke-width="22"
                  [style.stroke]="a.color" [attr.stroke-dasharray]="a.dash" [attr.stroke-dashoffset]="a.offset"
                  transform="rotate(-90 90 90)" />
        }
        <text x="90" y="88" text-anchor="middle" class="big">{{ centerValue() }}</text>
        <text x="90" y="108" text-anchor="middle" class="sub">{{ centerLabel() }}</text>
      </svg>
      <figcaption>
        <ul>
          @for (s of segments(); track s.label) {
            <li><i [style.background]="s.color"></i><span>{{ s.label }}</span><b>{{ s.value }}</b></li>
          }
        </ul>
      </figcaption>
    </figure>
  `,
  styles: `
    .wrap { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 20px; }
    svg { width: 190px; height: 190px; flex: none; }
    .big { font: 700 28px var(--font-display); fill: var(--navy-900); }
    .sub { font: 500 11px var(--font-body); fill: var(--ink-soft); }
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; min-width: 200px; }
    li { display: flex; align-items: center; gap: 10px; }
    li i { width: 10px; height: 10px; border-radius: 3px; flex: none; }
    li span { flex: 1; color: var(--ink-soft); }
    li b { font-variant-numeric: tabular-nums; }
  `,
})
export class DonutChart {
  readonly segments = input.required<DonutSegment[]>();
  readonly centerValue = input('');
  readonly centerLabel = input('');
  protected readonly r = R;

  protected readonly arcs = computed(() => {
    const segs = this.segments().filter((s) => s.value > 0);
    const total = segs.reduce((n, s) => n + s.value, 0);
    let acc = 0;
    return segs.map((s) => {
      const len = (s.value / total) * C;
      const arc = { label: s.label, color: s.color, dash: `${len} ${C - len}`, offset: -acc };
      acc += len;
      return arc;
    });
  });

  protected readonly ariaLabel = computed(() => this.segments().map((s) => `${s.label} : ${s.value}`).join(', '));
}
