import { garder } from '../../../core/etat-page';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { audit } from '../../../core/audit.service';
import { OpBadge } from '../couverture/op-badge';
import { Kpi } from '../../fh/poc/components/kpi';
import { AnsdService } from '../couverture/ansd.service';
import { ENVS, LocRow, OP_ANSD, OP_COLOR, OPS, STATUT_COLOR, STATUT_LABEL, Seuils, Statut, TECHS, chargerSeuils, sauverSeuils, seuilsNorme, statutOf } from '../couverture/couv.models';
import { CouvStore } from '../couverture/couv.store';
import { MapPt, QosMap } from '../couverture/qos-map';

const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');
const cap = (s: string) => s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase());
interface Ln { i: number; nom: string; commune: string; dept: string; region: string; pop: number; n: number; statut: Statut | 'NON_VISITEE'; pct: number; moy: number; decl: boolean }

@Component({
  selector: 'qos-localites',
  imports: [Kpi, QosMap, OpBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">QoS / QoE — Localités visitées</div>
        <h1>Statut de couverture des localités</h1>
      </div>
        <div class="tools"><button class="btn" type="button" (click)="csv()" [disabled]="!shown().length">Exporter (CSV)</button></div></header>

      @if (!store.campagnes().length) { <section class="card"><p class="muted">Aucune campagne enregistrée. Importez d’abord des mesures dans « Mesures terrain ».</p></section> }
      @else {
      <section class="card filters">
        <div class="camp"><span class="lbl">Campagnes</span>
          @for (c of store.campagnes(); track c.id) { <label class="chk"><input type="checkbox" [checked]="sel().includes(c.id)" (change)="toggle(c.id)" /> {{ c.nom }}</label> }</div>
        <div class="row">
          <div><span class="lbl">Opérateur</span><div class="chips" role="radiogroup" aria-label="Opérateur">@for (o of ops; track o; let k = $index) { <button type="button" class="chip" role="radio" [attr.aria-checked]="k === op()" [class.on]="k === op()" (click)="op.set(k)"><op-badge [op]="o" /></button> }</div></div>
          <div><label for="te">Technologie</label><select id="te" class="select" (change)="te.set(+$any($event.target).value)">@for (t of techs; track t; let k = $index) { <option [value]="k" [selected]="k === te()">{{ t }}</option> }</select></div>
          <div><label for="re">Région</label><select id="re" class="select" (change)="region.set(+$any($event.target).value)"><option value="-1" [selected]="region() < 0">Toutes</option>@for (r of regions(); track $index) { <option [value]="$index" [selected]="$index === region()">{{ cap(r) }}</option> }</select></div>
          <div><label for="st">Statut</label><select id="st" class="select" (change)="statut.set($any($event.target).value)">
            <option value="" [selected]="!statut()">Tous</option>@for (k of statuts; track k) { <option [value]="k" [selected]="statut() === k">{{ label[k] }}</option> }<option value="NON_VISITEE" [selected]="statut() === 'NON_VISITEE'">À visiter (non visitée, déclarée couverte)</option></select></div>
          <div class="grow"><label for="q">Recherche</label><input id="q" class="input" placeholder="Nom de localité, commune…" (input)="q.set($any($event.target).value)" /></div>
        </div>
        <details><summary>Seuils — Décision ARTP n°2021-002</summary>
          <div class="row th">
            <div><label for="se">Environnement</label><select id="se" class="select" (change)="setEnv($any($event.target).value)">@for (e of envs; track e) { <option [value]="e" [selected]="e === s().env">{{ e }}</option> }</select></div>
            @for (t of techs; track t) { <div><label [for]="'s' + t">{{ t }} : seuil (dBm)</label><input [id]="'s' + t" class="input" type="number" [value]="s().seuil[t]" (change)="setSeuil(t, +$any($event.target).value)" /></div>
              <div><label [for]="'p' + t">{{ t }} : taux requis (%)</label><input [id]="'p' + t" class="input" type="number" min="1" max="100" [value]="s().pct[t]" (change)="setPct(t, +$any($event.target).value)" /></div> }
            <div><label for="sn">Mesures minimum</label><input id="sn" class="input" type="number" min="1" [value]="s().minN" (change)="setMin(+$any($event.target).value)" /></div>
            <button class="btn ghost sm" type="button" (click)="reset()">Valeurs de la norme</button></div>
        </details>
      </section>

      <div class="grid kpis">
        <app-kpi label="Localités visitées" [value]="fmt(cnt().vis)" [sub]="fmt(cnt().popVis) + ' hab.'" icon="pin" />
        <app-kpi label="Couvertes" [value]="fmt(cnt().COUVERTE)" [sub]="fmt(cnt().popCouv) + ' hab.'" tone="ok" icon="check" />
        <app-kpi label="Non couvertes" [value]="fmt(cnt().NON_COUVERTE)" [sub]="fmt(cnt().ecart) + ' déclarées couvertes par l’ANSD'" tone="bad" icon="alert" />
        <app-kpi label="Non concluantes" [value]="fmt(cnt().NON_CONCLUANTE)" sub="trop peu de mesures" tone="warn" icon="alert" />
      </div>

      <section class="card"><h3>Carte — <op-badge [op]="ops[op()]" /> {{ techs[te()] }}</h3><qos-map [points]="pts()" [legend]="legend" label="Localités selon le statut de couverture" /></section>

      <section class="card">
        <h3>{{ fmt(shown().length) }} localité(s) @if (shown().length > 500) { <span class="muted small"> — 500 premières affichées, l’export CSV contient tout</span> }</h3>
        <div class="tw"><table>
          <thead><tr><th>Localité</th><th>Commune</th><th>Département</th><th>Population</th><th>Mesures</th><th>% ≥ seuil</th><th>Moy. (dBm)</th><th>Statut</th><th>ANSD</th></tr></thead>
          <tbody>@for (l of shown().slice(0, 500); track l.i) { <tr><th>{{ cap(l.nom) }}</th><td>{{ cap(l.commune) }}</td><td>{{ cap(l.dept) }}</td><td>{{ fmt(l.pop) }}</td><td>{{ l.n }}</td>
            <td>{{ l.n ? l.pct.toFixed(0) : '—' }}</td><td>{{ l.n ? l.moy.toFixed(0) : '—' }}</td><td><span class="badge" [style.background]="col(l.statut)">{{ l.statut === 'NON_VISITEE' ? 'Non visitée' : label[l.statut] }}</span></td><td>{{ l.decl ? 'couverte' : 'non couverte' }}</td></tr> }</tbody>
        </table></div>
      </section>
      }
    </div>
  `,
  styles: `
    .card { margin-bottom: 14px; } .filters { display: grid; gap: 12px; } .row { display: flex; flex-wrap: wrap; gap: 14px; align-items: end; } .grow { flex: 1 1 220px; min-width: 0; }
    label, .lbl { display: block; font-size: 12px; font-weight: 600; color: var(--ink-soft); margin-bottom: 4px; } .camp { display: flex; flex-wrap: wrap; gap: 6px 16px; align-items: center; } .chk { display: inline-flex; gap: 6px; align-items: center; margin: 0; font-weight: 500; }
    .kpis { margin-bottom: 14px; } h3 { margin: 0 0 10px; font-size: 16px; } .tw { overflow-x: auto; max-height: 620px; overflow-y: auto; } table { border-collapse: collapse; width: 100%; font-size: 13px; min-width: 760px; }
    th, td { border-bottom: 1px solid var(--line); padding: 6px 8px; text-align: right; } th:first-child, td:first-child, td:nth-child(2), td:nth-child(3) { text-align: left; } thead th { position: sticky; top: 0; background: #e6eefb; font-size: 12px; }
    tbody th { font-weight: 600; } .chips { display: flex; gap: 8px; flex-wrap: wrap; } .chip { border: 1px solid var(--line); background: var(--surface, #fff); border-radius: 999px; padding: 5px 12px; cursor: pointer; font: 600 13px var(--font-body, inherit); color: var(--ink-soft); } .chip.on { background: var(--navy-800, #0d2d61); color: #fff; border-color: var(--navy-800, #0d2d61); } .badge { color: #fff; } details summary { cursor: pointer; font-weight: 600; font-size: 13px; } .th { margin-top: 10px; }
  `,
})
export class QosLocalites implements OnInit {
  protected readonly ansd = inject(AnsdService);
  protected readonly store = inject(CouvStore);
  protected readonly fmt = fmt; protected readonly cap = cap;
  protected readonly ops = OPS; protected readonly techs = TECHS;
  protected readonly statuts: Statut[] = ['COUVERTE', 'NON_COUVERTE', 'NON_CONCLUANTE'];
  protected readonly label = STATUT_LABEL;
  protected readonly legend = [...(['COUVERTE', 'NON_COUVERTE', 'NON_CONCLUANTE'] as Statut[]).map((k) => ({ c: STATUT_COLOR[k], l: STATUT_LABEL[k] })), { c: '#c9d3e3', l: 'Non visitée' }];
  protected readonly sel = garder<string[]>('loc.sel', []);
  protected readonly op = garder('loc.op', 0); protected readonly te = garder('loc.te', 2); protected readonly region = garder('loc.region', -1);
  protected readonly statut = garder('loc.statut', ''); protected readonly q = garder('loc.q', '');
  protected readonly s = signal<Seuils>(this.loadS());
  private readonly rows = signal<LocRow[]>([]);
  protected readonly regions = computed(() => this.ansd.data()?.regions ?? []);
  protected col(k: string) { return k === 'NON_VISITEE' ? '#8a96ab' : STATUT_COLOR[k as Statut]; }

  constructor() {
    effect(() => { const c = this.store.campagnes(); if (!this.sel().length && c.length) this.sel.set(c.map((x) => x.id)); });
    effect(() => { const ids = this.sel(); void this.store.merged(ids).then((r) => this.rows.set(r)); });
  }
  ngOnInit() { void this.ansd.load().catch(() => undefined); }
  protected readonly envs = ENVS;
  private loadS(): Seuils { return chargerSeuils(); }
  private saveS(v: Seuils) { this.s.set(v); sauverSeuils(v); }
  protected setEnv(e: string) { this.saveS({ ...seuilsNorme(e as (typeof ENVS)[number]), minN: this.s().minN }); }
  protected setSeuil(t: string, v: number) { this.saveS({ ...this.s(), seuil: { ...this.s().seuil, [t]: v } }); }
  protected setPct(t: string, v: number) { if (v > 0 && v <= 100) this.saveS({ ...this.s(), pct: { ...this.s().pct, [t]: v } }); }
  protected setMin(v: number) { if (v > 0) this.saveS({ ...this.s(), minN: v }); }
  protected reset() { this.saveS(seuilsNorme(this.s().env)); }
  protected toggle(id: string) { const s = this.sel(); this.sel.set(s.includes(id) ? s.filter((x) => x !== id) : [...s, id]); }

  /** Toutes les localités de l'ANSD pour l'opérateur/techno choisis, avec leur statut mesuré ou « non visitée ». */
  private readonly all = computed<Ln[]>(() => {
    const d = this.ansd.data(); if (!d) return [];
    const o = this.op(), t = this.te(); const tech = TECHS[t]; const key = OP_ANSD[OPS[o]];
    const m = new Map<number, LocRow>(); for (const r of this.rows()) if (r.o === o && r.t === t) m.set(r.l, r);
    const p = this.s(); const out: Ln[] = [];
    for (let i = 0; i < d.n; i++) {
      const ci = d.communes[d.commune[i]]; const dp = d.depts[ci[1]];
      const r = m.get(i); const st = r ? statutOf(r, tech, p) : null;
      out.push({ i, nom: d.nom[i], commune: ci[0], dept: dp[0], region: String(dp[1]), pop: d.pop[i], n: r?.n ?? 0, statut: st?.statut ?? 'NON_VISITEE', pct: st?.pct ?? 0, moy: st?.moy ?? 0, decl: d[key][i] === 1 });
    }
    return out;
  });

  protected readonly shown = computed(() => {
    const st = this.statut(); const rg = this.region(); const q = this.q().trim().toLowerCase();
    let a = this.all().filter((l) => (rg < 0 || +l.region === rg) && (!q || l.nom.toLowerCase().includes(q) || l.commune.toLowerCase().includes(q)));
    if (st === 'NON_VISITEE') a = a.filter((l) => l.statut === 'NON_VISITEE' && l.decl);
    else if (st) a = a.filter((l) => l.statut === st);
    else a = a.filter((l) => l.statut !== 'NON_VISITEE');
    return a.sort((x, y) => y.pop - x.pop);
  });

  protected readonly cnt = computed(() => {
    const c = { vis: 0, popVis: 0, popCouv: 0, ecart: 0, COUVERTE: 0, NON_COUVERTE: 0, NON_CONCLUANTE: 0 };
    const rg = this.region();
    for (const l of this.all()) {
      if (l.statut === 'NON_VISITEE' || (rg >= 0 && +l.region !== rg)) continue;
      c.vis++; c.popVis += l.pop; c[l.statut]++;
      if (l.statut === 'COUVERTE') c.popCouv += l.pop;
      if (l.statut === 'NON_COUVERTE' && l.decl) c.ecart++;
    }
    return c;
  });

  protected readonly pts = computed<MapPt[]>(() => {
    const d = this.ansd.data(); if (!d) return []; const rg = this.region();
    return this.all().filter((l) => rg < 0 || +l.region === rg).filter((l) => l.statut !== 'NON_VISITEE' || l.pop >= 300).map((l) => ({
      lat: d.lat[l.i], lon: d.lon[l.i], c: l.statut === 'NON_VISITEE' ? '#c9d3e3' : STATUT_COLOR[l.statut], r: l.statut === 'NON_VISITEE' ? 1.5 : 3 + Math.min(3, Math.log10(l.pop + 1) / 2),
      tip: `<h4>${cap(l.nom)}</h4><p>${fmt(l.pop)} hab. · ${cap(l.commune)}</p><p>${l.statut === 'NON_VISITEE' ? 'Non visitée' : `${STATUT_LABEL[l.statut]} — ${l.n} mesures, ${l.pct.toFixed(0)} % ≥ seuil`}</p>`,
    }));
  });

  protected csv() {
    const qt = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [['Localité', 'Commune', 'Département', 'Population', 'Mesures', '% ≥ seuil', 'Moyenne dBm', 'Statut', 'Déclaration ANSD'],
      ...this.shown().map((l) => [cap(l.nom), cap(l.commune), cap(l.dept), l.pop, l.n, l.n ? l.pct.toFixed(1) : '', l.n ? l.moy.toFixed(1) : '', l.statut === 'NON_VISITEE' ? 'Non visitée' : STATUT_LABEL[l.statut], l.decl ? 'couverte' : 'non couverte'])];
    const name = `localites-${OPS[this.op()]}-${TECHS[this.te()]}.csv`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(qt).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = name; audit('EXPORT', name); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}
