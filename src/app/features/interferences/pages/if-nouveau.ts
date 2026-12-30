import { Libelle } from '../../../core/libelle.service';
import { OpBadge } from '../../../core/op-badge';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DmsInput } from '../../../core/dms-input';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { QosStore } from '../../qos/qos.store';
import { ticketFromPv } from '../../qos/qos.models';
import { PlainteStore } from '../services/plainte-store.service';
import { CoordPicker } from '../components/coord-picker';
import { SigPad } from '../components/sig-pad';
import { fmtDms, nearestZone, parseCoord, ZONES } from '../engine/geo';
import { parseFreqs, sectorOf } from '../engine/sector';
import { downloadPvPdf } from '../io/pv-pdf';
import { ModeleIaService } from '../services/modele-ia.service';
import { Demantelement, EQUIP_LABEL, concerneQos, EquipLine, EquipType, OPERATEURS, PuissanceUnit, RAISON_LABEL, Raison, emptyLine, typesOf } from '../models';
import { InterfStore, NewPv } from '../services/interf-store.service';
import { NotifyResult, NotifyService } from '../services/notify.service';

type FreqUnit = 'kHz' | 'MHz' | 'GHz';
interface LineForm extends Omit<EquipLine, 'lon' | 'lat' | 'altitude' | 'hauteur' | 'puissance' | 'freqMHz' | 'type' | 'types'> { types: EquipType[]; freqUnit: FreqUnit; lonT: string; latT: string; altT: string; hautT: string; puisT: string; map: boolean }

const blankLine = (): LineForm => {
  const e = emptyLine();
  return { types: ['REPETEUR_MOBILE'], freqUnit: 'MHz', autre: '', designation: '', nombre: 1, puissanceUnit: e.puissanceUnit, frequences: '', statut: e.statut, observation: e.observation, lonT: '', latT: '', altT: '', hautT: '', puisT: '', map: false };
};
const toNum = (s: string): number | null => { const v = Number(s.trim().replace(',', '.')); return s.trim() && Number.isFinite(v) ? v : null; };
const today = () => new Date().toISOString().slice(0, 10);

