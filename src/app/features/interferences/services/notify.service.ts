import { Injectable, effect, inject } from '@angular/core';
import { Firestore, collection, doc, getDocs, query, setDoc, where } from '@angular/fire/firestore';
import { AuditService } from '../../../core/audit.service';
import { AuthService } from '../../../core/auth.service';
import { Role } from '../../../core/roles';
import { environment, firebaseConfigured } from '../../../../environments/environment';
import { Demantelement, EQUIP_SHORT, Plainte, RAISON_LABEL, totalEquipements, typesOf } from '../models';
import { buildPvPdf } from '../io/pv-pdf';

export interface NotifyResult { ok: boolean; recipients: number; reason?: string; sansPieceJointe?: boolean }

const fmtD = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : iso || '—');
const b64 = (u8: Uint8Array) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };

/**
 * Notifications automatiques par e-mail (EmailJS) :
 *  - nouvelle plainte → tous les agents au profil « Agent de contrôle » ;
 *  - nouveau PV de démantèlement → tous les agents au profil « Agent QoS/QoE », PV en PDF en pièce jointe.
 * Les destinataires sont lus dans l'annuaire Firestore `agents` (adresse + fonction), jamais saisis à la main.
 */
@Injectable({ providedIn: 'root' })
export class NotifyService {
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly auth = inject(AuthService);
  private readonly audit = inject(AuditService);
  readonly configured = !!(environment.emailjs.serviceId && environment.emailjs.templateId && environment.emailjs.publicKey);

  constructor() {
    effect(() => {
      const u = this.auth.user();
      if (this.db && u && u.email) void setDoc(doc(this.db, 'agents', u.uid), { uid: u.uid, name: u.name, email: u.email, seenAt: new Date().toISOString() }, { merge: true }).catch(() => undefined);
    });
  }

  /** Adresses professionnelles des agents ayant la fonction demandée. */
  async recipients(role: Role): Promise<string[]> {
    if (!this.db) return [];
    const snap = await getDocs(query(collection(this.db, 'agents'), where('role', '==', role)));
    return [...new Set(snap.docs.filter((d) => d.data()['disabled'] !== true).map((d) => String(d.data()['email'] ?? '').trim().toLowerCase()).filter((e) => /@artp\.sn$/.test(e)))];
  }

  // ---------------------------------------------------------------- contenus

  plainteLink(p: Plainte) { return `${location.origin}/interferences/plainte?id=${encodeURIComponent(p.id)}`; }
  pvLink(d: Demantelement) { return `${location.origin}/qos/suivi?ticket=${encodeURIComponent(d.id)}`; }
  pvRegistreLink(d: Demantelement) { return `${location.origin}/interferences/registre?pv=${encodeURIComponent(d.id)}`; }

  plainteSubject(p: Plainte) { return `[ARTP] Nouvelle plainte pour brouillage – ${p.localite || 'localité non précisée'} – ${p.numero}`; }
  plainteBody(p: Plainte): string {
    const coords = p.lat !== null && p.lon !== null ? `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}` : 'non renseignées';
    return [
      'Bonjour,',
      '',
      'Une nouvelle plainte relative à des interférences vient d’être enregistrée dans la plateforme de contrôle technique de l’ARTP. Une intervention de contrôle sur le terrain peut être nécessaire.',
      '',
      `Référence : ${p.numero}`,
      `Plaignant (opérateur ou structure) : ${p.structure}`,
      `Localité : ${p.localite}${p.adresse ? ` – ${p.adresse}` : ''}`,
      `Coordonnées géographiques (latitude, longitude) : ${coords}`,
      p.dateConstat ? `Date du constat : ${fmtD(p.dateConstat)}` : '',
      p.stationConcernee ? `Station ou site concerné : ${p.stationConcernee}` : '',
      p.frequence ? `Fréquence ou bande concernée : ${p.frequence}` : '',
      '',
      'Problème signalé :',
      p.description,
      p.complements ? `\nInformations complémentaires :\n${p.complements}` : '',
      '',
      `Plainte saisie par : ${p.ownerName}`,
      '',
      'Après l’intervention, merci de renseigner les informations de démantèlement dans le menu « Nouveau PV », afin d’assurer la traçabilité complète du dossier.',
      '',
      'Cordialement,',
      'Plateforme de contrôle technique – ARTP',
    ].filter((l) => l !== '').join('\n').replace(/\n(Problème signalé|Plainte saisie par|Après l’intervention|Cordialement|Référence|Bonjour|Une nouvelle)/g, '\n\n$1').replace(/\n{3,}/g, '\n\n');
  }

