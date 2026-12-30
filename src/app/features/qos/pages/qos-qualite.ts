import { garder } from '../../../core/etat-page';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import * as XLSX from 'xlsx-js-style';
import { audit } from '../../../core/audit.service';
import { FileDrop } from '../couverture/file-drop';
import { OpBadge } from '../couverture/op-badge';
import { OP_COLOR, OPS, chargerSeuils } from '../couverture/couv.models';
import { AnsdService } from '../couverture/ansd.service';
import { cellulesUrbaines, hexPolygone } from '../couverture/carte-engine';
import { QosChoro, Zone } from '../couverture/qos-choro';
import { CLASSE_COUL, CLASSE_LIB, Classe, Com, Eval, NIV_LIB, NivT, Repartition, Unite, chargerCommunes, evaluer, repartir } from '../couverture/qos-territoire';
import { MapPt, QosMap } from '../couverture/qos-map';
import { lireCsv } from '../couverture/qos-indicateurs';
import { IndDef, IND_NORME, Lecture, MODELE_CSV, SERVICES, SERVICE_LIB, Service, Test, chargerInd, lireTests, mesurer, sauverInd } from '../couverture/qos-indicateurs';

const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');
const dec = (n: number | null, u: string) => (n === null ? '—' : n.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + (u ? ' ' + u : ''));

