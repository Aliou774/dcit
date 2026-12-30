import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { audit } from '../../../core/audit.service';
import { FileDrop } from '../couverture/file-drop';
import { OpBadge } from '../couverture/op-badge';
import { BarChart, BarItem } from '../couverture/bar-chart';
import { Kpi } from '../../fh/poc/components/kpi';
import { AnsdService } from '../couverture/ansd.service';
import { AnsdData, OP_ANSD, OP_COLOR, OPS } from '../couverture/couv.models';
import { MapPt, QosMap } from '../couverture/qos-map';

type Mode = 'ANY' | 'TWO' | 'ALL' | 'Orange' | 'Yas' | 'Expresso';
const MODE_LABEL: Record<Mode, string> = { ANY: 'Au moins un opérateur', TWO: 'Au moins deux opérateurs', ALL: 'Les trois opérateurs', Orange: 'Orange', Yas: 'Yas', Expresso: 'Expresso' };
const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
interface Line { nom: string; loc: number; pop: number; couv: number; taux: number; non: number; locNon: number }

/** Taux de couverture déclarés par les opérateurs (liste des localités ANSD), par région ou département (méthode « point central » de la localité). */
@Component({
  selector: 'qos-couverture',
  imports: [Kpi, BarChart, QosMap, OpBadge, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page" [style.padding]="embedded() ? '0' : null">
      @if (!embedded()) { <header class="page-head"><div>
        <div class="eyebrow">QoS / QoE — Couverture</div>
        <h1>Taux de couverture par région et département</h1>
      </div>
        <div class="tools"><button class="btn" type="button" (click)="csv()" [disabled]="!lines().length">Exporter (CSV)</button></div></header> }

      @if (ansd.error()) { <p class="err" role="alert">{{ ansd.error() }}</p> }
      @if (ansd.checked() && (!prete() || showImport())) {
        <section class="card imp">
          @if (prete()) { <h3>Remplacer le référentiel ANSD</h3> }
                    <div class="row"><div><label for="lab">Nom de la version</label><input id="lab" class="input" placeholder="Ex. ANSD 2026" [value]="lab()" (input)="lab.set($any($event.target).value)" /></div></div>
          <file-drop accept=".xlsx,.xls" [disabled]="busy()" titre="Déposez le fichier ANSD" sousTitre="Fichier Excel (.xlsx, .xls)" (picked)="onFiles($event)" />
          @if (busy()) { <p class="small" role="status">Lecture du fichier…</p> }
          @if (msg()) { <p class="ok2" role="status">{{ msg() }}</p> }
          @if (ierr()) { <p class="err" role="alert">{{ ierr() }}</p> }
        </section>
      }
      @if (prete() && info(); as i) {
        <p class="muted small refl">Référentiel : <b>{{ i.label }}</b> ({{ i.kind }}, {{ fmt(i.n) }} localités{{ i.par ? ', par ' + i.par : '' }}). <button type="button" class="lnk" (click)="showImport.set(!showImport())">{{ showImport() ? 'Annuler' : 'Importer un nouveau fichier' }}</button></p>
      }
      @if (prete() && d(); as data) {
        <div class="filters card">
          <div><span class="lbl">Couverture</span>
            <div class="chips" role="radiogroup" aria-label="Opérateur">@for (m of modes; track m) { <button type="button" class="chip" role="radio" [attr.aria-checked]="m === mode()" [class.on]="m === mode()" (click)="mode.set(m)">
              @if (isOp(m)) { <op-badge [op]="m" [label]="label[m]" /> } @else { {{ label[m] }} }</button> }</div></div>
          <div><label for="niv">Niveau</label>
            <select id="niv" class="select" [value]="niveau()" (change)="niveau.set($any($event.target).value)"><option value="region" [selected]="niveau() === 'region'">Régions</option><option value="dept" [selected]="niveau() === 'dept'">Départements</option></select></div>
          @if (niveau() === 'dept') {
            <div><label for="reg">Région</label>
              <select id="reg" class="select" [value]="region()" (change)="region.set(+$any($event.target).value)"><option value="-1" [selected]="region() < 0">Toutes</option>@for (r of data.regions; track $index) { <option [value]="$index" [selected]="$index === region()">{{ cap(r) }}</option> }</select></div>
          }
        </div>

        <div class="grid kpis">
          <app-kpi label="Population couverte" [value]="tot().taux + ' %'" [sub]="fmt(tot().couv) + ' / ' + fmt(tot().pop) + ' hab.'" tone="ok" icon="check" />
          <app-kpi label="Population non couverte" [value]="fmt(tot().non)" [sub]="label[mode()]" tone="bad" icon="alert" />
          <app-kpi label="Localités couvertes" [value]="fmt(tot().loc - tot().locNon)" [sub]="'sur ' + fmt(tot().loc)" icon="pin" />
          <app-kpi label="Localités sans couverture" [value]="fmt(tot().locNon)" [sub]="pct(tot().locNon, tot().loc) + ' % des localités'" tone="warn" icon="alert" />
        </div>

        <div class="cols">
          <section class="card">
            <h3>Taux de couverture en population — {{ label[mode()] }}</h3>
            <div class="vues" role="tablist" aria-label="Affichage">
              <button type="button" role="tab" [attr.aria-selected]="vue() === 'diagramme'" [class.on]="vue() === 'diagramme'" (click)="vue.set('diagramme')">Diagramme</button>
              <button type="button" role="tab" [attr.aria-selected]="vue() === 'tableau'" [class.on]="vue() === 'tableau'" (click)="vue.set('tableau')">Tableau</button>
            </div>
            @if (vue() === 'diagramme') {
              <app-bar-chart [items]="tauxItems()" [min]="tauxMin()" [max]="100" [format]="fmtPct" [hauteur]="'560px'" titre="Taux de couverture en population par zone" />
              @if (tauxMin() > 0) { <p class="muted small ax-note">Axe gradué de {{ tauxMin() }} % à 100 %.</p> }
            } @else {
              <div class="tw"><table>
                <thead><tr><th>{{ niveau() === 'region' ? 'Région' : 'Département' }}</th><th>Localités</th><th>Population</th><th>Couverte</th><th>Taux</th><th>Non couverte</th><th>Loc. sans couv.</th></tr></thead>
                <tbody>@for (l of lines(); track l.nom) { <tr><th>{{ cap(l.nom) }}</th><td>{{ fmt(l.loc) }}</td><td>{{ fmt(l.pop) }}</td><td>{{ fmt(l.couv) }}</td>
                <td><span class="taux" [style.--p]="l.taux + '%'">{{ l.taux }} %</span></td><td>{{ fmt(l.non) }}</td><td>{{ fmt(l.locNon) }}</td></tr> }</tbody>
              </table></div>
            }
          </section>
          <section class="card"><h3>Population non couverte (top 10)</h3>
            <app-bar-chart [items]="nonItems()" [max]="nonMax()" [intervalles]="2" [format]="fmt" [rang]="true" titre="Population non couverte par zone" />
          </section>
        </div>

        <section class="card">
          <h3>Carte des localités</h3>
          <qos-map [points]="pts()" [legend]="legend()" label="Carte des localités selon la couverture déclarée" />
        </section>
        <p class="muted small">Source : {{ data.source }} ({{ data.ecartees }} lignes sans population écartées).</p>
      } @else if (!ansd.checked() || (!prete() && false)) { <p class="muted">Chargement du référentiel ANSD…</p> }
    </div>
  `,
  styles: `
    .filters { display: flex; flex-wrap: wrap; gap: 14px; align-items: end; margin-bottom: 14px; } .filters label { display: block; font-size: 12px; font-weight: 600; color: var(--ink-soft); margin-bottom: 4px; }
    .kpis { margin-bottom: 14px; } .cols { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 14px; margin-bottom: 14px; } @media (max-width: 1100px) { .cols { grid-template-columns: 1fr; } }
    h3 { margin: 0 0 10px; font-size: 16px; } .card { margin-bottom: 14px; } .tw { overflow-x: auto; max-height: 560px; overflow-y: auto; }
    table { border-collapse: collapse; width: 100%; min-width: 620px; font-size: 13px; } th, td { border-bottom: 1px solid var(--line); padding: 6px 8px; text-align: right; } th:first-child { text-align: left; } thead th { position: sticky; top: 0; background: #e6eefb; font-size: 12px; }
    tbody th { font-weight: 600; } .taux { display: inline-block; min-width: 64px; padding: 2px 6px; border-radius: 6px; background: linear-gradient(90deg, #c7ecd9 var(--p), transparent var(--p)); font-weight: 700; }
    .vues { display: inline-flex; gap: 2px; padding: 3px; margin: 0 0 12px; border-radius: 11px; background: #f0ede6; } .vues button { border: 0; background: none; padding: 6px 14px; border-radius: 8px; font: 600 12.5px var(--font-body, inherit); color: var(--ink-soft); cursor: pointer; } .vues button.on { background: #fff; color: var(--navy-800, #0d2d61); box-shadow: 0 1px 3px rgba(13,45,97,.2); } .ax-note { margin: 8px 0 0; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; } .chip { border: 1px solid var(--line); background: var(--surface, #fff); border-radius: 999px; padding: 6px 12px; font: 600 13px var(--font-body, inherit); cursor: pointer; color: var(--ink-soft); }
    .chip.on { background: var(--navy-800, #0d2d61); color: #fff; border-color: var(--navy-800, #0d2d61); } .lbl { display: block; font-size: 12px; font-weight: 600; color: var(--ink-soft); margin-bottom: 4px; }
    .imp label { display: block; font-size: 12px; font-weight: 600; color: var(--ink-soft); margin-bottom: 4px; } .imp .row { display: flex; flex-wrap: wrap; gap: 14px; align-items: end; margin-bottom: 14px; } .imp .input { min-width: 260px; } .grow { flex: 1 1 260px; min-width: 0; } .ok2 { color: #1a7f4b; font-weight: 600; } .refl { margin: 0 0 12px; }
    .lnk { border: 0; background: none; color: var(--navy-700, #1d4a9a); text-decoration: underline; cursor: pointer; font: inherit; padding: 0; }
    .err { color: #b42318; } .tools { display: flex; gap: 8px; }
  `,
})
export class QosCouverture implements OnInit {
  readonly embedded = input(false);
  protected readonly ansd = inject(AnsdService);
  protected readonly d = this.ansd.data;
  protected readonly modes: Mode[] = ['ANY', 'Orange', 'Yas', 'Expresso', 'TWO', 'ALL'];
  protected readonly label = MODE_LABEL;
  protected readonly mode = signal<Mode>('ANY');
  protected readonly niveau = signal<'region' | 'dept'>('region');
  protected readonly region = signal(-1);
  protected readonly fmt = fmt; protected readonly pct = pct;
  protected isOp(m: Mode) { return m === 'Orange' || m === 'Yas' || m === 'Expresso'; }
  protected cap(s: string): string { return s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase()); }

  protected readonly info = this.ansd.info;
  protected readonly showImport = signal(false); protected readonly busy = signal(false);
  protected readonly lab = signal(''); protected readonly msg = signal(''); protected readonly ierr = signal('');
  ngOnInit() { void this.ansd.init(); }
  protected readonly choixIntegre = signal(false);
  /** Résultats affichés seulement avec un référentiel importé, ou si l'agent choisit explicitement le référentiel intégré. */
  protected readonly prete = computed(() => this.info()?.kind === 'importé' || ((this.choixIntegre() || this.embedded()) && !!this.d()));
  protected async builtin() { await this.ansd.useBuiltin().catch(() => undefined); this.choixIntegre.set(true); }
  protected async onFiles(fs: File[]) {
    const f = fs[0]; if (!f) return;
    this.busy.set(true); this.msg.set(''); this.ierr.set('');
    try { const r = await this.ansd.importFile(f, this.lab()); this.msg.set(`Référentiel importé : ${fmt(this.ansd.data()?.n ?? 0)} localités (${fmt(r.ignorees)} lignes écartées : sans population ou sans coordonnées).`); this.showImport.set(false); }
    catch (x) { this.ierr.set(String((x as Error).message ?? x)); }
    this.busy.set(false);
  }

  private covered(d: AnsdData, i: number): boolean {
    const m = this.mode(); const a = d.sonatel[i] + d.yas[i] + d.expresso[i];
    if (m === 'ANY') return a >= 1; if (m === 'TWO') return a >= 2; if (m === 'ALL') return a === 3;
    return d[OP_ANSD[m]][i] === 1;
  }

  protected readonly lines = computed<Line[]>(() => {
    const d = this.d(); if (!d) return [];
    const reg = this.niveau() === 'region';
    const names = reg ? d.regions : d.depts.map((x) => x[0]);
    const acc = names.map(() => ({ loc: 0, pop: 0, couv: 0, locNon: 0 }));
    for (let i = 0; i < d.n; i++) {
      const di = d.communes[d.commune[i]][1]; const ri = d.depts[di][1];
      if (!reg && this.region() >= 0 && ri !== this.region()) continue;
      const a = acc[reg ? ri : di]; a.loc++; a.pop += d.pop[i];
      if (this.covered(d, i)) a.couv += d.pop[i]; else a.locNon++;
    }
    return names.map((nom, k) => ({ nom, ...acc[k], taux: pct(acc[k].couv, acc[k].pop), non: acc[k].pop - acc[k].couv })).filter((l) => l.loc > 0).sort((a, b) => b.non - a.non);
  });
  protected readonly tot = computed(() => {
    const t = this.lines().reduce((a, l) => ({ loc: a.loc + l.loc, pop: a.pop + l.pop, couv: a.couv + l.couv, locNon: a.locNon + l.locNon }), { loc: 0, pop: 0, couv: 0, locNon: 0 });
    return { ...t, taux: pct(t.couv, t.pop), non: t.pop - t.couv };
  });
  protected readonly vue = signal<'diagramme' | 'tableau'>('diagramme');
  protected readonly fmtPct = (n: number) => `${Math.round(n * 10) / 10} %`;
  protected readonly tauxMin = computed(() => { const m = Math.min(100, ...this.lines().map((l) => l.taux)); return Math.max(0, Math.floor((m - 3) / 5) * 5); });
  protected readonly tauxItems = computed<BarItem[]>(() => [...this.lines()].sort((a, b) => a.taux - b.taux).map((l) => ({
    label: this.cap(l.nom), value: l.taux, disp: `${l.taux} %`, color: l.taux >= 95 ? '#2f9e6b' : l.taux >= 80 ? '#e3b82a' : l.taux >= 50 ? '#e08a2e' : '#c8323a',
    tip: `${this.cap(l.nom)} : ${l.taux} % couverts · ${fmt(l.couv)} / ${fmt(l.pop)} hab. · ${fmt(l.non)} non couverts · ${fmt(l.loc)} localités (${fmt(l.locNon)} sans couverture)`,
  })));
  protected readonly nonItems = computed<BarItem[]>(() => this.topNon().map((t) => ({ label: t.label, value: t.value, disp: fmt(t.value), color: '#d4583a', tip: `${t.label} : ${fmt(t.value)} habitants non couverts` })));
  protected readonly nonMax = computed(() => {
    const m = Math.max(1, ...this.topNon().map((t) => t.value)); const raw = m / 5; const p = 10 ** Math.floor(Math.log10(raw)); const n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p * 5;
  });
  protected readonly topNon = computed(() => this.lines().slice(0, 10).map((l) => ({ label: this.cap(l.nom), value: l.non })));
  protected readonly pts = computed<MapPt[]>(() => {
    const d = this.d(); if (!d) return [];
    const out: MapPt[] = [];
    for (let i = 0; i < d.n; i++) {
      if (this.niveau() === 'dept' && this.region() >= 0 && d.depts[d.communes[d.commune[i]][1]][1] !== this.region()) continue;
      const cov = this.covered(d, i);
      const nb = d.sonatel[i] + d.yas[i] + d.expresso[i];
      out.push({ lat: d.lat[i], lon: d.lon[i], c: cov ? (this.mode() === 'ANY' || this.mode() === 'TWO' || this.mode() === 'ALL' ? ['#c8323a', '#d9731a', '#e3c321', '#2f9e6b'][nb] : OP_COLOR[this.mode()]) : '#c8323a', r: 1.5 + Math.min(4, Math.log10(d.pop[i] + 1)),
        tip: `<h4>${this.cap(d.nom[i])}</h4><p>${fmt(d.pop[i])} hab. · ${this.cap(d.communes[d.commune[i]][0])}</p><p>Orange ${d.sonatel[i] ? '✔' : '✘'} · Yas ${d.yas[i] ? '✔' : '✘'} · Expresso ${d.expresso[i] ? '✔' : '✘'}</p>` });
    }
    return out;
  });
  protected readonly legend = computed(() => (['Orange', 'Yas', 'Expresso'].includes(this.mode())
    ? [{ c: OP_COLOR[this.mode()], l: `${this.mode()} présent` }, { c: '#c8323a', l: 'Non couvert' }]
    : [{ c: '#2f9e6b', l: '3 opérateurs' }, { c: '#e3c321', l: '2 opérateurs' }, { c: '#d9731a', l: '1 opérateur' }, { c: '#c8323a', l: 'Aucun' }]));

  protected csv() {
    const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = [['Zone', 'Localités', 'Population', 'Population couverte', 'Taux (%)', 'Population non couverte', 'Localités sans couverture'], ...this.lines().map((l) => [this.cap(l.nom), l.loc, l.pop, l.couv, l.taux, l.non, l.locNon])];
    const name = `taux-couverture-${this.mode()}-${this.niveau()}.csv`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(q).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = name; audit('EXPORT', name); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}
