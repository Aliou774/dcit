import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { exportSaisie } from './fh-saisie-export';
import { importSaisie } from './fh-saisie-import';
import { SAISIE_COLS, SaisieRow, emptyRow, isBlank } from './fh-saisie.models';
import { FhSaisieService, SaisieLot } from './fh-saisie.service';

const fmt = (iso: string) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

@Component({
  selector: 'app-fh-saisie',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Faisceaux hertziens</div>
          <h1>Saisie directe des liaisons</h1>
          <p>Mêmes colonnes que le fichier Excel de référence. À l’enregistrement, les liaisons sont archivées dans le dossier de saisie en cours et le tableau se vide. Vous pouvez aussi importer un fichier déjà saisi pour le compléter ici.</p>
        </div>
        <div class="row">
          <button class="btn" type="button" (click)="add(1)">+ Ligne</button>
          <button class="btn" type="button" (click)="add(5)">+ 5 lignes</button>
          <button class="btn" type="button" (click)="file.click()">Importer un fichier Excel</button>
          <input #file type="file" hidden accept=".xlsx,.xlsm,.xls" (change)="pick($event)" />
          <button class="btn" type="button" (click)="download()" [disabled]="!exportable()">Exporter en Excel</button>
          <button class="btn primary" type="button" (click)="save()" [disabled]="saving() || !filled()">{{ saving() ? 'Enregistrement…' : 'Enregistrer' }}</button>
        </div>
      </header>

      <div class="state" [class.new]="!active()">
        @if (active(); as l) {
          <span><b>Saisie en cours</b> · commencée le {{ fmt(l.createdAt) }} · {{ l.rows.length }} liaison(s) déjà enregistrée(s)</span>
        } @else {
          <span><b>Nouvelle saisie</b> · le prochain enregistrement crée un nouveau document</span>
        }
        <button class="btn sm ghost" type="button" (click)="newSaisie()" [disabled]="!active() && !lots().length && !filled()">Nouvelle saisie</button>
      </div>

      @if (svc.error()) { <p class="msg bad" role="alert">{{ svc.error() }}</p> }
      @if (msg()) { <p class="msg" [class.bad]="isErr()" role="status">{{ msg() }}</p> }
      <p class="muted small">{{ filled() }} liaison(s) à enregistrer</p>

      <div class="wrap">
        <table class="grid-in">
          <thead><tr>@for (c of cols; track $index) { <th [style.min-width.ch]="c.width">{{ c.header }}</th> }<th class="act"></th></tr></thead>
          <tbody>
            @for (r of rows(); track r.id; let i = $index) {
              <tr>
                @for (c of cols; track $index) {
                  <td>
                    @if (c.key === 'n') { <span class="num">{{ i + 1 }}</span> }
                    @else if (c.type === 'area') { <textarea class="cell" rows="3" [attr.aria-label]="c.header + ', ligne ' + (i + 1)" [value]="val(r, c.key)" (input)="set(r.id, c.key, $event)"></textarea> }
                    @else if (c.type === 'date') { <input class="cell" type="date" [attr.aria-label]="c.header + ', ligne ' + (i + 1)" [value]="val(r, c.key)" (input)="set(r.id, c.key, $event)" /> }
                    @else { <input class="cell" [attr.inputmode]="c.type === 'number' ? 'decimal' : 'text'" [attr.aria-label]="c.header + ', ligne ' + (i + 1)" [value]="val(r, c.key)" (input)="set(r.id, c.key, $event)" /> }
                  </td>
                }
                <td class="act">
                  <button class="icon" type="button" title="Dupliquer la ligne" aria-label="Dupliquer la ligne" (click)="dup(r)">⧉</button>
                  <button class="icon del" type="button" title="Supprimer la ligne" aria-label="Supprimer la ligne" (click)="del(r.id)">✕</button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>

      <section class="card hist">
        <h2>Archive</h2>
        <p class="muted small">Chaque dossier regroupe les liaisons enregistrées. Ouvrez-le pour les consulter, téléchargez-le en Excel ou continuez la saisie pour y ajouter de nouvelles liaisons.</p>
        @for (l of lots(); track l.id) {
          <article class="lot" [class.cur]="l.id === activeId()">
            <div class="info"><b>Saisie du {{ fmt(l.createdAt) }}</b> <span class="muted">· {{ l.rows.length }} liaison(s) · dernière modification {{ fmt(l.updatedAt) }}</span>
              @if (l.id === activeId()) { <span class="tag">en cours</span> }
              <div class="muted small">{{ preview(l) }}</div>
              <details class="rows"><summary>Voir les {{ l.rows.length }} liaison(s)</summary>
                <div class="tw"><table class="mini"><thead><tr><th>N°</th><th>Région</th><th>Site A</th><th>Site B</th><th>Tx</th><th>Rx</th><th>Date</th><th>Commentaires</th></tr></thead>
                  <tbody>@for (r of l.rows; track r.id; let i = $index) { <tr><td>{{ i + 1 }}</td><td>{{ r.region }}</td><td>{{ r.siteIdA }}</td><td>{{ r.siteIdB }}</td><td>{{ r.tx }}</td><td>{{ r.rx }}</td><td>{{ r.dateControle }}</td><td>{{ r.commentaires }}</td></tr> }</tbody></table></div></details></div>
            <div class="row">
              @if (l.id !== activeId()) { <button class="btn sm primary" type="button" (click)="resume(l)">Continuer la saisie</button> }
              <button class="btn sm" type="button" (click)="exportLot(l)">Exporter en Excel</button>
              @if (confirmDel() === l.id) {
                <button class="btn sm danger" type="button" (click)="remove(l)">Confirmer la suppression</button>
                <button class="btn sm ghost" type="button" (click)="confirmDel.set('')">Annuler</button>
              } @else { <button class="btn sm ghost" type="button" (click)="confirmDel.set(l.id)">Supprimer</button> }
            </div>
          </article>
        } @empty { <p class="muted">{{ svc.loading() ? 'Chargement…' : 'Aucune saisie enregistrée pour le moment.' }}</p> }
      </section>
    </div>
  `,
  styles: `
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .state { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; align-items: center; background: #eaf2fd; border-radius: 12px; padding: 10px 14px; margin-bottom: 10px; } .state.new { background: #fff4e5; }
    .msg { background: #e8f7ee; color: #14633a; border-radius: 10px; padding: 9px 12px; font-weight: 600; } .msg.bad { background: #fdeaea; color: #8a1c1c; }
    .wrap { overflow: auto; max-height: 56vh; border: 1px solid var(--line); border-radius: 12px; background: #fff; }
    .grid-in { border-collapse: separate; border-spacing: 0; width: max-content; min-width: 100%; font-size: 13px; }
    th { position: sticky; top: 0; z-index: 2; background: var(--navy-900, #0d2d61); color: #fff; padding: 8px; font-size: 12px; text-align: center; white-space: normal; }
    td { border-bottom: 1px solid var(--line); border-right: 1px solid var(--line); padding: 0; vertical-align: top; }
    .cell { width: 100%; border: 0; padding: 7px 8px; font: inherit; background: transparent; min-width: 90px; box-sizing: border-box; resize: vertical; } .cell:focus { outline: 2px solid var(--blue-500); outline-offset: -2px; background: #f4f8fe; }
    textarea.cell { min-width: 220px; } .num { display: block; padding: 8px; text-align: center; font-weight: 700; color: var(--ink-faint); }
    .act { white-space: nowrap; padding: 4px; } .icon { border: 0; background: transparent; cursor: pointer; font-size: 16px; padding: 4px 6px; border-radius: 6px; } .icon:hover { background: #e8eef9; } .del:hover { background: #fdeaea; color: #b11; }
    .hist { margin-top: 18px; } .hist h2 { margin: 0 0 10px; font-size: 18px; }
    .lot { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; align-items: center; border: 1px solid var(--line); border-radius: 12px; padding: 10px 14px; margin-top: 8px; background: #fff; } .lot.cur { outline: 2px solid var(--blue-500); }
    .tag { background: var(--blue-500); color: #fff; border-radius: 999px; font-size: 11px; padding: 2px 8px; margin-left: 6px; font-weight: 700; }
    .rows { margin-top: 6px; } .rows summary { cursor: pointer; font-weight: 600; font-size: 13px; color: var(--blue-500); } .tw { overflow: auto; max-height: 260px; margin-top: 6px; }
    .mini { border-collapse: collapse; font-size: 12px; width: 100%; } .mini th, .mini td { border: 1px solid var(--line); padding: 4px 8px; text-align: left; white-space: nowrap; } .mini th { background: #eef3fb; position: sticky; top: 0; }
    .lot .info { flex: 1; min-width: 260px; }
    .danger { background: #c62828; color: #fff; border-color: #c62828; }
  `,
})
export class FhSaisiePage {
  protected readonly svc = inject(FhSaisieService);
  protected readonly cols = SAISIE_COLS;
  protected readonly rows = signal<SaisieRow[]>([emptyRow(1)]);
  protected readonly activeId = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly msg = signal('');
  protected readonly isErr = signal(false);
  protected readonly confirmDel = signal('');
  protected readonly fmt = fmt;
  protected readonly lots = this.svc.lots;
  protected readonly filled = computed(() => this.rows().filter((r) => !isBlank(r)).length);
  protected readonly active = computed(() => this.lots().find((l) => l.id === this.activeId()) ?? null);
  protected readonly exportable = computed(() => this.filled() > 0 || (this.active()?.rows.length ?? 0) > 0);

  protected val(r: SaisieRow, k: keyof SaisieRow): string { return String(r[k] ?? ''); }
  protected set(id: string, k: keyof SaisieRow, e: Event) {
    const v = (e.target as HTMLInputElement).value;
    this.rows.update((l) => l.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  }
  protected add(n: number) { this.rows.update((l) => [...l, ...Array.from({ length: n }, (_, i) => emptyRow(l.length + i + 1))]); }
  protected dup(r: SaisieRow) { this.rows.update((l) => { const i = l.findIndex((x) => x.id === r.id); const c = { ...r, id: crypto.randomUUID() }; return [...l.slice(0, i + 1), c, ...l.slice(i + 1)]; }); }
  protected del(id: string) { this.rows.update((l) => { const n = l.filter((r) => r.id !== id); return n.length ? n : [emptyRow(1)]; }); }
  protected preview(l: SaisieLot): string {
    const f = l.rows.slice(0, 3).map((r) => [r.siteIdA, r.siteIdB].filter(Boolean).join(' → ')).filter(Boolean).join(' · ');
    return f ? f + (l.rows.length > 3 ? ' …' : '') : '';
  }

  /** Télécharge la saisie en cours (déjà enregistrée) et les lignes pas encore enregistrées. */
  protected download() { exportSaisie([...(this.active()?.rows ?? []), ...this.rows()]); }
  protected exportLot(l: SaisieLot) { exportSaisie(l.rows); }

  /** Importe un fichier Excel déjà saisi : ses liaisons s'affichent dans le tableau pour être complétées puis enregistrées. */
  protected async pick(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    this.msg.set(''); this.isErr.set(false);
    try {
      const r = await importSaisie(f);
      const keep = this.rows().filter((x) => !isBlank(x));
      this.rows.set([...keep, ...r.rows].map((x, i) => ({ ...x, n: i + 1 })));
      this.msg.set(`${r.rows.length} liaison(s) importée(s) depuis « ${f.name} » (feuille ${r.sheet}). Complétez-les puis cliquez sur Enregistrer pour les archiver${r.ignored.length ? ` · colonnes non reconnues ignorées : ${r.ignored.join(', ')}` : ''}.`);
    } catch (err) {
      this.isErr.set(true);
      this.msg.set(err instanceof Error ? err.message : 'Lecture du fichier impossible.');
    }
  }

  protected async save() {
    this.saving.set(true); this.msg.set(''); this.isErr.set(false);
    try {
      const r = await this.svc.append(this.activeId(), this.rows());
      if (!r.added) { this.msg.set('Aucune liaison renseignée à enregistrer.'); return; }
      this.activeId.set(r.id);
      this.rows.set([emptyRow(1)]);
      const total = this.lots().find((l) => l.id === r.id)?.rows.length;
      this.msg.set(`${r.added} liaison(s) enregistrée(s)${total ? ` · la saisie en cours compte ${total} liaison(s)` : ''}. Vous pouvez continuer la saisie.`);
    } catch (e) {
      this.isErr.set(true);
      this.msg.set(e instanceof Error ? `Enregistrement impossible : ${e.message}` : 'Enregistrement impossible.');
    } finally { this.saving.set(false); }
  }

  protected resume(l: SaisieLot) {
    if (this.filled()) { this.isErr.set(true); this.msg.set('Enregistrez d’abord les liaisons en cours de saisie.'); return; }
    this.activeId.set(l.id); this.msg.set(`Saisie du ${fmt(l.createdAt)} reprise : les prochaines liaisons y seront ajoutées.`); this.isErr.set(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected newSaisie() {
    if (this.filled()) { this.isErr.set(true); this.msg.set('Enregistrez d’abord les liaisons en cours de saisie.'); return; }
    this.activeId.set(null); this.rows.set([emptyRow(1)]); this.isErr.set(false);
    this.msg.set('Nouvelle saisie : le prochain enregistrement crée un nouveau document.');
  }

  protected async remove(l: SaisieLot) {
    try { await this.svc.remove(l.id); if (this.activeId() === l.id) this.activeId.set(null); this.confirmDel.set(''); this.msg.set('Saisie supprimée.'); this.isErr.set(false); }
    catch (e) { this.isErr.set(true); this.msg.set(e instanceof Error ? e.message : 'Suppression impossible.'); }
  }
}
