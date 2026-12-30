import { Libelle } from '../../../core/libelle.service';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { AuthService } from '../../../core/auth.service';
import { RpiFormCmp, FormValue } from '../components/rpi-form';
import { downloadRpiPdf } from '../rpi-pdf';
import { KIND_LABEL, RpiKind, RpiPv, RpiType as T, STATUT_LABEL, TYPE_LABEL, catOf, RpiStatut } from '../rpi.models';
import { defFor } from '../rpi.schemas';
import { RpiStore } from '../rpi.store';

const today = () => new Date().toISOString().slice(0, 10);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Page d'un type de réseau (VSAT, BLR ou PMR) : PV de contrôle et PV de résiliation. */
@Component({
  selector: 'rpi-type',
  imports: [RpiFormCmp],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">RPI — {{ typeLabel() }}</div>
        <h1>{{ kind() === 'CONTROLE' ? 'PV de contrôle ' : 'PV de résiliation ' }}{{ type() }}</h1>
        <p>{{ kind() === 'CONTROLE' ? 'Renseignez le procès-verbal de contrôle sur le modèle de l’ARTP ; il alimente les statistiques de la campagne.' : 'Procès-verbal de mise sous scellé des équipements d’un réseau dont l’autorisation est résiliée.' }}</p>
      </div></header>

      <div class="tabs" role="tablist">
        <button role="tab" type="button" [attr.aria-selected]="kind() === 'CONTROLE'" [class.on]="kind() === 'CONTROLE'" (click)="setKind('CONTROLE')">PV de contrôle {{ type() }}</button>
        <button role="tab" type="button" [attr.aria-selected]="kind() === 'RESILIATION'" [class.on]="kind() === 'RESILIATION'" (click)="setKind('RESILIATION')">Résiliation PV {{ type() }}</button>
      </div>

      <div class="layout">
        <section class="card">
          <h2>{{ editId() ? 'Modifier le PV ' + editNum() : 'Nouveau PV' }}</h2>
          <rpi-form [def]="def()" [initial]="initial()" [editing]="!!editId()" [agentName]="auth.user()?.name ?? ''" (saved)="save($event)" (cancel)="reset()" />
          @if (msg()) { <p class="ok" role="status">{{ msg() }}</p> }
        </section>

        <section class="card list">
          <h2>PV enregistrés <span class="badge neutral">{{ shown().length }}</span></h2>
          <input class="input" type="search" placeholder="Rechercher (raison sociale, n°, autorisation)" aria-label="Rechercher" [value]="q()" (input)="q.set(val($event))" />
          @if (store.error()) { <p class="err">{{ store.error() }}</p> }
          @for (p of shown(); track p.id) {
            <article class="pv">
              <div class="top"><b>{{ p.libelle || p.numero }}</b>
                @if (p.statut) { <span class="badge" [class]="'s-' + p.statut">{{ statutLabel[p.statut] }}</span> }</div>
              <div><strong>{{ p.raisonSociale }}</strong>@if (p.autorisation) { <span class="muted small"> — aut. {{ p.autorisation }}</span> }</div>
              <div class="muted small">{{ p.datePv }} · {{ p.ownerName }}@if (p.type === 'PMR') { · {{ catLabel(p) }} }</div>
              <div class="row">
                <button class="btn sm" type="button" (click)="pdf(p)">PDF</button>
                @if (canManage(p)) {
                  <button class="btn sm ghost" type="button" (click)="edit(p)">Modifier</button>
                  @if (confirm() === p.id) { <button class="btn sm danger" type="button" (click)="del(p)">Confirmer la suppression</button><button class="btn sm ghost" type="button" (click)="confirm.set('')">Annuler</button> }
                  @else { <button class="btn sm ghost" type="button" (click)="confirm.set(p.id)">Supprimer</button> }
                }
              </div>
            </article>
          } @empty { <p class="muted">Aucun PV enregistré pour le moment.</p> }
        </section>
      </div>
    </div>
  `,
  styles: `
    .tabs { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 14px; }
    .tabs button { border: 1px solid var(--line); background: #fff; border-radius: 999px; padding: 8px 16px; font: 600 13px var(--font-body); cursor: pointer; }
    .tabs button.on { background: var(--blue-600, #1c5fb5); color: #fff; border-color: transparent; }
    .layout { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 18px; align-items: start; } @media (max-width: 1200px) { .layout { grid-template-columns: 1fr; } }
    h2 { margin: 0 0 12px; font-size: 18px; display: flex; align-items: center; gap: 8px; }
    .list { display: grid; gap: 10px; } .pv { border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; display: grid; gap: 4px; background: #fff; }
    .top { display: flex; justify-content: space-between; gap: 8px; align-items: center; } .row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
    .ok { color: #166534; font-weight: 600; } .err { color: #b42318; }
    .s-CONFORME { background: #dcfce7; color: #166534; } .s-NON_CONFORME { background: #fee2e2; color: #991b1b; } .s-NON_FONCTIONNEL { background: #fef3c7; color: #92400e; }
    .danger { background: #b42318; color: #fff; }
  `,
})
export class RpiType {
  protected readonly store = inject(RpiStore);
  private readonly libelle = inject(Libelle);
  protected readonly auth = inject(AuthService);
  protected readonly type = toSignal(inject(ActivatedRoute).data.pipe(map((d) => d['type'] as T)), { initialValue: 'VSAT' as T });
  protected readonly kind = signal<RpiKind>('CONTROLE');
  protected readonly def = computed(() => defFor(this.type(), this.kind()));
  protected readonly typeLabel = computed(() => TYPE_LABEL[this.type()]);
  protected readonly editId = signal('');
  protected readonly editNum = computed(() => this.store.get(this.editId())?.numero ?? '');
  protected readonly initial = signal<FormValue>({});
  protected readonly msg = signal('');
  protected readonly q = signal('');
  protected readonly confirm = signal('');
  protected readonly statutLabel = STATUT_LABEL;
  protected readonly shown = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.store.items().filter((p) => p.type === this.type() && p.kind === this.kind()
      && (!q || `${p.numero} ${p.raisonSociale} ${p.autorisation}`.toLowerCase().includes(q)));
  });

  constructor() {
    // changer de type de réseau (VSAT → BLR…) remet le formulaire à zéro
    effect(() => { this.type(); this.reset(); });
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected catLabel(p: RpiPv): string { return ({ PMR_T: 'Terrestre', PMR_M: 'Maritime', PMR_A: 'Aéronautique', VSAT: '', BLR: '' } as Record<string, string>)[p.cat]; }
  protected canManage(p: RpiPv): boolean { return p.uid === this.auth.user()?.uid || this.auth.isAdmin(); }
  protected setKind(k: RpiKind) { this.kind.set(k); this.reset(); }
  protected reset() { this.editId.set(''); this.msg.set(''); this.initial.set({ datePv: today() }); }

  protected edit(p: RpiPv) {
    this.editId.set(p.id); this.msg.set('');
    this.initial.set({ ...p.data, raisonSociale: p.raisonSociale, autorisation: p.autorisation, statut: p.statut, lieu: p.lieu, datePv: p.datePv });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected async save(v: FormValue) {
    const u = this.auth.user();
    if (!u) return;
    const now = new Date().toISOString();
    const old = this.editId() ? this.store.get(this.editId()) : undefined;
    const data = { ...v };
    const pv: RpiPv = {
      id: old?.id ?? crypto.randomUUID(),
      numero: old?.numero ?? this.store.nextNumero(this.type(), this.kind()),
      kind: this.kind(), type: this.type(), cat: catOf(this.type(), data),
      uid: old?.uid ?? u.uid, ownerName: old?.ownerName ?? u.name,
      createdAt: old?.createdAt ?? now, updatedAt: now,
      datePv: str(v['datePv']) || today(), raisonSociale: str(v['raisonSociale']).trim(), autorisation: str(v['autorisation']).trim(),
      statut: (str(v['statut']) as RpiStatut | ''), lieu: str(v['lieu']), data,
    };
    try {
      if (!old) { const lib = await this.libelle.demander('Libellé du PV', pv.raisonSociale ? `PV — ${pv.raisonSociale}` : '', 'Libellé du procès-verbal'); if (lib === null) return; pv.libelle = lib; }
      await this.store.save(pv, !old);
      this.msg.set(old ? `PV ${pv.numero} modifié.` : `PV ${pv.numero} enregistré.`);
      this.editId.set(''); this.initial.set({ datePv: today() });
    } catch { this.msg.set(''); this.store.error.set('Enregistrement refusé : publiez les règles Firestore (collection « rpiPv »).'); }
  }

  protected async del(p: RpiPv) { this.confirm.set(''); await this.store.remove(p.id); if (this.editId() === p.id) this.reset(); }
  protected pdf(p: RpiPv) { void downloadRpiPdf(p); }
}
