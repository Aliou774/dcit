import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RegionStat } from '../models/fh.models';

interface Bar {
  region: string;
  total: number;
  parts: { key: string; label: string; value: number; pct: number }[];
}

const PARTS: { key: keyof RegionStat; label: string }[] = [
  { key: 'conformes', label: 'Conformes' },
  { key: 'ncFrequence', label: 'NC fréquence' },
  { key: 'ncLb', label: 'NC largeur de bande' },
  { key: 'ncFrequenceLb', label: 'NC fréquence + LB' },
  { key: 'nonTrouvees', label: 'New Link' },
  { key: 'couplesIllicites', label: 'Couple Freq Add illicite' },
  { key: 'nonMesurees', label: 'FH non trouvées' },
  { key: 'resiliationsTerrain', label: 'Résiliations' },
];

@Component({
  selector: 'app-region-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="legend">
      @for (p of parts; track p.key) {
        <span><i [class]="p.key"></i>{{ p.label }}</span>
      }
    </div>
    <ul class="bars">
      @for (b of bars(); track b.region) {
        <li>
          <span class="name" [title]="b.region">{{ b.region }}</span>
          <div class="bar" role="img" [attr.aria-label]="label(b)">
            @for (p of b.parts; track p.key) {
              @if (p.value > 0) {
                <i [class]="p.key" [style.width.%]="p.pct" [title]="p.label + ' : ' + p.value"></i>
              }
            }
          </div>
          <b>{{ b.total }}</b>
        </li>
      }
    </ul>
  `,
  styles: `
    .legend { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-bottom: 14px; color: var(--ink-soft); font-size: 12px; }
    .legend span { display: inline-flex; align-items: center; gap: 6px; }
    .legend i { width: 10px; height: 10px; border-radius: 3px; }
    .bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
    li { display: grid; grid-template-columns: 120px 1fr 36px; align-items: center; gap: 12px; }
    .name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bar { display: flex; height: 18px; border-radius: 5px; overflow: hidden; background: var(--blue-100); }
    .bar i { display: block; height: 100%; }
    b { text-align: right; font-variant-numeric: tabular-nums; }
    .conformes { background: var(--st-ok); }
    .ncFrequence { background: var(--st-freq); }
    .ncLb { background: var(--st-lb); }
    .ncFrequenceLb { background: var(--st-both); }
    .nonTrouvees { background: var(--st-missing); }
    .nonMesurees { background: var(--blue-300); }
    .couplesIllicites { background: #8e1b2a; }
    .resiliationsTerrain { background: #9aa7bd; }
  `,
})
export class RegionBars {
  readonly regions = input.required<RegionStat[]>();
  protected readonly parts = PARTS;

  protected readonly bars = computed<Bar[]>(() =>
    this.regions().map((r) => ({
      region: r.region,
      total: r.controlees,
      parts: PARTS.map((p) => ({
        key: p.key,
        label: p.label,
        value: r[p.key] as number,
        pct: r.controlees ? ((r[p.key] as number) / r.controlees) * 100 : 0,
      })),
    })),
  );

  protected label(b: Bar): string {
    return `${b.region} : ` + b.parts.filter((p) => p.value > 0).map((p) => `${p.label} ${p.value}`).join(', ');
  }
}
