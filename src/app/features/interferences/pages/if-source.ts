import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, signal, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { ajouterExportCarte } from '../../../core/map-export';
import { Brouilleur, brouilleurs, Cand } from '../engine/brouilleurs';
import { cap, cardinal, dist, heatRgba, localiser, DEFAUT } from '../engine/source-locator';
import { parseYas, YasData } from '../engine/yas-parser';
import { parseCoord } from '../engine/geo';
import { anneauxDans } from '../engine/terre';
import { chargerAnsd } from '../engine/ansd-densite';
import { audit } from '../../../core/audit.service';

const km = (m: number) => (m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m) + ' m');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const PCOL = { P1: '#d4202c', P2: '#ee8a2c', P3: '#e0b020' } as const;
const TCOL: Record<string, string> = { U900: '#e0521e', U2100: '#1e78d6' };
type Sel = { k: 'zone' | 'site' | 'cell' | 'src'; v: string | number } | null;

function secteur(lat: number, lon: number, az: number, r: number, ouv = 60): L.LatLngTuple[] {
  const pts: L.LatLngTuple[] = [[lat, lon]];
  for (let a = az - ouv / 2; a <= az + ouv / 2 + 0.1; a += 5) {
    const t = (a * Math.PI) / 180;
    pts.push([lat + (Math.cos(t) * r) / 110574, lon + (Math.sin(t) * r) / (111320 * Math.cos((lat * Math.PI) / 180))]);
  }
  return pts;
}