@Component({
  selector: 'if-nouveau',
  imports: [OpBadge, RouterLink, CoordPicker, SigPad, DmsInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Traitement des interférences</div>
          <h1>{{ editId ? 'Modifier le PV de démantèlement' : 'Nouveau PV de démantèlement' }}</h1>
        </div>
      </header>

      @if (saved(); as d) {
        <section class="card done" aria-live="polite">
          <div class="tick"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
          <h2>{{ editId ? 'PV mis à jour' : 'PV enregistré et archivé' }}</h2>
          <p class="muted">Numéro <b>{{ d.numero }}</b> · {{ d.zone || 'zone non renseignée' }}</p>
          <div class="notif" [class.bad]="notifState().kind === 'warn' || notifState().kind === 'skip'">
            @switch (notifState().kind) {
              @case ('edit') { ✓ Modifications enregistrées. Le numéro {{ d.numero }} et la date de création sont conservés.
                @if (qosOk(d)) { <button class="btn sm" type="button" (click)="forceQos(d)">Retransmettre à l’équipe QoS/QoE</button> } }
              @case ('sending') { <span class="spin"></span> Envoi du PV aux agents QoS/QoE… }
              @case ('ok') { ✓ PV envoyé à {{ notifState().n }} agent(s) QoS/QoE{{ notifState().sans ? ' (sans PDF joint : lien vers le PV dans le message)' : ' avec le PDF en pièce jointe' }} ; ticket de suivi créé. }
              @case ('skip') { Ce PV ne concerne pas la qualité de service des opérateurs : il n’est pas transmis à l’équipe QoS/QoE.
                <button class="btn sm" type="button" (click)="forceQos(saved()!)">Transmettre quand même à l’équipe QoS/QoE</button> }
              @case ('warn') { {{ notifState().msg }}
                <a class="btn sm" [href]="mailto(d)">Préparer l’e-mail dans ma messagerie</a> }
            }
          </div>
          <div class="row center">
            <button class="btn primary" type="button" (click)="pdf(d)">Télécharger le PV (PDF)</button>
            <a class="btn" routerLink="/interferences/carte" [queryParams]="{ pv: d.id }">Voir sur la carte</a>
            <a class="btn" routerLink="/interferences/registre" [queryParams]="{ pv: d.id }">Ouvrir dans le registre</a>
            @if (!editId) { <button class="btn ghost" type="button" (click)="reset()">Saisir un autre PV</button> }
          </div>
        </section>
      } @else {
        @if (plainte(); as p) { <p class="card linked" role="status">PV établi suite à la plainte <b>{{ p.numero }}</b> ({{ p.structure }} — {{ p.localite }}). Coordonnées et localité préremplies ; vérifiez-les sur le terrain.</p> }
        <div class="layout">
          <div class="forms">
            <section class="card sec">
              <h2><span class="n">1</span> Utilisateur de l’équipement</h2>
              <div class="g2">
                <div class="field"><label for="rs">Raison sociale *</label><input id="rs" class="input" [value]="raisonSociale()" (input)="raisonSociale.set(val($event))" autocomplete="off" />
                  @if (raisonSociale()) { <span class="hint">Secteur déduit : {{ secteur() }}</span> }</div>
                <div class="field"><label for="ad">Adresse *</label><input id="ad" class="input" [value]="adresse()" (input)="adresse.set(val($event))" /></div>
                <div class="field"><label for="pn">Prénom / Nom *</label><input id="pn" class="input" [value]="prenomNom()" (input)="prenomNom.set(val($event))" /></div>
                <div class="field"><label for="tel">Téléphone / Fixe</label><input id="tel" class="input" inputmode="tel" [value]="telephone()" (input)="telephone.set(val($event))" /></div>
                <div class="field"><label for="em">E-mail</label><input id="em" class="input" type="email" [value]="email()" (input)="email.set(val($event))" />
                  @if (email() && !emailOk()) { <span class="hint err">Adresse e-mail invalide</span> }</div>
              </div>
            </section>

            <section class="card sec">
              <h2><span class="n">2</span> Équipement(s) démantelé(s)</h2>
              @for (l of lines(); track $index; let i = $index) {
                <article class="eq">
                  <header><b>Équipement {{ i + 1 }}</b>
                    @if (lines().length > 1) { <button class="btn ghost sm" type="button" (click)="removeLine(i)">Retirer</button> }</header>
                  <div class="field"><label>Rôle(s) de l’équipement <span class="hint inl">un même équipement peut cumuler plusieurs rôles</span></label>
                  <div class="chips" role="group" aria-label="Rôles de l’équipement radio">
                    @for (t of types; track t) {
                      <button type="button" role="checkbox" [attr.aria-checked]="l.types.includes(t)" class="chip" [class.on]="l.types.includes(t)" (click)="toggleType(i, t)">{{ label(t) }}</button>
                    }
                  </div></div>
                  <div class="g3">
                    @if (l.types.includes('AUTRE')) { <div class="field"><label [for]="'au' + i">Type d’équipement</label><input [id]="'au' + i" class="input" [value]="l.autre" (input)="setLine(i, { autre: val($event) })" /></div> }
                    <div class="field"><label [for]="'dn' + i">Nom de l’équipement</label><input [id]="'dn' + i" class="input" [value]="l.designation" (input)="setLine(i, { designation: val($event) })" /></div>
                    <div class="field"><label>Nombre</label>
                      <div class="step"><button type="button" aria-label="Moins" (click)="setLine(i, { nombre: Math.max(1, l.nombre - 1) })">−</button><b>{{ l.nombre }}</b><button type="button" aria-label="Plus" (click)="setLine(i, { nombre: l.nombre + 1 })">+</button></div></div>
                    <div class="field"><label [for]="'pu' + i">Puissance (dBm)</label>
                      <div class="inline"><input [id]="'pu' + i" class="input" inputmode="decimal" [value]="l.puisT" (input)="setLine(i, { puisT: val($event) })" /><span class="unit">dBm</span></div></div>
                    <div class="field wide"><label [for]="'fr' + i">Fréquence(s)</label>
                      <div class="inline"><input [id]="'fr' + i" class="input" [value]="l.frequences" (input)="setLine(i, { frequences: val($event) })" />
                        <select class="select u" aria-label="Unité de fréquence" (change)="setLine(i, { freqUnit: $any($event.target).value })"><option value="kHz" [selected]="l.freqUnit === 'kHz'">kHz</option><option value="MHz" [selected]="l.freqUnit === 'MHz'">MHz</option><option value="GHz" [selected]="l.freqUnit === 'GHz'">GHz</option></select></div>
                      <span class="hint">Plusieurs fréquences : séparez-les par une virgule.</span></div>
                  </div>
                  <div class="geo">
                    <div class="g4">
                      <div class="field"><label [for]="'lo' + i">Longitude</label><input [id]="'lo' + i" class="input" dms="lon" [value]="l.lonT" (input)="setLine(i, { lonT: val($event) })" />
                        @if (coordNote(l.lonT, 'lon'); as n) { <span class="hint" [class.err]="n.err">{{ n.text }}</span> }</div>
                      <div class="field"><label [for]="'la' + i">Latitude</label><input [id]="'la' + i" class="input" dms="lat" [value]="l.latT" (input)="setLine(i, { latT: val($event) })" />
                        @if (coordNote(l.latT, 'lat'); as n) { <span class="hint" [class.err]="n.err">{{ n.text }}</span> }</div>
                      <div class="field"><label [for]="'al' + i">Altitude (m)</label><input [id]="'al' + i" class="input" inputmode="decimal" [value]="l.altT" (input)="setLine(i, { altT: val($event) })" /></div>
                      <div class="field"><label [for]="'ha' + i">Hauteur de l’antenne (m)</label><input [id]="'ha' + i" class="input" inputmode="decimal" [value]="l.hautT" (input)="setLine(i, { hautT: val($event) })" /></div>
                    </div>
                    <div class="row">
                      <button class="btn sm" type="button" (click)="locate(i)" [disabled]="locating()">{{ locating() ? 'Localisation…' : 'Utiliser ma position GPS' }}</button>
                      <button class="btn sm" type="button" (click)="setLine(i, { map: !l.map })">{{ l.map ? 'Masquer la carte' : 'Placer sur la carte' }}</button>
                      @if (geoErr()) { <span class="hint err">{{ geoErr() }}</span> }
                    </div>
                    @if (l.map) { <if-coord-picker [lat]="num(l.latT, 'lat')" [lon]="num(l.lonT, 'lon')" (picked)="pick(i, $event)" /> }
                  </div>
                  <div class="g2">
                    <div class="field"><label>Statut de l’équipement</label>
                      <div class="seg" aria-label="Statut : éteint"><span class="on fixed">Éteint</span></div></div>
                    <div class="field"><label [for]="'ob' + i">Observation</label><input [id]="'ob' + i" class="input" [value]="l.observation" (input)="setLine(i, { observation: val($event) })" /></div>
                  </div>
                </article>
              }
              <button class="btn" type="button" (click)="addLine()">+ Ajouter un autre équipement</button>
              <div class="field zone">
                <label for="zn">Zone / quartier</label>
                <input id="zn" class="input" list="zones" [value]="zone()" (input)="setZone(val($event))" />
                <datalist id="zones">@for (z of zoneNames; track z) { <option [value]="z"></option> }</datalist>
                @if (zoneAuto(); as za) { <span class="hint">Quartier de référence le plus proche : {{ za.name }} ({{ za.km.toFixed(1) }} km)</span> }
              </div>
            </section>

            <section class="card sec">
              <h2><span class="n">3</span> Contexte de l’installation</h2>
              <div class="field"><label>Raisons d’installation de l’équipement illicite</label>
                <div class="chips">@for (r of raisonKeys; track r) { <button type="button" class="chip" role="checkbox" [attr.aria-checked]="raisons().includes(r)" [class.on]="raisons().includes(r)" (click)="toggleRaison(r)">{{ rlabel(r) }}</button> }</div>
                @if (raisons().includes('AUTRE') || raisons().includes('AUTRE_QOS')) { <input class="input" aria-label="Précision sur l’autre raison" placeholder="Précisez (ex. clé de voiture, réception TV…)" [value]="raisonAutre()" (input)="raisonAutre.set(val($event))" /> }
                </div>
              <div class="g2">
                <div class="field"><label for="di">Date ou période d’installation</label><input id="di" class="input" [value]="installation()" (input)="installation.set(val($event))" /></div>
                <div class="field"><label>Opérateur(s) concerné(s)</label>
                  <div class="chips">@for (o of operateurs; track o) { <button type="button" class="chip" role="checkbox" [attr.aria-checked]="ops().includes(o)" [class.on]="ops().includes(o)" (click)="toggleOp(o)"><op-badge [op]="o" /></button> }</div>
                  <input class="input" aria-label="Autre opérateur" [value]="opAutre()" (input)="opAutre.set(val($event))" /></div>
              </div>
              <div class="field"><label for="nt">Observations complémentaires</label><textarea id="nt" class="input" rows="2" [value]="notes()" (input)="notes.set(val($event))"></textarea></div>
            </section>

            <section class="card sec">
              <h2><span class="n">4</span> Signatures</h2>
              <div class="g2 fl">
                <div class="field"><label for="fa">Fait à</label><input id="fa" class="input" [value]="faitA()" (input)="faitA.set(val($event))" /></div>
                <div class="field"><label for="fl">Le</label><input id="fl" class="input" type="date" [value]="faitLe()" [max]="max" (input)="faitLe.set(val($event))" /></div>
              </div>
              <div class="g2 sigs">
                <div class="field"><label for="co">Pour le concerné — nom complet</label>
                  <input id="co" class="input" placeholder="Prénom et nom du concerné" [value]="concerne()" (input)="concerne.set(val($event))" autocomplete="off" />
                  <if-sig-pad [label]="'du concerné' + (concerne().trim() ? ' ' + concerne().trim() : '')" [value]="concerneSig()" (signed)="concerneSig.set($event)" /></div>
                <div class="field"><label>Agents ARTP signataires — nom complet <span class="hint inl">Entrée = autre signataire</span></label>
                  @for (a of signataires(); track a.id; let i = $index) {
                    <div class="agent">
                      <div class="agent-h"><input class="input" [id]="'agn' + a.id" placeholder="Prénom et nom de l’agent" [value]="a.nom" (input)="setAgent(a.id, { nom: val($event) })" (keydown.enter)="agentEnter($event, i)" autocomplete="off" />
                        @if (signataires().length > 1) { <button class="btn ghost sm" type="button" (click)="removeAgent(a.id)" [attr.aria-label]="'Retirer le signataire ' + (i + 1)">×</button> }</div>
                      <if-sig-pad [label]="'de ' + (a.nom || 'l’agent ' + (i + 1))" [value]="a.sig" (signed)="setAgent(a.id, { sig: $event })" />
                    </div>
                  }
                  <button class="btn sm" type="button" (click)="addAgentRow()">+ Ajouter un signataire</button></div>
              </div>
            </section>
          </div>

          <aside class="side card">
            <h3>Récapitulatif</h3>
            <ul class="check">
              @for (c of checks(); track c.l) { <li [class.fin]="c.ok"><i>{{ c.ok ? '✓' : '○' }}</i>{{ c.l }}</li> }
            </ul>
            <div class="meter" role="progressbar" [attr.aria-valuenow]="progress()" aria-valuemin="0" aria-valuemax="100"><i [style.width.%]="progress()"></i></div>
            <p class="muted small">{{ total() }} équipement(s) · zone : {{ zone() || '—' }}</p>
            @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
            <button class="btn primary big" type="button" [disabled]="saving() || !canSave()" (click)="save()">{{ saving() ? 'Enregistrement…' : editId ? 'Enregistrer les modifications' : 'Enregistrer le PV' }}</button>
          </aside>
        </div>
      }
    </div>
  `,
  styles: `
    .layout { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 20px; align-items: start; }
    .forms { display: grid; gap: 16px; min-width: 0; }
    .sec h2 { display: flex; align-items: center; gap: 10px; margin: 0 0 14px; font-size: 18px; }
    .n { width: 28px; height: 28px; border-radius: 9px; background: linear-gradient(135deg, var(--blue-500), var(--navy-700)); color: #fff; display: grid; place-items: center; font-size: 14px; }
    .g2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; } .g3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; } .g4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
    .wide { grid-column: span 2; } .field { min-width: 0; } textarea.input { resize: vertical; font: inherit; }
    .hint.inl { display: inline; margin-left: 8px; font-weight: 400; }
    .hint { display: block; font-size: 12px; color: var(--ink-faint); margin-top: 4px; } .hint.err, .err { color: var(--st-both); }
    .eq { border: 1px solid var(--line); border-radius: 14px; padding: 16px; margin-bottom: 14px; background: linear-gradient(180deg, #fbfdff, #f4f8fe); display: grid; gap: 14px; }
    .eq > header { display: flex; justify-content: space-between; align-items: center; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
    .chip { border: 1px solid var(--line); background: var(--surface); border-radius: 999px; padding: 7px 14px; cursor: pointer; font: 600 13px var(--font-body); color: var(--ink-soft); transition: all .15s; }
    .chip:hover { border-color: var(--blue-400); } .chip.on { background: var(--navy-800); color: #fff; border-color: var(--navy-800); box-shadow: 0 6px 14px -6px rgba(13, 45, 97, .6); }
    .inline { display: flex; gap: 8px; } .u { width: 84px; flex: none; }
    .step { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--line); border-radius: 10px; background: #fff; height: 40px; } .step b { min-width: 34px; text-align: center; font-size: 16px; }
    .step button { all: unset; cursor: pointer; width: 36px; height: 38px; text-align: center; font-size: 20px; color: var(--blue-600); } .step button:hover { background: var(--blue-50); }
    .seg { display: inline-flex; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; background: #fff; }
    .seg button { all: unset; cursor: pointer; padding: 9px 22px; font-weight: 700; font-size: 13px; color: var(--ink-soft); } .seg button.on { background: var(--navy-800); color: #fff; }
    .geo { display: grid; gap: 10px; } .zone { margin-top: 14px; max-width: 460px; }
    .tags { display: flex; flex-wrap: wrap; gap: 8px; border: 1px solid var(--line); border-radius: 10px; padding: 7px; background: #fff; }
    .tag { display: inline-flex; align-items: center; gap: 6px; background: var(--blue-100); color: var(--navy-800); border-radius: 999px; padding: 4px 6px 4px 12px; font-weight: 600; font-size: 13px; }
    .tag button { all: unset; cursor: pointer; width: 20px; height: 20px; text-align: center; border-radius: 50%; } .tag button:hover { background: var(--blue-300); }
    .tag-in { all: unset; flex: 1; min-width: 180px; padding: 4px 6px; font-size: 14px; }
    .side { position: sticky; top: 16px; display: grid; gap: 12px; } .side h3 { margin: 0; }
    .check { list-style: none; margin: 0; padding: 0; display: grid; gap: 7px; font-size: 13.5px; } .check li { display: flex; gap: 8px; color: var(--ink-faint); } .check li.fin { color: var(--ink); } .check i { font-style: normal; width: 18px; color: var(--ink-faint); } .check li.fin i { color: var(--st-ok); font-weight: 800; }
    .meter { height: 8px; background: var(--blue-100); border-radius: 6px; overflow: hidden; } .meter i { display: block; height: 100%; background: linear-gradient(90deg, var(--blue-400), var(--st-ok)); transition: width .3s; }
    .big { height: 48px; font-size: 15px; justify-content: center; }
    .done { text-align: center; display: grid; justify-items: center; gap: 12px; padding: 40px 24px; animation: pop .5s cubic-bezier(.2,.7,.2,1); }
    @keyframes pop { from { opacity: 0; transform: scale(.96) translateY(10px); } }
    .tick { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; background: linear-gradient(135deg, #3ac98a, #12794d); box-shadow: 0 12px 28px -8px #12794d; }
    .tick svg { width: 34px; height: 34px; fill: none; stroke: #fff; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
    .notif { background: var(--st-ok-bg); color: var(--st-ok); border-radius: 12px; padding: 10px 16px; font-weight: 600; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; justify-content: center; } .notif.bad { background: var(--st-lb-bg); color: #7a5b00; }
    .linked { background: var(--blue-50); border-left: 4px solid var(--blue-500); margin-bottom: 14px; }
    .center { justify-content: center; }
    .unit { align-self: center; font-weight: 700; color: var(--ink-soft); } .seg .fixed { padding: 9px 22px; font-weight: 700; font-size: 13px; cursor: default; }
    .fl { margin-bottom: 14px; } .sigs { align-items: start; } .agent { display: grid; gap: 6px; margin-bottom: 12px; } .agent-h { display: flex; gap: 8px; } .agent-h .input { flex: 1; }
    .spin { width: 16px; height: 16px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: sp .7s linear infinite; } @keyframes sp { to { transform: rotate(360deg); } }
    @media (max-width: 1100px) { .layout { grid-template-columns: 1fr; } .side { position: static; } .g4 { grid-template-columns: repeat(2, 1fr); } }
    @media (max-width: 700px) { .g2, .g3 { grid-template-columns: 1fr; } .wide { grid-column: auto; } }
  `,
})
export class IfNouveau {
  protected readonly Math = Math;
  private readonly store = inject(InterfStore);
  private readonly libelle = inject(Libelle);
  private readonly ia = inject(ModeleIaService);
  private readonly notify = inject(NotifyService);
  private readonly qos = inject(QosStore);
  private readonly auth = inject(AuthService);
  private readonly plaintes = inject(PlainteStore);
  private readonly route = inject(ActivatedRoute);
  private readonly plainteId = this.route.snapshot.queryParamMap.get('plainte') ?? '';
  /** Identifiant du PV en cours de modification (arrivée depuis le Registre). */
  protected readonly editId = this.route.snapshot.queryParamMap.get('edit') ?? '';
  private loaded = false;
  /** Plainte à l'origine de ce PV (arrivée depuis le menu Plainte). */
  protected readonly plainte = computed(() => (this.plainteId ? this.plaintes.get(this.plainteId) : undefined));
  private prefilled = false;
  constructor() {
    effect(() => {
      if (!this.editId || this.loaded) return;
      const d = this.store.get(this.editId);
      if (!d) return;
      this.loaded = true;
      untracked(() => this.loadPv(d));
    });
    effect(() => {
      const p = this.plainte();
      if (!p || this.prefilled) return;
      this.prefilled = true;
      if (p.lat !== null && p.lon !== null) this.setLine(0, { latT: p.lat.toFixed(6), lonT: p.lon.toFixed(6) });
      if (p.zone || p.localite) this.zoneText.set(p.zone || p.localite);
      if (p.adresse) this.adresse.set(p.adresse);
      if (p.statut === 'NOUVELLE') void this.plaintes.patch(p.id, { statut: 'EN_COURS', priseEnChargePar: this.notifyName() }).catch(() => undefined);
    });
  }
  protected qosOk = (d: Demantelement) => concerneQos(d);
  /** Recharge un PV existant dans le formulaire. */
  private loadPv(d: Demantelement) {
    this.raisonSociale.set(d.raisonSociale); this.adresse.set(d.adresse); this.prenomNom.set(d.prenomNom); this.telephone.set(d.telephone); this.email.set(d.email);
    this.lines.set(d.equipements.length ? d.equipements.map((e): LineForm => ({
      types: typesOf(e), freqUnit: 'MHz', autre: e.autre ?? '', designation: e.designation ?? '', nombre: e.nombre, puissanceUnit: e.puissanceUnit, frequences: e.frequences ?? '', statut: e.statut, observation: e.observation ?? '',
      lonT: e.lon === null ? '' : String(e.lon), latT: e.lat === null ? '' : String(e.lat), altT: e.altitude === null ? '' : String(e.altitude), hautT: e.hauteur === null ? '' : String(e.hauteur), puisT: e.puissance === null ? '' : String(e.puissance), map: false,
    })) : [blankLine()]);
    this.zoneText.set(d.zone || null);
    this.raisons.set([...d.raisons]); this.raisonAutre.set(d.raisonAutre ?? ''); this.installation.set(d.installation ?? '');
    this.ops.set([...d.operateurs]); this.opAutre.set(d.operateurAutre ?? ''); this.notes.set(d.notes ?? '');
    this.faitA.set(d.faitA); this.faitLe.set(d.faitLe); this.concerne.set(d.concerne ?? ''); this.concerneSig.set(d.signatureConcerne ?? '');
    const sg = d.signataires?.length ? d.signataires : d.agents.map((nom) => ({ nom, signature: '' }));
    this.seq = Math.max(1, sg.length);
    this.signataires.set(sg.length ? sg.map((a, i) => ({ id: i + 1, nom: a.nom, sig: a.signature })) : [{ id: 1, nom: '', sig: '' }]);
  }
  private notifyName() { return this.auth.user()?.name ?? ''; }
  protected readonly types: EquipType[] = ['REPETEUR_MOBILE', 'AMPLI_TV', 'RECEPTEUR_CATV', 'AUTRE'];
  protected readonly raisonKeys = Object.keys(RAISON_LABEL) as Raison[];
  protected readonly operateurs = OPERATEURS;
  protected readonly zoneNames = ZONES.map((z) => z[0]);
  protected readonly max = today();
  protected label = (t: EquipType) => EQUIP_LABEL[t];
  protected rlabel = (r: Raison) => RAISON_LABEL[r];

  protected readonly raisonSociale = signal('');
  protected readonly adresse = signal('');
  protected readonly prenomNom = signal('');
  protected readonly telephone = signal('');
  protected readonly email = signal('');
  protected readonly lines = signal<LineForm[]>([blankLine()]);
  protected readonly zoneText = signal<string | null>(null);
  protected readonly raisons = signal<Raison[]>([]);
  protected readonly raisonAutre = signal('');
  protected readonly installation = signal('');
  protected readonly ops = signal<string[]>([]);
  protected readonly opAutre = signal('');
  protected readonly notes = signal('');
  protected readonly faitA = signal('Dakar');
  protected readonly faitLe = signal(today());
  protected readonly concerne = signal('');
  protected readonly concerneSig = signal('');
  private seq = 1;
  protected readonly signataires = signal<{ id: number; nom: string; sig: string }[]>([{ id: 1, nom: '', sig: '' }]);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly saved = signal<Demantelement | null>(null);
  protected readonly notifState = signal<{ kind: 'sending' | 'ok' | 'warn' | 'skip' | 'edit'; n?: number; msg?: string; sans?: boolean }>({ kind: 'sending' });
  protected readonly locating = signal(false);
  protected readonly geoErr = signal('');


  protected val = (e: Event) => (e.target as HTMLInputElement).value;
  protected readonly secteur = computed(() => sectorOf(this.raisonSociale()));
  protected readonly emailOk = computed(() => !this.email() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email().trim()));
  protected num = (t: string, a: 'lat' | 'lon') => parseCoord(t, a).value;
    protected coordNote(t: string, a: 'lat' | 'lon'): { text: string; err: boolean } | null {
    if (!t.trim()) return null;
    const p = parseCoord(t, a);
    if (p.value === null) return { text: p.note || 'Valeur non reconnue', err: true };
    return { text: `${p.value.toFixed(6)}° — ${fmtDms(p.value, a)}${p.note ? ' · ' + p.note : ''}`, err: false };
  }
  private readonly first = computed(() => { for (const l of this.lines()) { const la = parseCoord(l.latT, 'lat').value; const lo = parseCoord(l.lonT, 'lon').value; if (la !== null && lo !== null) return { la, lo }; } return null; });
  protected readonly zoneAuto = computed(() => { const f = this.first(); return f ? nearestZone(f.la, f.lo) : null; });
  protected readonly zone = computed(() => this.zoneText() ?? this.zoneAuto()?.name ?? '');
  protected setZone(v: string) { this.zoneText.set(v); }
  protected readonly total = computed(() => this.lines().reduce((s, l) => s + l.nombre, 0));
  protected readonly checks = computed(() => [
    { l: 'Utilisateur identifié (raison sociale, adresse, nom)', ok: !!this.raisonSociale().trim() && !!this.adresse().trim() && !!this.prenomNom().trim() },
    { l: 'Équipement décrit (rôle, nombre)', ok: this.lines().every((l) => l.types.length > 0 && l.nombre >= 1 && (!l.types.includes('AUTRE') || !!l.autre.trim())) },
    { l: 'Coordonnées GPS renseignées', ok: !!this.first() },
    { l: 'Raison d’installation indiquée', ok: this.raisons().length > 0 },
    { l: 'Opérateur concerné indiqué', ok: this.ops().length > 0 || !!this.opAutre().trim() },
      ]);
  protected readonly progress = computed(() => Math.round((this.checks().filter((c) => c.ok).length / this.checks().length) * 100));
  protected readonly canSave = computed(() => !!this.raisonSociale().trim() && !!this.adresse().trim() && !!this.prenomNom().trim() && this.emailOk() && this.lines().every((l) => l.nombre >= 1) && !!this.faitLe());

  protected setLine(i: number, p: Partial<LineForm>) { this.lines.update((a) => a.map((l, k) => (k === i ? { ...l, ...p } : l))); }
  protected toggleType(i: number, t: EquipType) { const cur = this.lines()[i].types; const n = cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]; if (n.length) this.setLine(i, { types: this.types.filter((x) => n.includes(x)) }); }
  protected addLine() { this.lines.update((a) => [...a, blankLine()]); }
  protected removeLine(i: number) { this.lines.update((a) => a.filter((_, k) => k !== i)); }
  protected pick(i: number, p: { lat: number; lon: number }) { this.setLine(i, { latT: String(p.lat), lonT: String(p.lon) }); }
  protected toggleRaison(r: Raison) { this.raisons.update((a) => (a.includes(r) ? a.filter((x) => x !== r) : [...a, r])); }
  protected toggleOp(o: string) { this.ops.update((a) => (a.includes(o) ? a.filter((x) => x !== o) : [...a, o])); }
  protected setAgent(id: number, p: Partial<{ nom: string; sig: string }>) { this.signataires.update((a) => a.map((x) => (x.id === id ? { ...x, ...p } : x))); }
  protected addAgentRow(afterIndex?: number) {
    const id = ++this.seq;
    this.signataires.update((a) => { const n = [...a]; n.splice(afterIndex === undefined ? n.length : afterIndex + 1, 0, { id, nom: '', sig: '' }); return n; });
    setTimeout(() => document.getElementById('agn' + id)?.focus(), 30);
  }
  /** Entrée dans le champ du nom : le curseur passe à une nouvelle ligne pour le signataire suivant. */
  protected agentEnter(e: Event, i: number) { e.preventDefault(); if ((e.target as HTMLInputElement).value.trim()) this.addAgentRow(i); }
  protected removeAgent(id: number) { this.signataires.update((l) => (l.length > 1 ? l.filter((x) => x.id !== id) : l)); }

  protected locate(i: number) {
    this.geoErr.set('');
    if (!navigator.geolocation) { this.geoErr.set('La géolocalisation n’est pas disponible sur cet appareil.'); return; }
    this.locating.set(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { this.locating.set(false); this.setLine(i, { latT: p.coords.latitude.toFixed(6), lonT: p.coords.longitude.toFixed(6), ...(p.coords.altitude !== null ? { altT: String(Math.round(p.coords.altitude)) } : {}) }); },
      () => { this.locating.set(false); this.geoErr.set('Position indisponible : autorisez la localisation ou saisissez les coordonnées.'); },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }

  /** Chaque PV de démantèlement alimente la mémoire IA : position réelle, équipements, fréquences, opérateurs, puissance. */
  private async apprendreIa(d: Demantelement) {
    const pos = d.equipements.filter((e) => e.lat !== null && e.lon !== null);
    if (!pos.length) return;
    const lat = pos.reduce((s, e) => s + e.lat!, 0) / pos.length, lon = pos.reduce((s, e) => s + e.lon!, 0) / pos.length;
    const prev = this.ia.modele().memoire.echantillons.find((x) => x.id === d.id);
    try {
      await this.ia.apprendre({
        id: d.id, at: d.createdAt, lat, lon, zone: d.zone, secteur: d.secteur,
        types: [...new Set(d.equipements.flatMap((e) => typesOf(e)))], freqMHz: [...new Set(d.equipements.flatMap((e) => e.freqMHz))],
        operateurs: [...d.operateurs, ...(d.operateurAutre ? [d.operateurAutre] : [])],
        puissanceDbm: pos[0].puissanceUnit === 'dBm' ? pos[0].puissance : null,
        ...(prev?.releves ? { releves: prev.releves, estime: prev.estime ?? null, erreurM: prev.erreurM ?? null } : {}),
      });
    } catch { /* la mémoire locale reste à jour ; erreur affichée sur la page Mémoire IA */ }
  }

  protected async save() {
    if (!this.canSave()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const f = this.first();
      const equipements: EquipLine[] = this.lines().map((l) => {
        const lat = parseCoord(l.latT, 'lat').value;
        const lon = parseCoord(l.lonT, 'lon').value;
        const fr = l.frequences.trim();
        const frU = fr && !/[kmg]hz/i.test(fr) ? `${fr} ${l.freqUnit}` : fr;
        return { type: l.types[0], types: l.types, autre: l.autre.trim(), designation: l.designation.trim(), nombre: l.nombre, puissance: toNum(l.puisT), puissanceUnit: 'dBm' as PuissanceUnit, frequences: frU, freqMHz: parseFreqs(frU), lat, lon, altitude: toNum(l.altT), hauteur: toNum(l.hautT), statut: 'ETEINT', observation: l.observation.trim() };
      });
      const payload: NewPv = {
        raisonSociale: this.raisonSociale().trim(), adresse: this.adresse().trim(), prenomNom: this.prenomNom().trim(), telephone: this.telephone().trim(), email: this.email().trim(), equipements,
        raisons: this.raisons(), raisonAutre: this.raisonAutre().trim(), installation: this.installation().trim(), operateurs: this.ops(), operateurAutre: this.opAutre().trim(),
        faitA: this.faitA().trim(), faitLe: this.faitLe(), agents: this.signataires().map((a) => a.nom.trim()).filter(Boolean), signataires: this.signataires().filter((a) => a.nom.trim()).map((a) => ({ nom: a.nom.trim(), signature: a.sig })), signatureConcerne: this.concerneSig(), concerne: this.concerne().trim() || this.prenomNom().trim(), ...(this.plainte() ? { plainteId: this.plainte()!.id, plainteNumero: this.plainte()!.numero } : {}), zone: this.zone().trim(), lat: f?.la ?? null, lon: f?.lo ?? null,
        secteur: this.secteur(), notes: this.notes().trim(),
      };
      if (this.editId) {
        const old = this.store.get(this.editId);
        if (!old) throw new Error('PV introuvable');
        const d = await this.store.update(this.editId, { ...payload, ...(old.plainteId ? { plainteId: old.plainteId, plainteNumero: old.plainteNumero } : {}) });
        this.saved.set(d);
        void this.apprendreIa(d);
        this.notifState.set({ kind: 'edit' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const lib = await this.libelle.demander('Libellé du PV', payload.raisonSociale ? `PV — ${payload.raisonSociale}` : '', 'Libellé du procès-verbal'); if (lib === null) return;
      const d = await this.store.add({ ...payload, libelle: lib });
      this.saved.set(d);
      void this.apprendreIa(d);
      this.notifState.set({ kind: 'sending' });
      const pl = this.plainte();
      if (pl) void this.plaintes.patch(pl.id, { statut: 'PV_ETABLI', pvIds: [...pl.pvIds, d.id] }).catch(() => undefined);
      // Seuls les PV qui affectent les services des opérateurs (couverture, données, appels) vont à l'équipe QoS/QoE.
      if (concerneQos(d)) this.sendToQos(d); else this.notifState.set({ kind: 'skip' });
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Enregistrement impossible. Vérifiez la connexion et les règles Firestore.');
    } finally {
      this.saving.set(false);
    }
  }

  /** Notifie les agents QoS/QoE et ouvre le ticket de suivi (que l'e-mail parte ou non). */
  private sendToQos(d: Demantelement): void {
    this.notifState.set({ kind: 'sending' });
    this.notify.sendPv(d)
      .catch((e) => ({ ok: false, recipients: 0, reason: e instanceof Error ? e.message : 'erreur réseau' }) as NotifyResult)
      .then(async (r) => {
        await this.qos.create(ticketFromPv(d, r.ok)).catch(() => undefined);
        this.notifState.set(r.ok ? { kind: 'ok', n: r.recipients, sans: !!r.sansPieceJointe } : { kind: 'warn', msg: r.reason === 'Envoi e-mail non configuré (EmailJS)' ? 'Les agents QoS/QoE ne sont pas encore notifiés automatiquement (EmailJS non configuré). Le ticket de suivi a bien été créé.' : `Notification non envoyée : ${r.reason}. Le ticket de suivi a bien été créé.` });
      });
  }
  /** Décision manuelle de l'agent : transmettre à l'équipe QoS/QoE un PV qui ne remplit pas les conditions automatiques. */
  protected forceQos(d: Demantelement) { this.sendToQos(d); }

  protected mailto(d: Demantelement) { return this.notify.mailtoPv(d, []); }
  protected pdf(d: Demantelement) { void downloadPvPdf(d); }
  protected reset() {
    this.saved.set(null);
    this.raisonSociale.set(''); this.adresse.set(''); this.prenomNom.set(''); this.telephone.set(''); this.email.set('');
    this.concerneSig.set(''); this.seq = 1; this.signataires.set([{ id: 1, nom: '', sig: '' }]); this.lines.set([blankLine()]); this.zoneText.set(null); this.raisons.set([]); this.raisonAutre.set(''); this.installation.set(''); this.ops.set([]); this.opAutre.set(''); this.notes.set(''); this.concerne.set('');
    this.faitLe.set(today());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
