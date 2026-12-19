import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth.service';
import { FileDrop } from '../couverture/file-drop';
import { OpBadge } from '../couverture/op-badge';
import { Kpi } from '../../fh/poc/components/kpi';
import { AnsdService } from '../couverture/ansd.service';
import { Campagne, LocRow, OPS, OP_COLOR, QualiteImport, ResumeOpTech, TECHS, fromHist, DEFAULT_SEUILS } from '../couverture/couv.models';
import { CouvStore } from '../couverture/couv.store';
import type { WorkerIn, WorkerOut } from '../couverture/mesures.worker';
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
        <file-drop accept=".xls,.xlsx,.csv" [multiple]="true" [disabled]="busy()" titre="Déposez les fichiers de mesures" sousTitre="Campagnes de mesures au format Excel (.xls, .xlsx) ou CSV : un fichier par opérateur, un onglet par technologie. Le traitement se fait dans votre navigateur ; seules les statistiques par localité sont enregistrées." (picked)="onPick($event)" />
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
          <section class="card warn" role="alert"><h3>Points d’attention</h3><ul>@for (a of r.qualite.alertes; track a) { <li>{{ a }}</li> }</ul></section>
        }

        <section class="card">
          <h3>Résumé par opérateur et technologie</h3>
          <div class="tw"><table>
            <thead><tr><th>Opérateur</th><th>Techno</th><th>Mesures</th><th>Niveau moyen (dBm)</th><th>Médiane (dBm)</th><th>≥ seuil indicatif</th></tr></thead>
            <tbody>@for (s of summary(); track s.k) { <tr><th><op-badge [op]="s.op" /></th><td>{{ s.tech }}</td><td>{{ fmt(s.n) }}</td><td>{{ s.moy }}</td><td>{{ s.med }}</td><td>{{ s.ok }} %</td></tr> }</tbody>
          </table></div>
        </section>

        <section class="card">
          <h3>Aperçu des points mesurés ({{ fmt(r.echantillon.length / 5) }} points échantillonnés)</h3>
          <qos-map [points]="pts()" [legend]="legend" label="Points de mesure par opérateur" />
        </section>

        <section class="card">
          <div class="row">
            <div class="grow"><label for="nom">Nom de la campagne</label><input id="nom" class="input" [value]="nom()" (input)="nom.set($any($event.target).value)" /></div>
            <button class="btn primary" type="button" (click)="save()" [disabled]="busy() || !nom().trim()">Enregistrer la campagne</button>
          </div>
          @if (saved()) { <p class="ok" role="status">{{ saved() }}</p> }
        </section>
      }

      <section class="card">
        <h3>Campagnes enregistrées</h3>
        @if (store.error()) { <p class="err" role="alert">{{ store.error() }}</p> }
        @if (!store.campagnes().length) { <p class="muted">Aucune campagne enregistrée pour l’instant.</p> }
        @else { <div class="tw"><table>
          <thead><tr><th>Campagne</th><th>Période</th><th>Mesures</th><th>Localités (lignes)</th><th>Importée par</th><th></th></tr></thead>
          <tbody>@for (c of store.campagnes(); track c.id) { <tr><th>{{ c.nom }}<br /><span class="muted small">{{ c.ops.join(', ') }} · {{ c.techs.join(', ') }}</span></th>
            <td>{{ c.periode ? c.periode[0] + ' → ' + c.periode[1] : '—' }}</td><td>{{ fmt(c.qualite.rattachees) }}</td><td>{{ fmt(c.nLignes) }}</td><td>{{ c.ownerName }}</td>
            <td>@if (canDelete(c)) { <button class="btn ghost sm" type="button" (click)="del(c)">Supprimer</button> }</td></tr> }</tbody>
        </table></div> }
      </section>
    </div>
  `,
  styles: `
    .card { margin-bottom: 14px; } .row { display: flex; flex-wrap: wrap; gap: 14px; align-items: end; } .grow { flex: 1 1 260px; min-width: 0; } label { display: block; font-size: 12px; font-weight: 600; color: var(--ink-soft); margin-bottom: 4px; }
    .act { margin-top: 14px; } .kpis { margin-bottom: 14px; } h3 { margin: 0 0 10px; font-size: 16px; } .tw { overflow-x: auto; } table { border-collapse: collapse; width: 100%; font-size: 13px; min-width: 560px; }
    th, td { border-bottom: 1px solid var(--line); padding: 6px 8px; text-align: right; } th:first-child, td:first-child { text-align: left; } thead th { background: #e6eefb; font-size: 12px; }
    .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; } .err { color: #b42318; } .ok { color: #1a7f4b; font-weight: 600; } .warn { border-left: 4px solid #d9731a; } .warn ul { margin: 0; padding-left: 18px; }
  `,
})
export class QosMesures implements OnInit, OnDestroy {
  protected readonly ansd = inject(AnsdService);
  protected readonly store = inject(CouvStore);
  private readonly auth = inject(AuthService);
  protected readonly fmt = fmt;
  protected readonly rayon = signal(1);
  protected readonly files = signal<File[]>([]);
  protected readonly names = computed(() => this.files().map((f) => f.name).join(', '));
  protected readonly busy = signal(false);
  protected readonly progress = signal('');
  protected readonly err = signal('');
  protected readonly res = signal<Res | null>(null);
  protected readonly nom = signal('');
  protected readonly saved = signal('');
  protected readonly legend = OPS.map((o) => ({ c: OP_COLOR[o], l: o }));
  private worker: Worker | null = null;

  ngOnInit() { void this.ansd.load().catch(() => undefined); }
  ngOnDestroy() { this.worker?.terminate(); }

  protected onPick(fs: File[]) { this.files.set(fs); this.res.set(null); this.saved.set(''); this.err.set(''); }

  protected async run() {
    const d = this.ansd.data(); if (!d || !this.files().length) return;
    this.busy.set(true); this.err.set(''); this.res.set(null); this.saved.set(''); this.progress.set('Lecture des fichiers…');
    try {
      const files = await Promise.all(this.files().map(async (f) => ({ name: f.name, buffer: await f.arrayBuffer() })));
      this.worker?.terminate();
      const w = new Worker(new URL('../couverture/mesures.worker', import.meta.url), { type: 'module' });
      this.worker = w;
      w.onmessage = (ev: MessageEvent<WorkerOut>) => {
        const m = ev.data;
        if (m.type === 'progress') this.progress.set(m.msg ?? '');
        else if (m.type === 'error') { this.err.set(m.msg ?? 'Erreur de traitement'); this.busy.set(false); this.progress.set(''); }
        else if (m.result) {
          this.res.set(m.result); this.busy.set(false); this.progress.set('');
          if (!this.nom()) this.nom.set(`Campagne ${m.result.periode ? m.result.periode[0] : new Date().toISOString().slice(0, 10)}`);
        }
      };
      w.onerror = (e) => { this.err.set('Le traitement a échoué : ' + (e.message || 'erreur inconnue')); this.busy.set(false); this.progress.set(''); };
      const msg: WorkerIn = { files, lat: d.lat, lon: d.lon, rayonKm: this.rayon() };
      w.postMessage(msg, files.map((f) => f.buffer));
    } catch (e) { this.err.set(String(e)); this.busy.set(false); this.progress.set(''); }
  }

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
    for (let i = 0; i < e.length; i += 5) out.push({ lat: e[i], lon: e[i + 1], c: OP_COLOR[r.ops[e[i + 2]]] ?? '#4a6fa5', r: 1.6, tip: `<h4>${r.ops[e[i + 2]]} ${r.techs[e[i + 3]]}</h4><p>${e[i + 4]} dBm</p>` });
    return out;
  });

  protected async save() {
    const r = this.res(); const u = this.auth.user(); if (!r) return;
    // Indices canoniques (OPS / TECHS) pour que des campagnes différentes se fusionnent correctement.
    const oMap = r.ops.map((o) => OPS.indexOf(o as (typeof OPS)[number])); const tMap = r.techs.map((t) => TECHS.indexOf(t as (typeof TECHS)[number]));
    const rows: LocRow[] = r.rows.filter((x) => oMap[x.o] >= 0 && tMap[x.t] >= 0).map((x) => ({ ...x, o: oMap[x.o], t: tMap[x.t] }));
    const resume: ResumeOpTech[] = r.resume.filter((x) => oMap[x.o] >= 0 && tMap[x.t] >= 0).map((x) => ({ ...x, o: oMap[x.o], t: tMap[x.t] }));
    const q: QualiteImport = r.qualite;
    const c: Campagne = { id: `c${Date.now().toString(36)}`, nom: this.nom().trim(), uid: u?.uid ?? 'local', ownerName: u?.name || u?.email?.split('@')[0] || 'Agent ARTP', createdAt: new Date().toISOString(),
      rayonKm: this.rayon(), fichiers: r.fichiers, ops: r.ops, techs: r.techs, periode: r.periode, qualite: q, resume, nLignes: rows.length };
    this.busy.set(true);
    try { await this.store.save(c, rows); this.saved.set(`Campagne « ${c.nom} » enregistrée (${fmt(rows.length)} lignes agrégées).`); }
    catch (e) { this.err.set('Enregistrement impossible : ' + String((e as Error).message ?? e)); }
    this.busy.set(false);
  }

  protected canDelete(c: Campagne): boolean { const u = this.auth.user(); return !u || c.uid === u.uid || this.auth.isAdmin(); }
  protected async del(c: Campagne) { if (confirm(`Supprimer la campagne « ${c.nom} » ?`)) await this.store.remove(c.id); }
}
