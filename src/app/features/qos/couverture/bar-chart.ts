import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface BarItem { label: string; value: number; disp: string; tip?: string; color?: string; }

/** Diagramme à barres horizontales : axe gradué, repère optionnel, valeur affichée à droite de chaque barre. */
@Component({
  selector: 'app-bar-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bc" role="img" [attr.aria-label]="titre()">
      <div class="sc" [style.max-height]="hauteur()">
        <div class="ax"><span></span><div class="mid">@for (t of ticks(); track t.pos) { <i [style.left.%]="t.pos">{{ t.label }}</i> }</div><span></span></div>
        <div class="rows">
          <div class="ov" aria-hidden="true"><span></span><div class="mid">
            @for (t of ticks(); track t.pos) { <u [style.left.%]="t.pos"></u> }
            @if (rep(); as r) { <em [style.left.%]="r.pos"></em> }
          </div><span></span></div>
          @for (it of items(); track it.label; let k = $index) {
            <div class="r" [attr.title]="it.tip ?? null">
              <span class="lb">@if (rang()) { <small>{{ k + 1 }}</small> }{{ it.label }}</span>
              <div class="tr"><div class="fl" [style.width.%]="pos(it.value)" [style.background]="fond(it.color)" [style.animation-delay.ms]="k * 25"></div></div>
              <b>{{ it.disp }}</b>
            </div>
          }
        </div>
      </div>
      @if (rep(); as r) { <p class="lgd"><u></u>{{ r.label }}</p> }
    </div>
  `,
  styles: `
    .bc { --cols: minmax(76px, 30%) minmax(0, 1fr) 70px; color: var(--navy-800, #0d2d61); }
    .sc { overflow-y: auto; scrollbar-width: thin; padding-right: 4px; }
    .ax, .ov, .r { display: grid; grid-template-columns: var(--cols); column-gap: 14px; align-items: center; }
    .ax { position: sticky; top: 0; z-index: 2; background: #fbfaf7; height: 22px; }
    .mid { position: relative; height: 100%; }
    .ax i { position: absolute; top: 50%; transform: translate(-50%, -50%); font: 600 11px var(--font-body, inherit); color: var(--ink-soft, #4a5b78); font-style: normal; white-space: nowrap; }
    .ax i:first-child { transform: translate(0, -50%); } .ax i:last-child { transform: translate(-100%, -50%); }
    .rows { position: relative; display: grid; gap: 6px; padding: 4px 0 2px; }
    .ov { position: absolute; inset: 0; pointer-events: none; }
    .ov u { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1px dashed #d9d4c8; }
    .ov u:first-child { border-left: 1px solid #c9c3b5; }
    .ov em { position: absolute; top: 0; bottom: 0; width: 0; border-left: 2px solid #0d2d61; opacity: .55; }
    .lgd { display: flex; align-items: center; gap: 8px; margin: 10px 0 0; font: 600 12px var(--font-body, inherit); color: var(--ink-soft, #4a5b78); } .lgd u { width: 18px; border-top: 2px solid #0d2d61; opacity: .6; }
    .ov em small { position: absolute; top: -2px; left: 4px; padding: 1px 6px; border-radius: 6px; background: #0d2d61; color: #fff; font: 700 10px var(--font-body, inherit); white-space: nowrap; }
    .r { position: relative; min-height: 28px; cursor: default; border-radius: 8px; }
    .r:hover { background: rgba(13, 45, 97, .045); }
    .lb { font: 600 13px var(--font-body, inherit); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: flex; align-items: center; gap: 8px; }
    .lb small { flex: none; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; background: #e6eefb; color: #0d2d61; font: 700 10.5px var(--font-body, inherit); }
    .tr { height: 18px; border-radius: 9px; background: rgba(13, 45, 97, .06); overflow: hidden; }
    .fl { height: 100%; min-width: 3px; border-radius: 9px; transform-origin: left; animation: grow .7s cubic-bezier(.2, .8, .2, 1) both; box-shadow: inset 0 -2px 0 rgba(0, 0, 0, .08); }
    b { text-align: right; font: 800 13.5px var(--font-body, inherit); font-variant-numeric: tabular-nums; }
    @keyframes grow { from { transform: scaleX(0); } }
    @media (prefers-reduced-motion: reduce) { .fl { animation: none; } }
    @media (max-width: 640px) { .bc { --cols: minmax(70px, 110px) minmax(0, 1fr) 64px; } .ax, .ov, .r { column-gap: 8px; } }
  `,
})
export class BarChart {
  readonly items = input.required<BarItem[]>();
  readonly min = input(0);
  readonly max = input<number | null>(null);
  readonly intervalles = input(5);
  readonly format = input<(n: number) => string>((n) => String(n));
  readonly repere = input<{ value: number; label: string } | null>(null);
  readonly rang = input(false);
  readonly hauteur = input('none');
  readonly titre = input('Diagramme à barres');
  protected readonly fin = computed(() => this.max() ?? Math.max(1, ...this.items().map((i) => i.value)));
  protected pos(v: number): number { const a = this.min(), b = this.fin(); return Math.max(0, Math.min(100, ((v - a) / (b - a || 1)) * 100)); }
  protected readonly ticks = computed(() => {
    const n = this.intervalles(), a = this.min(), b = this.fin();
    return Array.from({ length: n + 1 }, (_, i) => ({ pos: (i / n) * 100, label: this.format()(a + ((b - a) * i) / n) }));
  });
  protected readonly rep = computed(() => { const r = this.repere(); return r ? { pos: this.pos(r.value), label: r.label } : null; });
  protected fond(c?: string): string { const k = c ?? '#1c4a8f'; return `linear-gradient(90deg, ${k}b3, ${k})`; }
}
