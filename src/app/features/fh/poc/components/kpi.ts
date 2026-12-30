import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const ICONS: Record<string, string> = {
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  score: 'M4 18a8 8 0 1116 0M12 18l4-6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 4l9 16H3zM12 10v4M12 17.5v.01',
  copy: 'M8 8h11v11H8zM5 16V5h11',
  pin: 'M12 21s7-6.1 7-11.2A7 7 0 005 9.8C5 14.9 12 21 12 21zM12 7.5a2.3 2.3 0 100 4.6 2.3 2.3 0 000-4.6z',
  chat: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  star: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z',
  compass: 'M12 3a9 9 0 100 18 9 9 0 000-18zM15.5 8.5l-2 5-5 2 2-5z',
};

@Component({
  selector: 'app-kpi',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="kpi" [class]="tone()">
      @if (path()) { <span class="ic"><svg viewBox="0 0 24 24"><path [attr.d]="path()"/></svg></span> }
      <div class="t">
        <span class="l">{{ label() }}</span>
        <b>{{ value() }}</b>
        @if (sub()) { <small>{{ sub() }}</small> }
      </div>
    </div>
  `,
  styles: `
    .kpi { --c1: #2f7ad0; --c2: #123b7a; display: flex; gap: 14px; align-items: flex-start; height: 100%;
      background: #fbfaf7; border: 1px solid #ddd9cf; border-radius: 18px; padding: 22px 18px 18px; box-shadow: var(--shadow);
      transition: transform .2s, box-shadow .2s; position: relative; overflow: hidden; }
    .kpi::before { content: ''; position: absolute; inset: 0 0 auto 0; height: 5px; background: linear-gradient(90deg, var(--c1), var(--c2)); }
    .kpi::after { content: ''; position: absolute; right: -30px; top: -30px; width: 110px; height: 110px; border-radius: 50%; background: var(--c1); opacity: .08; }
    .kpi:hover { transform: translateY(-3px); box-shadow: 0 18px 40px rgba(14, 60, 140, .16); }
    .kpi.ok { --c1: #1fa56d; --c2: #0e6b44; } .kpi.bad { --c1: #e0474f; --c2: #a21f27; }
    .kpi.warn { --c1: #ee8a2c; --c2: #b3560d; } .kpi.neutral { --c1: #7a89a3; --c2: #4a5b78; }
    :host(:nth-child(5n+1)) .kpi { --c1: #1aa3b8; --c2: #0e7285; } :host(:nth-child(5n+2)) .kpi { --c1: #1c4a8f; --c2: #0d2d61; }
    :host(:nth-child(5n+3)) .kpi { --c1: #f08a68; --c2: #d4583a; } :host(:nth-child(5n+4)) .kpi { --c1: #b8405f; --c2: #7d2036; }
    :host(:nth-child(5n)) .kpi { --c1: #7860d6; --c2: #4b34a3; }
    .ic { flex: none; width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; color: #fff;
      background: linear-gradient(135deg, var(--c1), var(--c2)); box-shadow: 0 8px 18px -6px var(--c1); }
    .ic svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
    .t { display: flex; flex-direction: column; min-width: 0; }
    .l { font-size: 12.5px; color: var(--ink-soft); font-weight: 600; }
    b { font-size: 30px; line-height: 1.15; font-weight: 800; letter-spacing: -.02em; color: var(--c2); font-variant-numeric: tabular-nums; }
    small { font-size: 12px; color: var(--ink-faint); line-height: 1.35; margin-top: 2px; }
  `,
})
export class Kpi {
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly sub = input('');
  readonly tone = input<'' | 'ok' | 'bad' | 'warn' | 'neutral'>('');
  readonly icon = input('');
  protected readonly path = computed(() => ICONS[this.icon()] ?? '');
}
