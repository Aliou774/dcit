import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Reconnaît Orange (Sonatel), Yas (ex Free) et Expresso à partir du nom saisi, quelle qu'en soit l'écriture. */
export function opLogo(name: string): 'Orange' | 'Yas' | 'Expresso' | null {
  const s = (name ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/orange|sonatel/.test(s)) return 'Orange';
  if (/\byas\b|^yas|free|tigo/.test(s)) return 'Yas';
  if (/expresso|sudatel/.test(s)) return 'Expresso';
  return null;
}

/** Logo + nom d'un opérateur (Orange, Yas, Expresso). Les autres noms sont affichés sans logo. */
@Component({
  selector: 'op-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (logoKey(); as k) { @if (logo()) { <img [src]="'/img/ops/' + k + '.png'" alt="" width="22" height="22" /> } }<span>{{ label() || op() }}</span>`,
  styles: `:host { display: inline-flex; align-items: center; gap: 7px; vertical-align: middle; } img { border-radius: 6px; object-fit: cover; box-shadow: 0 0 0 1px rgba(13,45,97,.15); flex: none; }`,
})
export class OpBadge {
  readonly op = input.required<string>();
  readonly label = input('');
  readonly logo = input(true);
  protected readonly logoKey = computed(() => opLogo(this.op()));
}

/** Liste d'opérateurs séparés par des virgules ou un tableau : un badge par opérateur. */
@Component({
  selector: 'op-list',
  imports: [OpBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (o of items(); track o) { <op-badge [op]="o" /> } @empty { <span>—</span> }`,
  styles: `:host { display: inline-flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; }`,
})
export class OpList {
  readonly value = input<string | string[] | null | undefined>('');
  protected readonly items = computed(() => { const v = this.value(); const a = Array.isArray(v) ? v : (v ?? '').split(/[,;/]+/); return a.map((x) => x.trim()).filter(Boolean); });
}
