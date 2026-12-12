import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { fmtDms } from '../engine/geo';
import { downloadPvPdf } from '../io/pv-pdf';
import { Demantelement, EQUIP_SHORT, EquipLine, EquipType, RAISON_LABEL, totalEquipements, typesOf } from '../models';
import { InterfStore } from '../services/interf-store.service';
import { NotifyService } from '../services/notify.service';

@Component({
  selector: 'if-registre',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Traitement des interférences</div>
          <h1>Registre des PV de démantèlement</h1>
          <p>Archive partagée entre tous les agents : chaque PV est consultable, téléchargeable en PDF et localisable sur la carte.</p>
        </div>
        <a class="btn primary" routerLink="/interferences/nouveau">+ Nouveau PV</a>
      </header>

      @if (store.error()) { <p class="card err" role="alert">{{ store.error() }}</p> }

      <div class="card bar">
        <input class="input grow" type="search" aria-label="Rechercher" [value]="q()" (input)="q.set(val($event))" />
        <select class="select" aria-label="Type d’équipement" (change)="type.set(val($event))">
          <option value="">Tous les équipements</option>
          @for (t of types; track t[0]) { <option [value]="t[0]">{{ t[1] }}</option> }
        </select>
        <select class="select" aria-label="Zone" (change)="zone.set(val($event))">
          <option value="">Toutes les zones</option>
          @for (z of zones(); track z) { <option [value]="z">{{ z }}</option> }
        </select>
        <span class="muted small">{{ rows().length }} / {{ store.items().length }} PV</span>
      </div>

      <div class="layout" [class.open]="!!sel()">
        <div class="card table-wrap">
          <table class="data">
            <thead><tr><th>N° PV</th><th>Date</th><th>Raison sociale</th><th>Zone</th><th>Équipements</th><th>Saisi par</th></tr></thead>
            <tbody>
              @for (d of rows(); track d.id) {
                <tr tabindex="0" [class.sel]="sel()?.id === d.id" (click)="select(d.id)" (keydown.enter)="select(d.id)">
                  <td><b>{{ d.numero }}</b></td>
                  <td>{{ d.faitLe }}</td>
                  <td>{{ d.raisonSociale }}</td>
                  <td>{{ d.zone || '—' }}</td>
                  <td>{{ resume(d) }}</td>
                  <td class="muted">{{ d.ownerName }}</td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="empty">{{ store.loading() ? 'Chargement…' : 'Aucun PV. Enregistrez le premier démantèlement.' }}</td></tr>
              }
            </tbody>
          </table>
        </div>

        @if (sel(); as d) {
          <aside class="card detail" aria-label="Détail du PV">
            <header><div><div class="eyebrow">PV de démantèlement</div><h2>{{ d.numero }}</h2></div><button class="btn ghost sm" type="button" (click)="selId.set(null)" aria-label="Fermer">✕</button></header>
            <dl>
              <dt>Raison sociale</dt><dd>{{ d.raisonSociale }} <span class="badge neutral">{{ d.secteur }}</span></dd>
              <dt>Adresse</dt><dd>{{ d.adresse }}</dd>
              <dt>Contact</dt><dd>{{ d.prenomNom }}<br>{{ d.telephone || '—' }} · {{ d.email || '—' }}</dd>
              <dt>Zone</dt><dd>{{ d.zone || '—' }}</dd>
              <dt>Fait à / le</dt><dd>{{ d.faitA }}, {{ d.faitLe }}</dd>
              <dt>Raisons</dt><dd>{{ raisons(d) }}</dd>
              <dt>Opérateurs</dt><dd>{{ ops(d) }}</dd>
              <dt>Installation</dt><dd>{{ d.installation || '—' }}</dd>
              <dt>Agents ARTP</dt><dd>{{ d.agents.join(', ') }}</dd>
              <dt>Saisi par</dt><dd>{{ d.ownerName }} · {{ d.createdAt.slice(0, 16).replace('T', ' ') }}</dd>
            </dl>
            <h3>Équipements</h3>
            @for (e of d.equipements; track $index) {
              <div class="eq">
                <b>{{ e.nombre }} × {{ roles(e) }}</b> {{ e.designation }}
                <div class="muted small">{{ e.puissance !== null ? e.puissance + ' ' + e.puissanceUnit : 'Puissance n.c.' }} · {{ e.frequences || 'Fréquence n.c.' }} · {{ e.statut === 'ACTIF' ? 'Actif' : 'Éteint' }}</div>
                @if (e.lat !== null && e.lon !== null) { <div class="muted small">{{ dms(e.lat, 'lat') }} · {{ dms(e.lon, 'lon') }}@if (e.hauteur !== null) { · h {{ e.hauteur }} m }</div> }
                @if (e.observation) { <div class="small">{{ e.observation }}</div> }
              </div>
            }
            @if (d.notes) { <p class="small">{{ d.notes }}</p> }
            <div class="row">
              <button class="btn primary" type="button" (click)="pdf(d)">PDF du PV</button>
              @if (d.lat !== null) { <a class="btn" routerLink="/interferences/carte" [queryParams]="{ pv: d.id }">Sur la carte</a> }
              <button class="btn" type="button" [disabled]="mailing()" (click)="mail(d)">{{ mailing() ? 'Envoi…' : 'E-mail' }}</button>
              @if (mine(d)) { <a class="btn" routerLink="/interferences/nouveau" [queryParams]="{ edit: d.id }">Modifier</a> }
              @if (mine(d)) { <button class="btn ghost danger" type="button" (click)="askDel.set(!askDel())">Supprimer</button> }
            </div>
            @if (mailMsg(); as m) { <p class="mailmsg" [class.bad]="m.warn" role="status">{{ m.text }} @if (m.warn) { <a [href]="notify.mailtoPv(d, [])">Préparer un brouillon dans ma messagerie</a> }</p> }
            @if (askDel()) { <div class="confirm">Supprimer définitivement ce PV ? <button class="btn sm danger" type="button" (click)="del(d)">Oui, supprimer</button> <button class="btn sm ghost" type="button" (click)="askDel.set(false)">Annuler</button></div> }
          </aside>
        }
      </div>
    </div>
  `,
  styles: `
    .mailmsg { font-size: 13px; font-weight: 600; color: #14633a; margin: 10px 0 0; } .mailmsg.bad { color: #8a4b00; }
    .bar { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin-bottom: 16px; } .bar .grow { min-width: 240px; }
    .layout { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); align-items: start; } .layout.open { grid-template-columns: minmax(0, 1fr) 400px; }
    tbody tr { cursor: pointer; } tbody tr.sel { background: var(--blue-50); } tr:focus-visible { outline: 2px solid var(--blue-500); outline-offset: -2px; }
    .empty { text-align: center; color: var(--ink-faint); padding: 36px; }
    .detail { position: sticky; top: 16px; max-height: calc(100vh - 32px); overflow: auto; animation: in .25s ease; } @keyframes in { from { opacity: 0; transform: translateX(14px); } }
    .detail header { display: flex; justify-content: space-between; gap: 8px; } .detail h2 { margin: 2px 0 8px; font-size: 20px; } .detail h3 { margin: 16px 0 8px; font-size: 14px; }
    dl { display: grid; grid-template-columns: 110px 1fr; gap: 8px 12px; margin: 0; font-size: 13.5px; } dt { color: var(--ink-faint); } dd { margin: 0; }
    .eq { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; margin-bottom: 8px; background: var(--blue-50); }
    .danger { color: var(--st-both); } .confirm { margin-top: 10px; background: #fdecec; padding: 10px; border-radius: 10px; font-size: 13px; }
    .err { color: var(--st-both); }
    @media (max-width: 1100px) { .layout.open { grid-template-columns: 1fr; } .detail { position: static; max-height: none; } }
  `,
})
export class IfRegistre {
  protected readonly store = inject(InterfStore);
  protected readonly notify = inject(NotifyService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  protected readonly types = Object.entries(EQUIP_SHORT);
  protected readonly q = signal('');
  protected readonly type = signal('');
  protected readonly zone = signal('');
  protected readonly selId = signal<string | null>(null);
  protected readonly askDel = signal(false);
  protected readonly mailing = signal(false);
  protected readonly mailMsg = signal<{ text: string; warn: boolean } | null>(null);
  /** Envoi manuel du PV (avec le PDF) aux agents QoS/QoE par EmailJS. */
  protected async mail(d: Demantelement) {
    this.mailing.set(true); this.mailMsg.set(null);
    const r = await this.notify.sendPv(d).catch((e) => ({ ok: false, recipients: 0, reason: e instanceof Error ? e.message : 'erreur réseau', sansPieceJointe: false }));
    this.mailMsg.set(r.ok ? { text: `PV envoyé à ${r.recipients} agent(s) QoS/QoE${r.sansPieceJointe ? ' (sans PDF joint, avec le lien vers le PV)' : ''}.`, warn: false } : { text: `Non envoyé : ${r.reason ?? 'erreur'}.`, warn: true });
    this.mailing.set(false);
  }

  constructor() {
    const pv = this.route.snapshot.queryParamMap.get('pv');
    if (pv) this.selId.set(pv);
  }
  protected val = (e: Event) => (e.target as HTMLInputElement).value;
  protected readonly zones = computed(() => [...new Set(this.store.items().map((d) => d.zone).filter(Boolean))].sort());
  protected readonly rows = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.store.items().filter((d) => {
      if (this.zone() && d.zone !== this.zone()) return false;
      if (this.type() && !d.equipements.some((e) => typesOf(e).includes(this.type() as EquipType))) return false;
      if (!q) return true;
      return [d.numero, d.raisonSociale, d.zone, d.adresse, d.prenomNom, d.ownerName, ...d.agents, ...d.equipements.map((e) => e.designation)].join(' ').toLowerCase().includes(q);
    });
  });
  protected readonly sel = computed(() => (this.selId() ? this.store.get(this.selId()!) ?? null : null));
  protected select(id: string) { this.askDel.set(false); this.selId.set(id); }
  protected resume(d: Demantelement) { const n = totalEquipements(d); return `${n} · ${[...new Set(d.equipements.flatMap((e) => typesOf(e).map((t) => EQUIP_SHORT[t])))].join(', ')}`; }
  protected roles = (e: EquipLine) => typesOf(e).map((t) => (t === 'AUTRE' ? e.autre || 'Autre' : EQUIP_SHORT[t])).join(' + ');
  protected short = (t: keyof typeof EQUIP_SHORT) => EQUIP_SHORT[t];
  protected raisons = (d: Demantelement) => d.raisons.map((r) => ((r === 'AUTRE' || r === 'AUTRE_QOS') && d.raisonAutre ? `${RAISON_LABEL[r]} : ${d.raisonAutre}` : RAISON_LABEL[r])).join(' · ') || '—';
  protected ops = (d: Demantelement) => [...d.operateurs, d.operateurAutre].filter(Boolean).join(', ') || '—';
  protected dms = (v: number, a: 'lat' | 'lon') => fmtDms(v, a);
  protected mine = (d: Demantelement) => d.uid === (this.auth.user()?.uid ?? 'local');
  protected pdf(d: Demantelement) { void downloadPvPdf(d); }
  protected async del(d: Demantelement) { await this.store.remove(d.id); this.selId.set(null); this.askDel.set(false); }
}
