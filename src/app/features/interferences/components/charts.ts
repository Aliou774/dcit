import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface ColDatum { label: string; value: number; forecast?: boolean; low?: number; high?: number }

/** Histogramme SVG : barres pleines pour l'observé, barres hachurées avec marge d'incertitude pour le prévu. */
@Component({
  selector: 'if-cols',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" role="img" [attr.aria-label]="label()" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="gcol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f9cf0"/><stop offset="1" stop-color="#123b7a"/></linearGradient>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#ffe9cf"/><rect width="3" height="6" fill="#f2a24b"/></pattern>
      </defs>
      @for (t of ticks(); track t) {
        <line [attr.x1]="pad.l" [attr.x2]="W - pad.r" [attr.y1]="y(t)" [attr.y2]="y(t)" class="grid"/>
        <text [attr.x]="pad.l - 8" [attr.y]="y(t) + 4" class="ax" text-anchor="end">{{ t }}</text>
      }
      @for (d of data(); track $index; let i = $index) {
        <g class="bar" [style.animation-delay.ms]="i * 28">
          @if (d.forecast && d.high !== undefined && d.low !== undefined) {
            <line [attr.x1]="cx(i)" [attr.x2]="cx(i)" [attr.y1]="y(d.high)" [attr.y2]="y(d.low)" class="whisk"/>
          }
          <rect [attr.x]="cx(i) - bw() / 2" [attr.y]="y(d.value)" [attr.width]="bw()" [attr.height]="Math.max(0, base() - y(d.value))" rx="4" [attr.fill]="d.forecast ? 'url(#hatch)' : 'url(#gcol)'" [attr.stroke]="d.forecast ? '#e08a2c' : 'none'" stroke-dasharray="3 2">
            <title>{{ d.label }} : {{ d.value }}{{ d.forecast ? ' (prévision)' : '' }}</title>
          </rect>
          @if (d.value > 0) { <text [attr.x]="cx(i)" [attr.y]="y(d.value) - 6" text-anchor="middle" class="val">{{ d.value }}</text> }
          <text [attr.x]="cx(i)" [attr.y]="H - 10" text-anchor="middle" class="ax">{{ d.label }}</text>
        </g>
      }
    </svg>
  `,
  styles: `
    :host { display: block; }
    svg { width: 100%; height: auto; display: block; }
    .grid { stroke: var(--line); stroke-dasharray: 3 4; }
    .ax { font: 600 11px var(--font-body); fill: var(--ink-faint); }
    .val { font: 800 12px var(--font-body); fill: var(--navy-800); }
    .whisk { stroke: #e08a2c; stroke-width: 2; }
    .bar { transform-box: fill-box; animation: rise .6s cubic-bezier(.2,.7,.2,1) both; }
    @keyframes rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .bar { animation: none; } }
  `,
})
export class IfCols {
  protected readonly Math = Math;
  readonly data = input.required<ColDatum[]>();
  readonly label = input('Histogramme');
  readonly W = 640;
  readonly H = 250;
  readonly pad = { l: 38, r: 12, t: 22, b: 30 };
  private readonly max = computed(() => Math.max(1, ...this.data().map((d) => Math.max(d.value, d.high ?? 0))));
  protected readonly top = computed(() => { const m = this.max(); const step = m <= 5 ? 1 : m <= 10 ? 2 : m <= 25 ? 5 : m <= 60 ? 10 : 20; return Math.ceil(m / step) * step; });
  protected readonly ticks = computed(() => { const t = this.top(); const step = t <= 5 ? 1 : t <= 10 ? 2 : t <= 25 ? 5 : t <= 60 ? 10 : 20; return Array.from({ length: Math.floor(t / step) + 1 }, (_, i) => i * step); });
  protected base = () => this.H - this.pad.b;
  protected y = (v: number) => this.pad.t + (1 - v / this.top()) * (this.H - this.pad.t - this.pad.b);
  protected cx = (i: number) => this.pad.l + ((i + 0.5) * (this.W - this.pad.l - this.pad.r)) / Math.max(1, this.data().length);
  protected bw = () => Math.min(46, ((this.W - this.pad.l - this.pad.r) / Math.max(1, this.data().length)) * 0.62);
}

export interface Slice { name: string; value: number; color: string }
export const PALETTE = ['#123b7a', '#2f7ad0', '#5aa0e6', '#e0474f', '#ee8a2c', '#1fa56d', '#8a6cd9', '#9cc6f2'];

/** Anneau de répartition avec légende. */
@Component({
  selector: 'if-donut',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <svg viewBox="0 0 120 120" role="img" [attr.aria-label]="label()">
        <circle cx="60" cy="60" r="44" fill="none" stroke="var(--blue-100)" stroke-width="16"/>
        @for (a of arcs(); track a.name) {
          <circle cx="60" cy="60" r="44" fill="none" [attr.stroke]="a.color" stroke-width="16" [attr.stroke-dasharray]="a.dash" [attr.stroke-dashoffset]="a.off" transform="rotate(-90 60 60)" class="arc"><title>{{ a.name }} : {{ a.value }}</title></circle>
        }
        <text x="60" y="58" text-anchor="middle" class="tot">{{ total() }}</text>
        <text x="60" y="73" text-anchor="middle" class="sub">{{ unit() }}</text>
      </svg>
      <ul>
        @for (a of arcs(); track a.name) {
          <li><i [style.background]="a.color"></i><span>{{ a.name }}</span><b>{{ a.value }}</b><em>{{ a.pct }} %</em></li>
        } @empty { <li class="muted">Aucune donnée.</li> }
      </ul>
    </div>
  `,
  styles: `
    .wrap { display: flex; align-items: center; gap: 22px; flex-wrap: wrap; }
    svg { width: 150px; flex: none; }
    .tot { font: 800 22px var(--font-body); fill: var(--navy-900); } .sub { font: 600 7px var(--font-body); fill: var(--ink-faint); text-transform: uppercase; letter-spacing: .08em; }
    .arc { transition: stroke-dasharray .6s; }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 7px; flex: 1; min-width: 160px; }
    li { display: grid; grid-template-columns: 12px 1fr auto 44px; gap: 8px; align-items: center; font-size: 13px; }
    li i { width: 12px; height: 12px; border-radius: 4px; } li b { font-variant-numeric: tabular-nums; } li em { color: var(--ink-faint); font-style: normal; text-align: right; font-size: 12px; }
  `,
})
export class IfDonut {
  readonly items = input.required<{ name: string; value: number }[]>();
  readonly label = input('Répartition');
  readonly unit = input('au total');
  protected readonly total = computed(() => this.items().reduce((s, i) => s + i.value, 0));
  protected readonly arcs = computed(() => {
    const t = this.total() || 1;
    const C = 2 * Math.PI * 44;
    let acc = 0;
    return this.items().filter((i) => i.value > 0).map((i, k) => {
      const len = (i.value / t) * C;
      const a = { name: i.name, value: i.value, color: PALETTE[k % PALETTE.length], pct: Math.round((i.value / t) * 100), dash: `${Math.max(0, len - 1.5)} ${C}`, off: -acc };
      acc += len;
      return a;
    });
  });
}
