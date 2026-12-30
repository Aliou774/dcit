import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Couches, MlMap, cadrer, cercle, creerCarte, feat, quandPrete } from '../../../core/maplibre';
import { DmsInput } from '../../../core/dms-input';
import { ajouterExportCarte } from '../../../core/map-export';
import { Estimation, distM, estimer } from '../engine/rf-locate';
import { chargerReseau, localiserReleves } from '../engine/reseau-loc';
import { fmtDms, nearestZone, parseCoord } from '../engine/geo';
import { Releve } from '../engine/rf-locate';
import { EQUIP_SHORT, EquipType } from '../models';
import { Echantillon, seuilReussite } from '../engine/modele-ia';
import { ModeleIaService } from '../services/modele-ia.service';

const couleur = (t: number) => `hsl(${Math.round(220 - 220 * t)} 85% 48%)`;
const OPS = ['Orange', 'Yas', 'Expresso'];
const num = (v: string) => (v.trim() ? Number(v.replace(',', '.')) : NaN);

/** Capture du spectre de l'analyseur et de la position, puis estimation de l'emplacement de la source de brouillage. */
const SIGMA_RESEAU = 250; // incertitude (m) du réseau, mesurée sur le jeu de test

@Component({
  selector: 'if-releves',
  imports: [DmsInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card">
      <h3>Relevés de spectre et localisation de la source</h3>
      @if (retour(); as r) { <p class="retour" [class.ok]="r.ok" [class.err]="!r.ok" role="status">{{ r.texte }}</p> }

      <fieldset class="saisie">
        <legend>Relevé</legend>
        <div class="row">
          <div><label for="rl">Latitude</label><input id="rl" class="input" dms="lat" [value]="lat()" (input)="lat.set($any($event.target).value)" placeholder="14°43'26&quot;" /></div>
          <div><label for="ro">Longitude</label><input id="ro" class="input" dms="lon" [value]="lon()" (input)="lon.set($any($event.target).value)" placeholder="17°28'46&quot;" /></div>
          <div><label for="rn">Niveau (dBm)</label><input id="rn" class="input" inputmode="decimal" [value]="niveau()" (input)="niveau.set($any($event.target).value)" placeholder="-72,5" /></div>
          <div><label for="rf">Fréquence (MHz)</label><input id="rf" class="input" inputmode="decimal" [value]="freq()" (input)="freq.set($any($event.target).value)" placeholder="947,2" /></div>
        </div>
        <div class="row"><button class="btn" type="button" (click)="position()">Ma position</button>
          <button class="btn primary" type="button" (click)="ajouter()">Ajouter ce relevé</button>
          @if (err()) { <span class="err" role="alert">{{ err() }}</span> }</div>
      </fieldset>

      @if (releves().length) {
        <div class="tw"><table><thead><tr><th>N°</th><th>Latitude</th><th>Longitude</th><th>Niveau</th><th>Fréquence</th><th></th></tr></thead>
          <tbody>@for (r of releves(); track r.id; let i = $index) { <tr><td>{{ i + 1 }}</td><td>{{ dms(r.lat, 'lat') }}</td><td>{{ dms(r.lon, 'lon') }}</td><td><b>{{ r.niveau }} dBm</b></td><td>{{ r.freqMHz ? r.freqMHz + ' MHz' : '—' }}</td>
            <td><button class="btn sm ghost" type="button" (click)="retirer(r.id)" aria-label="Retirer ce relevé">Retirer</button></td></tr> }</tbody></table></div>
        <div class="row">
          @if (releves().length >= 3) { <button class="btn primary" type="button" (click)="estimer()">Estimer l’emplacement de la source</button> }
          @else { <span class="muted small">{{ releves().length }}/3 relevés minimum pour estimer</span> }
          <button class="btn ghost" type="button" (click)="effacer()">Effacer les relevés</button>
        </div>
      }

      @if (est(); as e) {
        <div class="res" [class.faible]="e.confiance === 'Faible'">
          <h4>Source estimée</h4>
          <p class="big">{{ dms(e.lat, 'lat') }} · {{ dms(e.lon, 'lon') }} <span class="muted small">({{ e.lat.toFixed(6) }}, {{ e.lon.toFixed(6) }})</span></p>
          <p>Rayon d’incertitude : <b>{{ e.rayon68 }} m</b> (68 % de probabilité), <b>{{ e.rayon95 }} m</b> (95 %). Confiance : <b>{{ e.confiance }}</b> ({{ e.scoreConfiance }} %). Exposant de propagation retenu : n = {{ e.n.toFixed(1) }}.</p>
          @for (a of e.avertissements; track a) { <p class="alerte" role="alert">⚠ {{ a }}</p> }
          @if (ligne(); as l) { <p class="big">À {{ l.dist }} m de la source · cap {{ l.cap }}° ({{ l.pt }})</p> }
          <div class="row"><button class="btn primary" type="button" (click)="tracer(e)">{{ ligne() ? 'Effacer la ligne' : 'Tracer la ligne vers la source' }}</button>
            </div>
        </div>

        <fieldset class="saisie">
          <legend>Source retrouvée</legend>
          <div class="row">
            <div><label for="fl">Latitude</label><input id="fl" class="input" dms="lat" [value]="fLat()" (input)="fLat.set($any($event.target).value)" placeholder="14°43'26&quot;" /></div>
            <div><label for="fo">Longitude</label><input id="fo" class="input" dms="lon" [value]="fLon()" (input)="fLon.set($any($event.target).value)" placeholder="17°28'46&quot;" /></div>
            <div><label for="fp">Puissance relevée (dBm)</label><input id="fp" class="input" inputmode="decimal" [value]="fPuis()" (input)="fPuis.set($any($event.target).value)" placeholder="-48" /></div>
            <div><label for="ff">Fréquence (MHz)</label><input id="ff" class="input" inputmode="decimal" [value]="fFreq()" (input)="fFreq.set($any($event.target).value)" placeholder="947,2" /></div>
          </div>
          <div class="row">
            <div><label for="ft">Équipement</label><select id="ft" class="select" [value]="fType()" (change)="fType.set($any($event.target).value)">@for (t of types; track t[0]) { <option [value]="t[0]" [selected]="t[0] === fType()">{{ t[1] }}</option> }</select></div>
            <div><label>Opérateur(s)</label><div class="chips">@for (o of ops; track o) { <button type="button" class="chip" role="checkbox" [attr.aria-checked]="fOps().includes(o)" [class.on]="fOps().includes(o)" (click)="basculerOp(o)">{{ o }}</button> }</div></div>
          </div>
          <div class="row"><button class="btn primary" type="button" (click)="apprendre()" [disabled]="occupe()">Apprendre</button></div>
        </fieldset>
      }
      @if (releves().length) { <div #host class="map" role="application" aria-label="Carte des relevés et de la source estimée"></div>
}
    </section>
  `,
  styles: `
    .input { width: 100%; box-sizing: border-box; }
    .card { margin-bottom: 14px; } h3 { margin: 0 0 8px; font-size: 16px; } h4 { margin: 0 0 6px; }
    label { display: block; font-size: 12px; font-weight: 600; color: var(--ink-soft); margin-bottom: 4px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 10px 0; } @media (max-width: 700px) { .grid2 { grid-template-columns: 1fr; } }
    .saisie { border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; margin: 8px 0 12px; } legend { font-weight: 700; padding: 0 6px; font-size: 13px; }
    .row { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; margin-bottom: 10px; } .row > div { flex: 1 1 150px; min-width: 0; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; } .chip { border: 1px solid var(--line); background: #fff; border-radius: 999px; padding: 6px 12px; cursor: pointer; font: inherit; } .chip.on { background: #0d2d61; color: #fff; border-color: #0d2d61; }
    .file { cursor: pointer; } .err { color: #b42318; } .ok { color: #1b6e3c; font-weight: 600; } .alerte { background: #fff4e5; border-left: 4px solid #d9731a; padding: 8px 12px; border-radius: 8px; margin: 8px 0; }
    .tr { margin: 6px 0 10px; } .tr svg { width: 100%; max-width: 560px; height: auto; background: #f3f7fd; border-radius: 10px; border: 1px solid var(--line); display: block; }
    .tw { overflow-x: auto; margin-bottom: 8px; } table { border-collapse: collapse; width: 100%; font-size: 13px; min-width: 560px; } th, td { border-bottom: 1px solid var(--line); padding: 6px 8px; text-align: left; } thead th { background: #e6eefb; font-size: 12px; }
    .act { white-space: nowrap; display: flex; gap: 6px; }
    .res { border: 1px solid #1f5fbf55; background: #f1f6ff; border-radius: 12px; padding: 12px 16px; margin: 10px 0; } .res.faible { background: #fff8ec; border-color: #d9731a66; } .big { font-size: 17px; font-weight: 700; margin: 4px 0 8px; }
    .map { height: 440px; border-radius: 12px; overflow: hidden; margin-top: 10px; }
  `,
})
export class IfReleves implements OnDestroy {
  private readonly ia = inject(ModeleIaService);
  protected readonly releves = signal<Releve[]>([]);
  protected readonly types = Object.entries(EQUIP_SHORT) as [EquipType, string][];
  protected readonly ops = OPS;
  protected readonly fLat = signal(''); protected readonly fLon = signal(''); protected readonly fPuis = signal(''); protected readonly fFreq = signal('');
  protected readonly fType = signal<EquipType>('REPETEUR_MOBILE'); protected readonly fOps = signal<string[]>([]);
  protected readonly occupe = signal(false);
  protected readonly retour = signal<{ ok: boolean; texte: string } | null>(null);
  protected readonly lat = signal(''); protected readonly lon = signal(''); protected readonly niveau = signal(''); protected readonly freq = signal('');
    protected readonly ligne = signal<{ lat: number; lon: number; dist: number; cap: number; pt: string } | null>(null);
  private watch: number | null = null;
  protected readonly err = signal('');
  protected readonly est = signal<Estimation | null>(null);
  private readonly host = viewChild<ElementRef<HTMLDivElement>>('host');
  private map: MlMap | null = null;
  private couches: Couches | null = null;

  constructor() {
    effect(() => { this.host(); this.releves(); this.est(); this.ligne(); untracked(() => setTimeout(() => this.dessiner(), 30)); });
  }
  ngOnDestroy() { this.arreterSuivi(); this.couches?.vider(); this.map?.remove(); }

  private arreterSuivi() { if (this.watch !== null) { navigator.geolocation.clearWatch(this.watch); this.watch = null; } }

  /** Trace une ligne de la position de l'agent vers la source estimée ; elle suit l'agent pendant son déplacement. */
  protected tracer(e: Estimation) {
    if (this.ligne()) { this.arreterSuivi(); this.ligne.set(null); return; }
    const maj = (lat: number, lon: number, pt: string) => {
      const dist = Math.round(distM(lat, lon, e.lat, e.lon));
      const cap = Math.round(((Math.atan2((e.lon - lon) * Math.cos(((lat + e.lat) / 2) * Math.PI / 180), e.lat - lat) * 180) / Math.PI + 360) % 360);
      this.ligne.set({ lat, lon, dist, cap, pt });
    };
    if (!navigator.geolocation) { const r = this.releves().at(-1)!; maj(r.lat, r.lon, 'dernier relevé'); return; }
    this.watch = navigator.geolocation.watchPosition(
      (p) => maj(p.coords.latitude, p.coords.longitude, 'votre position'),
      () => { this.arreterSuivi(); const r = this.releves().at(-1)!; maj(r.lat, r.lon, 'dernier relevé : position indisponible'); },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 });
  }

  protected dms(v: number, a: 'lat' | 'lon') { return fmtDms(v, a); }
  protected position() {
    if (!navigator.geolocation) { this.err.set('La géolocalisation n’est pas disponible sur cet appareil.'); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { this.lat.set(fmtDms(p.coords.latitude, 'lat').replace(/ [NS]$/, '')); this.lon.set(fmtDms(p.coords.longitude, 'lon').replace(/ [EO]$/, '')); this.err.set(''); },
      () => this.err.set('Position indisponible : autorisez la localisation ou saisissez les coordonnées.'), { enableHighAccuracy: true, timeout: 12000 });
  }

  protected ajouter() {
    const la = parseCoord(this.lat(), 'lat'), lo = parseCoord(this.lon(), 'lon'); const n = Number(this.niveau().replace(',', '.')); const f = this.freq() ? Number(this.freq().replace(',', '.')) : null;
    if (la.value === null || lo.value === null) { this.err.set('Renseignez la position du relevé (latitude et longitude).'); return; }
    if (!this.niveau().trim() || Number.isNaN(n)) { this.err.set('Renseignez le niveau relevé (dBm).'); return; }
    if (n > 20 || n < -160) { this.err.set('Niveau improbable : indiquez une valeur en dBm (par exemple -75).'); return; }
    const r: Releve = { id: Math.random().toString(36).slice(2, 8), lat: la.value, lon: lo.value, niveau: n, freqMHz: f, at: new Date().toISOString() };
    this.releves.update((l) => [...l, r]); this.est.set(null); this.retour.set(null); this.err.set('');
    this.niveau.set(''); this.lat.set(''); this.lon.set('');
  }
  protected retirer(id: string) { this.releves.update((l) => l.filter((r) => r.id !== id)); this.est.set(null); }
  protected effacer() { this.arreterSuivi(); this.ligne.set(null); this.releves.set([]); this.est.set(null); this.retour.set(null); this.viderSource(); }
  private viderSource() { this.fLat.set(''); this.fLon.set(''); this.fPuis.set(''); this.fFreq.set(''); this.fOps.set([]); this.fType.set('REPETEUR_MOBILE'); }
  protected basculerOp(o: string) { this.fOps.update((l) => (l.includes(o) ? l.filter((x) => x !== o) : [...l, o])); }

  protected async estimer() {
    const m = this.ia.modele();
    let reseau: { lat: number; lon: number; sigma: number } | null = null;
    try { const R = await chargerReseau('/model-releves.json'); const q = localiserReleves(R, this.releves()); if (q) reseau = { ...q, sigma: SIGMA_RESEAU }; } catch { /* sans réseau : estimation classique */ }
    const e = estimer(this.releves(), { params: m.params, prior: m.prior, reseau });
    this.est.set(e); if (!e) this.err.set('Estimation impossible avec ces relevés.');
  }

  /** Envoie à la mémoire de l'IA les relevés de la campagne, l'estimation faite et l'emplacement réel de la source. */
  protected async apprendre() {
    const e = this.est(); if (!e) return;
    const la = parseCoord(this.fLat(), 'lat').value, lo = parseCoord(this.fLon(), 'lon').value;
    if (la === null || lo === null) { this.retour.set({ ok: false, texte: 'Renseignez la position où la source a été trouvée.' }); return; }
    const p = num(this.fPuis()); const f = num(this.fFreq());
    if (!Number.isNaN(p) && (p > 20 || p < -160)) { this.retour.set({ ok: false, texte: 'Puissance improbable : indiquez une valeur en dBm.' }); return; }
    const ecart = Math.round(distM(e.lat, e.lon, la, lo));
    const ech: Echantillon = {
      id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36), at: new Date().toISOString(), lat: la, lon: lo,
      zone: nearestZone(la, lo)?.name ?? '', secteur: '', types: [this.fType()], freqMHz: Number.isNaN(f) ? [] : [f], operateurs: this.fOps(),
      puissanceDbm: Number.isNaN(p) ? null : p,
      releves: this.releves().map((r) => ({ id: r.id, lat: r.lat, lon: r.lon, niveau: r.niveau, freqMHz: r.freqMHz ?? null })),
      estime: { lat: e.lat, lon: e.lon, rayon68: e.rayon68 }, erreurM: ecart,
    };
    this.occupe.set(true);
    try {
      const m = await this.ia.apprendre(ech);
      const bon = ecart <= seuilReussite(e.rayon68);
      this.retour.set({ ok: true, texte: bon ? `Bien prédit : source à ${ecart} m de l’estimation. Taux de réussite : ${m.params.taux ?? 0} %.` : `Écart de ${ecart} m avec l’estimation : le modèle ajuste ses paramètres. Taux de réussite : ${m.params.taux ?? 0} %.` });
      this.arreterSuivi(); this.ligne.set(null); this.releves.set([]); this.est.set(null); this.viderSource();
    } catch (x) { this.retour.set({ ok: false, texte: x instanceof Error ? `Apprentissage impossible : ${x.message}` : 'Apprentissage impossible.' }); }
    this.occupe.set(false);
  }

  private dessiner() {
    const el = this.host()?.nativeElement;
    if (!el) { this.map?.remove(); this.map = null; this.couches = null; return; }
    const r = this.releves(); if (!r.length) return;
    if (this.map && this.map.getContainer() !== el) { this.map.remove(); this.map = null; this.couches = null; }
    if (!this.map) {
      this.map = creerCarte(el, { centre: [14.5, -14.5], zoom: 7 }); this.couches = new Couches(this.map, 'rl'); ajouterExportCarte(this.map, 'releves-spectre');
    }
    const m = this.map, cs = this.couches!;
    quandPrete(m, () => {
      cs.vider();
      const mn = Math.min(...r.map((x) => x.niveau)), mx = Math.max(...r.map((x) => x.niveau));
      const pts: [number, number][] = [];
      const rel = r.map((x) => { const t = mx === mn ? 0.5 : (x.niveau - mn) / (mx - mn); pts.push([x.lat, x.lon]); return feat({ type: 'Point', coordinates: [x.lon, x.lat] }, { c: couleur(t) }); });
      const e = this.est();
      if (e) {
        pts.push([e.lat, e.lon]);
        cs.polygones([feat({ type: 'Polygon', coordinates: cercle(e.lat, e.lon, e.rayon95) })], { fill: '#d4202c', fillOpacity: 0.04, line: '#d4202c', lineWidth: 1, dash: [5, 4] });
        cs.polygones([feat({ type: 'Polygon', coordinates: cercle(e.lat, e.lon, e.rayon68) })], { fill: '#d4202c', fillOpacity: 0.12, line: '#d4202c', lineWidth: 2 });
      }
      const li = this.ligne();
      if (li && e) { pts.push([li.lat, li.lon]); cs.lignes([feat({ type: 'LineString', coordinates: [[li.lon, li.lat], [e.lon, e.lat]] })], { color: '#0d2d61', width: 4, dash: [2.5, 2], cap: 'butt' }); }
      cs.points(rel, { radius: 9, color: ['get', 'c'], strokeWidth: 2, opacity: 0.95 });
      for (const x of r) cs.etiquette(x.lat, x.lon, `${x.niveau} dBm${x.freqMHz ? ' · ' + x.freqMHz + ' MHz' : ''}`, { ancre: 'haut', decal: [0, -12] });
      if (e) {
        const pt = document.createElement('div'); pt.style.cssText = 'width:22px;height:22px;border-radius:50%;background:#d4202c;border:3px solid #fff;box-shadow:0 0 0 4px #d4202c66';
        cs.repere(e.lat, e.lon, pt); cs.etiquette(e.lat, e.lon, 'Source estimée', { ancre: 'bas', decal: [0, 16] });
      }
      if (li && e) { cs.points([feat({ type: 'Point', coordinates: [li.lon, li.lat] })], { radius: 8, color: '#0d2d61', strokeWidth: 3, opacity: 1 }); cs.etiquette(li.lat, li.lon, `Vous · ${li.dist} m`, { ancre: 'gauche', decal: [-12, 0] }); }
      const bb = pts.length > 1 ? 0.4 : 0;
      cadrer(m, pts, { padding: 60 + bb * 40, maxZoom: 17, animer: false });
      m.resize();
    });
  }

}