  pvSubject(d: Demantelement) { return `[ARTP] Procès-verbal de démantèlement – ${d.zone || 'zone non renseignée'} – ${d.numero}`; }
  pvBody(d: Demantelement): string {
    const eq = d.equipements.map((e) => `${e.nombre} × ${e.designation || typesOf(e).map((t) => EQUIP_SHORT[t]).join(' + ')}`).join(', ');
    return [
      'Bonjour,',
      '',
      'Les agents de contrôle de l’ARTP viennent d’enregistrer un nouveau procès-verbal de démantèlement d’équipement radioélectrique illicite. Le procès-verbal signé est joint à ce message au format PDF.',
      '',
      `Référence du PV : ${d.numero}`,
      `Date du démantèlement : ${fmtD(d.faitLe)}`,
      `Localité / zone : ${d.zone || 'non renseignée'}${d.lat !== null && d.lon !== null ? ` (latitude ${d.lat.toFixed(5)}, longitude ${d.lon.toFixed(5)})` : ''}`,
      `Utilisateur de l’équipement : ${d.raisonSociale} – ${d.prenomNom}`,
      `Équipement(s) démantelé(s) : ${eq} (${totalEquipements(d)} au total)`,
      `Opérateur(s) concerné(s) : ${[...d.operateurs, d.operateurAutre].filter(Boolean).join(', ') || 'non précisé'}`,
      `Agents de contrôle signataires : ${d.agents.join(', ') || d.ownerName}`,
      d.plainteNumero ? `Plainte à l’origine de l’intervention : ${d.plainteNumero}` : '',
      '',
      'Les équipes QoS/QoE sont invitées à effectuer leurs propres prélèvements et contrôles sur place, puis à demander aux opérateurs concernés les mesures nécessaires pour résoudre les perturbations subies par les utilisateurs. Un ticket de suivi a été ouvert dans le menu « Suivi » du module QoS/QoE.',
      '',
      'Cordialement,',
      'Plateforme de contrôle technique – ARTP',
    ].filter((l) => l !== '').join('\n').replace(/\n(Référence du PV|Les équipes|Cordialement|Les agents|Bonjour)/g, '\n\n$1').replace(/\n{3,}/g, '\n\n');
  }

  /** Brouillon de secours ouvert dans la messagerie de l'agent (sans pièce jointe). */
  mailtoPlainte(p: Plainte, to: string[] = []) { return `mailto:${to.join(',')}?subject=${encodeURIComponent(this.plainteSubject(p))}&body=${encodeURIComponent(`${this.plainteBody(p)}\n\n${this.plainteLink(p)}`)}`; }
  mailtoPv(d: Demantelement, to: string[] = []) { return `mailto:${to.join(',')}?subject=${encodeURIComponent(this.pvSubject(d))}&body=${encodeURIComponent(`${this.pvBody(d)}\n\n(Joindre le PV au format PDF téléchargé depuis l’application.)`)}`; }

  // ---------------------------------------------------------------- envoi