/** Localisation des brouilleurs à partir du fichier des cellules perturbées d'un opérateur. */
@Component({
  selector: 'if-source',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!data()) {
      <div class="page">
        <header class="page-head"><div>
          <div class="eyebrow">Analyse du spectre · Localisation</div>
          <h1>Localisation des équipements brouilleurs</h1>
          <p>Importez le fichier de l’opérateur (cellules perturbées, azimuts, bruit montant) : l’application estime, pour chaque cellule, où se trouve le brouilleur probable et vous guide jusqu’à lui.</p>
        </div></header>
        <div class="card drop" [class.over]="over()" (dragover)="$event.preventDefault(); over.set(true)" (dragleave)="over.set(false)" (drop)="drop($event)">
          <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><path d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v4h16v-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <h3>Déposez le fichier Excel de l’opérateur</h3>
          <p class="muted">Colonnes reconnues : CELL ID, SITE ID, TECHNO, longitude, latitude, AZIMUT et le RSSI UL (colonnes de dates ou « RSSI UL moy. »). Plusieurs feuilles sont fusionnées automatiquement.</p>
          <label class="btn primary">Choisir un fichier<input type="file" accept=".xlsx,.xls" hidden (change)="pick($event)" /></label>
          @if (err()) { <p class="err" role="alert">{{ err() }}</p> }
        </div>
      </div>
    } @else {
      <div class="wrap">
        <div class="bar card">
          <span><b>{{ data()!.cells.length }}</b> cellules · <b>{{ nSites() }}</b> sites · <b>{{ br().sources.length }}</b> brouilleurs probables{{ data()!.periode ? ' · ' + data()!.periode : '' }}</span>
          <span class="sep"></span>
          @for (t of technos(); track t) { <button type="button" class="chip" role="switch" [attr.aria-checked]="tech().has(t)" [class.on]="tech().has(t)" (click)="toggleTech(t)">{{ t }}</button> }
          <span class="sep"></span>
          <button type="button" class="chip" role="switch" [attr.aria-checked]="ly().heat" [class.on]="ly().heat" (click)="lay('heat')">Densité</button>
          <button type="button" class="chip" role="switch" [attr.aria-checked]="ly().zones" [class.on]="ly().zones" (click)="lay('zones')">Zones</button>
          <button type="button" class="chip" role="switch" [attr.aria-checked]="ly().sites" [class.on]="ly().sites" (click)="lay('sites')">Stations</button>
          <button type="button" class="chip" role="switch" [attr.aria-checked]="ly().tous" [class.on]="ly().tous" (click)="lay('tous')">Tous les brouilleurs</button>
          <span class="grow"></span>
          <button type="button" class="btn" (click)="panel.set(!panel())">{{ panel() ? 'Agrandir la carte' : 'Afficher le panneau' }}</button>
          <button type="button" class="btn" (click)="csv()">Exporter (CSV)</button>
          <button type="button" class="btn" (click)="reset()">Autre fichier</button>
        </div>

        <div class="grid2" [class.full]="!panel()">
          <div class="mapbox card"><div #host class="map" role="application" aria-label="Carte de localisation des brouilleurs"></div></div>
          @if (panel()) {
          <aside class="side">
            <section class="card">
              <h3>Ma position</h3>
              <div class="row">
                <button type="button" class="btn" [class.primary]="!watching()" (click)="toggleGps()">{{ watching() ? 'Arrêter le GPS' : 'Activer le GPS' }}</button>
                <input class="select" placeholder="ou : 14.7433, -17.4725" [value]="manuel()" (input)="manuel.set($any($event.target).value)" (keydown.enter)="setManuel()" aria-label="Position saisie" />
                <button type="button" class="btn" (click)="setManuel()">OK</button>
              </div>
              @if (gpsErr()) { <p class="err small">{{ gpsErr() }}</p> }
              @if (me(); as m) { <p class="small muted">{{ m[0].toFixed(5) }}, {{ m[1].toFixed(5) }}{{ acc() ? ' · ± ' + acc() + ' m' : '' }}</p> }
              @if (guide(); as g) {
                <div class="guide">
                  <span>{{ g.nom }}<br /><b>{{ g.d }}</b> · cap <b>{{ g.cap }}° ({{ g.card }})</b></span>
                  <svg viewBox="-20 -20 40 40" width="46" height="46" aria-hidden="true"><circle r="18" fill="none" stroke="#9db4d4"/><g [style.transform]="'rotate(' + g.cap + 'deg)'"><path d="M0-15l6 20-6-5-6 5z" fill="#d4202c"/></g></svg>
                </div>
              }
            </section>

            <section class="card">
              <h3>1 · Choisir où chercher</h3>
              <div class="row">
                @for (o of statuts; track o[0]) { <button type="button" class="chip" [class.on]="statut() === o[0]" (click)="statut.set(o[0])">{{ o[1] }}</button> }
              </div>
              <label class="lbl">Zone de recherche
                <select class="select" [value]="zoneCtx() ?? ''" (change)="onZone($any($event.target).value)">
                  <option value="">— choisir une zone —</option>
                  @for (z of res().zones; track z.rang) { <option [value]="z.rang">Z{{ z.rang < 10 ? '0' : '' }}{{ z.rang }} · {{ z.priorite }} · {{ z.sites }} sites</option> }
                </select>
              </label>
              <label class="lbl">Station
                <select class="select" [value]="curSite()" (change)="onSite($any($event.target).value)">
                  <option value="">— choisir une station —</option>
                  @for (t of siteOptions(); track t) { <option [value]="t">{{ t }}</option> }
                </select>
              </label>
              <label class="lbl">Cellule {{ statut() === 'bloquees' ? 'bloquée' : statut() === 'interferees' ? 'interférée' : 'interférée ou bloquée' }} ({{ cellOptions().length }})
                <select class="select" [value]="sel()?.k === 'cell' ? sel()!.v : ''" (change)="onCell($any($event.target).value)">
                  <option value="">— choisir une cellule —</option>
                  @for (c of cellOptions(); track c.id) { <option [value]="c.id">{{ c.id }} · {{ c.techno }} · {{ c.azimut }}°{{ c.bloquee ? ' · bloquée' : '' }}</option> }
                </select>
              </label>
              @if (statut() === 'bloquees' && !cellOptions().length) { <p class="small muted">Aucune cellule n'est marquée « bloquée » dans ce fichier (colonne Statut). Le fichier de l'opérateur doit l'indiquer.</p> }
              <div class="row">
                <input class="select" placeholder="ou saisir un identifiant (DK1004)" [value]="q()" (input)="q.set($any($event.target).value)" (keydown.enter)="search()" aria-label="Recherche" />
                <button type="button" class="btn" (click)="search()">OK</button>
              </div>
              @if (qErr()) { <p class="err small">{{ qErr() }}</p> }
              @if (sel() || zoneCtx() !== null) { <button type="button" class="btn" (click)="zoneCtx.set(null); sel.set(null)">← Tout désélectionner</button> }
              @else { <p class="small muted">La carte reste vide tant que vous n'avez rien choisi : les brouilleurs probables s'affichent automatiquement pour la zone, la station ou la cellule sélectionnée.</p> }
            </section>

            @switch (sel()?.k) {
              @case ('zone') {
                <section class="card">
                  <h3>Zone Z{{ zNum() }} · {{ zone()!.priorite }}</h3>
                  <p class="small muted">Brouilleurs probables à moins de 1,2 km du centre ({{ zone()!.sites }} sites perturbés dans la zone). Cliquez sur un brouilleur pour voir les cellules concernées.</p>
                  @for (b of zoneSrc(); track b.id) { <ng-container *ngTemplateOutlet="srcRow; context: { b: b }" /> } @empty { <p class="small muted">Aucun brouilleur estimé dans cette zone.</p> }
                </section>
              }
              @case ('site') {
                <section class="card">
                  <h3>Station {{ sel()!.v }}</h3>
                  <p class="small muted">Cellules perturbées et leurs azimuts. Cliquez sur une cellule pour chercher son brouilleur.</p>
                  <div class="tw"><table>
                    <thead><tr><th>Cellule</th><th>Techno</th><th>Azimut</th><th>RSSI</th></tr></thead>
                    <tbody>@for (c of siteCells(); track c.id) { <tr class="clk" (click)="sel.set({ k: 'cell', v: c.id })"><td>{{ c.id }}{{ c.bloquee ? ' 🔒' : '' }}</td><td><i class="tdot" [style.background]="tc(c.techno)"></i>{{ c.techno }}</td><td>{{ c.azimut }}° {{ card(c.azimut ?? 0) }}</td><td>{{ c.rssi !== null ? c.rssi!.toFixed(1) : '—' }}</td></tr> }</tbody>
                  </table></div>
                </section>
              }
              @case ('cell') {
                <section class="card">
                  <h3>Cellule {{ sel()!.v }}</h3>
                  @if (cell(); as c) {
                    <p class="small">Site {{ c.site }} · {{ c.techno }} · azimut <b>{{ c.azimut }}° ({{ card(c.azimut ?? 0) }})</b> · RSSI UL {{ c.rssi !== null ? c.rssi!.toFixed(1) + ' dBm' : '—' }}</p>
                  }
                  <p class="small muted">Brouilleur(s) probable(s) dans le sens de l’azimut :</p>
                  @for (k of cellCands(); track $index) {
                    <div class="src" (click)="goCand(k)" (keydown.enter)="goCand(k)" tabindex="0">
                      <span class="bd">{{ $index + 1 }}</span>
                      <span class="grow">à ≈ <b>{{ km(k.d) }}</b> du site · {{ k.appui ? k.appui + ' autre(s) site(s) concordant(s)' : 'estimé par le niveau seul' }}</span>
                    </div>
                  } @empty { <p class="small muted">Aucune position plausible sur terre dans le sens de l’azimut (secteur tourné vers la mer) ou niveau inexploitable.</p> }
                </section>
              }
              @case ('src') {
                <section class="card">
                  <h3>Brouilleur probable n° {{ src()?.rang }} <span class="pr" [style.background]="pc(src()!.priorite)">{{ src()!.priorite }}</span></h3>
                  @if (src(); as b) {
                    <p class="small"><b>{{ b.lat.toFixed(5) }}, {{ b.lon.toFixed(5) }}</b> · zone de recherche ≈ {{ b.rayon }} m · confiance {{ b.confiance }}</p>
                    <p class="small muted">Perturbe {{ b.cells.length }} cellule(s) de {{ b.sites.length }} site(s). Plusieurs brouilleurs peuvent coexister : ce point explique les cellules ci-dessous.</p>
                    <div class="tw"><table>
                      <thead><tr><th>Cellule</th><th>Techno</th><th>Azimut</th><th>RSSI</th><th>Dist.</th></tr></thead>
                      <tbody>@for (c of b.cells; track c.cell) { <tr class="clk" (click)="sel.set({ k: 'cell', v: c.cell })"><td>{{ c.cell }}{{ c.bloquee ? ' 🔒' : '' }}</td><td>{{ c.techno }}</td><td>{{ c.azimut }}°</td><td>{{ c.rssi !== null ? c.rssi!.toFixed(1) : '—' }}</td><td>{{ km(c.d) }}</td></tr> }</tbody>
                    </table></div>
                  }
                </section>
              }
              @default {
                <section class="card">
                  <details>
                  <summary><b>Classement des zones</b> <span class="muted small">(optionnel)</span></summary>
                  <ol class="zl">
                    @for (z of res().zones; track z.rang) {
                      <li (click)="pickZone(z.rang)" (keydown.enter)="pickZone(z.rang)" tabindex="0">
                        <span class="pr" [style.background]="pc(z.priorite)">{{ z.priorite }}</span><b>Z{{ z.rang < 10 ? '0' : '' }}{{ z.rang }}</b>
                        <span class="grow">{{ z.sites }} sites · {{ z.cellules }} cell.{{ z.bloquees ? ' · ' + z.bloquees + ' bloquée(s)' : '' }}</span>
                        <span class="muted">{{ z.rssiMax !== null ? z.rssiMax!.toFixed(0) + ' dBm' : '' }}</span>
                      </li>
                    }
                  </ol>
                  </details>
                </section>
              }
            }

          </aside>
          }
        </div>
      </div>
    }

    <ng-template #srcRow let-b="b">
      <div class="src" (click)="sel.set({ k: 'src', v: b.id })" (keydown.enter)="sel.set({ k: 'src', v: b.id })" tabindex="0">
        <span class="bd">{{ b.rang }}</span>
        <span class="grow"><b>{{ b.cells.length }}</b> cellule(s) · {{ b.sites.length }} site(s) · confiance {{ b.confiance }}</span>
        @if (me()) { <span class="muted small">{{ km(dm(b)) }}</span> }
      </div>
    </ng-template>
  `,
  styles: `
    .drop { text-align: center; padding: 48px 24px; border: 2px dashed #9db4d4; display: grid; gap: 12px; justify-items: center; color: #0d2d61; }
    .drop.over { background: #eef5ff; } .drop p { max-width: 560px; margin: 0; }
    .wrap { padding: 12px 16px 16px; display: grid; gap: 10px; }
    .bar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; padding: 10px 14px; font-size: 13px; } .sep { width: 1px; height: 22px; background: var(--line); } .grow { flex: 1; }
    .chip { border: 1px solid var(--line); background: var(--surface); border-radius: 999px; padding: 5px 12px; cursor: pointer; font: 600 12.5px var(--font-body); color: var(--ink-soft); }
    .chip.on { background: var(--navy-800); color: #fff; border-color: var(--navy-800); }
    .lbl { display: grid; gap: 4px; font-size: 12px; color: var(--ink-soft); margin: 6px 0; } .lbl .select { width: 100%; }
    .num { width: 78px; } .err { color: #c8202b; } .small { font-size: 12px; margin: 4px 0; } .muted { color: var(--ink-soft); }
    .grid2 { display: grid; grid-template-columns: minmax(0, 1fr) 390px; gap: 12px; align-items: start; } .grid2.full { grid-template-columns: 1fr; }
    .mapbox { padding: 6px; height: max(680px, calc(100vh - 150px)); position: sticky; top: 8px; } .map { height: 100%; border-radius: 12px; background: #dfe9f7; z-index: 0; }
    .side { display: grid; gap: 12px; max-height: max(680px, calc(100vh - 150px)); overflow-y: auto; padding-right: 2px; align-content: start; } .side h3 { margin: 0 0 6px; font-size: 15px; color: #0d2d61; }
    .row { display: flex; gap: 8px; align-items: center; margin: 6px 0; flex-wrap: wrap; } .row .select { flex: 1; min-width: 120px; } .row .num { flex: 0 0 90px; min-width: 0; }
    .guide { display: flex; align-items: center; justify-content: space-between; gap: 10px; background: #eef5ff; border-radius: 12px; padding: 10px 14px; font-size: 13.5px; } .guide g { transition: transform .3s; }
    .rel { display: flex; justify-content: space-between; font-size: 12px; padding: 5px 0; border-bottom: 1px solid var(--line); } .x { border: 0; background: none; font-size: 18px; cursor: pointer; color: #c8202b; }
    .zl { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 2px; max-height: 360px; overflow: auto; }
    .zl li { display: flex; gap: 8px; align-items: center; padding: 6px 8px; border-radius: 8px; cursor: pointer; font-size: 12.5px; } .zl li:hover { background: #f1f5fb; }
    .pr { color: #fff; font: 700 11px var(--font-body); border-radius: 6px; padding: 2px 6px; }
    .src { display: flex; gap: 8px; align-items: center; padding: 7px 8px; border-radius: 8px; cursor: pointer; font-size: 12.5px; border-bottom: 1px solid var(--line); } .src:hover { background: #fdeeee; }
    .bd { width: 22px; height: 22px; border-radius: 50%; background: #d4202c; color: #fff; display: grid; place-items: center; font: 700 11px var(--font-body); flex: none; }
    .tw { max-height: 300px; overflow: auto; } table { width: 100%; border-collapse: collapse; font-size: 12px; } th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid var(--line); } th { color: var(--ink-soft); font-weight: 600; }
    .clk { cursor: pointer; } .clk:hover { background: #eef5ff; } .tdot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; }
    :host ::ng-deep .zmk { width: 24px; height: 24px; border-radius: 50%; color: #fff; font: 700 10.5px var(--font-body); display: grid; place-items: center; border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,.45); opacity: .92; }
    :host ::ng-deep .bj { position: relative; width: 20px; height: 20px; } :host ::ng-deep .bj b { position: absolute; inset: 2px; border-radius: 50%; background: #e0222e; border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,.5); color: #fff; font: 700 9px var(--font-body); display: grid; place-items: center; }
    :host ::ng-deep .bj i { position: absolute; inset: -6px; border-radius: 50%; border: 2px solid rgba(224,34,46,.7); animation: bjp 2s ease-out infinite; } :host ::ng-deep .bj.sm b { inset: 5px; border-width: 1px; }
    @keyframes bjp { 0% { transform: scale(.4); opacity: .95; } 100% { transform: scale(1.6); opacity: 0; } }
    :host ::ng-deep .me { width: 16px; height: 16px; border-radius: 50%; background: #1c6fe0; border: 3px solid #fff; box-shadow: 0 0 0 4px rgba(28,111,224,.3); }
    @media (max-width: 1100px) { .grid2 { grid-template-columns: 1fr; } .mapbox { position: static; height: 560px; } .side { max-height: none; } }
  `,
  imports: [NgTemplateOutlet],
})
export class IfSource implements OnDestroy {
  protected readonly data = signal<YasData | null>(null);
  protected readonly err = signal('');
  protected readonly over = signal(false);
  protected readonly tech = signal<Set<string>>(new Set());
  protected readonly sel = signal<Sel>(null);
  protected readonly panel = signal(true);
  protected readonly ly = signal({ heat: false, zones: false, sites: false, tous: false });
  protected readonly statut = signal<'toutes' | 'bloquees' | 'interferees'>('toutes');
  protected readonly q = signal('');
  protected readonly qErr = signal('');
  protected readonly me = signal<[number, number] | null>(null);
  protected readonly acc = signal(0);
  protected readonly watching = signal(false);
  protected readonly gpsErr = signal('');
  protected readonly manuel = signal('');
  protected readonly km = km;
  protected readonly pc = (p: 'P1' | 'P2' | 'P3') => PCOL[p];
  protected readonly tc = (t: string) => TCOL[t] ?? '#555';
  protected readonly card = cardinal;

  protected readonly technos = computed(() => [...new Set((this.data()?.cells ?? []).map((c) => c.techno).filter(Boolean))].sort());
  protected readonly nSites = computed(() => new Set((this.data()?.cells ?? []).map((c) => c.site)).size);
  protected readonly cells = computed(() => (this.data()?.cells ?? []).filter((c) => !this.tech().size || this.tech().has(c.techno)));
  protected readonly ansdOk = signal(false); // densité par localité (ANSD) chargée : relance le calcul avec la pondération fine
  protected readonly res = computed(() => { this.ansdOk(); return localiser(this.cells(), DEFAUT, []); });
  protected readonly br = computed(() => { this.ansdOk(); return brouilleurs(this.cells(), DEFAUT, []); });
  private readonly cellMap = computed(() => new Map(this.cells().map((c) => [c.id, c])));

  protected readonly zone = computed(() => { const s = this.sel(); return s?.k === 'zone' ? this.res().zones.find((z) => z.rang === s.v) ?? null : null; });
  protected readonly zNum = computed(() => String(this.zone()?.rang ?? '').padStart(2, '0'));
  protected readonly zoneSrc = computed(() => {
    const z = this.zone();
    return z ? this.br().sources.filter((b) => dist([z.lat, z.lon], [b.lat, b.lon]) <= 1200) : [];
  });
  protected readonly src = computed<Brouilleur | null>(() => { const s = this.sel(); return s?.k === 'src' ? this.br().sources.find((b) => b.id === s.v) ?? null : null; });
  protected readonly cell = computed(() => { const s = this.sel(); return s?.k === 'cell' ? this.cellMap().get(String(s.v)) ?? null : null; });
  protected readonly cellCands = computed<Cand[]>(() => { const s = this.sel(); return s?.k === 'cell' ? this.br().parCellule.get(String(s.v)) ?? [] : []; });
  protected readonly siteCells = computed(() => { const s = this.sel(); return s?.k === 'site' ? this.cells().filter((c) => c.site === s.v) : []; });

  /** Cible du guidage : brouilleur choisi, premier candidat de la cellule, ou centre de zone. */
  private readonly cible = computed<{ nom: string; p: [number, number] } | null>(() => {
    const b = this.src(); if (b) return { nom: `Brouilleur n° ${b.rang}`, p: [b.lat, b.lon] };
    const k = this.cellCands()[0]; if (k) return { nom: `Brouilleur probable de ${this.sel()!.v}`, p: [k.lat, k.lon] };
    const z = this.zone(); if (z) return { nom: `Zone Z${this.zNum()}`, p: [z.lat, z.lon] };
    return null;
  });
  protected readonly guide = computed(() => {
    const m = this.me(), t = this.cible();
    if (!m || !t) return null;
    const c = Math.round(cap(m, t.p));
    return { nom: t.nom, d: km(dist(m, t.p)), cap: c, card: cardinal(c) };
  });

  private readonly host = viewChild<ElementRef<HTMLDivElement>>('host');
  private map: L.Map | null = null;
  private readonly base = L.layerGroup();
  private readonly ctx = L.layerGroup();
  private readonly meLayer = L.layerGroup();
  private heatOv: L.ImageOverlay | null = null;
  private watchId: number | null = null;
  private fitted = false;

  constructor() {
    void chargerAnsd().then(() => this.ansdOk.set(true));
    effect(() => {
      const el = this.host()?.nativeElement;
      if (el && !this.map) this.initMap(el);
      if (!el && this.map) { this.map.remove(); this.map = null; this.heatOv = null; this.fitted = false; }
    });
    effect(() => { this.res(); this.br(); this.ly(); if (this.map) this.drawBase(); });
    effect(() => { this.res(); this.br(); this.sel(); this.ly(); if (this.map) this.drawCtx(); });
    effect(() => { this.me(); this.acc(); this.cible(); if (this.map) this.drawMe(); });
    effect(() => { this.panel(); setTimeout(() => this.map?.invalidateSize(), 60); });
  }

  ngOnDestroy(): void { this.stopGps(); this.map?.remove(); }

  /** À appeler quand l'onglet redevient visible. */
  refresh(): void { setTimeout(() => this.map?.invalidateSize(), 60); }

  private initMap(el: HTMLDivElement): void {
    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { crossOrigin: true, maxZoom: 19, attribution: '© OpenStreetMap' });
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { crossOrigin: true, maxZoom: 18, attribution: 'Imagerie © Esri, Maxar' });
    const map = L.map(el, { layers: [osm] }).setView([14.72, -17.45], 12);
    ajouterExportCarte(map, 'localisation-brouilleurs');
    L.control.layers({ OpenStreetMap: osm, Satellite: sat }, undefined, { collapsed: true }).addTo(map);
    L.control.scale({ metric: true, imperial: false }).addTo(map);
    this.base.addTo(map); this.ctx.addTo(map); this.meLayer.addTo(map);
    this.map = map;
    setTimeout(() => map.invalidateSize(), 80);
    this.drawBase(); this.drawCtx(); this.drawMe();
  }

  private bj(b: { lat: number; lon: number }, label: string, small = false, pulse = true): L.Marker {
    const ic = L.divIcon({ className: '', html: `<div class="bj ${small ? 'sm' : ''}">${pulse ? '<i></i>' : ''}<b>${small ? '' : label}</b></div>`, iconSize: [20, 20], iconAnchor: [10, 10] });
    return L.marker([b.lat, b.lon], { icon: ic, riseOnHover: true });
  }

  private drawBase(): void {
    const map = this.map;
    if (!map) return;
    const { heat, zones } = this.res();
    const ly = this.ly();
    this.base.clearLayers();
    this.heatOv?.remove(); this.heatOv = null;
    if (ly.heat && heat.w) {
      const cv = document.createElement('canvas');
      cv.width = heat.w; cv.height = heat.h;
      const g = cv.getContext('2d');
      g?.putImageData(new ImageData(heatRgba(heat) as Uint8ClampedArray<ArrayBuffer>, heat.w, heat.h), 0, 0);
      if (g) {
        // la carte de chaleur ne couvre que la terre ferme
        const terre = anneauxDans(heat.latSud, heat.lon0, heat.lat0, heat.lonEst);
        if (terre.length) {
          g.globalCompositeOperation = 'destination-in';
          g.beginPath();
          for (const r of terre) r.forEach(([x, y], i) => { const px = ((x - heat.lon0) / (heat.lonEst - heat.lon0)) * heat.w, py = ((heat.lat0 - y) / (heat.lat0 - heat.latSud)) * heat.h; if (i) g.lineTo(px, py); else g.moveTo(px, py); });
          g.fill();
        }
      }
      this.heatOv = L.imageOverlay(cv.toDataURL(), [[heat.latSud, heat.lon0], [heat.lat0, heat.lonEst]], { opacity: 0.75, interactive: false }).addTo(map);
    }
    if (ly.sites) {
      const seen = new Set<string>();
      for (const c of this.cells()) {
        if (seen.has(c.site)) continue; seen.add(c.site);
        L.circleMarker([c.lat as number, c.lon as number], { radius: 4.5, color: '#fff', weight: 1.2, fillColor: '#0d2d61', fillOpacity: 0.95 })
          .on('click', () => this.sel.set({ k: 'site', v: c.site })).bindTooltip(esc(c.site)).addTo(this.base);
      }
    }
    if (ly.zones) {
      for (const z of zones.slice(0, 30)) {
        const ic = L.divIcon({ className: '', html: `<div class="zmk" style="background:${PCOL[z.priorite]}">Z${z.rang}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] });
        L.marker([z.lat, z.lon], { icon: ic }).on('click', () => this.pickZone(z.rang)).bindTooltip(`Zone ${z.rang} · ${z.priorite} · ${z.sites} sites`).addTo(this.base);
      }
    }
    if (ly.tous) for (const b of this.br().sources) this.bj(b, '', true, false).on('click', () => this.sel.set({ k: 'src', v: b.id })).bindTooltip(`Brouilleur n° ${b.rang} · ${b.cells.length} cellule(s)`).addTo(this.base);
    if (!this.fitted && zones.length) {
      map.fitBounds(L.latLngBounds(this.cells().map((c) => [c.lat as number, c.lon as number] as L.LatLngTuple)), { padding: [40, 40], maxZoom: 13 });
      this.fitted = true;
    }
  }

  private drawCtx(): void {
    const map = this.map;
    this.ctx.clearLayers();
    if (!map) return;
    const s = this.sel();
    if (!s) return;
    const link = (b: Brouilleur) => {
      for (const r of b.cells) {
        const c = this.cellMap().get(r.cell); if (!c) continue;
        L.polyline([[c.lat as number, c.lon as number], [b.lat, b.lon]], { color: '#d4202c', weight: 1.4, opacity: 0.6, dashArray: '4 4' }).addTo(this.ctx);
        L.polygon(secteur(c.lat as number, c.lon as number, c.azimut as number, 500), { color: TCOL[c.techno] ?? '#555', weight: 1, fillOpacity: 0.18 }).bindTooltip(`${esc(c.id)} · ${c.azimut}°`).addTo(this.ctx);
      }
    };
    if (s.k === 'zone') {
      const z = this.zone(); if (!z) return;
      L.circle([z.lat, z.lon], { radius: 1200, color: '#0d2d61', weight: 2, dashArray: '6 5', fillOpacity: 0.04 }).addTo(this.ctx);
      for (const b of this.zoneSrc()) this.bj(b, String(b.rang)).on('click', () => this.sel.set({ k: 'src', v: b.id })).bindTooltip(`Brouilleur n° ${b.rang} · ${b.cells.length} cellule(s)`).addTo(this.ctx);
      map.fitBounds(L.latLng(z.lat, z.lon).toBounds(2800), { padding: [20, 20] });
    } else if (s.k === 'src') {
      const b = this.src(); if (!b) return;
      L.circle([b.lat, b.lon], { radius: b.rayon, color: '#d4202c', weight: 2, dashArray: '5 4', fillColor: '#d4202c', fillOpacity: 0.1 }).addTo(this.ctx);
      link(b);
      this.bj(b, String(b.rang)).bindTooltip(`Brouilleur probable n° ${b.rang}`).addTo(this.ctx);
      map.fitBounds(L.latLngBounds([[b.lat, b.lon], ...b.cells.map((r) => { const c = this.cellMap().get(r.cell); return [c?.lat ?? b.lat, c?.lon ?? b.lon] as L.LatLngTuple; })]), { padding: [60, 60], maxZoom: 16 });
    } else if (s.k === 'site') {
      const cs = this.siteCells(); if (!cs.length) return;
      cs.forEach((c) => {
        L.polygon(secteur(c.lat as number, c.lon as number, c.azimut as number, 700), { color: TCOL[c.techno] ?? '#555', weight: 1.5, fillOpacity: 0.22 }).bindTooltip(`${esc(c.id)} · ${c.techno} · ${c.azimut}°`).on('click', () => this.sel.set({ k: 'cell', v: c.id })).addTo(this.ctx);
        for (const k of this.br().parCellule.get(c.id) ?? []) this.bj(k, '', true, false).bindTooltip(`Probable pour ${esc(c.id)} · ≈ ${km(k.d)}`).on('click', () => this.sel.set({ k: 'cell', v: c.id })).addTo(this.ctx);
      });
      map.setView([cs[0].lat as number, cs[0].lon as number], Math.max(map.getZoom(), 15));
    } else {
      const c = this.cell(); if (!c) return;
      const R = 2500;
      L.polygon(secteur(c.lat as number, c.lon as number, c.azimut as number, R, 40), { color: TCOL[c.techno] ?? '#555', weight: 1.5, dashArray: '4 4', fillOpacity: 0.1 }).addTo(this.ctx);
      const ks = this.cellCands();
      ks.forEach((k, i) => {
        L.polyline([[c.lat as number, c.lon as number], [k.lat, k.lon]], { color: '#d4202c', weight: 1.6, dashArray: '4 4' }).addTo(this.ctx);
        L.circle([k.lat, k.lon], { radius: Math.max(120, k.d * 0.25), color: '#d4202c', weight: 1.5, dashArray: '4 3', fillOpacity: 0.1 }).addTo(this.ctx);
        this.bj(k, String(i + 1)).bindTooltip(`Brouilleur probable ≈ ${km(k.d)} de ${esc(c.site)}`).addTo(this.ctx);
      });
      L.circleMarker([c.lat as number, c.lon as number], { radius: 7, color: '#fff', weight: 2, fillColor: TCOL[c.techno] ?? '#0d2d61', fillOpacity: 1 }).bindTooltip(`${esc(c.id)} · ${c.azimut}°`).addTo(this.ctx);
      map.fitBounds(L.latLngBounds([[c.lat as number, c.lon as number], ...ks.map((k) => [k.lat, k.lon] as L.LatLngTuple)]), { padding: [80, 80], maxZoom: 16 });
    }
  }

  private drawMe(): void {
    this.meLayer.clearLayers();
    const m = this.me();
    if (!m || !this.map) return;
    if (this.acc() > 0) L.circle(m, { radius: this.acc(), color: '#1c6fe0', weight: 1, fillOpacity: 0.08 }).addTo(this.meLayer);
    L.marker(m, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }), zIndexOffset: 2000 }).bindTooltip('Vous êtes ici').addTo(this.meLayer);
    const t = this.cible();
    if (t) L.polyline([m, t.p], { color: '#1c6fe0', weight: 3, opacity: 0.9 }).addTo(this.meLayer);
  }

  protected readonly statuts: ['toutes' | 'bloquees' | 'interferees', string][] = [['toutes', 'Toutes'], ['interferees', 'Interférées'], ['bloquees', 'Bloquées']];
  protected readonly curSite = computed(() => { const s = this.sel(); return s?.k === 'site' ? String(s.v) : s?.k === 'cell' ? this.cellMap().get(String(s.v))?.site ?? '' : ''; });
  /** Zone de recherche retenue : elle restreint les stations proposées. */
  protected readonly zoneCtx = signal<number | null>(null);
  private readonly zoneObj = computed(() => this.res().zones.find((z) => z.rang === this.zoneCtx()) ?? null);
  private readonly filtrees = computed(() => {
    const z = this.zoneObj();
    const sites = z ? new Set(z.sitesListe) : null;
    return this.cells().filter((c) => (this.statut() === 'toutes' || (this.statut() === 'bloquees' ? c.bloquee : !c.bloquee)) && (!sites || sites.has(c.site)));
  });
  protected readonly siteOptions = computed(() => [...new Set(this.filtrees().map((c) => c.site))].sort());
  protected readonly cellOptions = computed(() => {
    const st = this.curSite();
    return this.filtrees().filter((c) => !st || c.site === st).sort((a, b) => a.id.localeCompare(b.id));
  });
  protected onZone(v: string): void { this.zoneCtx.set(v ? +v : null); this.sel.set(v ? { k: 'zone', v: +v } : null); }
  protected onSite(v: string): void { this.sel.set(v ? { k: 'site', v } : this.zoneCtx() !== null ? { k: 'zone', v: this.zoneCtx() as number } : null); }
  protected onCell(v: string): void { this.sel.set(v ? { k: 'cell', v } : this.curSite() ? { k: 'site', v: this.curSite() } : null); }

  protected dm(b: Brouilleur): number { const m = this.me(); return m ? dist(m, [b.lat, b.lon]) : 0; }
  protected pickZone(r: number): void { this.zoneCtx.set(r); this.sel.set({ k: 'zone', v: r }); }
  protected goCand(k: Cand): void { this.map?.setView([k.lat, k.lon], 17, { animate: true }); }
  protected lay(k: 'heat' | 'zones' | 'sites' | 'tous'): void { this.ly.update((l) => ({ ...l, [k]: !l[k] })); }
  protected toggleTech(t: string): void {
    this.tech.update((s) => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; });
    this.sel.set(null); this.zoneCtx.set(null);
  }

  protected search(): void {
    const t = this.q().trim().toUpperCase();
    this.qErr.set('');
    if (!t) return;
    const c = this.cells().find((x) => x.id.toUpperCase() === t);
    if (c) { this.sel.set({ k: 'cell', v: c.id }); return; }
    const s = this.cells().find((x) => x.site.toUpperCase() === t);
    if (s) { this.sel.set({ k: 'site', v: s.site }); return; }
    this.qErr.set('Aucun site ou cellule ne porte cet identifiant.');
  }

  protected async pick(e: Event): Promise<void> { const f = (e.target as HTMLInputElement).files?.[0]; if (f) await this.load(f); }
  protected async drop(e: DragEvent): Promise<void> { e.preventDefault(); this.over.set(false); const f = e.dataTransfer?.files?.[0]; if (f) await this.load(f); }
  private async load(f: File): Promise<void> {
    this.err.set('');
    try {
      audit('IMPORT', f.name);
      const d = parseYas(await f.arrayBuffer());
      if (!d.cells.length) { this.err.set('Aucune cellule exploitable : il faut au minimum l’identifiant de cellule, la latitude, la longitude et l’azimut (sur la même feuille ou sur des feuilles liées par CELL ID).'); return; }
      this.fitted = false; this.sel.set(null); this.tech.set(new Set());
      this.data.set(d);
    } catch { this.err.set('Fichier illisible. Utilisez un classeur Excel (.xlsx).'); }
  }
  protected reset(): void { this.data.set(null); this.sel.set(null); }

  protected toggleGps(): void { if (this.watching()) this.stopGps(); else this.startGps(); }
  private startGps(): void {
    if (!('geolocation' in navigator)) { this.gpsErr.set('GPS indisponible sur cet appareil.'); return; }
    this.gpsErr.set(''); this.watching.set(true);
    this.watchId = navigator.geolocation.watchPosition(
      (p) => { this.me.set([p.coords.latitude, p.coords.longitude]); this.acc.set(Math.round(p.coords.accuracy)); },
      (e) => { this.gpsErr.set(e.code === 1 ? 'Autorisation refusée : saisissez la position à la main.' : 'Position indisponible.'); this.stopGps(); },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
  }
  private stopGps(): void { if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId); this.watchId = null; this.watching.set(false); }
  protected setManuel(): void {
    const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*[,;]\s*(-?\d+(?:[.,]\d+)?)\s*$/.exec(this.manuel());
    let la: number | null = null, lo: number | null = null;
    if (m) { la = parseCoord(m[1], 'lat').value; lo = parseCoord(m[2], 'lon').value; }
    if (la === null || lo === null) { this.gpsErr.set('Format non reconnu (ex. 14.7433, -17.4725).'); return; }
    this.gpsErr.set(''); this.stopGps();
    this.me.set([la, lo]); this.acc.set(0);
    this.map?.setView([la, lo], Math.max(this.map.getZoom(), 15));
  }

  protected csv(): void {
    const rows = [['N°', 'Priorité', 'Latitude', 'Longitude', 'Zone de recherche (m)', 'Confiance', 'Nb cellules', 'Cellules (azimut, RSSI)', 'Sites']];
    for (const b of this.br().sources) rows.push([String(b.rang), b.priorite, b.lat.toFixed(5), b.lon.toFixed(5), String(b.rayon), b.confiance, String(b.cells.length), b.cells.map((c) => `${c.cell} (${c.azimut}°, ${c.rssi?.toFixed(1) ?? '-'})`).join(' | '), b.sites.join(' ')]);
    const blob = new Blob(['﻿' + rows.map((r) => r.join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'brouilleurs-probables.csv'; audit('EXPORT', 'brouilleurs-probables.csv'); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}
