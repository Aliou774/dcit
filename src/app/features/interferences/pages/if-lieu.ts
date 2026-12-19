import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, signal, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { ajouterExportCarte } from '../../../core/map-export';
import { OpBadge } from '../../qos/couverture/op-badge';
import { audit } from '../../../core/audit.service';
import { LocProche, chargerAnsd, chercherLocalite } from '../engine/ansd-densite';
import { chargerBts } from '../engine/bts';
import { parseCoord } from '../engine/geo';
import { ResLieu, analyserLieu } from '../engine/lieu-signale';

const OPC: Record<string, string> = { Orange: '#f26b00', Yas: '#7a2aa5', Expresso: '#1c9a4a' };
const PCOL = { P1: '#d4202c', P2: '#ee8a2c', P3: '#e0b020' } as const;
const km = (m: number) => (m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m) + ' m');
const cap = (s: string) => s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase());
const card = (d: number) => ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(d / 45) % 8];

/** Brouillage signalé à un endroit précis, sans fichier de mesures : zone de recherche + sites BTS à interroger. */
@Component({
  selector: 'if-lieu',
  imports: [OpBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">Analyse du spectre · Lieu signalé</div>
        <h1>Localiser à partir d’un lieu signalé</h1>
        <p>Une interférence est signalée dans une localité, avec seulement des coordonnées ? Saisissez-les : l’application écarte la mer et les zones inhabitées (densité de population ANSD), délimite la zone de recherche et désigne les sites BTS des opérateurs dont il faut demander le bruit montant (RSSI UL) et les azimuts.</p>
      </div></header>

      <section class="card form">
        <div class="row">
          <div class="grow"><label for="loc">Localité signalée (recherche ANSD)</label>
            <input id="loc" class="input" placeholder="Ex. Kédougou, Mbour, Touba…" [value]="rech()" (input)="onRech($any($event.target).value)" autocomplete="off" />
            @if (sugg().length) { <ul class="sugg" role="listbox">@for (s of sugg(); track s.i) { <li><button type="button" (click)="choisir(s)">{{ cap(s.nom) }} <span class="muted small">— {{ cap(s.commune) }}, {{ cap(s.dept) }} · {{ s.pop.toLocaleString('fr-FR') }} hab.</span></button></li> }</ul> }</div>
        </div>
        <div class="row">
          <div><label for="la">Latitude</label><input id="la" class="input" placeholder="14.7167 ou 14°43'N" [value]="la()" (input)="la.set($any($event.target).value)" /></div>
          <div><label for="lo">Longitude</label><input id="lo" class="input" placeholder="-17.4677 ou 17°28'W" [value]="lo()" (input)="lo.set($any($event.target).value)" /></div>
          <div><label for="ra">Précision du lieu</label>
            <select id="ra" class="select" (change)="rayon.set(+$any($event.target).value)">
              @for (r of rayons; track r[0]) { <option [value]="r[0]" [selected]="r[0] === rayon()">{{ r[1] }}</option> }</select></div>
        </div>
        <div class="row"><span class="lbl">Opérateurs concernés</span>
          @for (o of opsAll; track o) { <label class="chk"><input type="checkbox" [checked]="ops().has(o)" (change)="toggleOp(o)" /> <op-badge [op]="o" /></label> }
          <span class="muted small">(aucun coché = tous)</span></div>
        <div class="row"><button class="btn primary" type="button" (click)="go()" [disabled]="!pret()">Analyser le lieu</button>
          @if (err()) { <span class="err" role="alert">{{ err() }}</span> }
          @if (!pret()) { <span class="muted small">Chargement des référentiels (ANSD, sites BTS)…</span> }</div>
      </section>

      @if (r(); as x) {
        @for (a of x.alertes; track a) { <p class="alerte" role="alert">⚠ {{ a }}</p> }
        <div class="cols">
          <section class="card"><h3>Carte</h3><div #host class="map" role="application" aria-label="Carte du lieu signalé"></div>
            <p class="muted small">Cercle rouge : zone de recherche. Points colorés : sites BTS (Orange, Yas, Expresso). Pastilles numérotées : zones où chercher la source (rouge = P1, orange = P2, jaune = P3), cercle pointillé = rayon de recherche.</p></section>
          <section class="card side">
            <h3>Zones de recherche prioritaires</h3>
            @if (!x.candidats.length) { <p class="muted">Aucune zone retenue (lieu en mer ou inhabité).</p> }
            @for (c of x.candidats; track c.rang) {
              <div class="cand"><span class="pc" [style.background]="pc[c.priorite]">{{ c.priorite }}</span>
                <div><b>Zone {{ c.rang }}</b> — {{ c.lat.toFixed(5) }}, {{ c.lon.toFixed(5) }}<br />
                  <span class="muted small">{{ c.pop.toLocaleString('fr-FR') }} hab. à 1,5 km · {{ c.localites.length ? cap(c.localites.join(', ')) : 'aucune localité proche' }}</span><br />
                  <span class="small">Sites à interroger : {{ noms(c) }}</span></div></div>
            }
            <h3>Habitants et localités ({{ km(x.rayon) }})</h3>
            <p class="small"><b>{{ x.popRayon.toLocaleString('fr-FR') }}</b> habitants dans la zone. Localités proches :</p>
            <ul class="lst">@for (l of x.localites.slice(0, 6); track l.i) { <li>{{ cap(l.nom) }} — {{ l.pop.toLocaleString('fr-FR') }} hab., à {{ km(l.d) }}</li> }</ul>
          </section>
        </div>
        <section class="card">
          <div class="head"><h3>Sites BTS à interroger ({{ x.sites.length }})</h3><button class="btn" type="button" (click)="csv()" [disabled]="!x.sites.length">Exporter (CSV)</button></div>
          <p class="muted small">Demandez à chaque opérateur, pour ces sites, le RSSI UL moyen par cellule et les azimuts : importez ensuite son fichier dans « Localiser un brouilleur (stations perturbées) » pour affiner.</p>
          <div class="tw"><table><thead><tr><th>Opérateur</th><th>Site</th><th>Région</th><th>Techno</th><th>Distance</th><th>Direction du lieu</th></tr></thead>
            <tbody>@for (s of x.sites.slice(0, 80); track $index) { <tr><td><op-badge [op]="s.op" /></td><th>{{ s.nom }}{{ s.id ? ' (' + s.id + ')' : '' }}</th><td>{{ s.region }}</td><td>{{ s.techs.join(' ') }}</td><td>{{ km(s.d) }}</td><td>{{ card(s.az) }} ({{ s.az.toFixed(0) }}°)</td></tr> }</tbody></table></div>
        </section>
      }
    </div>
  `,
  styles: `
    .card { margin-bottom: 14px; } .row { display: flex; flex-wrap: wrap; gap: 14px; align-items: end; margin-bottom: 10px; } .grow { flex: 1 1 320px; min-width: 0; position: relative; }
    label, .lbl { display: block; font-size: 12px; font-weight: 600; color: var(--ink-soft); margin-bottom: 4px; } .chk { display: inline-flex; gap: 6px; align-items: center; margin: 0; font-weight: 500; font-size: 13px; }
    .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 5px; } .err { color: #b42318; } .alerte { background: #fff4e5; border-left: 4px solid #d9731a; padding: 10px 14px; border-radius: 8px; margin: 0 0 12px; }
    .sugg { list-style: none; margin: 4px 0 0; padding: 4px; position: absolute; z-index: 5; left: 0; right: 0; background: var(--surface, #fff); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 8px 24px rgba(13,45,97,.18); max-height: 280px; overflow: auto; }
    .sugg button { width: 100%; text-align: left; border: 0; background: none; padding: 8px 10px; cursor: pointer; border-radius: 8px; font: inherit; } .sugg button:hover { background: #eef3fb; }
    .cols { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 14px; } @media (max-width: 1000px) { .cols { grid-template-columns: 1fr; } }
    .map { height: 460px; border-radius: 12px; overflow: hidden; } h3 { margin: 0 0 10px; font-size: 16px; } .head { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .cand { display: flex; gap: 10px; margin-bottom: 12px; align-items: flex-start; } .pc { color: #fff; font-weight: 800; font-size: 12px; padding: 4px 8px; border-radius: 8px; } .lst { margin: 0; padding-left: 18px; font-size: 13px; }
    .tw { overflow-x: auto; max-height: 460px; overflow-y: auto; } table { border-collapse: collapse; width: 100%; font-size: 13px; min-width: 640px; } th, td { border-bottom: 1px solid var(--line); padding: 6px 8px; text-align: left; } thead th { position: sticky; top: 0; background: #e6eefb; font-size: 12px; }
  `,
})
export class IfLieu implements OnDestroy {
  protected readonly opsAll = ['Orange', 'Yas', 'Expresso']; protected readonly opc = OPC; protected readonly pc = PCOL; protected readonly km = km; protected readonly cap = cap; protected readonly card = card;
  protected readonly rayons: [number, string][] = [[500, 'Précise (500 m)'], [1000, 'Quartier (1 km)'], [2000, 'Localité (2 km)'], [4000, 'Commune / incertaine (4 km)'], [8000, 'Très incertaine (8 km)']];
  protected readonly rech = signal(''); protected readonly sugg = signal<LocProche[]>([]);
  protected readonly la = signal(''); protected readonly lo = signal(''); protected readonly rayon = signal(2000);
  protected readonly ops = signal<Set<string>>(new Set());
  protected readonly err = signal(''); protected readonly r = signal<ResLieu | null>(null);
  protected readonly pret = signal(false);
  private readonly host = viewChild<ElementRef<HTMLDivElement>>('host');
  private map: L.Map | null = null;

  constructor() {
    void Promise.all([chargerAnsd(), chargerBts()]).then(() => this.pret.set(true));
  }
  ngOnDestroy() { this.map?.remove(); }

  protected onRech(v: string) { this.rech.set(v); this.sugg.set(chercherLocalite(v)); }
  protected choisir(s: LocProche) { this.rech.set(cap(s.nom)); this.sugg.set([]); this.la.set(s.lat.toFixed(6)); this.lo.set(s.lon.toFixed(6)); this.rayon.set(s.pop > 20000 ? 4000 : s.pop > 3000 ? 2000 : 1000); }
  protected toggleOp(o: string) { const s = new Set(this.ops()); if (!s.delete(o)) s.add(o); this.ops.set(s); }
  protected noms(c: { sites: { op: string; nom: string; d: number }[] }): string { return c.sites.slice(0, 4).map((s) => `${s.nom} (${s.op}, ${km(s.d)})`).join(' · ') || 'aucun'; }

  protected go() {
    const a = parseCoord(this.la(), 'lat'), b = parseCoord(this.lo(), 'lon');
    if (a.value === null || b.value === null) { this.err.set(a.value === null ? 'Latitude illisible.' : 'Longitude illisible.'); return; }
    // Sénégal : longitude ouest. Une longitude positive est presque toujours un oubli de signe.
    let lon = b.value; this.err.set('');
    if (lon > 0 && lon < 18 && a.value > 11 && a.value < 17) { lon = -lon; this.err.set('Longitude positive interprétée comme ouest (signe corrigé).'); }
    const res = analyserLieu(a.value, lon, this.rayon(), this.ops());
    this.r.set(res);
    setTimeout(() => this.draw(res), 50);
  }

  private draw(x: ResLieu) {
    const el = this.host()?.nativeElement; if (!el) return;
    this.map?.remove();
    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { crossOrigin: true, maxZoom: 19, attribution: '© OpenStreetMap' });
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { crossOrigin: true, maxZoom: 19, attribution: 'Imagerie © Esri' });
    const m = this.map = L.map(el, { layers: [osm] }).setView([x.lat, x.lon], 13);
    ajouterExportCarte(m, 'lieu-signale');
    L.control.layers({ OpenStreetMap: osm, Satellite: sat }).addTo(m); L.control.scale({ imperial: false }).addTo(m);
    const circ = L.circle([x.lat, x.lon], { radius: x.rayon, color: '#d4202c', weight: 2, fillOpacity: 0.06 }).addTo(m);
    L.marker([x.lat, x.lon], { zIndexOffset: 500, icon: L.divIcon({ className: '', html: '<div style="width:18px;height:18px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#0d2d61;border:2px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.5)"></div>', iconSize: [18, 18], iconAnchor: [9, 18] }) }).addTo(m).bindTooltip('Lieu signalé', { permanent: true, direction: 'bottom', offset: [0, 4] });
    for (const s of x.sites.slice(0, 300)) L.circleMarker([s.lat, s.lon], { radius: 5, color: '#fff', weight: 1, fillColor: OPC[s.op] ?? '#444', fillOpacity: 0.95 }).addTo(m).bindPopup(`<b>${s.nom}</b><br>${s.op} · ${s.techs.join(' ')}<br>${km(s.d)} du lieu`);
    for (const c of x.candidats) {
      const col = PCOL[c.priorite]; const r = Math.max(120, Math.min(450, x.rayon / 4));
      L.circle([c.lat, c.lon], { radius: r, color: col, weight: 2, dashArray: '6 4', fillColor: col, fillOpacity: 0.18 }).addTo(m);
      L.marker([c.lat, c.lon], { zIndexOffset: 1000, icon: L.divIcon({ className: '', html: `<div style="width:26px;height:26px;border-radius:50%;background:${col};color:#fff;font:800 12px sans-serif;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 0 0 4px ${col}55">${c.rang}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }) })
        .addTo(m).bindPopup(`<b>Zone ${c.rang} · ${c.priorite}</b> — source probable à rechercher<br>${c.pop.toLocaleString('fr-FR')} hab. à 1,5 km<br>${c.localites.map(cap).join(', ')}`);
    }
    m.fitBounds(circ.getBounds().pad(0.3));
  }

  protected csv() {
    const x = this.r(); if (!x) return; const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [['Opérateur', 'Site', 'ID', 'Région', 'Techno', 'Latitude', 'Longitude', 'Distance (m)', 'Direction du lieu (°)'], ...x.sites.map((s) => [s.op, s.nom, s.id, s.region, s.techs.join(' '), s.lat, s.lon, Math.round(s.d), Math.round(s.az)])];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(q).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `sites-a-interroger-${x.lat.toFixed(3)}_${x.lon.toFixed(3)}.csv`; audit('EXPORT', a.download); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}
