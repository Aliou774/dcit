import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild, Injectable, effect, untracked } from '@angular/core';
import { Libelle } from '../../../core/libelle.service';
import { audit } from '../../../core/audit.service';
import { AuthService } from '../../../core/auth.service';
import { opLogo } from '../../../core/op-badge';
import { Kpi } from '../../fh/poc/components/kpi';
import { BarChart, BarItem } from '../couverture/bar-chart';
import { FileDrop } from '../couverture/file-drop';
import { QosChoro, Zone, ZoneLeg } from '../couverture/qos-choro';
import { Com, chargerCommunes, communeDe } from '../couverture/qos-territoire';
import { OPS } from '../couverture/couv.models';
import { OpBadge } from '../couverture/op-badge';
import { MapPt, QosMap } from '../couverture/qos-map';
import { CARTES, Carte, Fic, LEG_DEFAUT, Legende, Mes, chargerLeg, classeDeb, classeTaux, facteurAuto, indicateur, libDeb, libTaux, mediane, resume, sauverLeg, webOk } from '../internet/internet.models';
import type { WOut } from '../internet/internet.worker';
import { CampInternet, InternetStore } from '../internet/internet.store';
import { QosQualite } from './qos-qualite';

const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');
const d1 = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Qualité de service — Internet mobile : navigation web, téléchargement, envoi et débits mesurés en drive test. */
const OP_BARRE: Record<string, string> = { Orange: '#ff7900', Yas: '#f5c400', Expresso: '#7b3fbf' };

@Injectable({ providedIn: 'root' })
export class InternetEtat {
  private readonly auth = inject(AuthService);
  private uid: string | null | undefined;
  constructor() {
    effect(() => {
      const u = this.auth.user()?.uid ?? null;
      if (this.uid !== undefined && u !== this.uid) this.reinit();
      this.uid = u;
    });
  }
  private reinit(): void {
    this.vue.set('internet'); this.fichiers.set([]); this.courante.set(null); this.busy.set(false); this.erreur.set(''); this.progres.set('');
    this.message.set(''); this.nomCamp.set(''); this.ouvF.set(false); this.ouvC.set(true); this.carte.set('web'); this.op.set(''); this.niv.set('national'); this.rech.set('');
  }
  readonly vue = signal<'internet' | 'appels'>('internet');
  readonly fichiers = signal<Fic[]>([]);
  readonly courante = signal<CampInternet | null>(null);
  readonly leg = signal<Legende>(chargerLeg());
  readonly unite = signal<'auto' | 'kbit' | 'mbit'>('auto');
  readonly busy = signal(false);
  readonly erreur = signal('');
  readonly progres = signal('');
  readonly message = signal('');
  readonly nomCamp = signal('');
  readonly ouvF = signal(false);
  readonly ouvC = signal(true);
  readonly carte = signal<Carte>('web');
  readonly op = signal('');
  readonly niv = signal<'national' | 'region' | 'dept' | 'commune'>('national');
  readonly rech = signal('');
}

