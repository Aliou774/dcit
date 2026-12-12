import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { downloadPvPdf } from '../../interferences/io/pv-pdf';
import { InterfStore } from '../../interferences/services/interf-store.service';
import { PROBLEME_LABEL, Probleme, STATUT_LABEL, SuiviStatut, Ticket } from '../qos.models';
import { QosStore } from '../qos.store';

type Tab = 'EN_ATTENTE' | 'EN_COURS' | 'RESOLU' | 'CLOTURE' | 'TOUS';
const today = () => new Date().toISOString().slice(0, 10);

@Component({
  selector: 'qos-suivi',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">QoS / QoE</div>
        <h1>Suivi des dossiers</h1>
        <p>Chaque PV de démantèlement transmis par les agents de contrôle ouvre un dossier. Enregistrez vos prélèvements sur le terrain, indiquez si le problème persiste ou est résolu, puis clôturez.</p>
      </div></header>

      <div class="seg" role="tablist" aria-label="Statut des dossiers">
        @for (t of tabs; track t.k) { <button type="button" role="tab" [attr.aria-selected]="tab() === t.k" [class.on]="tab() === t.k" (click)="tab.set(t.k)">{{ t.l }} <b>{{ count(t.k) }}</b></button> }
      </div>
      @if (store.error()) { <p class="err">{{ store.error() }}</p> }

      <div class="layout">
        <section class="card list">
          @for (t of shown(); track t.id) {
            <button type="button" class="tk" [class.sel]="t.id === selId()" (click)="selId.set(t.id)">
              <span class="r1"><b>{{ t.pvNumero }}</b><span class="badge" [class]="'s-' + t.statut">{{ short[t.statut] }}</span></span>
              <span>{{ t.raisonSociale || 'Site sans raison sociale' }} — {{ t.zone }}</span>
              <span class="muted small">PV du {{ d(t.pvDate) }} · {{ t.equipements }} équipement(s) · {{ PL[t.probleme] }}</span>
            </button>
          } @empty { <p class="muted">{{ store.loading() ? 'Chargement…' : 'Aucun dossier dans cette catégorie.' }}</p> }
        </section>

        <section class="card detail">
          @if (sel(); as t) {
            <div class="top"><div><h2>{{ t.pvNumero }}</h2><div class="muted">{{ t.raisonSociale }} — {{ t.zone }}</div></div>
              <span class="badge" [class]="'s-' + t.statut">{{ SL[t.statut] }}</span></div>
            <dl class="meta">
              <div><dt>Date du PV</dt><dd>{{ d(t.pvDate) }}</dd></div>
              <div><dt>Transmis par</dt><dd>{{ t.transmisPar }}</dd></div>
              <div><dt>Opérateurs</dt><dd>{{ t.operateurs.join(', ') || '—' }}</dd></div>
              <div><dt>Agent QoS/QoE</dt><dd>{{ t.agentName || 'Non assigné' }}</dd></div>
            </dl>
            <div class="row">
              @if (pv(); as p) { <button class="btn sm" type="button" (click)="pdf(p)">Télécharger le PV (PDF)</button> }
              @if (t.lat !== null) { <a class="btn sm ghost" routerLink="/interferences/carte" [queryParams]="{ pv: t.pvId }">Voir sur la carte</a> }
            </div>

            @if (t.statut === 'CLOTURE') {
              <p class="closed">Dossier clôturé le {{ d(t.clotureAt ?? '') }} par {{ t.clotureBy }}. Il est en lecture seule.</p>
            } @else {
              <div class="row">
                @if (t.statut === 'EN_ATTENTE') { <button class="btn primary sm" type="button" (click)="take(t)">Prendre en charge</button> }
                <label class="inl">Le problème
                  <select class="select" [value]="t.probleme" (change)="setProbleme(t, val($event))">
                    <option value="NON_EVALUE">Non évalué</option><option value="PERSISTE">Persiste</option><option value="RESOLU">Résolu</option></select></label>
                @if (t.probleme === 'RESOLU') { <button class="btn primary sm" type="button" (click)="close(t)">Valider et clôturer</button> }
              </div>
            }

            <h3>Prélèvements sur le terrain</h3>
            @for (p of t.prelevements; track p.id) {
              <div class="pre"><b>{{ d(p.date) }}</b> — {{ p.lieu }} <span class="muted">({{ p.agent }})</span><div>Mesure : {{ p.mesure || '—' }}</div><div>{{ p.constat }}</div></div>
            } @empty { <p class="muted">Aucun prélèvement enregistré.</p> }
            @if (t.statut !== 'CLOTURE') {
              <form class="add" (submit)="$event.preventDefault(); addPre(t)">
                <div class="g2">
                  <label>Date<input class="input" type="date" [max]="max" [value]="pDate()" (input)="pDate.set(val($event))" /></label>
                  <label>Lieu du prélèvement<input class="input" [value]="pLieu()" (input)="pLieu.set(val($event))" /></label>
                  <label class="wide">Mesure (ex. niveau de bruit −95 dBm, débit, SINR)<input class="input" [value]="pMesure()" (input)="pMesure.set(val($event))" /></label>
                  <label class="wide">Constat<textarea class="input" rows="2" [value]="pConstat()" (input)="pConstat.set(val($event))"></textarea></label>
                </div>
                <button class="btn sm" type="submit" [disabled]="!pLieu().trim() || !pConstat().trim()">Ajouter le prélèvement</button>
              </form>
            }

            <h3>Journal des actions</h3>
            @for (j of t.journal; track $index) { <div class="jr"><span class="muted small">{{ dt(j.date) }} · {{ j.agent }}</span><div>{{ j.texte }}</div></div> } @empty { <p class="muted">Aucune entrée.</p> }
            @if (t.statut !== 'CLOTURE') {
              <form class="row" (submit)="$event.preventDefault(); addNote(t)">
                <input class="input grow" placeholder="Ajouter une observation ou une action" [value]="note()" (input)="note.set(val($event))" />
                <button class="btn sm" type="submit" [disabled]="!note().trim()">Ajouter</button>
              </form>
            }
            @if (err()) { <p class="err" role="alert">{{ err() }}</p> }
          } @else { <p class="muted">Sélectionnez un dossier pour le consulter.</p> }
        </section>
      </div>
    </div>
  `,
  styles: `
    .seg { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px; } .seg button { border: 1px solid var(--line); background: #fff; border-radius: 999px; padding: 6px 14px; font: 600 13px var(--font-body); cursor: pointer; } .seg button.on { background: var(--blue-500); color: #fff; border-color: var(--blue-500); }
    .layout { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.3fr); gap: 18px; align-items: start; } @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } }
    .list { display: grid; gap: 8px; } .tk { text-align: left; display: grid; gap: 3px; border: 1px solid var(--line); background: #fff; border-radius: 12px; padding: 10px 12px; cursor: pointer; font: inherit; color: inherit; } .tk.sel { outline: 2px solid var(--blue-500); } .r1 { display: flex; justify-content: space-between; gap: 8px; }
    .badge { padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; } .s-EN_ATTENTE { background: #ffe9d6; color: #8a3c00; } .s-EN_COURS { background: #e1ecff; color: #14408f; } .s-RESOLU { background: #e1f5e9; color: #14633a; } .s-CLOTURE { background: #e8eaee; color: #444; }
    .detail { display: grid; gap: 12px; } h2 { margin: 0; font-size: 20px; } h3 { margin: 8px 0 0; font-size: 15px; } .top { display: flex; justify-content: space-between; gap: 10px; }
    .meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; margin: 0; } dt { font-size: 12px; color: var(--ink-faint); font-weight: 600; } dd { margin: 0; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; } .inl { display: flex; gap: 8px; align-items: center; font-size: 13px; font-weight: 600; } .grow { flex: 1; min-width: 180px; }
    .pre, .jr { border-left: 3px solid var(--blue-500); padding: 4px 10px; background: #f4f8fe; border-radius: 6px; } .add { display: grid; gap: 8px; border: 1px dashed var(--line); border-radius: 12px; padding: 12px; }
    .g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .g2 label { display: grid; gap: 4px; font-size: 12.5px; font-weight: 600; } .wide { grid-column: 1 / -1; } @media (max-width: 640px) { .g2 { grid-template-columns: 1fr; } }
    .closed { background: #eef0f3; border-radius: 10px; padding: 10px 12px; font-weight: 600; } .err { color: var(--st-both); }
  `,
})
export class QosSuivi {
  protected readonly store = inject(QosStore);
  private readonly pvs = inject(InterfStore);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  protected readonly SL = STATUT_LABEL;
  protected readonly PL = PROBLEME_LABEL;
  protected readonly short: Record<SuiviStatut, string> = { EN_ATTENTE: 'En attente', EN_COURS: 'En cours', RESOLU: 'À clôturer', CLOTURE: 'Clôturé' };
  protected readonly max = today();
  protected readonly tabs: { k: Tab; l: string }[] = [{ k: 'EN_ATTENTE', l: 'En attente' }, { k: 'EN_COURS', l: 'En cours' }, { k: 'RESOLU', l: 'À clôturer' }, { k: 'CLOTURE', l: 'Clôturés' }, { k: 'TOUS', l: 'Tous' }];
  protected readonly tab = signal<Tab>('TOUS');
  protected readonly selId = signal(this.route.snapshot.queryParamMap.get('ticket') ?? '');
  protected readonly pDate = signal(today());
  protected readonly pLieu = signal('');
  protected readonly pMesure = signal('');
  protected readonly pConstat = signal('');
  protected readonly note = signal('');
  protected readonly err = signal('');

  protected readonly shown = computed(() => this.store.items().filter((t) => this.tab() === 'TOUS' || t.statut === this.tab()));
  protected readonly sel = computed(() => this.store.items().find((t) => t.id === this.selId()) ?? null);
  protected readonly pv = computed(() => this.pvs.items().find((p) => p.id === this.selId()) ?? null);

  protected val = (e: Event) => (e.target as HTMLInputElement).value;
  protected count = (k: Tab) => (k === 'TOUS' ? this.store.items().length : this.store.items().filter((t) => t.statut === k).length);
  protected d = (s: string) => (s ? new Date(s).toLocaleDateString('fr-FR') : '—');
  protected dt = (s: string) => new Date(s).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  protected pdf(p: NonNullable<ReturnType<typeof this.pv>>) { void downloadPvPdf(p); }
  private who = () => this.auth.user()?.name || 'Agent QoS/QoE';
  private entry(texte: string) { return { date: new Date().toISOString(), agent: this.who(), texte }; }
  private async save(t: Ticket, patch: Partial<Ticket>) {
    this.err.set('');
    try { await this.store.patch(t.id, patch); } catch (e) { this.err.set(e instanceof Error ? `Enregistrement impossible : ${e.message}` : 'Enregistrement impossible.'); }
  }

  protected take(t: Ticket) { void this.save(t, { statut: 'EN_COURS', agentUid: this.auth.user()?.uid ?? '', agentName: this.who(), journal: [...t.journal, this.entry('Dossier pris en charge.')] }); }
  protected setProbleme(t: Ticket, v: string) {
    const p = v as Probleme;
    const patch: Partial<Ticket> = { probleme: p, journal: [...t.journal, this.entry(`Constat : ${PROBLEME_LABEL[p]}.`)] };
    if (p === 'RESOLU') { patch.statut = 'RESOLU'; patch.resoluAt = new Date().toISOString(); }
    else if (t.statut === 'EN_ATTENTE' || t.statut === 'RESOLU') patch.statut = 'EN_COURS';
    if (!t.agentName) { patch.agentName = this.who(); patch.agentUid = this.auth.user()?.uid ?? ''; }
    void this.save(t, patch);
  }
  protected addPre(t: Ticket) {
    const p = { id: crypto.randomUUID(), date: this.pDate(), agent: this.who(), lieu: this.pLieu().trim(), mesure: this.pMesure().trim(), constat: this.pConstat().trim() };
    void this.save(t, { prelevements: [...t.prelevements, p], statut: t.statut === 'EN_ATTENTE' ? 'EN_COURS' : t.statut, agentName: t.agentName || this.who(), agentUid: t.agentUid || (this.auth.user()?.uid ?? ''), journal: [...t.journal, this.entry(`Prélèvement ajouté (${p.lieu}).`)] });
    this.pLieu.set(''); this.pMesure.set(''); this.pConstat.set(''); this.pDate.set(today());
  }
  protected addNote(t: Ticket) { void this.save(t, { journal: [...t.journal, this.entry(this.note().trim())] }); this.note.set(''); }
  protected close(t: Ticket) { void this.save(t, { statut: 'CLOTURE', clotureAt: new Date().toISOString(), clotureBy: this.who(), journal: [...t.journal, this.entry('Dossier clôturé : problème résolu.')] }); }
}
