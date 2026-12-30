import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';

export interface GridColumn<T> {
  key: string;
  header: string;
  value: (row: T) => string | number | null;
  align?: 'left' | 'center' | 'right';
  /** Classe de badge (ok, freq, lb, both, neutral…) : la valeur s'affiche alors en pastille. */
  badge?: (row: T) => string | undefined;
  /** Chaîne longue : coupée avec infobulle. */
  clip?: number;
  width?: string;
}

@Component({
  selector: 'app-data-grid',
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bar">
      <input class="input" type="search" [placeholder]="placeholder()" [value]="q()" (input)="onSearch($event)" aria-label="Rechercher dans le tableau" />
      <span class="muted small">{{ filtered().length | number }} ligne{{ filtered().length > 1 ? 's' : '' }}</span>
      <ng-content />
    </div>
    <div class="table-wrap">
      <table class="data">
        <thead>
          <tr>
            @for (c of columns(); track c.key) {
              <th [style.text-align]="c.align || 'left'" [style.width]="c.width" [attr.aria-sort]="sortKey() === c.key ? (dir() === 1 ? 'ascending' : 'descending') : 'none'">
                <button type="button" (click)="sortBy(c.key)">{{ c.header }}@if (sortKey() === c.key) { <span aria-hidden="true">{{ dir() === 1 ? ' ▲' : ' ▼' }}</span> }</button>
              </th>
            }
          </tr>
        </thead>
        <tbody>
          @for (r of page(); track $index) {
            <tr [class.click]="clickable()" [class.sel]="rowKey()(r) === selected()" (click)="rowClick.emit(r)" [tabindex]="clickable() ? 0 : -1" (keydown.enter)="rowClick.emit(r)">
              @for (c of columns(); track c.key) {
                <td [style.text-align]="c.align || 'left'">
                  @let v = c.value(r);
                  @if (c.badge && c.badge(r); as tone) {
                    <span class="badge" [class]="tone">{{ v }}</span>
                  } @else if (c.clip && v !== null && ('' + v).length > c.clip) {
                    <span [title]="v">{{ ('' + v).slice(0, c.clip) }}…</span>
                  } @else {
                    {{ v ?? '—' }}
                  }
                </td>
              }
            </tr>
          } @empty {
            <tr><td [attr.colspan]="columns().length" class="empty">{{ emptyText() }}</td></tr>
          }
        </tbody>
      </table>
    </div>
    @if (pages() > 1) {
      <nav class="pager" aria-label="Pagination">
        <button class="btn sm" type="button" [disabled]="pageIndex() === 0" (click)="go(pageIndex() - 1)">Précédent</button>
        <span class="small muted">Page {{ pageIndex() + 1 }} sur {{ pages() }}</span>
        <button class="btn sm" type="button" [disabled]="pageIndex() >= pages() - 1" (click)="go(pageIndex() + 1)">Suivant</button>
      </nav>
    }
  `,
  styles: `
    .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 12px; }
    .bar .input { max-width: 320px; flex: 1 1 200px; }
    th button { all: unset; cursor: pointer; font: inherit; color: inherit; white-space: nowrap; }
    th button:focus-visible { outline: 2px solid var(--blue-400); outline-offset: 2px; }
    tr.click { cursor: pointer; }
    tr.click:hover td { background: var(--blue-50); }
    tr.sel td { background: var(--blue-100); }
    .empty { text-align: center; color: var(--ink-faint); padding: 28px; }
    .pager { display: flex; justify-content: center; align-items: center; gap: 14px; margin-top: 12px; }
  `,
})
export class DataGrid<T> {
  readonly rows = input.required<T[]>();
  readonly columns = input.required<GridColumn<T>[]>();
  readonly pageSize = input(15);
  readonly placeholder = input('Rechercher…');
  readonly emptyText = input('Aucune ligne.');
  readonly clickable = input(false);
  readonly rowKey = input<(r: T) => string>(() => '');
  readonly selected = input<string | null>(null);
  readonly rowClick = output<T>();

  protected readonly q = signal('');
  protected readonly sortKey = signal('');
  protected readonly dir = signal<1 | -1>(1);
  protected readonly pageIndex = signal(0);

  protected readonly filtered = computed(() => {
    const term = this.q().trim().toLowerCase();
    let list = this.rows();
    const cols = this.columns();
    if (term) {
      list = list.filter((r) => cols.some((c) => String(c.value(r) ?? '').toLowerCase().includes(term)));
    }
    const key = this.sortKey();
    const col = cols.find((c) => c.key === key);
    if (col) {
      const d = this.dir();
      list = [...list].sort((a, b) => {
        const x = col.value(a);
        const y = col.value(b);
        if (x === y) return 0;
        if (x === null || x === '') return 1;
        if (y === null || y === '') return -1;
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'fr', { numeric: true })) * d;
      });
    }
    return list;
  });
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize())));
  protected readonly page = computed(() => {
    const i = Math.min(this.pageIndex(), this.pages() - 1);
    return this.filtered().slice(i * this.pageSize(), (i + 1) * this.pageSize());
  });

  protected onSearch(e: Event) {
    this.q.set((e.target as HTMLInputElement).value);
    this.pageIndex.set(0);
  }
  protected sortBy(key: string) {
    if (this.sortKey() === key) this.dir.update((d) => (d === 1 ? -1 : 1));
    else {
      this.sortKey.set(key);
      this.dir.set(1);
    }
  }
  protected go(i: number) {
    this.pageIndex.set(Math.max(0, Math.min(i, this.pages() - 1)));
  }
}
