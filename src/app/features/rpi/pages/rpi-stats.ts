import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { audit } from '../../../core/audit.service';
import { BarList } from '../../fh/poc/components/bar-list';
import { Kpi } from '../../fh/poc/components/kpi';
import { IfCols, IfDonut } from '../../interferences/components/charts';
import { CATS, CAT_LABEL, Planning, RpiCat, RpiPv } from '../rpi.models';
import { RpiStore } from '../rpi.store';
import { downloadRpiReport } from '../rpi-report';

const MOIS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

interface Line { cat: RpiCat; plan: number; ctrl: number; taux: number; non: number; nf: number; fonc: number; conf: number; nconf: number; resil: number }

/** Statistiques de la campagne de contrôle des RPI (reprend le tableau de synthèse du rapport annuel). */
@Component({
  selector: 'rpi-stats',
  imports: [Kpi, BarList, IfCols, IfDonut],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">Réseaux privés indépendants</div>
        <h1>Statistiques de la campagne RPI</h1>
        <p>Synthèse par type de service : réseaux planifiés, contrôlés, fonctionnels (conformes ou non) et non fonctionnels. Un réseau n’est compté qu’une fois : c’est son dernier PV de contrôle de l’année qui fait foi.</p>
      </div>
        <div class="tools">
          <label class="muted small" for="yr">Année</label>
          <select id="yr" class="select" [value]="year()" (change)="year.set(+val($event))">@for (y of years(); track y) { <option [value]="y" [selected]="y === year()">{{ y }}</option> }</select>
          <button class="btn primary" type="button" (click)="rapport()">Générer le rapport (Word)</button>
          <button class="btn" type="button" (click)="csv()">Exporter (CSV)</button>
        </div></header>

      <div class="grid kpis">
        <app-kpi label="Réseaux planifiés" [value]="tot().plan + ''" [sub]="'Campagne ' + year()" icon="pin" />
        <app-kpi label="Réseaux contrôlés" [value]="tot().ctrl + ''" [sub]="'Taux de contrôle : ' + tot().taux + ' %'" icon="check" tone="ok" />
        <app-kpi label="Fonctionnels" [value]="tot().fonc + ''" [sub]="tot().conf + ' conformes · ' + tot().nconf + ' non conformes'" tone="warn" icon="alert" />
        <app-kpi label="Non fonctionnels" [value]="tot().nf + ''" [sub]="tot().resil + ' résiliation(s) enregistrée(s)'" tone="bad" icon="alert" />
      </div>

      <section class="card">
        <h3>Synthèse par type de service</h3>
        <div class="tw"><table>
          <thead><tr><th></th>@for (l of lines(); track l.cat) { <th>{{ label[l.cat] }}</th> }<th>Total</th></tr></thead>
          <tbody>
            <tr><th>Planifiés <span class="muted small">(à saisir)</span></th>
              @for (l of lines(); track l.cat) { <td><input class="input num" type="number" min="0" [attr.aria-label]="'Planifiés ' + label[l.cat]" [value]="planOf(l.cat)" (change)="setPlan(l.cat, +val($event))" /></td> }
              <td><b>{{ tot().plan }}</b></td></tr>
            <tr><th>Contrôlés</th>@for (l of lines(); track l.cat) { <td>{{ l.ctrl }}</td> }<td><b>{{ tot().ctrl }}</b></td></tr>
            <tr><th>Taux de contrôle</th>@for (l of lines(); track l.cat) { <td>{{ l.taux }} %</td> }<td><b>{{ tot().taux }} %</b></td></tr>
            <tr><th>Non contrôlés</th>@for (l of lines(); track l.cat) { <td>{{ l.non }}</td> }<td><b>{{ tot().non }}</b></td></tr>
            <tr><th>Non fonctionnels</th>@for (l of lines(); track l.cat) { <td>{{ l.nf }}</td> }<td><b>{{ tot().nf }}</b></td></tr>
            <tr><th>Fonctionnels</th>@for (l of lines(); track l.cat) { <td>{{ l.fonc }}</td> }<td><b>{{ tot().fonc }}</b></td></tr>
            <tr class="sub"><th>dont conformes</th>@for (l of lines(); track l.cat) { <td>{{ l.conf }}</td> }<td><b>{{ tot().conf }}</b></td></tr>
            <tr class="sub"><th>dont non conformes</th>@for (l of lines(); track l.cat) { <td>{{ l.nconf }}</td> }<td><b>{{ tot().nconf }}</b></td></tr>
            <tr><th>PV de résiliation</th>@for (l of lines(); track l.cat) { <td>{{ l.resil }}</td> }<td><b>{{ tot().resil }}</b></td></tr>
          </tbody></table></div>
        @if (store.error()) { <p class="err">{{ store.error() }}</p> }
      </section>

      <div class="cols">
        <section class="card"><h3>État des réseaux contrôlés</h3><if-donut [items]="donut()" label="Réseaux contrôlés" unit="réseaux" /></section>
        <section class="card"><h3>Réseaux contrôlés par service</h3><app-bar-list [items]="bars()" /></section>
        <section class="card"><h3>PV de contrôle par mois</h3><if-cols [data]="months()" label="PV par mois" /></section>
      </div>

      <section class="card">
        <h3>Réseaux non conformes ou non fonctionnels à traiter</h3>
        @for (p of aTraiter(); track p.id) {
          <div class="att"><b>{{ p.raisonSociale }}</b> <span class="badge neutral">{{ label[p.cat] }}</span>
            <span class="badge" [class]="p.statut === 'NON_CONFORME' ? 's-bad' : 's-warn'">{{ p.statut === 'NON_CONFORME' ? 'Non conforme' : 'Non fonctionnel' }}</span>
            <span class="muted small">{{ p.numero }} · {{ p.datePv }}@if (p.autorisation) { · aut. {{ p.autorisation }} }</span></div>
        } @empty { <p class="muted">Aucun réseau à traiter pour {{ year() }}.</p> }
      </section>
    </div>
  `,
  styles: `
    .tools { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .kpis { margin-bottom: 14px; } h3 { margin: 0 0 10px; font-size: 16px; } .card { margin-bottom: 14px; }
    .tw { overflow-x: auto; } table { border-collapse: collapse; width: 100%; min-width: 640px; font-size: 13.5px; }
    th, td { border-bottom: 1px solid var(--line); padding: 7px 8px; text-align: center; } thead th { background: #e6eefb; font-size: 12px; } tbody th { text-align: left; font-weight: 600; white-space: nowrap; }
    tr.sub th { padding-left: 22px; font-weight: 500; color: var(--ink-soft); } .num { width: 72px; text-align: center; padding: 5px 6px; }
    .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; margin-bottom: 14px; }
    .att { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid var(--line); }
    .s-bad { background: #fee2e2; color: #991b1b; } .s-warn { background: #fef3c7; color: #92400e; } .err { color: #b42318; }
  `,
})
export class RpiStats {
  protected readonly store = inject(RpiStore);
  protected readonly label = CAT_LABEL;
  protected readonly year = signal(new Date().getFullYear());
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }

  protected readonly years = computed(() => {
    const s = new Set<number>([new Date().getFullYear()]);
    this.store.items().forEach((p) => s.add(Number(p.datePv.slice(0, 4)) || new Date(p.createdAt).getFullYear()));
    Object.keys(this.store.plans()).forEach((y) => s.add(Number(y)));
    return [...s].filter(Boolean).sort((a, b) => b - a);
  });
  private readonly pvs = computed(() => this.store.items().filter((p) => (Number(p.datePv.slice(0, 4)) || new Date(p.createdAt).getFullYear()) === this.year()));
  /** Dernier PV de contrôle de chaque réseau (clé : service + n° d'autorisation, à défaut raison sociale). */
  private readonly latest = computed(() => {
    const m = new Map<string, RpiPv>();
    for (const p of this.pvs()) {
      if (p.kind !== 'CONTROLE' || !p.statut) continue;
      const k = `${p.cat}|${(p.autorisation || p.raisonSociale).trim().toLowerCase()}`;
      const o = m.get(k);
      if (!o || p.datePv > o.datePv || (p.datePv === o.datePv && p.createdAt > o.createdAt)) m.set(k, p);
    }
    return [...m.values()];
  });

  protected planOf(c: RpiCat): number { return this.store.plans()[String(this.year())]?.[c] ?? 0; }
  protected async setPlan(c: RpiCat, n: number) {
    const cur: Planning = { ...(this.store.plans()[String(this.year())] ?? {}) };
    cur[c] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    try { await this.store.savePlanning(this.year(), cur); } catch { this.store.error.set('Enregistrement du planning refusé : publiez les règles Firestore (collection « rpiPlanning »).'); }
  }

  protected readonly lines = computed<Line[]>(() => CATS.map((cat) => {
    const l = this.latest().filter((p) => p.cat === cat);
    const plan = this.planOf(cat);
    const nf = l.filter((p) => p.statut === 'NON_FONCTIONNEL').length;
    const conf = l.filter((p) => p.statut === 'CONFORME').length;
    const nconf = l.filter((p) => p.statut === 'NON_CONFORME').length;
    return { cat, plan, ctrl: l.length, taux: pct(l.length, plan), non: Math.max(0, plan - l.length), nf, fonc: conf + nconf, conf, nconf,
      resil: this.pvs().filter((p) => p.kind === 'RESILIATION' && p.cat === cat).length };
  }));
  protected readonly tot = computed(() => {
    const t = this.lines().reduce((a, l) => ({ plan: a.plan + l.plan, ctrl: a.ctrl + l.ctrl, non: a.non + l.non, nf: a.nf + l.nf, fonc: a.fonc + l.fonc, conf: a.conf + l.conf, nconf: a.nconf + l.nconf, resil: a.resil + l.resil }),
      { plan: 0, ctrl: 0, non: 0, nf: 0, fonc: 0, conf: 0, nconf: 0, resil: 0 });
    return { ...t, taux: pct(t.ctrl, t.plan) };
  });
  protected readonly donut = computed(() => [
    { name: 'Fonctionnels conformes', value: this.tot().conf }, { name: 'Fonctionnels non conformes', value: this.tot().nconf }, { name: 'Non fonctionnels', value: this.tot().nf },
  ].filter((x) => x.value > 0));
  protected readonly bars = computed(() => this.lines().map((l) => ({ label: CAT_LABEL[l.cat], value: l.ctrl })));
  protected readonly months = computed(() => {
    const c = Array<number>(12).fill(0);
    this.pvs().filter((p) => p.kind === 'CONTROLE').forEach((p) => { const m = Number(p.datePv.slice(5, 7)); if (m >= 1 && m <= 12) c[m - 1]++; });
    return c.map((value, i) => ({ label: MOIS[i], value }));
  });
  protected readonly aTraiter = computed(() => this.latest().filter((p) => p.statut !== 'CONFORME').sort((a, b) => a.raisonSociale.localeCompare(b.raisonSociale)));

  protected rapport() {
    void downloadRpiReport(this.year(), this.latest(), this.store.plans()[String(this.year())] ?? {}, this.pvs().filter((p) => p.kind === 'RESILIATION'));
  }

  protected csv() {
    const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = [['Indicateur', ...CATS.map((c) => CAT_LABEL[c]), 'Total'],
      ['Planifiés', ...this.lines().map((l) => l.plan), this.tot().plan], ['Contrôlés', ...this.lines().map((l) => l.ctrl), this.tot().ctrl],
      ['Taux de contrôle (%)', ...this.lines().map((l) => l.taux), this.tot().taux], ['Non contrôlés', ...this.lines().map((l) => l.non), this.tot().non],
      ['Non fonctionnels', ...this.lines().map((l) => l.nf), this.tot().nf], ['Fonctionnels', ...this.lines().map((l) => l.fonc), this.tot().fonc],
      ['dont conformes', ...this.lines().map((l) => l.conf), this.tot().conf], ['dont non conformes', ...this.lines().map((l) => l.nconf), this.tot().nconf],
      ['PV de résiliation', ...this.lines().map((l) => l.resil), this.tot().resil]];
    const name = `statistiques-rpi-${this.year()}.csv`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + rows.map((r) => r.map(q).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = name; audit('EXPORT', name); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}
