import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Firestore, Timestamp, Unsubscribe, collection, limit, onSnapshot, orderBy, query } from '@angular/fire/firestore';
import { AUDIT_LABEL, AuditAction, audit } from './audit.service';
import { ROLE_LABEL, isRole } from './roles';

interface Agent { uid: string; name: string; email: string; role: string; lastAt: Date | null; lastAction: string }
interface Entry { uid: string; id: string; at: Date | null; name: string; email: string; role: string; action: string; label: string }

const PER_AGENT = 200;

/** Lecture du journal d'audit (réservée à l'administrateur par les règles Firestore). */
@Component({
  selector: 'app-audit-log',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card">
      <div class="bar">
        <h2>Journal d’audit <span class="count">{{ shown().length }}</span></h2>
        <div class="tools">
          <select class="select" aria-label="Choisir un agent" [value]="sel()" (change)="pick($any($event.target).value)">
            <option value="">Tous les agents ({{ agents().length }})</option>
            @for (a of agents(); track a.uid) { <option [value]="a.uid">{{ a.name || a.email }}</option> }
          </select>
          <input class="input" type="search" placeholder="Rechercher (agent, action, détail…)" aria-label="Rechercher dans le journal" [value]="q()" (input)="q.set($any($event.target).value)" />
          <select class="select" aria-label="Filtrer par type d’action" (change)="kind.set($any($event.target).value)">
            <option value="">Toutes les actions</option>
            @for (k of kinds; track k[0]) { <option [value]="k[0]">{{ k[1] }}</option> }
          </select>
          <button class="btn ghost" type="button" (click)="csv()" [disabled]="!shown().length">Exporter (CSV)</button>
        </div>
      </div>
      <p class="muted small">Chaque agent a son propre dossier : toutes ses actions y sont rangées, quelle que soit la session. Les {{ per }} dernières actions de chaque agent sont affichées. Ce journal ne peut être ni modifié ni supprimé, même par un administrateur.</p>
      @if (error()) { <p class="err" role="alert">Lecture impossible : publiez les règles Firestore à jour et vérifiez que votre fiche existe dans « admins ».</p> }
      <div class="tw">
        <table>
          <thead><tr><th>Date et heure</th><th>Agent</th><th>Fonction</th><th>Action</th><th>Détail</th></tr></thead>
          <tbody>
            @for (e of shown(); track e.uid + e.id) {
              <tr>
                <td class="nw">{{ e.at ? (e.at.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'medium' })) : '…' }}</td>
                <td><b>{{ e.name || '—' }}</b><br><span class="muted small">{{ e.email }}</span></td>
                <td>{{ roleLabel(e.role) }}</td>
                <td><span class="tag" [class.warn]="isSensitive(e.action)">{{ actionLabel(e.action) }}</span></td>
                <td class="det">{{ e.label }}</td>
              </tr>
            } @empty { <tr><td colspan="5" class="muted">Aucune entrée.</td></tr> }
          </tbody>
        </table>
      </div>
    </section>
  `,
  styles: `
    .bar { display: flex; flex-wrap: wrap; gap: 12px 20px; align-items: center; justify-content: space-between; }
    h2 { margin: 0; font-size: 18px; } .count { background: #e6efff; color: #1a4fb0; border-radius: 999px; padding: 2px 10px; font-size: 13px; margin-left: 6px; }
    .tools { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; } .tools .input { min-width: 260px; }
    .err { color: #b42318; } .tw { overflow-x: auto; margin-top: 8px; max-height: 70vh; overflow-y: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    th { position: sticky; top: 0; background: #fff; text-align: left; padding: 8px 10px; color: #5a6b8c; font-size: 12px; text-transform: uppercase; letter-spacing: .06em; border-bottom: 1px solid #dbe5f4; }
    td { padding: 8px 10px; border-bottom: 1px solid #edf2fa; vertical-align: top; } .nw { white-space: nowrap; } .det { max-width: 420px; word-break: break-word; }
    .tag { display: inline-block; padding: 2px 9px; border-radius: 999px; background: #eaf1fd; color: #1a4fb0; font-size: 12.5px; font-weight: 600; }
    .tag.warn { background: #fdecea; color: #b42318; }
  `,
})
export class AuditLog {
  private readonly db = inject(Firestore);
  protected readonly per = PER_AGENT;
  protected readonly agents = signal<Agent[]>([]);
  protected readonly sel = signal('');
  private readonly byAgent = new Map<string, Entry[]>();
  private subs = new Map<string, Unsubscribe>();
  protected readonly entries = signal<Entry[]>([]);
  protected readonly error = signal(false);
  protected readonly q = signal('');
  protected readonly kind = signal('');
  protected readonly kinds: [string, string][] = [
    ['CONNEXION,DECONNEXION', 'Connexions'], ['ROLE_,COMPTE_', 'Comptes et fonctions'], ['PLAINTE_', 'Plaintes'], ['PV_', 'PV'],
    ['HOMOL_', 'Homologation'], ['QOS_', 'QoS / QoE'], ['FH_', 'FH'], ['EMAIL_', 'E-mails'], ['EXPORT,IMPORT', 'Exports et imports'],
  ];

  protected readonly shown = computed(() => {
    const k = this.kind() ? this.kind().split(',') : [];
    const t = this.q().trim().toLowerCase();
    return this.entries().filter((e) => (!k.length || k.some((p) => e.action.startsWith(p))) &&
      (!t || `${e.name} ${e.email} ${this.actionLabel(e.action)} ${e.label}`.toLowerCase().includes(t)));
  });

  constructor() {
    const off = onSnapshot(collection(this.db, 'auditLogs'), (qs) => {
      this.error.set(false);
      const list: Agent[] = [];
      for (const d of qs.docs) {
        const x = d.data(), t = x['lastAt'];
        if (!x['lastAction']) continue; // ignore les anciennes lignes à plat (avant le classement par agent)
        list.push({ uid: d.id, name: String(x['name'] ?? ''), email: String(x['email'] ?? ''), role: String(x['role'] ?? ''), lastAt: t instanceof Timestamp ? t.toDate() : null, lastAction: String(x['lastAction']) });
      }
      list.sort((a, b) => (b.lastAt?.getTime() ?? 0) - (a.lastAt?.getTime() ?? 0));
      this.agents.set(list);
      this.attach();
    }, () => this.error.set(true));
    inject(DestroyRef).onDestroy(() => { off(); this.subs.forEach((u) => u()); });
  }

  protected pick(uid: string): void { this.sel.set(uid); this.attach(); }

  /** Écoute le dossier de l'agent choisi, ou celui de chacun si « Tous les agents ». */
  private attach(): void {
    const uids = this.sel() ? [this.sel()] : this.agents().map((a) => a.uid);
    for (const [u, off] of this.subs) if (!uids.includes(u)) { off(); this.subs.delete(u); this.byAgent.delete(u); }
    for (const uid of uids) {
      if (this.subs.has(uid)) continue;
      this.subs.set(uid, onSnapshot(query(collection(this.db, 'auditLogs', uid, 'events'), orderBy('at', 'desc'), limit(PER_AGENT)), (qs) => {
        this.byAgent.set(uid, qs.docs.map((d) => {
          const x = d.data(), at = x['at'];
          return { uid, id: d.id, at: at instanceof Timestamp ? at.toDate() : null, name: String(x['name'] ?? ''), email: String(x['email'] ?? ''), role: String(x['role'] ?? ''), action: String(x['action'] ?? ''), label: String(x['label'] ?? '') };
        }));
        this.merge();
      }, () => this.error.set(true)));
    }
    this.merge();
  }

  private merge(): void {
    const all = [...this.byAgent.values()].flat();
    all.sort((a, b) => (b.at?.getTime() ?? Number.MAX_SAFE_INTEGER) - (a.at?.getTime() ?? Number.MAX_SAFE_INTEGER));
    this.entries.set(all);
  }

  protected actionLabel(a: string): string { return AUDIT_LABEL[a as AuditAction] ?? a; }
  protected roleLabel(r: string): string { return isRole(r) ? ROLE_LABEL[r] : '—'; }
  protected isSensitive(a: string): boolean { return a === 'EXPORT' || a.endsWith('SUPPRIME') || a.endsWith('SUPPRIMEE') || a.startsWith('COMPTE_') || a.startsWith('ROLE_'); }

  protected csv(): void {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = [['Date', 'Agent', 'E-mail', 'Fonction', 'Action', 'Détail'].map(esc).join(';'),
      ...this.shown().map((e) => [e.at ? e.at.toISOString() : '', e.name, e.email, this.roleLabel(e.role), this.actionLabel(e.action), e.label].map(esc).join(';'))];
    const blob = new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `journal-audit-${new Date().toISOString().slice(0, 10)}.csv`; audit('EXPORT', a.download); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}
