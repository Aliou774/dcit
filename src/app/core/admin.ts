import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AgentRec, AuthService } from './auth.service';
import { AuditLog } from './audit-log';
import { ROLES, ROLE_LABEL, Role } from './roles';

/** Gestion des accès : l'administrateur valide les changements de fonction demandés par les agents. */
@Component({
  selector: 'app-admin',
  imports: [AuditLog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Administrateur</div>
          <h1>Gestion des accès</h1>
          <p>Validez les changements de fonction, désactivez un compte compromis ou devenu inutile, et consultez le journal de toutes les actions.</p>
        </div>
      </header>

      <div class="tabs" role="tablist">
        <button type="button" role="tab" [class.on]="tab() === 'agents'" [attr.aria-selected]="tab() === 'agents'" (click)="tab.set('agents')">Agents et demandes @if (auth.pending().length) { <span class="badge">{{ auth.pending().length }}</span> }</button>
        <button type="button" role="tab" [class.on]="tab() === 'audit'" [attr.aria-selected]="tab() === 'audit'" (click)="tab.set('audit')">Journal d’audit</button>
      </div>

      @if (msg()) { <p class="card err" role="alert">{{ msg() }}</p> }

      @if (tab() === 'audit') { <app-audit-log /> } @else {

      <section class="card">
        <h2>Demandes en attente <span class="count">{{ auth.pending().length }}</span></h2>
        @if (!auth.pending().length) { <p class="muted">Aucune demande en attente.</p> }
        @for (a of auth.pending(); track a.uid) {
          <div class="req">
            <div class="who"><b>{{ a.name || a.email }}</b><span>{{ a.email }}</span></div>
            <div class="chg"><span class="from">{{ a.role ? label[a.role] : 'Aucune fonction' }}</span> <span aria-hidden="true">→</span> <b class="to">{{ label[a.requestedRole!] }}</b></div>
            <time class="muted small">{{ when(a.requestedAt) }}</time>
            <div class="act">
              <button class="btn primary" type="button" [disabled]="busy()" (click)="run(() => auth.approve(a))">Approuver</button>
              <button class="btn ghost" type="button" [disabled]="busy()" (click)="run(() => auth.refuse(a))">Refuser</button>
            </div>
          </div>
        }
      </section>

      <section class="card">
        <h2>Agents inscrits <span class="count">{{ auth.agents().length }}</span></h2>
        <div class="tw">
          <table>
            <thead><tr><th>Nom</th><th>Adresse e-mail</th><th>Fonction</th><th>Statut</th><th>Modifier la fonction</th><th>Compte</th></tr></thead>
            <tbody>
              @for (a of auth.agents(); track a.uid) {
                <tr>
                  <td><b>{{ a.name || '—' }}</b></td>
                  <td>{{ a.email }}</td>
                  <td>{{ a.role ? label[a.role] : 'Non choisie' }}</td>
                  <td>@if (a.disabled) { <span class="st off">Désactivé</span> } @else { <span class="st on">Actif</span> }</td>
                  <td>
                    <select class="select" [attr.aria-label]="'Fonction de ' + a.name" (change)="assign(a, $event)">
                      <option value="">Choisir…</option>
                      @for (r of roles; track r) { @if (r !== a.role) { <option [value]="r">{{ label[r] }}</option> } }
                    </select>
                  </td>
                  <td>
                    @if (a.uid === me()?.uid) { <span class="muted small">Vous</span> }
                    @else if (a.disabled) { <button class="btn sm" type="button" [disabled]="busy()" (click)="run(() => auth.setDisabled(a, false))">Réactiver</button> }
                    @else if (confirm() === a.uid) {
                      <span class="small">Désactiver ? </span><button class="btn sm danger" type="button" [disabled]="busy()" (click)="confirm.set(''); run(() => auth.setDisabled(a, true))">Oui</button> <button class="btn sm ghost" type="button" (click)="confirm.set('')">Non</button>
                    } @else { <button class="btn sm danger" type="button" (click)="confirm.set(a.uid)">Désactiver</button> }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
      }
    </div>
  `,
  styles: `
    h2 { margin: 0 0 12px; font-size: 18px; } .count { background: #e6efff; color: #1a4fb0; border-radius: 999px; padding: 2px 10px; font-size: 13px; margin-left: 6px; }
    .card { margin-bottom: 18px; } .err { color: #b42318; }
    .req { display: grid; grid-template-columns: minmax(180px, 1.2fr) minmax(220px, 1.4fr) auto auto; gap: 10px 18px; align-items: center; padding: 12px 0; border-top: 1px solid #e3ebf7; }
    .who { display: flex; flex-direction: column; min-width: 0; } .who span { font-size: 13px; color: #5a6b8c; overflow: hidden; text-overflow: ellipsis; }
    .from { color: #5a6b8c; } .to { color: #1a4fb0; } .act { display: flex; gap: 8px; }
    .tw { overflow-x: auto; } table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th { text-align: left; padding: 8px 10px; color: #5a6b8c; font-size: 12px; text-transform: uppercase; letter-spacing: .06em; border-bottom: 1px solid #dbe5f4; }
    td { padding: 9px 10px; border-bottom: 1px solid #edf2fa; }
    .tabs { display: flex; gap: 6px; margin: 0 0 18px; border-bottom: 1px solid #dbe5f4; }
    .tabs button { all: unset; cursor: pointer; padding: 10px 16px; font-weight: 700; color: #5a6b8c; border-bottom: 3px solid transparent; display: inline-flex; gap: 8px; align-items: center; }
    .tabs button.on { color: #1a4fb0; border-bottom-color: #1a4fb0; } .tabs button:focus-visible { outline: 2px solid #1a4fb0; border-radius: 6px; }
    .badge { min-width: 20px; padding: 1px 6px; border-radius: 999px; background: #ff6b5e; color: #fff; font-size: 11.5px; text-align: center; }
    .st { padding: 2px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 700; } .st.on { background: #e3f6ec; color: #127a50; } .st.off { background: #fdecea; color: #b42318; }
    .danger { color: #b42318; border-color: #f0b8b2; }
    @media (max-width: 800px) { .req { grid-template-columns: 1fr; } }
  `,
})
export class AdminPage {
  protected readonly auth = inject(AuthService);
  protected readonly roles = ROLES;
  protected readonly label = ROLE_LABEL;
  protected readonly busy = signal(false);
  protected readonly tab = signal<'agents' | 'audit'>('agents');
  protected readonly confirm = signal('');
  protected readonly me = this.auth.user;
  protected readonly msg = signal('');

  protected when(iso: string): string { return iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : ''; }

  protected async run(fn: () => Promise<void>): Promise<void> {
    this.busy.set(true); this.msg.set('');
    try { await fn(); } catch { this.msg.set('Action refusée : vérifiez que les règles Firestore à jour sont publiées et que votre fiche existe dans la collection « admins ».'); }
    this.busy.set(false);
  }

  protected assign(a: AgentRec, e: Event): Promise<void> {
    const v = (e.target as HTMLSelectElement).value as Role;
    (e.target as HTMLSelectElement).value = '';
    return v ? this.run(() => this.auth.assign(a, v)) : Promise.resolve();
  }
}
