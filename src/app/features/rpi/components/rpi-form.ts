import { DmsInput } from '../../../core/dms-input';
import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { SigPad } from '../../interferences/components/sig-pad';
import { parseCoord } from '../../interferences/engine/geo';
import { Field, FormDef, Section } from '../rpi.schemas';
import { Row, Val } from '../rpi.models';

export type FormValue = Record<string, Val>;

/** Formulaire piloté par un schéma (voir rpi.schemas.ts) : mêmes champs que le modèle papier. */
@Component({
  selector: 'rpi-form',
  imports: [DmsInput, SigPad],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="rf" (submit)="$event.preventDefault(); submit()">
      @for (sec of def().sections; track sec.title) {
        @if (sec.title !== 'Signature') {
        <fieldset>
          <legend>{{ sec.title }}</legend>
          @if (sec.fields) {
            <div class="grid">
              @for (f of sec.fields; track f.key) {
                <div class="field" [style.--s]="f.s">
                  <label [attr.for]="'f-' + f.key">{{ f.label }}@if (f.req) { <b> *</b> }</label>
                  @switch (f.kind ?? 'text') {
                    @case ('textarea') { <textarea class="input" rows="3" [id]="'f-' + f.key" [value]="str(f.key)" (input)="set(f.key, val($event))"></textarea> }
                    @case ('date') { <input class="input" type="date" [id]="'f-' + f.key" [value]="str(f.key)" (input)="set(f.key, val($event))" /> }
                    @case ('select') {
                      <select class="select" [id]="'f-' + f.key" [value]="str(f.key)" (change)="set(f.key, val($event))">
                        <option value="">— Choisir —</option>
                        @for (o of f.options; track o.v) { <option [value]="o.v" [selected]="str(f.key) === o.v">{{ o.l }}</option> }
                      </select> }
                    @case ('radio') {
                      <div class="opts" role="radiogroup" [attr.aria-label]="f.label">
                        @for (o of f.options; track o.v) { <label class="opt"><input type="radio" [name]="'f-' + f.key" [checked]="str(f.key) === o.v" (change)="set(f.key, o.v)" /> {{ o.l }}</label> }
                      </div> }
                    @case ('checks') {
                      <div class="opts">
                        @for (o of f.options; track o.v) { <label class="opt"><input type="checkbox" [checked]="has(f.key, o.v)" (change)="toggle(f.key, o.v)" /> {{ o.l }}</label> }
                      </div> }
                    @default {
                      <input class="input" [id]="'f-' + f.key" [value]="str(f.key)" (input)="set(f.key, val($event))" [attr.placeholder]="f.ph" autocomplete="off" />
                      @if ((f.kind === 'lat' || f.kind === 'lon') && str(f.key) && coordBad(f)) { <span class="hint">Valeur non reconnue (ex. 14°44'18.6"N ou 14.7385).</span> }
                    }
                  }
                </div>
              }
            </div>
          }
          @if (sec.table; as t) {
            <div class="tw">
              <table>
                <thead><tr>@for (c of t.columns; track c.key) { <th [style.width.%]="100 * c.w / total(sec)">{{ c.label }}</th> }<th class="x"></th></tr></thead>
                <tbody>
                  @for (r of rows(t.key); track $index; let i = $index) {
                    <tr>@for (c of t.columns; track c.key) { <td><input class="input" [dms]="c.key === 'longitude' ? 'lon' : c.key === 'latitude' ? 'lat' : ''" [attr.aria-label]="c.label + ' ligne ' + (i + 1)" [value]="cell(r, c.key)" (input)="setCell(t.key, i, c.key, val($event))" /></td> }
                      <td class="x"><button type="button" class="btn sm ghost" (click)="delRow(t.key, i)" aria-label="Supprimer la ligne">✕</button></td></tr>
                  }
                </tbody>
              </table>
            </div>
            <button type="button" class="btn sm" (click)="addRow(t.key, t.max)">+ Ajouter une ligne</button>
          }
        </fieldset>
        }
      }
      <fieldset>
        <legend>Signatures</legend>
        <div class="grid">
          <div class="field" style="--s: 3"><label for="f-lieu">Fait à</label>
            <input class="input" id="f-lieu" [value]="str('lieu')" (input)="set('lieu', val($event))" autocomplete="off" /></div>
          <div class="field" style="--s: 3"><label for="f-datePv">Le <b>*</b></label>
            <input class="input" type="date" id="f-datePv" [value]="str('datePv')" (input)="set('datePv', val($event))" /></div>
        </div>
        <div class="sigs">
          <div class="field"><label for="ti-nom">Pour le concerné — nom complet</label>
            <input class="input" id="ti-nom" placeholder="Prénom et nom du concerné" [value]="str('tiersNom')" (input)="set('tiersNom', val($event))" autocomplete="off" />
            <if-sig-pad [label]="'du concerné' + (str('tiersNom').trim() ? ' ' + str('tiersNom').trim() : '')" [value]="str('tiersSig')" (signed)="set('tiersSig', $event)" /></div>
          <div class="field"><label>Agents ARTP signataires — nom complet <span class="hint">Entrée = autre signataire</span></label>
            @for (a of agents(); track $index; let i = $index) {
              <div class="agent">
                <div class="agent-h"><input class="input" [id]="'ag-' + i" placeholder="Prénom et nom de l’agent" [value]="a['nom']" (input)="setAgent(i, 'nom', val($event))" (keydown.enter)="agentEnter($event, i)" autocomplete="off" />
                  @if (agents().length > 1) { <button class="btn ghost sm" type="button" (click)="delAgent(i)" [attr.aria-label]="'Retirer le signataire ' + (i + 1)">×</button> }</div>
                <if-sig-pad [label]="'de ' + (a['nom'] || 'l’agent ' + (i + 1))" [value]="a['sig']" (signed)="setAgent(i, 'sig', $event)" />
              </div>
            }
            <button class="btn sm" type="button" (click)="addAgent()">+ Ajouter un signataire</button></div>
        </div>
      </fieldset>
      @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
      <div class="row">
        <button class="btn primary" type="submit">{{ submitLabel() }}</button>
        <button class="btn ghost" type="button" (click)="cancel.emit()">{{ editing() ? 'Annuler la modification' : 'Effacer le formulaire' }}</button>
      </div>
    </form>
  `,
  styles: `
    .rf { display: grid; gap: 14px; }
    fieldset { grid-template-columns: minmax(0, 1fr); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px 14px; margin: 0; min-width: 0; display: grid; gap: 10px; }
    legend { font-weight: 700; font-size: 13px; color: var(--navy, #0d2d61); padding: 0 6px; }
    .grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px 12px; }
    .field { grid-column: span var(--s, 6); display: grid; gap: 4px; align-content: start; min-width: 0; }
    label { font-size: 12px; font-weight: 600; color: var(--ink-soft); }
    .opts { display: flex; flex-wrap: wrap; gap: 6px 14px; padding-top: 4px; } .opt { display: inline-flex; gap: 6px; align-items: center; font-weight: 500; font-size: 13px; }
    .hint { font-size: 11.5px; color: #b42318; } .err { color: #b42318; font-weight: 600; margin: 0; }
    .tw { overflow-x: auto; } table { border-collapse: collapse; width: 100%; min-width: 640px; } th { font-size: 11px; text-align: left; padding: 4px; color: var(--ink-soft); }
    td { padding: 3px; } td .input { padding: 6px 8px; font-size: 12.5px; } .x { width: 36px; }
    .sigs > .field, .agent, .agent-h { min-width: 0; } .sigs > .field { grid-column: auto; } if-sig-pad { display: block; min-width: 0; } .sigs { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; align-items: start; } @media (max-width: 560px) { .sigs { grid-template-columns: 1fr; } }
    .agent { display: grid; gap: 6px; margin-bottom: 12px; } .agent-h { display: flex; gap: 8px; } .agent-h .input { flex: 1; } .hint { font-weight: 400; color: var(--ink-faint); font-size: 12px; margin-left: 8px; }
    .row { display: flex; flex-wrap: wrap; gap: 10px; }
    @media (max-width: 700px) { .field { grid-column: 1 / -1; } }
  `,
})
export class RpiFormCmp {
  readonly def = input.required<FormDef>();
  readonly initial = input<FormValue>({});
  readonly editing = input(false);
  /** Nom de l'agent connecté, proposé comme premier signataire. */
  readonly agentName = input('');
  readonly saved = output<FormValue>();
  readonly cancel = output<void>();
  protected readonly v = signal<FormValue>({});
  protected readonly error = signal('');
  protected readonly submitLabel = computed(() => (this.editing() ? 'Enregistrer les modifications' : 'Enregistrer le PV'));

  constructor() {
    effect(() => {
      const init = this.initial(); const d = this.def();
      const base: FormValue = JSON.parse(JSON.stringify(init));
      for (const s of d.sections) if (s.table && !Array.isArray(base[s.table.key])) base[s.table.key] = Array.from({ length: s.table.min }, () => ({}));
      if (!Array.isArray(base['agents']) || !(base['agents'] as Row[]).length) base['agents'] = [{ nom: this.agentName(), sig: '' }];
      this.v.set(base); this.error.set('');
    });
  }

  protected resil(): boolean { return this.def().id === 'RESIL'; }
  protected agents(): Row[] { return (this.v()['agents'] as Row[] | undefined) ?? []; }
  protected setAgent(i: number, k: 'nom' | 'sig', x: string) { this.v.update((s) => ({ ...s, ['agents']: this.agents().map((a, j) => (j === i ? { ...a, [k]: x } : a)) })); }
  protected agentEnter(e: Event, i: number) {
    e.preventDefault();
    if (i === this.agents().length - 1) this.addAgent();
    setTimeout(() => document.getElementById('ag-' + (i + 1))?.focus());
  }
  protected addAgent() { this.v.update((s) => ({ ...s, ['agents']: [...this.agents(), { nom: '', sig: '' }] })); }
  protected delAgent(i: number) { this.v.update((s) => ({ ...s, ['agents']: this.agents().filter((_, j) => j !== i) })); }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected str(k: string): string { const x = this.v()[k]; return typeof x === 'string' ? x : ''; }
  protected set(k: string, x: string) { this.v.update((o) => ({ ...o, [k]: x })); }
  protected has(k: string, o: string): boolean { const x = this.v()[k]; return Array.isArray(x) && (x as string[]).includes(o); }
  protected toggle(k: string, o: string) {
    const cur = (this.v()[k] as string[] | undefined) ?? [];
    this.v.update((s) => ({ ...s, [k]: cur.includes(o) ? cur.filter((y) => y !== o) : [...cur, o] }));
  }
  protected rows(k: string): Row[] { return (this.v()[k] as Row[] | undefined) ?? []; }
  protected setCell(k: string, i: number, c: string, x: string) { this.v.update((s) => ({ ...s, [k]: this.rows(k).map((r, j) => (j === i ? { ...r, [c]: x } : r)) })); }
  protected cell(r: Row, k: string): string { return r[k] ?? ''; }
  protected addRow(k: string, max: number) { if (this.rows(k).length < max) this.v.update((s) => ({ ...s, [k]: [...this.rows(k), {}] })); }
  protected delRow(k: string, i: number) { this.v.update((s) => ({ ...s, [k]: this.rows(k).filter((_, j) => j !== i) })); }
  protected total(sec: Section): number { return sec.table!.columns.reduce((a, c) => a + c.w, 0); }
  protected coordBad(f: Field): boolean { return parseCoord(this.str(f.key), f.kind === 'lat' ? 'lat' : 'lon').value === null; }

  protected submit() {
    const d = this.def(); const cur = this.v();
    for (const s of d.sections) for (const f of s.fields ?? []) {
      if (f.req && !this.str(f.key).trim()) { this.error.set(`Renseignez : ${f.label}.`); return; }
    }
    this.error.set('');
    const out: FormValue = {};
    if (!this.agents().some((a) => (a['nom']).trim())) { this.error.set('Renseignez le nom d’au moins un agent de l’ARTP.'); return; }
    for (const [k, x] of Object.entries(cur)) out[k] = Array.isArray(x) && x.length && typeof x[0] === 'object' ? (x as Row[]).filter((r) => Object.values(r).some((y) => y?.trim())) : x;
    this.saved.emit(out);
  }
}
