import { Libelle } from '../../../core/libelle.service';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth.service';
import { FileDrop } from '../couverture/file-drop';
import { OpBadge } from '../couverture/op-badge';
import { Kpi } from '../../fh/poc/components/kpi';
import { AnsdService } from '../couverture/ansd.service';
import { Campagne, PT, LocRow, OPS, OP_COLOR, QualiteImport, ResumeOpTech, TECHS, fromHist, DEFAULT_SEUILS } from '../couverture/couv.models';
import { CouvStore } from '../couverture/couv.store';
import type { WorkerOut } from '../couverture/mesures.worker';
import { MesuresSession } from '../couverture/mesures-session';
import { periodeMois } from '../couverture/carte-engine';
import { MapPt, QosMap } from '../couverture/qos-map';

type Res = NonNullable<WorkerOut['result']>;
const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');

@Component({
  selector: 'qos-mesures',
  imports: [Kpi, QosMap, OpBadge, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">QoS / QoE — Mesures terrain</div>
        <h1>Import des campagnes de mesures</h1>
        
      </div></header>

      @if (ansd.error()) { <p class="err" role="alert">{{ ansd.error() }}</p> }

      <section class="card">
        <file-drop accept=".xls,.xlsx,.csv" [multiple]="true" [disabled]="busy()" titre="Déposez les fichiers de mesures" sousTitre="Excel (.xls, .xlsx) ou CSV, un ou plusieurs fichiers par opérateur" [valeur]="files()" (picked)="onPick($event)" />
        <div class="row act">
          <div><label for="rayon">Rayon de rattachement (km)</label>
            <input id="rayon" class="input" type="number" min="0.1" max="10" step="0.1" [value]="rayon()" (input)="rayon.set(+$any($event.target).value || 1)" /></div>
          <span class="grow"></span>
          <button class="btn primary" type="button" (click)="run()" [disabled]="busy() || !files().length || !ansd.data()">{{ busy() ? 'Traitement…' : 'Analyser les fichiers' }}</button>
        </div>
        @if (progress()) { <p class="small" role="status">{{ progress() }}</p> }
        @if (err()) { <p class="err" role="alert">{{ err() }}</p> }
      </section>

      @if (res(); as r) {
        <div class="grid kpis">
          <app-kpi label="Lignes lues" [value]="fmt(r.qualite.lignesLues)" [sub]="fmt(r.qualite.valides) + ' valides'" icon="file" />
          <app-kpi label="Rattachées à une localité" [value]="fmt(r.qualite.rattachees)" [sub]="fmt(r.qualite.horsRayon) + ' hors rayon (route, brousse)'" tone="ok" icon="pin" />
          <app-kpi label="Doublons écartés" [value]="fmt(r.qualite.doublons)" [sub]="fmt(r.qualite.sansPosition) + ' sans position'" tone="warn" icon="alert" />
          <app-kpi label="Lignes complétées" [value]="fmt(r.qualite.completees)" sub="opérateur / techno déduits du nom du fichier" icon="check" />
        </div>

        @if (r.qualite.alertes.length) {
          <section class="card warn" role="alert">
            <button type="button" class="ph" (click)="alOuv.set(!alOuv())" [attr.aria-expanded]="alOuv()"><h3>Points d’attention <small>{{ r.qualite.alertes.length }}</small></h3><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
            @if (alOuv()) { <ul>@for (a of r.qualite.alertes; track a) { <li>{{ a }}</li> }</ul> }
          </section>
        }

        @if (r.details.length) {
          <section class="card">
            <button type="button" class="ph" (click)="fiOuv.set(!fiOuv())" [attr.aria-expanded]="fiOuv()"><h3>Fichiers analysés <small>{{ r.details.length }}</small></h3><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
            @if (fiOuv()) {
            @for (f of r.fusions; track f) { <p class="ok small">{{ f }}</p> }
            <div class="tw"><table>
              <thead><tr><th>Fichier</th><th>Opérateur</th><th>Techno</th><th>Lignes</th><th>Points retenus</th><th>Doublons</th><th>Période</th></tr></thead>
              <tbody>@for (d of r.details; track $index) { <tr><th>{{ d.fichier }}<br /><span class="muted small">{{ d.feuille }}</span></th><td>{{ d.op }}</td><td>{{ d.tech }}</td><td>{{ fmt(d.lues) }}</td><td>{{ fmt(d.valides) }}</td><td>{{ fmt(d.doublons) }}</td><td>{{ d.debut ? d.debut + ' → ' + d.fin : '—' }}</td></tr> }</tbody>
            </table></div>
            }
          </section>
        }

        <section class="card">
          <h3>Résumé par opérateur et technologie</h3>
          <div class="tw"><table>
            <thead><tr><th>Opérateur</th><th>Techno</th><th>Mesures</th><th>Niveau moyen (dBm)</th><th>Médiane (dBm)</th><th>≥ seuil indicatif</th></tr></thead>
            <tbody>@for (s of summary(); track s.k) { <tr><th><op-badge [op]="s.op" /></th><td>{{ s.tech }}</td><td>{{ fmt(s.n) }}</td><td>{{ s.moy }}</td><td>{{ s.med }}</td><td>{{ s.ok }} %</td></tr> }</tbody>
          </table></div>
        </section>

        <section class="card">
          <h3>Points mesurés ({{ fmt(pts().length) }} affichés)</h3>
          <div class="chips" role="group" aria-label="Opérateurs affichés">
            @for (o of r.ops; track o) { <button type="button" class="chip" [class.on]="opsVis().includes(o)" [attr.aria-pressed]="opsVis().includes(o)" (click)="basculerOp(o)"><i class="dot" [style.background]="couleurOp(o)"></i>{{ o }}</button> }
          </div>
          @if (!r.echantillon.length) { <p class="muted small">Points non conservés pour cette campagne.</p> }
          <qos-map [points]="pts()" [legend]="legendVis()" label="Points de mesure par opérateur" />
        </section>

        @if (ouverte(); as o) {
          <section class="card ouv"><span>Campagne ouverte : <b>{{ o.nom }}</b></span><button class="btn ghost sm" type="button" (click)="fermer()">Fermer</button></section>
        } @else {
        <section class="card">
          <div class="row">
            <div class="grow"><label for="nom">Nom de la campagne</label><input id="nom" class="input" [value]="nom()" (input)="nom.set($any($event.target).value)" /></div>
            <button class="btn primary" type="button" (click)="save()" [disabled]="busy() || !nom().trim()">Enregistrer la campagne</button>
          </div>
          @if (saved()) { <p class="ok" role="status">{{ saved() }}</p> }
        </section>
        }
      }

      <section class="card">
        <h3>Campagnes enregistrées</h3>
        @if (store.error()) { <p class="err" role="alert">{{ store.error() }}</p> }
        @if (!store.campagnes().length) { <p class="muted">Aucune campagne enregistrée pour l’instant.</p> }
        @else { <div class="tw"><table>
          <thead><tr><th>Campagne</th><th>Période</th><th>Mesures</th><th>Localités (lignes)</th><th>Importée par</th><th></th></tr></thead>
          <tbody>@for (c of store.campagnes(); track c.id) { <tr><th>{{ c.nom }}<br /><span class="muted small">{{ c.ops.join(', ') }} · {{ c.techs.join(', ') }}</span></th>
            <td>{{ c.periode ? c.periode[0] + ' → ' + c.periode[1] : '—' }}</td><td>{{ fmt(c.qualite.rattachees) }}</td><td>{{ fmt(c.nLignes) }}</td><td>{{ c.ownerName }}</td>
            <td><button class="btn sm" type="button" (click)="ouvrir(c)" [disabled]="busy()">Ouvrir</button> @if (canDelete(c)) { <button class="btn ghost sm" type="button" (click)="del(c)">Supprimer</button> }</td></tr> }</tbody>
        </table></div> }
      </section>
    </div>
  `,
  styles: `
    .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; } .chip { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--line); background: var(--surface, #fff); border-radius: 999px; padding: 5px 12px; cursor: pointer; font: 600 13px var(--font-body, inherit); color: var(--ink-soft); } .chip.on { background: var(--navy-800, #0d2d61); color: #fff; border-color: var(--navy-800, #0d2d61); } .ouv { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
    .ph { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 12px; border: 0; background: none; padding: 0; margin: 0 0 10px; cursor: pointer; color: inherit; font: inherit; text-align: left; } .ph h3 { margin: 0; } .ph h3 small { margin-left: 8px; padding: 2px 8px; border-radius: 10px; background: #e6eefb; color: #0d2d61; font-size: 11.5px; font-weight: 700; vertical-align: 2px; } .ph svg { flex: none; color: #0d2d61; transition: transform .2s; } .ph[aria-expanded=false] svg { transform: rotate(-90deg); } .ph[aria-expanded=false] { margin-bottom: 0; }
    .card { margin-bottom: 14px; } .row { display: flex; flex-wrap: wrap; gap: 14px; align-items: end; } .grow { flex: 1 1 260px; min-width: 0; } label { display: block; font-size: 12px; font-weight: 600; color: var(--ink-soft); margin-bottom: 4px; }
    .act { margin-top: 14px; } .kpis { margin-bottom: 14px; } h3 { margin: 0 0 10px; font-size: 16px; } .tw { overflow-x: auto; } table { border-collapse: collapse; width: 100%; font-size: 13px; min-width: 560px; }
    th, td { border-bottom: 1px solid var(--line); padding: 6px 8px; text-align: right; } th:first-child, td:first-child { text-align: left; } thead th { background: #e6eefb; font-size: 12px; }
    .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; } .err { color: #b42318; } .ok { color: #1a7f4b; font-weight: 600; } .warn { border-left: 4px solid #d9731a; } .warn ul { margin: 0; padding-left: 18px; }
  `,
})
export class QosMesures implements OnInit {
  protected readonly alOuv = signal(true);
  protected readonly fiOuv = signal(true);
  protected readonly ansd = inject(AnsdService);
  protected readonly store = inject(CouvStore);
  private readonly auth = inject(AuthService);
  private readonly libelle = inject(Libelle);
  protected readonly fmt = fmt;
  private readonly ses = inject(MesuresSession);
  protected readonly rayon = this.ses.rayon;
  protected readonly files = this.ses.files;
  protected readonly names = computed(() => this.files().map((f) => f.name).join(', '));
  protected readonly busy = this.ses.busy;
  protected readonly progress = this.ses.progress;
  protected readonly err = this.ses.err;
  protected readonly res = this.ses.res;
  protected readonly nom = this.ses.nom;
  protected readonly saved = this.ses.saved;
  protected readonly opsVis = this.ses.opsVis;
  protected readonly ouverte = this.ses.ouverte;
  protected couleurOp(o: string) { return OP_COLOR[o] ?? '#4a6fa5'; }
  protected readonly legendVis = computed(() => (this.res()?.ops ?? []).filter((o) => this.opsVis().includes(o)).map((o) => ({ c: this.couleurOp(o), l: o })));
  protected basculerOp(o: string) { this.opsVis.update((l) => (l.includes(o) ? l.filter((x) => x !== o) : [...l, o])); }
  protected fermer() { this.res.set(null); this.ouverte.set(null); }
  protected async ouvrir(c: Campagne) {
    this.busy.set(true); this.err.set(''); this.saved.set(''); this.files.set([]);
    try {
      const pts = await this.store.points(c.id, c.ptsV ?? 1);
      this.res.set({ ops: [...OPS], techs: [...TECHS], qualite: c.qualite, resume: c.resume, rows: [], periode: c.periode, fichiers: c.fichiers, echantillon: pts, nLignes: c.nLignes, details: c.details ?? [], fusions: c.fusions ?? [], hex: [], refs: c.refs ?? [] });
      this.opsVis.set(c.ops.length ? c.ops.filter((o) => (OPS as readonly string[]).includes(o)) : [...OPS]); this.ouverte.set(c); this.rayon.set(c.rayonKm);
      setTimeout(() => document.querySelector('.kpis')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (e) { this.err.set('Ouverture impossible : ' + String((e as Error).message ?? e)); }
    this.busy.set(false);
  }

  ngOnInit() { void this.ansd.load().catch(() => undefined); }

  protected onPick(fs: File[]) { this.ses.onPick(fs); }
  protected run() { return this.ses.run(this.ansd.data()); }

  protected readonly summary = computed(() => {
    const r = this.res(); if (!r) return [];
    return r.resume.map((s: ResumeOpTech) => {
      const f = fromHist(s.h); const th = DEFAULT_SEUILS.seuil[r.techs[s.t]] ?? -110;
      let acc = 0, med = 0;
      const sorted: [number, number][] = []; for (let i = 0; i < s.h.length; i += 2) sorted.push([s.h[i], s.h[i + 1]]); sorted.sort((a, b) => a[0] - b[0]);
      for (const [v, c] of sorted) { acc += c; if (acc >= f.n / 2) { med = v; break; } }
      return { k: `${s.o}|${s.t}`, op: r.ops[s.o], tech: r.techs[s.t], c: OP_COLOR[r.ops[s.o]] ?? '#4a6fa5', n: f.n, moy: Math.round(f.moy), med, ok: f.n ? Math.round((f.ok(th) / f.n) * 100) : 0 };
    });
  });

  protected readonly pts = computed<MapPt[]>(() => {
    const r = this.res(); if (!r) return []; const e = r.echantillon; const out: MapPt[] = [];
    const vis = this.opsVis();
    const pas = Math.max(1, Math.ceil(e.length / PT / 30000)) * PT; // l'aperçu affiche au plus 30 000 points
    for (let i = 0; i < e.length; i += pas) if (vis.includes(r.ops[e[i + 2]])) out.push({ lat: e[i], lon: e[i + 1], c: OP_COLOR[r.ops[e[i + 2]]] ?? '#4a6fa5', r: 1.6, tip: `<h4>Point de mesure</h4><table class="qpt"><tr><th>Opérateur</th><td>${r.ops[e[i + 2]]}</td></tr><tr><th>Technologie</th><td>${r.techs[e[i + 3]]}</td></tr><tr><th>Niveau de signal</th><td>${e[i + 4].toFixed(2).replace('.', ',')} dBm</td></tr><tr><th>Date</th><td>${e[i + 5] >= 0 ? periodeMois(e[i + 5], e[i + 5]) : '—'}</td></tr><tr><th>Référence</th><td>${(e[i + 6] >= 0 ? (r.refs ?? [])[e[i + 6]] : '') || '—'}</td></tr></table>` });
    return out;
  });

  protected async save() {
    const r = this.res(); const u = this.auth.user(); if (!r) return;
    const lib = await this.libelle.demander('Libellé de la campagne', this.nom().trim() || r.fichiers[0]?.replace(/\.[^.]+$/, '') || '', 'Nom de la campagne'); if (lib === null) return; this.nom.set(lib);
    // Indices canoniques (OPS / TECHS) pour que des campagnes différentes se fusionnent correctement.
    const oMap = r.ops.map((o) => OPS.indexOf(o as (typeof OPS)[number])); const tMap = r.techs.map((t) => TECHS.indexOf(t as (typeof TECHS)[number]));
    const rows: LocRow[] = r.rows.filter((x) => oMap[x.o] >= 0 && tMap[x.t] >= 0).map((x) => ({ ...x, o: oMap[x.o], t: tMap[x.t] }));
    const resume: ResumeOpTech[] = r.resume.filter((x) => oMap[x.o] >= 0 && tMap[x.t] >= 0).map((x) => ({ ...x, o: oMap[x.o], t: tMap[x.t] }));
    const q: QualiteImport = r.qualite; const pts: number[] = [];
    for (let i = 0; i < r.echantillon.length; i += PT) { const o = oMap[r.echantillon[i + 2]], t = tMap[r.echantillon[i + 3]]; if (o >= 0 && t >= 0) pts.push(Math.round(r.echantillon[i] * 1e5) / 1e5, Math.round(r.echantillon[i + 1] * 1e5) / 1e5, o, t, r.echantillon[i + 4], r.echantillon[i + 5], r.echantillon[i + 6]); }
    const c: Campagne = { id: `c${Date.now().toString(36)}`, nom: this.nom().trim(), uid: u?.uid ?? 'local', ownerName: u?.name || u?.email?.split('@')[0] || 'Agent ARTP', createdAt: new Date().toISOString(),
      rayonKm: this.rayon(), fichiers: r.fichiers, ops: r.ops, techs: r.techs, periode: r.periode, qualite: q, resume, nLignes: rows.length, details: r.details, fusions: r.fusions,
      refs: r.refs ?? [], hexV: 1, ptsV: 2 };
    const hex = (r.hex ?? []).filter((x) => oMap[x.o] >= 0 && tMap[x.t] >= 0).map((x) => ({ ...x, o: oMap[x.o], t: tMap[x.t] }));
    this.busy.set(true);
    try { await this.store.save(c, rows, pts, hex); this.saved.set(`Campagne « ${c.nom} » enregistrée (${fmt(rows.length)} lignes agrégées).`); }
    catch (e) { this.err.set('Enregistrement impossible : ' + String((e as Error).message ?? e)); }
    this.busy.set(false);
  }

  protected canDelete(c: Campagne): boolean { const u = this.auth.user(); return !u || c.uid === u.uid || this.auth.isAdmin(); }
  protected async del(c: Campagne) { if (confirm(`Supprimer la campagne « ${c.nom} » ?`)) await this.store.remove(c.id); }
}
