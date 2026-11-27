import { Injectable, effect, inject } from '@angular/core';
import { Firestore, collection, doc, getDocs, setDoc } from '@angular/fire/firestore';
import { AuthService } from '../../../core/auth.service';
import { environment, firebaseConfigured } from '../../../../environments/environment';
import { Demantelement, EQUIP_SHORT, totalEquipements, typesOf } from '../models';

export interface NotifyResult { ok: boolean; recipients: number; reason?: string }

/**
 * Notification des agents par e-mail (EmailJS). Les agents sont recensés dans la collection `agents`,
 * alimentée à chaque connexion ; aucune lecture de la liste des comptes Firebase Authentication n'est possible depuis le navigateur.
 */
@Injectable({ providedIn: 'root' })
export class NotifyService {
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly auth = inject(AuthService);
  readonly configured = !!(environment.emailjs.serviceId && environment.emailjs.templateId && environment.emailjs.publicKey);

  constructor() {
    effect(() => {
      const u = this.auth.user();
      if (this.db && u && u.email) void setDoc(doc(this.db, 'agents', u.uid), { uid: u.uid, name: u.name, email: u.email, seenAt: new Date().toISOString() }, { merge: true }).catch(() => undefined);
    });
  }

  async recipients(): Promise<string[]> {
    if (!this.db) return [];
    const snap = await getDocs(collection(this.db, 'agents'));
    return [...new Set(snap.docs.map((d) => String(d.data()['email'] ?? '').trim().toLowerCase()).filter((e) => /@artp\.sn$/.test(e)))];
  }

  link(d: Demantelement): string {
    return `${location.origin}/interferences/registre?pv=${encodeURIComponent(d.id)}`;
  }

  summary(d: Demantelement): string {
    const eq = d.equipements.map((e) => `${e.nombre} × ${e.designation || typesOf(e).map((t) => EQUIP_SHORT[t]).join(' + ')}`).join(', ');
    return [
      `Un équipement radioélectrique illicite a été démantelé.`,
      ``,
      `PV : ${d.numero}`,
      `Date : ${d.faitLe.split('-').reverse().join('/')}`,
      `Zone : ${d.zone || 'non renseignée'}${d.lat !== null && d.lon !== null ? ` (${d.lat.toFixed(5)}, ${d.lon.toFixed(5)})` : ''}`,
      `Utilisateur : ${d.raisonSociale} — ${d.prenomNom}`,
      `Équipement(s) : ${eq} (${totalEquipements(d)} au total)`,
      `Opérateur(s) concerné(s) : ${[...d.operateurs, d.operateurAutre].filter(Boolean).join(', ') || '—'}`,
      `Agents ARTP : ${d.agents.join(', ') || '—'}`,
    ].join('\n');
  }

  subject(d: Demantelement): string {
    return `[ARTP] Démantèlement d'équipement illicite — ${d.zone || 'zone non renseignée'} — ${d.numero}`;
  }

  /** Brouillon de secours ouvert dans la messagerie de l'agent. */
  mailto(d: Demantelement, to: string[]): string {
    return `mailto:${to.join(',')}?subject=${encodeURIComponent(this.subject(d))}&body=${encodeURIComponent(`${this.summary(d)}\n\nPV complet et téléchargeable (PDF) : ${this.link(d)}\n\nPièce jointe : joindre le PV au format PDF téléchargé depuis l'application.`)}`;
  }

  async send(d: Demantelement): Promise<NotifyResult> {
    if (!this.configured) return { ok: false, recipients: 0, reason: 'Envoi e-mail non configuré (EmailJS)' };
    const to = await this.recipients();
    if (!to.length) return { ok: false, recipients: 0, reason: 'Aucun agent enregistré' };
    const cfg = environment.emailjs;
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: cfg.serviceId, template_id: cfg.templateId, user_id: cfg.publicKey,
        template_params: { to_email: to.join(','), subject: this.subject(d), message: this.summary(d), pv_link: this.link(d), numero: d.numero, zone: d.zone, agent: d.ownerName },
      }),
    });
    if (!res.ok) return { ok: false, recipients: to.length, reason: `EmailJS a répondu : ${(await res.text()).slice(0, 140)}` };
    return { ok: true, recipients: to.length };
  }
}