  private async post(params: Record<string, string>, templateId = environment.emailjs.templateId): Promise<Response> {
    const cfg = environment.emailjs;
    return fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ service_id: cfg.serviceId, template_id: templateId, user_id: cfg.publicKey, template_params: params }),
    });
  }

  /** Nouvelle plainte → agents de contrôle. */
  async sendPlainte(p: Plainte): Promise<NotifyResult> {
    if (!this.configured) return { ok: false, recipients: 0, reason: 'Envoi e-mail non configuré (EmailJS)' };
    const to = await this.recipients('CONTROLE');
    if (!to.length) return { ok: false, recipients: 0, reason: 'Aucun agent de contrôle enregistré' };
    void this.audit.log('EMAIL_ENVOYE', `Plainte ${p.numero} → ${to.length} agent(s) de contrôle`, { type: 'plainte', id: p.id });
    const res = await this.post({ to_email: to.join(','), subject: this.plainteSubject(p), message: this.plainteBody(p), link: this.plainteLink(p), link_label: 'Consulter la plainte', numero: p.numero, zone: p.localite, agent: p.ownerName }, environment.emailjs.templatePlainteId || environment.emailjs.templateId);
    if (!res.ok) return { ok: false, recipients: to.length, reason: `EmailJS a répondu : ${(await res.text()).slice(0, 140)}` };
    return { ok: true, recipients: to.length };
  }

  /** Nouveau PV → agents QoS/QoE, avec le PV en PDF joint. */
  async sendPv(d: Demantelement): Promise<NotifyResult> {
    if (!this.configured) return { ok: false, recipients: 0, reason: 'Envoi e-mail non configuré (EmailJS)' };
    const to = await this.recipients('QOS');
    if (!to.length) return { ok: false, recipients: 0, reason: 'Aucun agent QoS/QoE enregistré' };
    void this.audit.log('EMAIL_ENVOYE', `PV ${d.numero} → ${to.length} agent(s) QoS/QoE`, { type: 'pv', id: d.id });
    const eq = d.equipements.map((e) => `${e.nombre} × ${e.designation || typesOf(e).map((t) => EQUIP_SHORT[t]).join(' + ')}`).join(' ; ');
    const raisons = d.raisons.map((r) => (r === 'AUTRE' || r === 'AUTRE_QOS') && d.raisonAutre ? `${RAISON_LABEL[r]} (${d.raisonAutre})` : RAISON_LABEL[r]).join(' ; ');
    const base = {
      to_email: to.join(','), subject: this.pvSubject(d), message: this.pvBody(d), link: this.pvLink(d), link_label: 'Ouvrir le ticket de suivi', numero: d.numero, zone: d.zone, agent: d.ownerName,
      date_pv: fmtD(d.faitLe), utilisateur: `${d.raisonSociale} – ${d.prenomNom}`, equipements: `${eq} (${totalEquipements(d)} au total)`,
      operateurs: [...d.operateurs, d.operateurAutre].filter(Boolean).join(', ') || 'non précisé', raisons: raisons || 'non précisé',
      agents: d.agents.join(', ') || d.ownerName, plainte_ref: d.plainteNumero || '—',
      coordonnees: d.lat !== null && d.lon !== null ? `${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}` : 'non renseignées',
    };
    let pdf = '';
    try { pdf = `data:application/pdf;base64,${b64(await buildPvPdf(d))}`; } catch { /* PDF non généré : envoi sans pièce jointe */ }
    if (pdf) {
      const res = await this.post({ ...base, pv_pdf: pdf, pv_pdf_name: `PV_demantelement_${d.numero}.pdf` });
      if (res.ok) return { ok: true, recipients: to.length };
    }
    // repli : l'offre EmailJS n'accepte pas la pièce jointe (ou PDF trop lourd) → message sans PDF, avec lien vers le PV
    const res = await this.post({ ...base, message: `${base.message}\n\nLe PDF n’a pas pu être joint automatiquement ; le procès-verbal est consultable dans l’application : ${this.pvRegistreLink(d)}` });
    if (!res.ok) return { ok: false, recipients: to.length, reason: `EmailJS a répondu : ${(await res.text()).slice(0, 140)}` };
    return { ok: true, recipients: to.length, sansPieceJointe: true };
  }
}