@Component({
  selector: 'qos-internet',
  imports: [TitleCasePipe, FileDrop, OpBadge, QosMap, QosChoro, Kpi, BarChart, QosQualite],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="tabs" role="tablist">
        <button type="button" role="tab" class="tab" [class.on]="vue() === 'internet'" [attr.aria-selected]="vue() === 'internet'" (click)="vue.set('internet')">
          <span class="ti a"><svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="14" height="26" rx="3.5"/><path d="M13 7h6M14 14.2a3.2 3.2 0 0 1 4 0M11.6 11.4a6.8 6.8 0 0 1 8.8 0M15.4 17.4h1.2"/><path d="M13 24h6" opacity=".6"/></svg></span>
          <span class="tt"><b>Internet mobile</b><small>Navigation · Transferts · Débits</small></span></button>
        <button type="button" role="tab" class="tab" [class.on]="vue() === 'appels'" [attr.aria-selected]="vue() === 'appels'" (click)="vue.set('appels')">
          <span class="ti b"><svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 5h5l2 5-3 2a14 14 0 0 0 7.5 7.5l2-3 5 2v5a2.5 2.5 0 0 1-2.7 2.5C13 25.4 6.6 19 6 7.7A2.5 2.5 0 0 1 6.5 5z"/><path d="M19 4.5a8 8 0 0 1 8.5 8.5M19 8.5a4 4 0 0 1 4.5 4.5" opacity=".75"/></svg></span>
          <span class="tt"><b>Appels et SMS</b><small>Voix · SMS · OTT</small></span></button>
      </div>

      @if (vue() === 'appels') { <qos-qualite /> } @else {
        <section class="card">
          <file-drop #drop accept=".xls,.xlsx" [multiple]="true" [disabled]="busy()" titre="Déposez les fichiers de mesures QoS" sousTitre="Classeurs Excel avec les feuilles Web, Download et Upload. Plusieurs fichiers peuvent être importés ; les mesures s'ajoutent." (picked)="lire($event)" />
          @if (progres()) { <p class="note" role="status">{{ progres() }}</p> }
          @if (erreur()) { <p class="err" role="alert">{{ erreur() }}</p> }
          @if (fichiers().length) {
            <button type="button" class="lh" (click)="ouvF.set(!ouvF())" [attr.aria-expanded]="ouvF()">
              <b>Fichiers importés ({{ fichiers().length }}) — {{ fmt(mes().length) }} mesures</b>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" [class.up]="ouvF()"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
            @if (ouvF()) {
              <ul class="fl">
                @for (f of fichiers(); track f.cle) {
                  <li><b class="nm">{{ f.nom }}</b><span>{{ f.ops.join(', ') }}</span><span>Web {{ fmt(f.web) }} · Téléchargement {{ fmt(f.dl) }} · Envoi {{ fmt(f.ul) }}</span>
                    <button type="button" class="rm" (click)="retirer(f)" [attr.aria-label]="'Retirer ' + f.nom">✕</button></li>
                }
              </ul>
            }
            <div class="save">
              <button type="button" class="btn primary" (click)="enregistrer()" [disabled]="busy()">Enregistrer la campagne</button>
              @if (message()) { <span class="ok" role="status">{{ message() }}</span> }
            </div>
          }
        </section>

        @if (mes().length) {
          <details class="card opts">
            <summary>Légende</summary>
            <div class="optgrid">
              <div>
                <h4>Statuts</h4>
                <div class="leg-ed">
                  <label class="lc"><input type="color" [value]="leg().ok" (input)="maj({ ok: $any($event.target).value })" aria-label="Couleur succès" /> Succès</label>
                  <label class="lc"><input type="color" [value]="leg().ko" (input)="maj({ ko: $any($event.target).value })" aria-label="Couleur échec" /> Échec</label>
                  <label class="lc">Page chargée en moins de <input class="input num" type="number" min="1" step="1" [value]="leg().seuilWeb" (change)="majSeuil($any($event.target).value)" aria-label="Seuil de chargement" /> s</label>
                </div>
              </div>
              <div>
                <h4>Taux de réussite par territoire</h4>
                <div class="leg-ed">
                  <label class="lc"><input type="color" [value]="leg().cz[0]" (input)="majCz(0, $any($event.target).value)" aria-label="Couleur vert" /> Vert</label>
                  <label class="lc"><input type="color" [value]="leg().cz[1]" (input)="majCz(1, $any($event.target).value)" aria-label="Couleur jaune" /> Jaune</label>
                  <label class="lc"><input type="color" [value]="leg().cz[2]" (input)="majCz(2, $any($event.target).value)" aria-label="Couleur rouge" /> Rouge</label>
                  <div class="tx"><b>Navigation web</b><span>Vert ≥ <input class="input num" type="number" min="0" max="100" step="any" [value]="leg().tw[0]" (change)="majTaux('tw', 0, $any($event.target).value)" aria-label="Navigation web vert" /> %</span><span>Jaune ≥ <input class="input num" type="number" min="0" max="100" step="any" [value]="leg().tw[1]" (change)="majTaux('tw', 1, $any($event.target).value)" aria-label="Navigation web jaune" /> %</span></div>
                  <div class="tx"><b>Téléchargement et envoi</b><span>Vert ≥ <input class="input num" type="number" min="0" max="100" step="any" [value]="leg().tt[0]" (change)="majTaux('tt', 0, $any($event.target).value)" aria-label="Téléchargement et envoi vert" /> %</span><span>Jaune ≥ <input class="input num" type="number" min="0" max="100" step="any" [value]="leg().tt[1]" (change)="majTaux('tt', 1, $any($event.target).value)" aria-label="Téléchargement et envoi jaune" /> %</span></div>
                </div>
                @if (!tauxOk()) { <p class="err small" role="alert">Le seuil jaune doit être inférieur au seuil vert.</p> }
              </div>
              <div>
                <h4>Débits (Mbit/s)</h4>
                <div class="leg-ed">
                  @for (i of [0, 1, 2, 3]; track i) {
                    <label class="lc"><input type="color" [value]="leg().cdeb[i]" (input)="majCoul('cdeb', i, $any($event.target).value)" [attr.aria-label]="'Couleur classe ' + (i + 1)" />
                      @if (i < 3) { @if (i === 0) { Inférieur à } @else { Jusqu'à } <input class="input num" type="number" min="0" step="any" [value]="leg().deb[i]" (change)="majBorne('deb', i, $any($event.target).value)" [attr.aria-label]="'Borne ' + (i + 1)" /> } @else { Supérieur à {{ leg().deb[2] }} }</label>
                  }
                </div>
                @if (!debOk()) { <p class="err small" role="alert">Les bornes doivent être croissantes.</p> }
                <label class="lc u">Unité des débits du fichier
                  <select class="input" [value]="unite()" (change)="unite.set($any($event.target).value)"><option value="auto">Automatique</option><option value="kbit">kbit/s</option><option value="mbit">Mbit/s</option></select></label>
              </div>
            </div>
            <button type="button" class="btn ghost sm" (click)="defaut()">Légende par défaut</button>
          </details>

          <section class="card sel">
            <h4>Opérateurs</h4>
            <div class="sg" role="group" aria-label="Opérateur">
              <button type="button" class="opc" [class.on]="op() === ''" [attr.aria-pressed]="op() === ''" (click)="op.set('')">
                <span class="lg0"><svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M3 20V9m6 11V4m6 16v-7m6 7V8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></span><span>Tous</span></button>
              @for (o of ops(); track o) {
                <button type="button" class="opc" [class.on]="op() === o" [attr.aria-pressed]="op() === o" (click)="op.set(o)">
                  @if (logo(o); as k) { <img [src]="'/img/ops/' + k + '.png'" alt="" width="56" height="56" /> } @else { <span class="lg0">{{ o.charAt(0) }}</span> }<span>{{ o }}</span></button>
              }
            </div>
            <h4>Types de mesures</h4>
            <div class="sg t" role="group" aria-label="Type de mesure">
              @for (c of cartes; track c.id) {
                <button type="button" class="tc" [class.on]="carte() === c.id" [attr.aria-pressed]="carte() === c.id" (click)="carte.set(c.id)">
                  <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" fill="none" [attr.stroke]="c.coul" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                    @switch (c.id) {
                      @case ('web') { <rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M3 9h18M6.5 6.5h.01M9.5 6.5h.01" /> }
                      @case ('dl') { <path d="M4.4 15.3A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.4 8.3M12 13v8m0 0-4-4m4 4 4-4" /> }
                      @case ('ul') { <path d="M4.4 15.3A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.4 8.3M12 21v-8m0 0-4 4m4-4 4 4" /> }
                      @case ('ddl') { <path d="M12 3v13m0 0-5-5m5 5 5-5M5 21h14" /> }
                      @default { <path d="M12 21V8m0 0-5 5m5-5 5 5M5 3h14" /> }
                    }
                  </svg>
                  <span class="tn">{{ c.lib }}</span><i class="swt" aria-hidden="true"></i></button>
              }
            </div>
            <h4>Niveau d'affichage</h4>
            <div class="sg t" role="group" aria-label="Niveau d'affichage">
              @for (n of niveaux; track n.id) {
                <button type="button" class="tc nv" [class.on]="niv() === n.id" [attr.aria-pressed]="niv() === n.id" (click)="niv.set(n.id); selZ.set(null)"><span class="tn">{{ n.lib }}</span><i class="swt" aria-hidden="true"></i></button>
              }
            </div>
            <div class="expl" role="note" [style.--c]="coulCarte()">
              <span class="ei"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                @switch (carte()) {
                  @case ('web') { <rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M3 9h18M6.5 6.5h.01M9.5 6.5h.01" /> }
                  @case ('dl') { <path d="M4.4 15.3A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.4 8.3M12 13v8m0 0-4-4m4 4 4-4" /> }
                  @case ('ul') { <path d="M4.4 15.3A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.4 8.3M12 21v-8m0 0-4 4m4-4 4 4" /> }
                  @case ('ddl') { <path d="M12 3v13m0 0-5-5m5 5 5-5M5 21h14" /> }
                  @default { <path d="M12 21V8m0 0-5 5m5-5 5 5M5 3h14" /> }
                }</svg></span>
              <div class="eb"><b>{{ libCarte() }}</b>@for (t of explication(); track $index) { <p>{{ t }}</p> }</div>
            </div>
          </section>

          <div class="kpis">
            @for (k of kpis(); track k.l) { <app-kpi [label]="k.l" [value]="k.v" [sub]="k.s" /> }
          </div>


          <section class="card">
            @if (niv() === 'national') {
              <qos-map [points]="vueCarte().pts" [tipDe]="tipDe" [legend]="legendeCarte()" [label]="'Qualité de service — ' + libCarte()" />
            } @else {
              <qos-choro [zones]="zones()" [legend]="legZones()" [vide]="leg().vide" [traits]="traits()" [selection]="selZ()" (pick)="selZ.set($event === selZ() ? null : $event)" [label]="'Qualité de service — ' + libCarte() + ' par ' + nivLib()" />
              @if (selLigne(); as sl) {
                <div class="selz" role="status">
                  <div class="sz-h"><b>{{ sl.nom }}</b>@if (sl.parent) { <span>{{ sl.parent }}</span> }<span class="sz-n">{{ fmt(sl.n) }} mesures</span>
                    <button type="button" class="btn ghost sm" (click)="selZ.set(null)">Désélectionner</button></div>
                  <div class="sz-v">@for (v of sl.v; track $index) { <span class="sz-i"><op-badge [op]="ops()[$index]" /><span class="cl" [style.background]="v.c">{{ v.t }}</span></span> }</div>
                </div>
              }
              @if (ratBusy()) { <p class="note" role="status">Rattachement des mesures aux territoires…</p> }
            }
          </section>

          <section class="card">
            <h3>Synthèse par opérateur</h3>
            <div class="tw"><table>
              <thead><tr><th>Opérateur</th><th>Pages chargées en {{ '≤ ' + leg().seuilWeb }} s</th><th>Téléchargements réussis</th><th>Envois réussis</th><th>Débit descendant moyen</th><th>Débit montant moyen</th><th class="r">Mesures</th></tr></thead>
              <tbody>@for (r of synthese(); track r.op) {
                <tr><th scope="row"><op-badge [op]="r.op" /></th>
                  <td><span class="cl" [style.background]="r.c[0]">{{ r.t[0] }}</span></td><td><span class="cl" [style.background]="r.c[1]">{{ r.t[1] }}</span></td><td><span class="cl" [style.background]="r.c[2]">{{ r.t[2] }}</span></td>
                  <td><span class="cl" [style.background]="r.c[3]">{{ r.t[3] }}</span></td><td><span class="cl" [style.background]="r.c[4]">{{ r.t[4] }}</span></td><td class="r">{{ fmt(r.n) }}</td></tr> }</tbody>
            </table></div>
            @if (barres().length) { <div class="bc2"><h4>{{ libCarte() }} — national</h4><app-bar-chart [items]="barres()" [min]="0" [max]="barMax()" [titre]="libCarte()" /></div> }
          </section>

          @if (niv() !== 'national' && tableau().length) {
            <section class="card">
              <div class="th"><h3>Taux par opérateur et par {{ nivLib() }}</h3>
                <input class="input rch" type="search" [value]="rech()" (input)="rech.set($any($event.target).value)" [placeholder]="'Rechercher une ' + nivLib() + '…'" [attr.aria-label]="'Rechercher une ' + nivLib()" /></div>
              <div class="tw big"><table>
                <thead><tr><th>{{ nivLib() | titlecase }}</th><th>Rattachement</th>@for (o of ops(); track o) { <th>{{ o }}</th> }<th class="r">Mesures</th></tr></thead>
                <tbody>@for (r of tableauVu(); track r.cle) {
                  <tr [class.nat]="r.nat" [class.cur]="r.cle === selZ()" (click)="r.nat ? selZ.set(null) : selZ.set(r.cle)" class="clk"><th scope="row">{{ r.nom }}</th><td>{{ r.parent }}</td>@for (v of r.v; track $index) { <td><span class="cl" [style.background]="v.c">{{ v.t }}</span></td> }<td class="r">{{ fmt(r.n) }}</td></tr> }</tbody>
              </table></div>
            </section>
          }

        }

        <section class="card">
          <button type="button" class="ph" (click)="ouvC.set(!ouvC())" [attr.aria-expanded]="ouvC()"><h3>Campagnes enregistrées ({{ store.campagnes().length }})</h3>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" [class.up]="ouvC()"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          @if (ouvC()) {
            @if (store.error()) { <p class="err" role="alert">{{ store.error() }}</p> }
            @if (!store.campagnes().length) { <p class="note">Aucune campagne enregistrée pour l'instant.</p> }
            @else { <div class="tw"><table>
              <thead><tr><th>Campagne</th><th>Période</th><th class="r">Mesures</th><th>Importée par</th><th></th></tr></thead>
              <tbody>@for (c of store.campagnes(); track c.id) {
                <tr [class.cur]="courante()?.id === c.id"><th scope="row">{{ c.nom }}<br /><span class="muted">{{ c.ops.join(', ') }}</span></th>
                  <td>{{ c.periode ? c.periode[0] + ' → ' + c.periode[1] : '—' }}</td><td class="r">{{ fmt(c.n.web + c.n.dl + c.n.ul) }}</td><td>{{ c.ownerName }}</td>
                  <td class="act"><button class="btn sm" type="button" (click)="ouvrir(c)" [disabled]="busy()">Ouvrir</button>@if (peutSupprimer(c)) { <button class="btn ghost sm" type="button" (click)="supprimer(c)" [disabled]="busy()">Supprimer</button> }</td></tr> }</tbody>
            </table></div> }
          }
        </section>

      }
    </div>
  `,
  styles: `
    .card { margin-bottom: 14px; } .err { color: #b42318; font-size: 13px; margin: 10px 0 0; } .err.small { margin: 6px 0; } .ok { color: #1b6e3c; font-size: 13px; font-weight: 600; } .note { margin: 10px 0 0; font-size: 13px; color: var(--ink-soft); } .muted { color: var(--ink-soft); font-size: 12px; font-weight: 500; }
    .tabs { display: flex; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
    .tab { position: relative; overflow: hidden; display: inline-flex; align-items: center; gap: 14px; border: 1px solid rgba(13,45,97,.12); background: linear-gradient(135deg, #ffffff, #f1f5fc); border-radius: 20px; padding: 10px 26px 10px 10px; cursor: pointer; color: var(--ink-soft); text-align: left; box-shadow: 0 2px 8px rgba(13,45,97,.08); transition: transform .2s, box-shadow .2s, background .2s, color .2s; }
    .tab:hover { transform: translateY(-2px); box-shadow: 0 8px 20px rgba(13,45,97,.16); }
    .tt { display: grid; gap: 2px; } .tt b { font: 700 16px var(--font-body, inherit); } .tt small { font: 500 12px var(--font-body, inherit); opacity: .75; }
    .ti { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 16px; color: #fff; box-shadow: 0 6px 14px rgba(13,45,97,.28), inset 0 1px 0 rgba(255,255,255,.35); transition: transform .3s; }
    .ti.a { background: linear-gradient(135deg, #38bdf8, #2563eb 55%, #1e3a8a); } .ti.b { background: linear-gradient(135deg, #34d399, #0ea5a4 55%, #1e5a8a); }
    .tab:not(.on) .ti { filter: saturate(.6); opacity: .9; }
    .tab.on { background: linear-gradient(135deg, #0b46a8, #0d2d61 70%, #081a3d); color: #fff; border-color: transparent; box-shadow: 0 10px 26px rgba(11,70,168,.38); }
    .tab.on .tt small { opacity: .85; } .tab.on .ti { transform: rotate(-6deg) scale(1.06); box-shadow: 0 0 0 4px rgba(255,255,255,.18), 0 8px 18px rgba(0,0,0,.35); }
    .tab.on::after { content: ''; position: absolute; inset: 0; background: linear-gradient(110deg, transparent 30%, rgba(255,255,255,.22) 50%, transparent 70%); transform: translateX(-120%); animation: shine 3.6s ease-in-out infinite; pointer-events: none; }
    @keyframes shine { 0%, 55% { transform: translateX(-120%); } 100% { transform: translateX(120%); } }
    @media (prefers-reduced-motion: reduce) { .tab.on::after { animation: none; } }
    .lh, .ph { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 12px; cursor: pointer; color: var(--navy-800, #0d2d61); text-align: left; }
    .lh { margin-top: 12px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 10px; background: #fff; font: 600 13px var(--font-body, inherit); }
    .ph { border: 0; background: none; padding: 0; margin: 0; font: inherit; } .ph h3 { margin: 0; } .lh svg, .ph svg { transition: transform .15s; flex: none; } .lh svg.up, .ph svg.up { transform: rotate(180deg); }
    .fl { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 6px; } .fl li { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 8px 12px; border: 1px solid var(--line); border-radius: 10px; font-size: 13px; background: #fff; } .fl .nm { flex: 1; min-width: 160px; color: var(--navy-800, #0d2d61); } .fl span { color: var(--ink-soft); }
    .rm { border: 0; background: none; cursor: pointer; color: var(--ink-soft); font-size: 13px; padding: 2px 6px; border-radius: 6px; } .rm:hover { background: #fde8e8; color: #b42318; }
    .save { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 12px; } .save .input { flex: 1; min-width: 220px; max-width: 420px; }
    .sel h4 { margin: 0 0 6px; text-align: center; font-size: 14px; font-weight: 600; color: var(--navy-900, #0a2250); } .sel h4 + .sg { margin-bottom: 10px; }
    .sg { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
    .opc, .tc { border: 1px solid var(--line); background: #fff; border-radius: 16px; cursor: pointer; display: grid; justify-items: center; align-content: center; gap: 3px; padding: 6px 6px; font: 500 13px var(--font-body, inherit); color: var(--ink, #1a2540); transition: background .15s, color .15s, box-shadow .15s; }
    .opc:hover, .tc:hover { box-shadow: 0 3px 12px rgba(13,45,97,.14); } .opc img { width: 28px; height: 28px; border-radius: 50%; box-shadow: 0 0 0 2px #fff, 0 0 0 3px rgba(13,45,97,.15); object-fit: cover; }
    .lg0 { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: #e3ebf8; color: var(--navy-800, #0d2d61); font-weight: 700; font-size: 16px; }
    .opc.on { background: #0b46a8; border-color: #0b46a8; color: #fff; } .opc.on .lg0 { background: rgba(255,255,255,.2); color: #fff; }
    .tx { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; font-size: 13px; } .tx b { flex-basis: 100%; font-size: 12.5px; } .tx span { white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; }
    .opc { grid-auto-flow: column; justify-content: center; align-items: center; gap: 8px; padding: 6px 10px; }
    .selz { margin-top: 10px; padding: 10px 14px; border-radius: 14px; border: 1px solid rgba(11,70,168,.25); background: linear-gradient(120deg, #eef3fb, #fff 70%); }
    .sz-h { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .sz-h b { font-size: 15px; color: var(--navy-900, #0a2250); } .sz-h span { color: var(--ink-soft); font-size: 13px; } .sz-n { margin-left: auto; } .sz-v { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 8px; } .sz-i { display: inline-flex; align-items: center; gap: 8px; }
    tr.clk { cursor: pointer; } tr.clk:hover { background: #f3f6fb; }
    .th { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 6px; } .th h3 { margin: 0; } .rch { min-width: 240px; max-width: 100%; }
    .tc.nv { min-height: 0; padding: 6px 8px; grid-auto-flow: column; justify-content: center; gap: 10px; } .tw.big { max-height: 520px; overflow-y: auto; } .note { margin: 10px 0 0; font-size: 12.5px; color: var(--ink-soft); }
    .tc { font-size: 13px; } .tc svg { width: 20px; height: 20px; } .lg0 svg { width: 16px; height: 16px; } .tc.on { border-color: #0b46a8; box-shadow: 0 0 0 2px rgba(11,70,168,.25); }
    .swt { position: relative; width: 32px; height: 18px; border-radius: 999px; background: #cfcfcf; transition: background .15s; } .swt::after { content: ''; position: absolute; top: 2.5px; left: 2.5px; width: 13px; height: 13px; border-radius: 50%; background: #fff; transition: transform .15s; box-shadow: 0 1px 3px rgba(0,0,0,.3); }
    .tc.on .swt { background: #0b46a8; } .tc.on .swt::after { transform: translateX(14px); }
    .expl { margin-top: 12px; display: flex; gap: 14px; align-items: flex-start; padding: 14px 18px; border-radius: 16px; border: 1px solid color-mix(in srgb, var(--c) 28%, #fff); background: linear-gradient(120deg, color-mix(in srgb, var(--c) 11%, #fff), #fff 70%); box-shadow: 0 2px 10px rgba(13,45,97,.06); }
    .ei { flex: none; display: grid; place-items: center; width: 46px; height: 46px; border-radius: 14px; background: linear-gradient(135deg, var(--c), color-mix(in srgb, var(--c) 55%, #0d2d61)); box-shadow: 0 6px 14px color-mix(in srgb, var(--c) 40%, transparent); }
    .eb { min-width: 0; font-size: 13px; line-height: 1.6; color: var(--ink, #1a2540); } .eb b { display: block; margin-bottom: 3px; font-size: 15px; color: var(--navy-900, #0a2250); } .eb p { margin: 0 0 4px; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; margin-bottom: 14px; }
    h3 { margin: 0 0 10px; font-size: 16px; } h4 { font-size: 13px; } .tw { overflow-x: auto; margin-top: 10px; } table { border-collapse: collapse; width: 100%; font-size: 13px; min-width: 560px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: middle; } thead th { font-size: 12px; font-weight: 700; color: var(--ink-soft); } .r { text-align: right; } tr.nat th, tr.nat td { background: #f3f6fb; font-weight: 700; } tr.cur { background: #eef3fb; } .act { white-space: nowrap; text-align: right; } .act .btn + .btn { margin-left: 6px; }
    .cl { display: inline-block; min-width: 56px; text-align: center; padding: 2px 10px; border-radius: 999px; color: #fff; font-weight: 700; font-size: 12px; }
    .chips { display: flex; gap: 8px; flex-wrap: wrap; margin: 12px 0 4px; } .chip { border: 1px solid var(--line); background: var(--surface, #fff); border-radius: 999px; padding: 5px 12px; cursor: pointer; font: 600 13px var(--font-body, inherit); color: var(--ink-soft); } .chip.on { background: var(--navy-800, #0d2d61); border-color: var(--navy-800, #0d2d61); color: #fff; }
    .bc2 { margin-top: 8px; } .bc2 h4 { margin: 14px 0 8px; }
    .opts summary { cursor: pointer; font-weight: 700; color: var(--navy-800, #0d2d61); } .optgrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px 40px; margin: 12px 0; } .optgrid h4 { margin: 0 0 8px; }
    .leg-ed { display: grid; gap: 4px; margin-bottom: 8px; } .lc { display: flex; align-items: center; gap: 8px; font-size: 13px; min-height: 30px; } .lc.u { margin-top: 8px; } .lc input[type=color] { width: 30px; height: 26px; padding: 0; border: 1px solid var(--line); border-radius: 6px; background: none; } .num { width: 76px; }
    qos-map { --h: 560px; }
  `,
})
export class QosInternet {
  protected readonly fmt = fmt; protected readonly cartes = CARTES;
  protected readonly store = inject(InternetStore);
  private readonly etat = inject(InternetEtat);
  private readonly auth = inject(AuthService);
  private readonly libelle = inject(Libelle);
  protected readonly vue = this.etat.vue;
  protected readonly fichiers = this.etat.fichiers;
  protected readonly courante = this.etat.courante;
  protected readonly leg = this.etat.leg;
  protected readonly unite = this.etat.unite;
  protected readonly busy = this.etat.busy;
  protected readonly erreur = this.etat.erreur;
  protected readonly progres = this.etat.progres;
  protected readonly message = this.etat.message;
  protected readonly nomCamp = this.etat.nomCamp;
  protected readonly ouvF = this.etat.ouvF;
  protected readonly ouvC = this.etat.ouvC;
  protected readonly carte = this.etat.carte;
  protected readonly op = this.etat.op;
  protected readonly niv = this.etat.niv;
  protected readonly rech = this.etat.rech;
  protected readonly niveaux = [{ id: 'national', lib: 'National' }, { id: 'region', lib: 'Régions' }, { id: 'dept', lib: 'Départements' }, { id: 'commune', lib: 'Communes' }] as const;
  private readonly drop = viewChild<FileDrop>('drop');
  protected logo = (o: string) => opLogo(o);
  constructor() { effect(() => { if (this.niv() === 'national') return; const ms = this.mes(); untracked(() => void this.rattacher(ms)); }); }

  protected readonly mes = computed(() => {
    const fs = this.fichiers(); if (fs.length === 1) return fs[0].mes;
    const vus = new Set<string>(); const out: Mes[] = [];
    for (const f of fs) for (const m of f.mes) { const k = `${m.svc}|${m.op}|${m.t}|${m.lat}|${m.lon}`; if (!vus.has(k)) { vus.add(k); out.push(m); } }
    return out;
  });
  protected readonly ops = computed(() => { const s = new Set(this.mes().map((m) => m.op)); const o = (OPS as readonly string[]).filter((x) => s.has(x)); return [...o, ...[...s].filter((x) => !o.includes(x)).sort()]; });
  private readonly f = computed(() => { const u = this.unite(); return u === 'kbit' ? 1000 : u === 'mbit' ? 1 : facteurAuto(this.mes()); });
  protected readonly coulCarte = computed(() => CARTES.find((c) => c.id === this.carte())!.coul);
  protected readonly libCarte = computed(() => CARTES.find((c) => c.id === this.carte())!.lib);
  private readonly svc = computed(() => CARTES.find((c) => c.id === this.carte())!.svc);
  private readonly filtre = computed(() => { const o = this.op(); return o ? this.mes().filter((m) => m.op === o) : this.mes(); });
  protected readonly debOk = computed(() => { const b = this.leg().deb; return b[0] < b[1] && b[1] < b[2]; });

  private lireFichier(f: File): Promise<WOut> {
    return new Promise((res) => {
      void f.arrayBuffer().then((buffer) => {
        const w = new Worker(new URL('../internet/internet.worker', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent<WOut>) => { res(e.data); w.terminate(); };
        w.onerror = () => { res({ erreur: 'lecture impossible' }); w.terminate(); };
        w.postMessage({ buffer, nom: f.name, taille: f.size }, [buffer]);
      });
    });
  }

  protected async lire(files: File[]) {
    this.busy.set(true); this.erreur.set(''); this.message.set(''); const ajout: Fic[] = []; const pb: string[] = [];
    const nouveaux = files.filter((f) => !this.fichiers().some((x) => x.cle === f.name + '|' + f.size));
    try {
      for (let i = 0; i < nouveaux.length; i++) {
        const f = nouveaux[i]; this.progres.set(`Lecture du fichier ${i + 1} sur ${nouveaux.length} : ${f.name}`);
        const r = await this.lireFichier(f);
        if (r.fic && r.fic.mes.length) ajout.push(r.fic); else pb.push(`${f.name}${r.erreur ? ' (' + r.erreur + ')' : r.diag ? ' — ' + r.diag : ''}`);
      }
      if (ajout.length) {
        this.fichiers.update((l) => [...l.map((x) => resume({ ...x })), ...ajout]); this.courante.set(null);
        if (!this.nomCamp().trim()) this.nomCamp.set(`Campagne QoS ${new Date().getFullYear()}`);
        audit('IMPORT', `Mesures QoS internet mobile — ${ajout.length} fichier(s)`);
      }
      if (pb.length) this.erreur.set(`Aucune mesure exploitable : ${pb.join(' | ')}.`);
    } finally { this.busy.set(false); this.progres.set(''); this.ouvF.set(false); this.drop()?.reset(); }
  }
  protected retirer(f: Fic) { this.fichiers.update((l) => l.filter((x) => x !== f)); this.courante.set(null); }

  protected async enregistrer() {
    if (!this.mes().length) return;
    const nom = await this.libelle.demander('Libellé de la campagne', this.nomCamp().trim() || `Campagne QoS ${new Date().getFullYear()}`, 'Nom de la campagne'); if (!nom) return; this.nomCamp.set(nom);
    this.busy.set(true); this.erreur.set(''); this.message.set('Enregistrement en cours…');
    try { const c = await this.store.save(nom, this.mes(), this.fichiers().map((x) => x.nom)); this.courante.set(c); this.message.set(`Campagne « ${c.nom} » enregistrée.`); }
    catch (e) { this.message.set(''); this.erreur.set('Enregistrement impossible : ' + String((e as Error).message ?? e)); }
    this.busy.set(false);
  }
  protected async ouvrir(c: CampInternet) {
    this.busy.set(true); this.erreur.set(''); this.message.set('');
    try { const ms = await this.store.mesures(c); this.fichiers.set([resume({ cle: 'camp:' + c.id, nom: c.nom, web: 0, dl: 0, ul: 0, ops: [], mes: ms })]); this.courante.set(c); this.nomCamp.set(c.nom); this.op.set(''); }
    catch (e) { this.erreur.set('Ouverture impossible : ' + String((e as Error).message ?? e)); }
    this.busy.set(false);
  }
  protected peutSupprimer(c: CampInternet): boolean { const u = this.auth.user(); return !u || c.uid === u.uid || this.auth.isAdmin(); }
  protected async supprimer(c: CampInternet) {
    if (!confirm(`Supprimer la campagne « ${c.nom} » ?`)) return;
    this.busy.set(true);
    try { await this.store.remove(c); if (this.courante()?.id === c.id) { this.courante.set(null); this.fichiers.set([]); } } catch (e) { this.erreur.set('Suppression impossible : ' + String((e as Error).message ?? e)); }
    this.busy.set(false);
  }

  // Légende
  protected maj(p: Partial<Legende>) { this.leg.update((l) => { const n = { ...l, ...p }; sauverLeg(n); return n; }); }
  protected majCoul(k: 'cdeb' | 'ctaux', i: number, v: string) { const c = [...this.leg()[k]] as Legende['cdeb']; c[i] = v; this.maj({ [k]: c }); }
  protected majBorne(k: 'deb' | 'taux', i: number, v: string) { const n = parseFloat(v.replace(',', '.')); if (!Number.isFinite(n) || n < 0) return; const b = [...this.leg()[k]] as Legende['deb']; b[i] = n; this.maj({ [k]: b }); }
  protected majSeuil(v: string) { const n = parseFloat(v.replace(',', '.')); if (Number.isFinite(n) && n > 0) this.maj({ seuilWeb: n }); }
  protected majCz(i: number, v: string) { const c = [...this.leg().cz] as Legende['cz']; c[i] = v; this.maj({ cz: c }); }
  protected majTaux(k: 'tw' | 'tt', i: number, v: string) { const n = parseFloat(v.replace(',', '.')); if (!Number.isFinite(n) || n < 0 || n > 100) return; const b = [...this.leg()[k]] as Legende['tw']; b[i] = n; this.maj({ [k]: b }); }
  protected readonly tauxOk = computed(() => { const l = this.leg(); return l.tw[1] < l.tw[0] && l.tt[1] < l.tt[0]; });
  protected defaut() { this.leg.set({ ...LEG_DEFAUT, deb: [...LEG_DEFAUT.deb], cdeb: [...LEG_DEFAUT.cdeb], taux: [...LEG_DEFAUT.taux], tw: [...LEG_DEFAUT.tw], tt: [...LEG_DEFAUT.tt], cz: [...LEG_DEFAUT.cz], ctaux: [...LEG_DEFAUT.ctaux] }); sauverLeg(this.leg()); }

  private coulInd(c: Carte, v: number | null): string {
    const l = this.leg(); if (v === null) return l.vide;
    return this.couleurZ(c, v);
  }
  private txt(c: Carte, v: number | null): string { return v === null ? '—' : c === 'ddl' || c === 'dul' ? d1(v) + ' Mbit/s' : d1(v) + ' %'; }

  /** Points de la carte active et mesures correspondantes (même ordre) ; les infobulles sont construites au clic. */
  protected readonly vueCarte = computed(() => {
    const c = this.carte(), l = this.leg(), f = this.f(), svc = this.svc(); const pts: MapPt[] = []; const src: Mes[] = [];
    for (const m of this.filtre()) {
      if (m.svc !== svc) continue; let col: string;
      if (c === 'web') col = webOk(m, l.seuilWeb) ? l.ok : l.ko;
      else if (c === 'dl' || c === 'ul') { if (m.ok === null) continue; col = m.ok ? l.ok : l.ko; }
      else { if (!m.ok || m.brut === null) continue; col = l.cdeb[classeDeb(m.brut / f, l)]; }
      pts.push({ lat: m.lat, lon: m.lon, c: col, r: 4.5, i: src.length }); src.push(m);
    }
    return { pts, src };
  });
  protected readonly tipDe = (i: number): string => {
    const m = this.vueCarte().src[i]; if (!m) return ''; const c = this.carte(), l = this.leg(), f = this.f();
    const date = m.t ? new Date(m.t).toLocaleString('fr-FR') : '';
    const val = c === 'web' ? `${webOk(m, l.seuilWeb) ? 'Succès' : 'Échec'}${m.brut === null ? '' : ' — ' + d1(m.brut) + ' s'}`
      : c === 'dl' || c === 'ul' ? (m.ok ? 'Succès' : 'Échec') : `${d1(m.brut! / f)} Mbit/s`;
    return `<h4>${esc(this.libCarte())}</h4><p><b>${esc(val)}</b></p><p>${esc(m.op)}${date ? ' · ' + date : ''}</p>${m.zone ? `<p>${esc(m.zone)}</p>` : ''}${m.ref ? `<p>${esc(m.ref)}</p>` : ''}`;
  };
  protected readonly legendeCarte = computed(() => {
    const c = this.carte(), l = this.leg();
    if (c === 'web') return [{ c: l.ok, l: `Succès — page chargée en ${l.seuilWeb} s ou moins` }, { c: l.ko, l: `Échec — plus de ${l.seuilWeb} s` }];
    if (c === 'dl' || c === 'ul') return [{ c: l.ok, l: 'Succès' }, { c: l.ko, l: 'Échec' }];
    return libDeb(l).map((t, i) => ({ c: l.cdeb[i], l: t }));
  });

  protected readonly explication = computed<string[]>(() => {
    const c = this.carte(), l = this.leg();
    if (c === 'web') return [`Un test de navigation web consiste à mesurer le temps de chargement de plusieurs pages web comme Google, YouTube et WhatsApp. L'ensemble de ces pages constitue un panel. Un seuil de ${l.seuilWeb} secondes est fixé : les pages chargées en moins de ${l.seuilWeb} secondes sont considérées en succès, celles qui mettent plus de ${l.seuilWeb} secondes en échec.`];
    if (c === 'dl' || c === 'ul') return [`Le transfert de fichier consiste au ${c === 'dl' ? 'téléchargement' : 'envoi'} de fichiers de taille ${c === 'dl' ? '10' : '2'} Mo en chaque point de mesure via le protocole HTTP. Les mesures sont effectuées ${c === 'dl' ? 'depuis' : 'vers'} un serveur de test dédié. Un test est considéré comme réussi s'il est ${c === 'dl' ? 'reçu' : 'envoyé'} intégralement en moins de 120 s et si son contenu est correct.`];
    return [c === 'ddl' ? 'Débit descendant : un test de débit descendant évalue la vitesse à laquelle les données sont téléchargées depuis Internet vers un appareil, mesurée en mégabits par seconde (Mbit/s).'
      : 'Débit montant : un test de débit montant évalue la vitesse à laquelle les données sont téléversées depuis un smartphone vers un serveur distant. Il est mesuré en mégabits par seconde (Mbit/s). C\'est l\'indicateur clé pour envoyer une vidéo, une image ou un fichier à une personne depuis son mobile.'];
  });

  protected readonly kpis = computed(() => {
    const c = this.carte(), ms = this.filtre().filter((m) => m.svc === this.svc()), l = this.leg(), f = this.f();
    const i = indicateur(c, ms, l, f);
    if (c === 'web') { const t = ms.filter((m) => m.brut !== null).map((m) => m.brut!); const moy = t.length ? t.reduce((a, b) => a + b, 0) / t.length : null; return [
      { l: 'Pages testées', v: fmt(ms.length), s: '' }, { l: `Chargées en ${l.seuilWeb} s ou moins`, v: this.txt(c, i.v), s: `${fmt(ms.filter((m) => webOk(m, l.seuilWeb)).length)} succès` },
      { l: 'Temps moyen', v: moy === null ? '—' : d1(moy) + ' s', s: '' }, { l: 'Temps médian', v: t.length ? d1(mediane(t)!) + ' s' : '—', s: '' }]; }
    if (c === 'dl' || c === 'ul') { const ok = ms.filter((m) => m.ok).length, ko = ms.filter((m) => m.ok === false).length; return [
      { l: 'Tests', v: fmt(ms.length), s: '' }, { l: 'Succès', v: fmt(ok), s: '' }, { l: 'Échecs', v: fmt(ko), s: '' }, { l: 'Taux de succès', v: this.txt(c, i.v), s: '' }]; }
    const d = ms.filter((m) => m.ok && m.brut !== null).map((m) => m.brut! / f);
    let max = 0; for (const x of d) if (x > max) max = x;
    return [{ l: 'Mesures', v: fmt(d.length), s: '' }, { l: 'Débit moyen', v: this.txt(c, i.v), s: '' }, { l: 'Débit médian', v: d.length ? d1(mediane(d)!) + ' Mbit/s' : '—', s: '' }, { l: 'Débit maximal', v: d.length ? d1(max) + ' Mbit/s' : '—', s: '' }];
  });

  private couleurZ(c: Carte, v: number | null): string {
    const l = this.leg(); if (v === null) return l.vide;
    if (c === 'ddl' || c === 'dul') return l.cdeb[classeDeb(v, l)];
    const [vert, jaune] = c === 'web' ? l.tw : l.tt;
    return v >= vert ? l.cz[0] : v >= jaune ? l.cz[1] : l.cz[2];
  }

  // Découpage administratif
  private readonly coms = signal<Com[]>([]);
  private readonly lims = signal<{ t: 'r' | 'd'; n: string; r?: string; geom: GeoJSON.Geometry }[]>([]);
  protected readonly ratBusy = signal(false);
  private readonly rat = signal<{ src: Mes[]; idx: Int32Array } | null>(null);
  protected readonly nivLib = computed(() => ({ national: 'national', region: 'région', dept: 'département', commune: 'commune' })[this.niv()]);
  private async rattacher(ms: Mes[]): Promise<void> {
    if (this.ratBusy() || this.rat()?.src === ms) return;
    this.ratBusy.set(true);
    try {
      const cs = this.coms().length ? this.coms() : await chargerCommunes(); this.coms.set(cs);
      if (!this.lims().length) { const fc = await fetch('/data/limites.geojson').then((r) => r.json()) as { features: { properties: { t: 'r' | 'd'; n: string; r?: string }; geometry: GeoJSON.Geometry }[] }; this.lims.set(fc.features.map((f) => ({ ...f.properties, geom: f.geometry }))); }
      const pos = new Map<Com, number>(cs.map((c, i) => [c, i])); const idx = new Int32Array(ms.length); const memo = new Map<string, number>();
      for (let i = 0; i < ms.length; i++) {
        const m = ms[i]; const k = m.lon.toFixed(3) + ',' + m.lat.toFixed(3); let v = memo.get(k);
        if (v === undefined) { const c = communeDe(cs, m.lon, m.lat); v = c ? pos.get(c)! : -1; memo.set(k, v); }
        idx[i] = v; if (i % 4000 === 3999) await new Promise<void>((res) => setTimeout(res));
      }
      this.rat.set({ src: ms, idx });
    } catch { this.erreur.set('Chargement des territoires impossible.'); }
    finally { this.ratBusy.set(false); }
    if (this.niv() !== 'national' && this.mes() !== ms) void this.rattacher(this.mes());
  }
  private readonly agg = computed(() => {
    const r = this.rat(), n = this.niv(); if (!r || n === 'national' || r.src !== this.mes()) return null;
    const cs = this.coms(), svc = this.svc(); const u = new Map<string, { nom: string; parent: string; ops: Map<string, Mes[]>; tous: Mes[] }>();
    for (let i = 0; i < r.src.length; i++) {
      const m = r.src[i]; const ci = r.idx[i]; if (m.svc !== svc || ci < 0) continue; const c = cs[ci].p;
      const cle = n === 'commune' ? c.id : n === 'dept' ? c.r + '|' + c.d : c.r;
      let e = u.get(cle); if (!e) { e = { nom: n === 'commune' ? c.c : n === 'dept' ? c.d : c.r, parent: n === 'commune' ? c.d + ' · ' + c.r : n === 'dept' ? c.r : '', ops: new Map(), tous: [] }; u.set(cle, e); }
      let o = e.ops.get(m.op); if (!o) { o = []; e.ops.set(m.op, o); } o.push(m); e.tous.push(m);
    }
    return u;
  });
  protected readonly zones = computed<Zone[]>(() => {
    const a = this.agg(), n = this.niv(), c = this.carte(), l = this.leg(), f = this.f(), o = this.op(); if (!a) return [];
    const zone = (cle: string, nom: string, geom: GeoJSON.Geometry): Zone => {
      const u = a.get(cle); const ms = u ? (o ? u.ops.get(o) ?? [] : u.tous) : []; const i = indicateur(c, ms, l, f);
      return { cle, geom, c: this.couleurZ(c, i.v), tip: i.v === null ? `${nom} — sans mesure` : `${nom} — ${this.txt(c, i.v)} · ${fmt(i.n)} mesures` };
    };
    if (n === 'commune') return this.coms().map((com) => zone(com.p.id, com.p.c, com.geom as GeoJSON.Geometry));
    return this.lims().filter((x) => x.t === (n === 'region' ? 'r' : 'd')).map((x) => zone(n === 'region' ? x.n : (x.r ?? '') + '|' + x.n, x.n, x.geom));
  });
  protected readonly traits = computed(() => this.lims().filter((x) => x.t === (this.niv() === 'region' ? 'r' : 'd')).map((x) => x.geom));
  protected readonly selZ = signal<string | null>(null);
  protected readonly selLigne = computed(() => { const k = this.selZ(); return k ? this.tableau().find((r) => r.cle === k) ?? null : null; });readonly legZones = computed<ZoneLeg[]>(() => {
    const c = this.carte(), l = this.leg(); const vide = { c: l.vide, l: 'Sans mesure' };
    if (c === 'ddl' || c === 'dul') return [...libDeb(l).map((t, i) => ({ c: l.cdeb[i], l: t })), vide];
    const [vert, jaune] = c === 'web' ? l.tw : l.tt;
    return [{ c: l.cz[0], l: `≥ ${vert} %` }, { c: l.cz[1], l: `${jaune} à ${vert} %` }, { c: l.cz[2], l: `< ${jaune} %` }, vide];
  });
  protected readonly tableau = computed(() => {
    const a = this.agg(); if (!a) return [];
    const c = this.carte(), l = this.leg(), f = this.f(), ops = this.ops();
    const cel = (ms: Mes[]) => { const v = indicateur(c, ms, l, f).v; return { t: this.txt(c, v), c: this.couleurZ(c, v) }; };
    const svc = this.svc(); const nat = this.mes().filter((m) => m.svc === svc);
    const lignes = [...a].map(([cle, u]) => ({ cle, nat: false, nom: u.nom, parent: u.parent, n: u.tous.length, v: ops.map((o) => cel(u.ops.get(o) ?? [])) })).sort((x, y) => y.n - x.n);
    return [{ cle: '_nat', nat: true, nom: 'National', parent: '', n: nat.length, v: ops.map((o) => cel(nat.filter((m) => m.op === o))) }, ...lignes];
  });

  protected readonly tableauVu = computed(() => {
    const t = this.tableau(), q = this.rech().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); if (!q) return t;
    const n = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return t.filter((r) => r.nat || n(r.nom).includes(q) || n(r.parent).includes(q));
  });
  protected readonly synthese = computed(() => {
    const l = this.leg(), f = this.f(); const ids: Carte[] = ['web', 'dl', 'ul', 'ddl', 'dul']; const all = this.mes();
    return this.ops().map((op) => { const ms = all.filter((m) => m.op === op); const r = ids.map((c) => indicateur(c, ms, l, f));
      return { op, n: ms.length, t: r.map((x, i) => this.txt(ids[i], x.v)), c: r.map((x, i) => this.coulInd(ids[i], x.v)) }; });
  });
  protected readonly barres = computed<BarItem[]>(() => { const c = this.carte(), l = this.leg(), f = this.f(); const all = this.mes();
    const r: BarItem[] = []; for (const op of this.ops()) { const v = indicateur(c, all.filter((m) => m.op === op), l, f).v; if (v !== null) r.push({ label: op, value: v, disp: this.txt(c, v), color: OP_BARRE[op] ?? '#4a6fa5' }); } return r; });
  protected readonly barMax = computed(() => { const c = this.carte(); if (c !== 'ddl' && c !== 'dul') return 100; const m = Math.max(...this.barres().map((b) => b.value), 1); return Math.ceil(m / 5) * 5; });
}
