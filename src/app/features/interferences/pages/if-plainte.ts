import { Libelle } from '../../../core/libelle.service';
import { OpBadge } from '../../../core/op-badge';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DmsInput } from '../../../core/dms-input';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { CoordPicker } from '../components/coord-picker';
import { nearestZone, parseCoord } from '../engine/geo';
import { PLAINTE_LABEL, Plainte, PlainteStatut } from '../models';
import { NotifyService } from '../services/notify.service';
import { PlainteStore } from '../services/plainte-store.service';
import { OPERATEURS } from '../models';

const today = () => new Date().toISOString().slice(0, 10);

@Component({
  selector: 'if-plainte',
  imports: [OpBadge, DmsInput, RouterLink, CoordPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">Traitement des interférences</div>
        <h1>Plaintes pour brouillage</h1>
      </div></header>

      <div class="layout">
        <section class="card">
          <h2>{{ editId() ? 'Modifier la plainte ' + editNum() : 'Nouvelle plainte' }}</h2>
          <form (submit)="$event.preventDefault(); save()" class="form">
            <div class="g2">
              <div class="field"><label for="st">Opérateur ou structure plaignante *</label>
                <input id="st" class="input" list="ops" [value]="structure()" (input)="structure.set(val($event))" autocomplete="off" />
                @if (structure()) { <div class="opprev"><op-badge [op]="structure()" /></div> }
                <datalist id="ops">@for (o of operateurs; track o) { <option [value]="o"></option> }</datalist></div>
              <div class="field"><label for="dc">Date du constat</label><input id="dc" class="input" type="date" [max]="max" [value]="dateConstat()" (input)="dateConstat.set(val($event))" /></div>
              <div class="field"><label for="lo">Localité *</label><input id="lo" class="input" [value]="localite()" (input)="localite.set(val($event))" autocomplete="off" /></div>
              <div class="field"><label for="ad">Adresse ou lieu précis</label><input id="ad" class="input" [value]="adresse()" (input)="adresse.set(val($event))" autocomplete="off" /></div>
            </div>

            <fieldset class="coords"><legend>Coordonnées géographiques</legend>
              <div class="g2">
                <div class="field"><label for="la">Latitude</label><input id="la" class="input" dms="lat" [value]="latT()" (input)="latT.set(val($event))" placeholder="14°44'18,6&quot;" />
                  @if (latT() && lat() === null) { <span class="hint bad">Valeur non reconnue.</span> }</div>
                <div class="field"><label for="ln">Longitude</label><input id="ln" class="input" dms="lon" [value]="lonT()" (input)="lonT.set(val($event))" placeholder="17°18'49,8&quot;" />
                  @if (lonT() && lon() === null) { <span class="hint bad">Valeur non reconnue.</span> }</div>
              </div>
              <div class="row"><button class="btn sm" type="button" (click)="locate()">Ma position</button><button class="btn sm ghost" type="button" (click)="map.set(!map())">{{ map() ? 'Masquer la carte' : 'Choisir sur la carte' }}</button>
                @if (zoneAuto()) { <span class="badge neutral">Zone : {{ zoneAuto() }}</span> } @if (geoErr()) { <span class="hint bad">{{ geoErr() }}</span> }</div>
              @if (map()) { <if-coord-picker [lat]="lat()" [lon]="lon()" (picked)="pickCoord($event)" /> }
            </fieldset>

            <div class="field"><label for="de">Description du problème *</label>
              <textarea id="de" class="input" rows="4" [value]="description()" (input)="description.set(val($event))"></textarea></div>

            <details class="more" [open]="complementsOpen()"><summary>Informations complémentaires</summary>
              <div class="g2">
                <div class="field"><label for="sc">Station ou site concerné</label><input id="sc" class="input" [value]="station()" (input)="station.set(val($event))" /></div>
                <div class="field"><label for="fq">Fréquence ou bande concernée</label><input id="fq" class="input" [value]="frequence()" (input)="frequence.set(val($event))" /></div>
                <div class="field"><label for="cn">Contact du plaignant</label><input id="cn" class="input" [value]="contactNom()" (input)="contactNom.set(val($event))" /></div>
                <div class="field"><label for="ct">Téléphone</label><input id="ct" class="input" inputmode="tel" [value]="contactTel()" (input)="contactTel.set(val($event))" /></div>
                <div class="field wide"><label for="ce">E-mail</label><input id="ce" class="input" type="email" [value]="contactEmail()" (input)="contactEmail.set(val($event))" /></div>
                <div class="field wide"><label for="cp">Autres précisions</label><textarea id="cp" class="input" rows="3" [value]="complements()" (input)="complements.set(val($event))"></textarea></div>
              </div></details>

            @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
            @if (notif(); as n) { <p class="notif" [class.bad]="n.warn" role="status">{{ n.text }} @if (n.warn && last()) { <a class="btn sm" [href]="notify.mailtoPlainte(last()!)">Préparer l’e-mail dans ma messagerie</a> }</p> }
            <div class="row"><button class="btn primary" type="submit" [disabled]="!canSave() || saving()">{{ saving() ? 'Enregistrement…' : editId() ? 'Enregistrer les modifications' : 'Enregistrer la plainte' }}</button>
              @if (editId()) { <button class="btn ghost" type="button" (click)="cancelEdit()">Annuler la modification</button> }</div>
          </form>
        </section>

        <section class="card list">
          <div class="head"><h2>Plaintes enregistrées</h2>
            <div class="seg" role="group" aria-label="Filtrer par statut">
              @for (f of filters; track f.k) { <button type="button" [class.on]="filter() === f.k" (click)="filter.set(f.k)">{{ f.l }} <b>{{ count(f.k) }}</b></button> }
            </div></div>
          @if (store.error()) { <p class="err">{{ store.error() }}</p> }
          @for (p of shown(); track p.id) {
            <article class="pl" [class.sel]="p.id === focus">
              <div class="top"><b>{{ p.libelle || p.numero }}</b><span class="badge" [class]="'st-' + p.statut">{{ label[p.statut] }}</span></div>
              <div><strong><op-badge [op]="p.structure" /></strong> — {{ p.localite }}@if (p.adresse) { , {{ p.adresse }} }</div>
              <p class="small">{{ p.description }}</p>
              <div class="muted small">Saisie par {{ p.ownerName }} le {{ date(p.createdAt) }}@if (p.priseEnChargePar) { · pris en charge par {{ p.priseEnChargePar }} }@if (p.pvIds.length) { · {{ p.pvIds.length }} PV lié(s) }</div>
              <div class="row">
                @if (p.statut !== 'PV_ETABLI') { <a class="btn sm primary" routerLink="/interferences/nouveau" [queryParams]="{ plainte: p.id }">Établir le PV</a> }
                @if (p.statut === 'NOUVELLE') { <button class="btn sm" type="button" (click)="take(p)">Prendre en charge</button> }
                <button class="btn sm" type="button" [disabled]="mailing() === p.id" (click)="mail(p)">{{ mailing() === p.id ? 'Envoi…' : 'E-mail' }}</button>
                @if (mailMsg()[p.id]; as m) { <span class="mailmsg" [class.bad]="m.warn" role="status">{{ m.text }} @if (m.warn) { <a [href]="notify.mailtoPlainte(p)">Brouillon dans ma messagerie</a> }</span> }
                @if (canManage(p)) { <button class="btn sm" type="button" (click)="edit(p)">Modifier</button> }
                @if (canManage(p) && confirmDel() !== p.id) { <button class="btn sm danger" type="button" [disabled]="p.pvIds.length > 0" [attr.title]="p.pvIds.length ? 'Suppression impossible : un PV est lié à cette plainte' : null" (click)="confirmDel.set(p.id)">Supprimer</button> }
                @if (confirmDel() === p.id) { <span class="mailmsg bad">Supprimer définitivement ? <button class="btn sm danger" type="button" (click)="remove(p)">Oui, supprimer</button> <button class="btn sm ghost" type="button" (click)="confirmDel.set('')">Non</button></span> }
                @if (p.lat !== null) { <a class="btn sm ghost" [href]="'https://www.openstreetmap.org/?mlat=' + p.lat + '&mlon=' + p.lon + '#map=16/' + p.lat + '/' + p.lon" target="_blank" rel="noopener">Voir le lieu</a> }
              </div>
            </article>
          } @empty { <p class="muted">{{ store.loading() ? 'Chargement…' : 'Aucune plainte dans cette catégorie.' }}</p> }
        </section>
      </div>
    </div>
  `,
  styles: `
    .opprev { margin-top: 6px; }
    .layout { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 18px; align-items: start; } @media (max-width: 1100px) { .layout { grid-template-columns: 1fr; } }
    h2 { margin: 0 0 12px; font-size: 18px; } .form { display: grid; gap: 14px; } .g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 16px; } @media (max-width: 640px) { .g2 { grid-template-columns: 1fr; } } .wide { grid-column: 1 / -1; }
    .field { display: grid; gap: 4px; } label { font-size: 12.5px; font-weight: 600; color: var(--ink-soft); }
    fieldset.coords { border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; display: grid; gap: 10px; } legend { font-weight: 700; font-size: 13px; padding: 0 6px; }
    .more { border: 1px dashed var(--line); border-radius: 12px; padding: 10px 14px; } .more summary { cursor: pointer; font-weight: 700; margin-bottom: 8px; }
    .mailmsg { font-size: 12.5px; font-weight: 600; color: #14633a; } .mailmsg.bad { color: #8a4b00; } .mailmsg a { margin-left: 6px; }
    .danger { color: #b42318; border-color: #f0b8b2; } .danger:disabled { opacity: .45; cursor: not-allowed; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; } .hint.bad, .err { color: var(--st-both); font-size: 13px; }
    .notif { background: #e8f7ee; color: #14633a; border-radius: 10px; padding: 9px 12px; font-weight: 600; } .notif.bad { background: #fff4e5; color: #5a3a00; }
    .head { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; align-items: center; } .seg { display: flex; gap: 4px; flex-wrap: wrap; } .seg button { border: 1px solid var(--line); background: #fff; border-radius: 999px; padding: 4px 11px; font: 600 12px var(--font-body); cursor: pointer; } .seg button.on { background: var(--blue-500); color: #fff; border-color: var(--blue-500); }
    .pl { border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; margin-top: 10px; display: grid; gap: 6px; background: #fff; } .pl.sel { outline: 2px solid var(--blue-500); } .top { display: flex; justify-content: space-between; gap: 8px; }
    .st-NOUVELLE { background: #ffe9d6; color: #8a3c00; } .st-EN_COURS { background: #e1ecff; color: #14408f; } .st-PV_ETABLI { background: #e1f5e9; color: #14633a; } .badge { padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
  `,
})
export class IfPlainte {
  protected readonly store = inject(PlainteStore);
  private readonly libelle = inject(Libelle);
  protected readonly notify = inject(NotifyService);
  private readonly auth = inject(AuthService);
  protected readonly focus = inject(ActivatedRoute).snapshot.queryParamMap.get('id') ?? '';
  protected readonly operateurs = OPERATEURS;
  protected readonly label = PLAINTE_LABEL;
  protected readonly max = today();

  protected readonly structure = signal('');
  protected readonly dateConstat = signal(today());
  protected readonly localite = signal('');
  protected readonly adresse = signal('');
  protected readonly latT = signal('');
  protected readonly lonT = signal('');
  protected readonly description = signal('');
  protected readonly station = signal('');
  protected readonly frequence = signal('');
  protected readonly contactNom = signal('');
  protected readonly contactTel = signal('');
  protected readonly contactEmail = signal('');
  protected readonly complements = signal('');
  protected readonly complementsOpen = computed(() => false);
  protected readonly map = signal(false);
  protected readonly geoErr = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notif = signal<{ text: string; warn: boolean } | null>(null);
  protected readonly last = signal<Plainte | null>(null);
  protected readonly filter = signal<PlainteStatut | 'TOUTES'>('TOUTES');
  protected readonly filters: { k: PlainteStatut | 'TOUTES'; l: string }[] = [{ k: 'TOUTES', l: 'Toutes' }, { k: 'NOUVELLE', l: 'Nouvelles' }, { k: 'EN_COURS', l: 'En cours' }, { k: 'PV_ETABLI', l: 'PV établi' }];

  protected readonly lat = computed(() => (this.latT().trim() ? parseCoord(this.latT(), 'lat').value : null));
  protected readonly lon = computed(() => (this.lonT().trim() ? parseCoord(this.lonT(), 'lon').value : null));
  protected readonly zoneAuto = computed(() => { const a = this.lat(), o = this.lon(); return a !== null && o !== null ? nearestZone(a, o)?.name ?? '' : ''; });
  protected readonly canSave = computed(() => !!this.structure().trim() && !!this.localite().trim() && !!this.description().trim() && (!this.latT().trim() || this.lat() !== null) && (!this.lonT().trim() || this.lon() !== null));
  protected readonly shown = computed(() => this.store.items().filter((p) => this.filter() === 'TOUTES' || p.statut === this.filter()));

  protected val = (e: Event) => (e.target as HTMLInputElement).value;
  protected count = (k: PlainteStatut | 'TOUTES') => (k === 'TOUTES' ? this.store.items().length : this.store.items().filter((p) => p.statut === k).length);
  protected date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR');
  protected pickCoord(p: { lat: number; lon: number }) { this.latT.set(p.lat.toFixed(6)); this.lonT.set(p.lon.toFixed(6)); }
  protected locate() {
    this.geoErr.set('');
    if (!navigator.geolocation) { this.geoErr.set('Géolocalisation indisponible sur cet appareil.'); return; }
    navigator.geolocation.getCurrentPosition((p) => this.pickCoord({ lat: p.coords.latitude, lon: p.coords.longitude }), () => this.geoErr.set('Position indisponible : saisissez les coordonnées.'), { enableHighAccuracy: true, timeout: 12000 });
  }
  protected readonly editId = signal('');
  protected readonly editNum = signal('');
  protected readonly confirmDel = signal('');
  protected canManage(p: Plainte): boolean { const u = this.auth.user(); return !this.auth.cloud || p.uid === u?.uid || this.auth.isAdmin(); }
  protected edit(p: Plainte) {
    this.editId.set(p.id); this.editNum.set(p.numero); this.error.set(''); this.notif.set(null);
    this.structure.set(p.structure); this.dateConstat.set(p.dateConstat || today()); this.localite.set(p.localite); this.adresse.set(p.adresse);
    this.latT.set(p.lat !== null ? String(p.lat) : ''); this.lonT.set(p.lon !== null ? String(p.lon) : '');
    this.description.set(p.description); this.station.set(p.stationConcernee); this.frequence.set(p.frequence);
    this.contactNom.set(p.contactNom); this.contactTel.set(p.contactTel); this.contactEmail.set(p.contactEmail); this.complements.set(p.complements);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  protected cancelEdit() { this.editId.set(''); this.editNum.set(''); this.resetForm(); }
  protected async remove(p: Plainte) {
    this.confirmDel.set('');
    try { await this.store.remove(p.id); if (this.editId() === p.id) this.cancelEdit(); }
    catch { this.error.set('Suppression refusée : republiez les règles Firestore (suppression réservée à l’auteur ou à l’administrateur).'); }
  }
  private resetForm() {
    this.structure.set(''); this.localite.set(''); this.adresse.set(''); this.latT.set(''); this.lonT.set(''); this.description.set(''); this.station.set(''); this.frequence.set('');
    this.contactNom.set(''); this.contactTel.set(''); this.contactEmail.set(''); this.complements.set(''); this.dateConstat.set(today());
  }
  protected readonly mailing = signal('');
  protected readonly mailMsg = signal<Record<string, { text: string; warn: boolean }>>({});
  /** Envoi manuel (ou renvoi) de la plainte par e-mail aux agents de contrôle. */
  protected async mail(p: Plainte) {
    this.mailing.set(p.id);
    const r = await this.notify.sendPlainte(p).catch((e) => ({ ok: false, recipients: 0, reason: e instanceof Error ? e.message : 'erreur réseau' }));
    const text = r.ok ? `Envoyé à ${r.recipients} agent(s) de contrôle.` : `Non envoyé : ${r.reason ?? 'erreur'}.`;
    this.mailMsg.update((m) => ({ ...m, [p.id]: { text, warn: !r.ok } }));
    if (r.ok) void this.store.patch(p.id, { notifies: r.recipients }).catch(() => undefined);
    this.mailing.set('');
  }
  protected async take(p: Plainte) { await this.store.patch(p.id, { statut: 'EN_COURS', priseEnChargePar: this.auth.user()?.name ?? '' }).catch(() => undefined); }

  protected async save() {
    if (!this.canSave()) return;
    this.saving.set(true); this.error.set(''); this.notif.set(null);
    try {
      if (this.editId()) {
        await this.store.patch(this.editId(), {
          structure: this.structure().trim(), localite: this.localite().trim(), adresse: this.adresse().trim(), lat: this.lat(), lon: this.lon(), zone: this.zoneAuto() || this.localite().trim(),
          description: this.description().trim(), dateConstat: this.dateConstat(), frequence: this.frequence().trim(), stationConcernee: this.station().trim(),
          contactNom: this.contactNom().trim(), contactTel: this.contactTel().trim(), contactEmail: this.contactEmail().trim(), complements: this.complements().trim(),
        });
        this.notif.set({ text: `Plainte ${this.editNum()} modifiée.`, warn: false });
        this.cancelEdit();
        return;
      }
      const lib = await this.libelle.demander('Libellé de la plainte', this.structure().trim() ? `Plainte — ${this.structure().trim()}` : '', 'Libellé de la plainte'); if (lib === null) return;
      const p = await this.store.add({
        libelle: lib, structure: this.structure().trim(), localite: this.localite().trim(), adresse: this.adresse().trim(), lat: this.lat(), lon: this.lon(), zone: this.zoneAuto() || this.localite().trim(),
        description: this.description().trim(), dateConstat: this.dateConstat(), frequence: this.frequence().trim(), stationConcernee: this.station().trim(),
        contactNom: this.contactNom().trim(), contactTel: this.contactTel().trim(), contactEmail: this.contactEmail().trim(), complements: this.complements().trim(),
      });
      this.last.set(p);
      // envoi aux agents de contrôle : manuel uniquement (bouton « E-mail » de la liste)
      this.notif.set({ text: `Plainte ${p.numero} enregistrée. Utilisez le bouton « E-mail » de la liste ci-dessous pour prévenir les agents de contrôle.`, warn: false });
      this.structure.set(''); this.localite.set(''); this.adresse.set(''); this.latT.set(''); this.lonT.set(''); this.description.set(''); this.station.set(''); this.frequence.set(''); this.contactNom.set(''); this.contactTel.set(''); this.contactEmail.set(''); this.complements.set(''); this.dateConstat.set(today());
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Enregistrement impossible. Vérifiez la connexion et les règles Firestore.');
    } finally { this.saving.set(false); }
  }
}