/** Qualité de service des réseaux mobiles : indicateurs de l'annexe I de la Décision ARTP n°2021-002 calculés à partir des tests importés. */
@Component({
  selector: 'qos-qualite',
  imports: [FileDrop, OpBadge, QosMap, QosChoro],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">QoS / QoE — Qualité de service</div>
        <h1>Indicateurs de qualité de service</h1></div>
        <div class="tools"><button class="btn" type="button" (click)="modele()">Modèle de fichier</button><button class="btn" type="button" (click)="csv()" [disabled]="!lignes().length">Exporter (CSV)</button></div></header>

      <section class="card">
        <file-drop accept=".csv,.xls,.xlsx" [multiple]="false" [disabled]="busy()" titre="Déposez le fichier de tests" sousTitre="Un test par ligne : opérateur, technologie, service, résultat, durées, MOS, position." (picked)="lire($event)" />
        @if (erreur()) { <p class="err" role="alert">{{ erreur() }}</p> }
        @if (lec(); as l) { <p class="note">{{ fmt(tests().length) }} tests lus sur {{ fmt(l.lignes) }} lignes@if (l.ignorees) { ; {{ fmt(l.ignorees) }} ignorés (service, technologie ou opérateur non reconnu) }.</p> }
      </section>

      @if (tests().length) {
        <section class="card bar">
          <div class="chips" role="group" aria-label="Technologie">
            @for (t of techsDispo(); track t) { <button type="button" class="chip" [class.on]="tech() === t" (click)="tech.set(t)">{{ t }}</button> }
          </div>
          <div class="synth">
            <div><b>{{ conformes() }}</b><span>indicateurs conformes</span></div>
            <div><b class="ko">{{ nonConformes() }}</b><span>non conformes</span></div>
          </div>
        </section>

        @for (s of services(); track s.service) {
          <section class="card">
            <h3>{{ s.libelle }}</h3>
            <div class="tw"><table>
              <thead><tr><th>Opérateur</th>@for (d of s.defs; track d.id) { <th>{{ d.libelle }}<small>{{ d.sens === 'min' ? '≥' : d.strict ? '<' : '≤' }} {{ d.seuil }}{{ d.unite ? ' ' + d.unite : '' }}{{ d.delai ? ' · ' + d.delai + ' s' : '' }}</small></th> }<th class="r">Tests</th></tr></thead>
              <tbody>@for (r of s.rows; track r.op) {
                <tr><th scope="row"><op-badge [op]="r.op" /></th>
                  @for (c of r.cells; track c.id) { <td [class.ok]="c.val.ok === true" [class.ko]="c.val.ok === false">{{ dec(c.val.v, c.unite) }}</td> }
                  <td class="r">{{ fmt(r.n) }}</td></tr> }</tbody>
            </table></div>
          </section>
        }

        <section class="card">
          <h3>Qualité par territoire</h3>
          <div class="bar2">
            <div class="chips" role="group" aria-label="Niveau">@for (n of niveaux; track n) { <button type="button" class="chip" [class.on]="niv() === n" (click)="setNiv(n)">{{ nivLib[n] }}</button> }</div>
            <div class="chips" role="group" aria-label="Opérateur">@for (o of opsT(); track o) { <button type="button" class="chip" [class.on]="opSel() === o" (click)="opT.set(o)">{{ o }}</button> }</div>
          </div>
          @if (rep(); as r) {
            @if (r.hors) { <p class="note">{{ fmt(r.hors) }} tests sans position valide ou hors des limites administratives ne sont pas rattachés.</p> }
            <qos-choro [zones]="zones()" [legend]="legZ" [selection]="selT()" label="Qualité de service par territoire" (pick)="selT.set($event)" />
            <div class="tw"><table>
              <thead><tr><th>{{ nivLib[niv()] }}</th><th>Rattachement</th>@for (o of opsT(); track o) { <th>{{ o }}</th> }<th class="r">Tests</th></tr></thead>
              <tbody>@for (u of lignesT(); track u.cle) {
                <tr class="sel" [class.on]="selT() === u.cle" (click)="selT.set(u.cle)"><th scope="row">{{ u.nom }}</th><td>{{ u.parent }}</td>
                  @for (c of u.cells; track c.op) { <td><span class="cl" [style.background]="coul[c.e.classe]">{{ c.e.classe === 'nc' ? '—' : c.e.ok + '/' + c.e.total }}</span></td> }
                  <td class="r">{{ fmt(u.n) }}</td></tr> }</tbody>
            </table></div>
            @if (plusT() > 0) { <p class="note">{{ fmt(plusT()) }} autres unités non affichées ; affinez le niveau ou cliquez sur la carte.</p> }
            @if (fiche(); as f) {
              <div class="fiche"><h4>{{ f.u.nom }} · {{ opSel() }} {{ tech() }}</h4>
                <p class="note">{{ f.u.parent }} — <b [style.color]="coul[f.e.classe]">{{ lbl[f.e.classe] }}</b>@if (f.e.total) { ({{ f.e.ok }} indicateurs sur {{ f.e.total }}) } ; {{ fmt(f.e.n) }} tests.</p>
                @for (s of f.services; track s.libelle) {
                  <div class="tw"><table><thead><tr><th>{{ s.libelle }}</th><th>Seuil</th><th class="r">Valeur</th><th class="r">Tests</th></tr></thead>
                    <tbody>@for (i of s.lignes; track i.id) { <tr><td>{{ i.libelle }}</td><td>{{ i.seuil }}</td><td class="r" [class.ok]="i.ok === true" [class.ko]="i.ok === false">{{ dec(i.v, i.unite) }}</td><td class="r">{{ fmt(i.n) }}</td></tr> }</tbody></table></div> }
              </div>
            }
          } @else { <p class="note">Rattachement des tests aux territoires…</p> }
        </section>

        @if (points().length) {
          <section class="card"><h3>Position des tests</h3>
            <div class="chips">@for (s of servicesDispo(); track s) { <button type="button" class="chip" [class.on]="svc() === s" (click)="svc.set(s)">{{ lib[s] }}</button> }</div>
            <qos-map [points]="points()" [legend]="legende" label="Tests de qualité de service" />
          </section>
        }

        <details class="card opts"><summary>Seuils de la Décision n°2021-002</summary>
          <div class="grid">
            @for (d of defs(); track d.id) {
              <div class="sd"><span>{{ lib[d.service] }} — {{ d.libelle }}</span>
                <label>Seuil <input class="input" type="number" step="any" [value]="d.seuil" (change)="setSeuil(d.id, 'seuil', $any($event.target).value)" /> {{ d.unite }}</label>
                @if (d.delai) { <label>Délai <input class="input" type="number" step="any" [value]="d.delai" (change)="setSeuil(d.id, 'delai', $any($event.target).value)" /> s</label> }
              </div> }
          </div>
          <button class="btn sm" type="button" (click)="reset()">Valeurs de la norme</button>
        </details>
      }
    </div>
  `,
  styles: `
    .card { margin-bottom: 14px; } .err { color: #b42318; font-size: 13px; margin: 10px 0 0; } .note { margin: 10px 0 0; font-size: 13px; color: var(--ink-soft); }
    .bar { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; justify-content: space-between; } .chips { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; } .bar .chips { margin: 0; }
    .chip { border: 1px solid var(--line); background: var(--surface, #fff); border-radius: 999px; padding: 5px 12px; cursor: pointer; font: 600 13px var(--font-body, inherit); color: var(--ink-soft); } .chip.on { background: var(--navy-800, #0d2d61); color: #fff; border-color: var(--navy-800, #0d2d61); }
    .synth { display: flex; gap: 22px; } .synth div { display: grid; } .synth b { font-size: 22px; color: #1b6e3c; } .synth b.ko { color: #b42318; } .synth span { font-size: 12px; color: var(--ink-soft); }
    h3 { margin: 0 0 10px; font-size: 16px; } .tw { overflow-x: auto; } table { border-collapse: collapse; width: 100%; font-size: 13px; min-width: 620px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; } thead th { font-size: 12px; font-weight: 700; color: var(--ink-soft); } thead small { display: block; font-weight: 500; margin-top: 2px; } .r { text-align: right; }
    td.ok { background: #e6f5ec; color: #1b6e3c; font-weight: 600; } td.ko { background: #fde8e8; color: #b42318; font-weight: 600; }
    .bar2 { display: flex; flex-wrap: wrap; gap: 8px 18px; margin-bottom: 4px; } tr.sel { cursor: pointer; } tr.sel:hover, tr.sel.on { background: #eef3fb; }
    .cl { display: inline-block; min-width: 42px; text-align: center; padding: 2px 8px; border-radius: 999px; color: #fff; font-weight: 700; font-size: 12px; }
    .fiche { margin-top: 14px; border-top: 1px solid var(--line); padding-top: 12px; } .fiche table { table-layout: fixed; min-width: 0; margin-bottom: 8px; } .fiche th:first-child, .fiche td:first-child { width: 44%; } .fiche h4 { margin: 0 0 4px; font-size: 15px; }
    .opts summary { cursor: pointer; font-weight: 600; } .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; margin: 12px 0; } .sd { display: grid; gap: 6px; font-size: 13px; } .sd label { display: flex; align-items: center; gap: 8px; } .sd .input { width: 90px; }
  `,
})
export class QosQualite {
  protected readonly fmt = fmt; protected readonly dec = dec; protected readonly lib = SERVICE_LIB;
  protected readonly lec = garder<Lecture | null>('qual.lec', null);
  protected readonly tests = garder<Test[]>('qual.tests', []);
  protected readonly busy = signal(false);
  protected readonly erreur = garder('qual.erreur', '');
  protected readonly tech = garder('qual.tech', '4G');
  protected readonly svc = garder<Service>('qual.svc', 'VOIX');
  protected readonly defs = signal<IndDef[]>(chargerInd());
  private readonly ansd = inject(AnsdService);
  protected readonly niveaux: NivT[] = ['region', 'dept', 'commune', 'hex'];
  protected readonly nivLib = NIV_LIB; protected readonly coul = CLASSE_COUL; protected readonly lbl = CLASSE_LIB;
  protected readonly legZ = (['succes', 'partiel', 'echec', 'nc'] as Classe[]).map((c) => ({ c: CLASSE_COUL[c], l: CLASSE_LIB[c] }));
  protected readonly niv = garder<NivT>('qual.niv', 'commune');
  protected readonly opT = garder('qual.opT', '');
  protected readonly selT = garder<string | null>('qual.selT', null);
  protected readonly rep = garder<Repartition | null>('qual.rep', null);
  private readonly coms = garder<Com[]>('qual.coms', []);
  protected readonly opsT = computed(() => (OPS as readonly string[]).filter((o) => this.tests().some((t) => t.op === o)).concat([...new Set(this.tests().map((t) => t.op))].filter((o) => !(OPS as readonly string[]).includes(o))));
  protected readonly opSel = computed(() => { const l = this.opsT(); return l.includes(this.opT()) ? this.opT() : (l[0] ?? ''); });
  protected setNiv(n: NivT) { this.niv.set(n); this.selT.set(null); }

  private readonly evals = computed(() => {
    const r = this.rep(); const m = new Map<string, Eval>(); if (!r) return m;
    const op = this.opSel(), tech = this.tech(), defs = this.defs(), minN = chargerSeuils().minN;
    for (const u of r[this.niv()].values()) m.set(u.cle, evaluer(u.tests.filter((t) => t.op === op), defs, tech, minN));
    return m;
  });
  protected readonly zones = computed<Zone[]>(() => {
    const r = this.rep(), n = this.niv(); if (!r) return [];
    const ev = this.evals(); const vide: Eval = { classe: 'nc', ok: 0, total: 0, n: 0 };
    const tip = (u: Unite | undefined, nom: string, e: Eval) => `${nom} — ${CLASSE_LIB[e.classe]}${e.total ? ` (${e.ok}/${e.total})` : ''} · ${e.n} tests`;
    if (n === 'hex') return [...r.hex.values()].map((u) => { const e = ev.get(u.cle) ?? vide; return { cle: u.cle, geom: { type: 'Polygon', coordinates: hexPolygone(u.cle) } as GeoJSON.Geometry, c: CLASSE_COUL[e.classe], tip: tip(u, u.nom, e) }; });
    return this.coms().map((c) => {
      const cle = n === 'commune' ? c.p.id : n === 'dept' ? c.p.r + '|' + c.p.d : c.p.r; const u = r[n].get(cle); const e = (u && ev.get(cle)) || vide;
      return { cle, geom: c.geom as GeoJSON.Geometry, c: CLASSE_COUL[e.classe], tip: tip(u, n === 'commune' ? c.p.c : n === 'dept' ? c.p.d : c.p.r, e) };
    });
  });
  private readonly tousT = computed(() => {
    const r = this.rep(); if (!r) return [];
    const ev = this.evals(), ops = this.opsT(), tech = this.tech(), defs = this.defs(), minN = chargerSeuils().minN, op = this.opSel();
    const ordre: Record<Classe, number> = { echec: 0, partiel: 1, succes: 2, nc: 3 };
    return [...r[this.niv()].values()].map((u) => ({ u, e: ev.get(u.cle)!, n: u.tests.filter((t) => t.tech === tech).length }))
      .filter((x) => x.n > 0).sort((a, b) => ordre[a.e.classe] - ordre[b.e.classe] || b.n - a.n)
      .map((x) => ({ cle: x.u.cle, nom: x.u.nom, parent: x.u.parent, n: x.n, cells: ops.map((o) => ({ op: o, e: o === op ? x.e : evaluer(x.u.tests.filter((t) => t.op === o), defs, tech, minN) })) }));
  });
  protected readonly lignesT = computed(() => this.tousT().slice(0, 200));
  protected readonly plusT = computed(() => Math.max(0, this.tousT().length - 200));
  protected readonly fiche = computed(() => {
    const r = this.rep(), k = this.selT(); if (!r || !k) return null;
    const u = r[this.niv()].get(k); if (!u) return null;
    const op = this.opSel(), tech = this.tech(); const ts = u.tests.filter((t) => t.op === op && t.tech === tech);
    const e = evaluer(ts, this.defs(), tech, chargerSeuils().minN);
    const services = SERVICES.map((sv) => ({ libelle: SERVICE_LIB[sv], lignes: this.defs().filter((d) => d.service === sv && d.techs.includes(tech)).map((d) => { const x = ts.filter((t) => t.service === sv); const v = mesurer(d, x); return { id: d.id, libelle: d.libelle, seuil: `${d.sens === 'min' ? '≥' : d.strict ? '<' : '≤'} ${d.seuil}${d.unite ? ' ' + d.unite : ''}${d.delai ? ' · ' + d.delai + ' s' : ''}`, v: v.v, ok: v.ok, n: v.n, unite: d.unite }; }).filter((l) => l.n > 0) })).filter((s) => s.lignes.length);
    return { u, e, services };
  });
  private async rattacher(tests: Test[]) {
    this.rep.set(null); this.selT.set(null);
    try {
      const cs = await chargerCommunes(); this.coms.set(cs);
      let urb: Set<string> | null = null; try { urb = cellulesUrbaines(await this.ansd.load()); } catch { /* grille de 5 km */ }
      this.rep.set(repartir(tests, cs, urb));
    } catch { this.rep.set(null); }
  }

  protected readonly legende = [{ c: '#2f9e6b', l: 'Réussi' }, { c: '#c8323a', l: 'Échec' }];

  protected readonly techsDispo = computed(() => [...new Set(this.tests().map((t) => t.tech))].sort());
  protected readonly servicesDispo = computed(() => SERVICES.filter((s) => this.tests().some((t) => t.service === s && t.lat !== null)));

  protected readonly services = computed(() => {
    const tech = this.tech(), all = this.tests().filter((t) => t.tech === tech), defs = this.defs();
    return SERVICES.map((service) => {
      const ds = defs.filter((d) => d.service === service && d.techs.includes(tech)); const ts = all.filter((t) => t.service === service);
      const ops = [...new Set(ts.map((t) => t.op))].sort((a, b) => (OPS as readonly string[]).indexOf(a) - (OPS as readonly string[]).indexOf(b));
      return { service, libelle: SERVICE_LIB[service], defs: ds, rows: ops.map((op) => { const o = ts.filter((t) => t.op === op); return { op, n: o.length, cells: ds.map((d) => ({ id: d.id, unite: d.unite, val: mesurer(d, o) })) }; }) };
    }).filter((s) => s.rows.length && s.defs.length);
  });
  protected readonly conformes = computed(() => this.services().reduce((a, s) => a + s.rows.reduce((b, r) => b + r.cells.filter((c) => c.val.ok === true).length, 0), 0));
  protected readonly nonConformes = computed(() => this.services().reduce((a, s) => a + s.rows.reduce((b, r) => b + r.cells.filter((c) => c.val.ok === false).length, 0), 0));

  protected readonly points = computed<MapPt[]>(() => {
    const s = this.svc(); const out: MapPt[] = [];
    for (const t of this.tests()) { if (t.service !== s || t.lat === null || t.lon === null || out.length >= 20000) continue; out.push({ lat: t.lat, lon: t.lon, c: t.res === 'OK' ? '#2f9e6b' : '#c8323a', r: 4, tip: `<div class="qp"><h4>${t.op} ${t.tech}</h4><p>${SERVICE_LIB[t.service]} · ${t.res === 'OK' ? 'Réussi' : t.res.toLowerCase()}</p>${t.d !== null ? `<p>${t.d} s</p>` : ''}</div>` }); }
    return out;
  });
  protected readonly lignes = computed(() => this.services().flatMap((s) => s.rows.flatMap((r) => r.cells.map((c) => { const d = this.defs().find((x) => x.id === c.id)!; return [this.tech(), r.op, s.libelle, d.libelle, d.seuil, d.delai ?? '', c.val.v ?? '', c.val.n, c.val.ok === null ? '' : c.val.ok ? 'Conforme' : 'Non conforme']; }))));

  protected async lire(files: File[]) {
    const f = files[0]; if (!f) return; this.busy.set(true); this.erreur.set('');
    try {
      let rows: Record<string, unknown>[];
      if (/\.(csv|txt)$/i.test(f.name)) rows = lireCsv(await f.text());
      else { const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }); rows = wb.SheetNames.flatMap((n) => XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[n], { defval: null, raw: false })); }
      const l = lireTests(rows);
      if (l.manquantes.length) { this.erreur.set(`Colonnes absentes : ${l.manquantes.join(', ')}.`); this.lec.set(null); this.tests.set([]); }
      else if (!l.tests.length) { this.erreur.set('Aucun test exploitable dans le fichier.'); this.lec.set(l); this.tests.set([]); }
      else {
        this.lec.set(l); this.tests.set(l.tests); const t = [...new Set(l.tests.map((x) => x.tech))].sort(); if (!t.includes(this.tech())) this.tech.set(t.includes('4G') ? '4G' : t[0]);
        const s = SERVICES.find((x) => l.tests.some((t2) => t2.service === x && t2.lat !== null)); if (s) this.svc.set(s);
        audit('IMPORT', `Tests QoS — ${f.name}`); void this.rattacher(l.tests);
      }
    } catch { this.erreur.set('Fichier illisible.'); } finally { this.busy.set(false); }
  }

  protected setSeuil(id: string, champ: 'seuil' | 'delai', v: string) {
    const n = parseFloat(v.replace(',', '.')); if (!Number.isFinite(n) || n < 0) return;
    this.defs.update((l) => { const r = l.map((d) => (d.id === id ? { ...d, [champ]: n } : d)); sauverInd(r); return r; });
  }
  protected reset() { this.defs.set(IND_NORME.map((d) => ({ ...d }))); sauverInd(this.defs()); }

  private telecharger(nom: string, contenu: string) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + contenu], { type: 'text/csv;charset=utf-8' })); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  protected modele() { this.telecharger('modele-tests-qos.csv', MODELE_CSV); }
  protected csv() {
    const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`; const nom = `qualite-service-${new Date().toISOString().slice(0, 10)}.csv`;
    const tete = ['Technologie', 'Opérateur', 'Service', 'Indicateur', 'Seuil', 'Délai (s)', 'Valeur', 'Tests', 'Conformité'];
    this.telecharger(nom, [tete, ...this.lignes()].map((r) => r.map(q).join(';')).join('\n')); audit('EXPORT', nom);
  }
  protected readonly couleurs = OP_COLOR;
}
