import { Router } from '@angular/router';
import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import {
  Auth,
  User,
  createUserWithEmailAndPassword,
  updateProfile,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from '@angular/fire/auth';
import { Firestore, collection, deleteField, doc, getDoc, onSnapshot, setDoc, updateDoc } from '@angular/fire/firestore';
import { environment, firebaseConfigured } from '../../environments/environment';
import { ACCESS, Feature, ROLE_LABEL, Role, SELF_ROLES, isRole } from './roles';
import type { AuditService } from './audit.service';

/** Seuls les agents de l'ARTP (adresse @artp.sn) peuvent créer un compte et se connecter. */
export const ALLOWED_DOMAIN = 'artp.sn';
export const isArtpEmail = (e: string) => e.trim().toLowerCase().endsWith('@' + ALLOWED_DOMAIN);

/** Fiche d'un agent dans l'annuaire Firestore (`agents/{uid}`). */
export interface AgentRec {
  uid: string;
  name: string;
  email: string;
  role: Role | null;
  requestedRole: Role | null;
  requestedAt: string;
  requestDecision: string;
  disabled: boolean;
}

export interface SessionUser {
  uid: string;
  email: string;
  name: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly auth = firebaseConfigured ? inject(Auth) : null;
  private readonly db = firebaseConfigured ? inject(Firestore) : null;

  /** Vrai quand Firebase est configuré ; sinon l'application tourne en mode local. */
  readonly cloud = firebaseConfigured;
  private readonly _user = signal<SessionUser | null>(null);
  private readonly _ready = signal(!firebaseConfigured);

  /** Fonction de l'agent : undefined = en cours de lecture, null = pas encore choisie. En mode local : accès complet. */
  private readonly _role = signal<Role | null | undefined>(firebaseConfigured ? undefined : 'DIRECTEUR');
  readonly role = this._role.asReadonly();
  /** Fonction demandée, en attente de l'accord de l'administrateur. */
  private readonly _requested = signal<Role | null>(null);
  readonly requested = this._requested.asReadonly();
  /** « REFUSEE » quand l'administrateur a refusé la dernière demande. */
  private readonly _decision = signal('');
  readonly decision = this._decision.asReadonly();
  /** Administrateur : fiche présente dans la collection `admins` (créée à la main dans la console Firebase). */
  private readonly _isAdmin = signal(false);
  readonly isAdmin = this._isAdmin.asReadonly();
  /** Annuaire complet, chargé pour l'administrateur seulement. */
  private readonly _agents = signal<AgentRec[]>([]);
  readonly agents = this._agents.asReadonly();
  readonly pending = computed(() => this._agents().filter((a) => !!a.requestedRole));
  private unsubs: (() => void)[] = [];
  private readonly injector = inject(Injector);
  /** Message affiché sur la page de connexion quand le compte a été désactivé. */
  private readonly _blocked = signal('');
  readonly blocked = this._blocked.asReadonly();
  clearBlocked(): void { this._blocked.set(''); }
  private auditSvc: AuditService | null = null;
  /** Enregistré par AuditService au démarrage (évite une dépendance circulaire). */
  attachAudit(a: AuditService): void { this.auditSvc = a; }
  private trace(action: Parameters<AuditService['log']>[0], label = '', target?: { type: string; id: string }): void { void this.auditSvc?.log(action, label, target); }

  readonly user = this._user.asReadonly();
  readonly ready = this._ready.asReadonly();
  readonly signedIn = computed(() => this._user() !== null);

  constructor() {
    if (this.auth) {
      onAuthStateChanged(this.auth, (u) => {
        const ok = !!u && (u.emailVerified || !environment.requireVerifiedEmail) && isArtpEmail(u.email ?? '');
        this._user.set(ok ? toSession(u) : null);
        this.unsubs.forEach((f) => f()); this.unsubs = [];
        this._isAdmin.set(false); this._agents.set([]); this._requested.set(null); this._decision.set('');
        if (ok) void this.loadRole(u.uid, u.email ?? '', u.displayName ?? ''); else this._role.set(undefined);
        this._ready.set(true);
      });
    } else {
      this._user.set({ uid: 'local', email: 'mode.local', name: 'Mode local' });
    }
  }

  private async loadRole(uid: string, email: string, name: string): Promise<void> {
    const db = this.db;
    if (!db) return;
    // compte désactivé par l'administrateur : accès refusé avant toute lecture de données
    try {
      const me = await getDoc(doc(db, 'agents', uid));
      if (me.exists() && me.data()['disabled'] === true) { await this.kickDisabled(); return; }
    } catch { /* lecture impossible : les règles Firestore feront foi */ }
    try { this._isAdmin.set((await getDoc(doc(db, 'admins', uid))).exists()); } catch { this._isAdmin.set(false); }
    try {
      const snap = await getDoc(doc(db, 'agents', uid));
      let r: unknown = snap.exists() ? snap.data()['role'] : null;
      if (!isRole(r)) {
        // fonction choisie à l'inscription (le compte n'était pas encore vérifié : l'écriture n'était pas possible à ce moment-là)
        let pending: string | null = null;
        try { pending = localStorage.getItem('artp.role.' + email.toLowerCase()); } catch { /* stockage indisponible */ }
        if (isRole(pending) && SELF_ROLES.includes(pending)) { r = pending; await this.setRole(pending, { uid, email, name }); }
      }
      this._role.set(isRole(r) ? r : null);
    } catch {
      this._role.set(null);
    }
    this.trace('CONNEXION', email);
    // suivi en direct de sa propre fiche : l'accord de l'administrateur s'applique sans reconnexion
    this.unsubs.push(onSnapshot(doc(db, 'agents', uid), (s) => {
      const d = s.data();
      if (!d) return;
      if (d['disabled'] === true) { void this.kickDisabled(); return; }
      if (isRole(d['role'])) this._role.set(d['role']);
      this._requested.set(isRole(d['requestedRole']) ? d['requestedRole'] : null);
      this._decision.set(String(d['requestDecision'] ?? ''));
    }, () => undefined));
    if (this._isAdmin()) {
      this.unsubs.push(onSnapshot(collection(db, 'agents'), (qs) => {
        this._agents.set(qs.docs.map((x) => {
          const d = x.data();
          return { uid: x.id, name: String(d['name'] ?? ''), email: String(d['email'] ?? ''), role: isRole(d['role']) ? d['role'] : null,
            requestedRole: isRole(d['requestedRole']) ? d['requestedRole'] : null, requestedAt: String(d['requestedAt'] ?? ''), requestDecision: String(d['requestDecision'] ?? ''), disabled: d['disabled'] === true };
        }).sort((a, b) => a.name.localeCompare(b.name)));
      }, () => undefined));
    }
  }

  /** Déconnecte immédiatement un agent dont le compte vient d'être désactivé. */
  private async kickDisabled(): Promise<void> {
    this._blocked.set('Ce compte a été désactivé par l’administrateur. Contactez-le pour retrouver l’accès.');
    this.unsubs.forEach((f) => f()); this.unsubs = [];
    this._user.set(null); this._role.set(undefined); this._isAdmin.set(false);
    if (this.auth) await signOut(this.auth).catch(() => undefined);
    void this.injector.get(Router).navigateByUrl('/compte-suspendu');
  }

  /** Administrateur : désactive ou réactive le compte d'un agent (l'accès aux données est coupé par les règles Firestore). */
  async setDisabled(a: AgentRec, disabled: boolean): Promise<void> {
    if (!this.db) return;
    const me = this._user();
    if (me && me.uid === a.uid) throw new Error('self');
    await updateDoc(doc(this.db, 'agents', a.uid), disabled
      ? { disabled: true, disabledAt: new Date().toISOString(), disabledBy: me?.email ?? '' }
      : { disabled: false, disabledAt: deleteField(), disabledBy: deleteField() });
    this.trace(disabled ? 'COMPTE_DESACTIVE' : 'COMPTE_REACTIVE', a.email, { type: 'agent', id: a.uid });
  }

  /** Enregistre la fonction de l'agent connecté dans l'annuaire Firestore. */
  async setRole(role: Role, who?: { uid: string; email: string; name: string }): Promise<void> {
    const u = who ?? this._user();
    if (!this.db || !u) { this._role.set(role); return; }
    await setDoc(doc(this.db, 'agents', u.uid), { uid: u.uid, name: u.name, email: u.email, role, seenAt: new Date().toISOString() }, { merge: true });
    this._role.set(role);
  }

  /** Demande de changement de fonction : elle ne prend effet qu'après l'accord de l'administrateur. */
  async requestRole(role: Role): Promise<void> {
    const u = this._user();
    if (!this.db || !u) return;
    await setDoc(doc(this.db, 'agents', u.uid), { uid: u.uid, name: u.name, email: u.email, requestedRole: role, requestedAt: new Date().toISOString(), requestDecision: deleteField(), seenAt: new Date().toISOString() }, { merge: true });
    this.trace('ROLE_DEMANDE', ROLE_LABEL[role], { type: 'agent', id: u.uid });
  }

  /** Annule sa propre demande en attente. */
  async cancelRequest(): Promise<void> {
    const u = this._user();
    if (!this.db || !u) return;
    await updateDoc(doc(this.db, 'agents', u.uid), { requestedRole: deleteField(), requestedAt: deleteField() });
  }

  /** Administrateur : accepte la demande d'un agent. */
  async approve(a: AgentRec): Promise<void> {
    if (!this.db || !a.requestedRole) return;
    await updateDoc(doc(this.db, 'agents', a.uid), { role: a.requestedRole, requestedRole: deleteField(), requestedAt: deleteField(), requestDecision: deleteField() });
    this.trace('ROLE_APPROUVE', `${a.email} → ${ROLE_LABEL[a.requestedRole]}`, { type: 'agent', id: a.uid });
  }

  /** Administrateur : refuse la demande d'un agent. */
  async refuse(a: AgentRec): Promise<void> {
    if (!this.db) return;
    await updateDoc(doc(this.db, 'agents', a.uid), { requestedRole: deleteField(), requestedAt: deleteField(), requestDecision: 'REFUSEE' });
    this.trace('ROLE_REFUSE', `${a.email} → ${a.requestedRole ? ROLE_LABEL[a.requestedRole] : ''}`, { type: 'agent', id: a.uid });
  }

  /** Administrateur : fixe directement la fonction d'un agent. */
  async assign(a: AgentRec, role: Role): Promise<void> {
    if (!this.db) return;
    await updateDoc(doc(this.db, 'agents', a.uid), { role, requestedRole: deleteField(), requestedAt: deleteField(), requestDecision: deleteField() });
    this.trace('ROLE_ASSIGNE', `${a.email} → ${ROLE_LABEL[role]}`, { type: 'agent', id: a.uid });
  }

  /** Droit d'accès à une fonctionnalité selon la fonction de l'agent. */
  can(f: Feature): boolean {
    if (!this.cloud || this._isAdmin()) return true; // l'administrateur accède à tous les modules
    const r = this._role();
    return !!r && ACCESS[f].includes(r);
  }

  async login(email: string, password: string): Promise<void> {
    if (!this.auth) return;
    if (!isArtpEmail(email)) throw { code: 'app/domain' };
    this._blocked.set('');
    const cred = await signInWithEmailAndPassword(this.auth, email.trim(), password);
    if (environment.requireVerifiedEmail && !cred.user.emailVerified) {
      await sendEmailVerification(cred.user).catch(() => undefined);
      await signOut(this.auth);
      throw { code: 'app/not-verified' };
    }
  }

  /** Crée le compte puis envoie un e-mail de vérification ; l'accès s'ouvre après clic sur le lien. */
  async register(name: string, email: string, password: string, role: Role): Promise<void> {
    if (!this.auth) return;
    if (!isArtpEmail(email)) throw { code: 'app/domain' };
    const cred = await createUserWithEmailAndPassword(this.auth, email.trim(), password);
    const displayName = name.trim();
    if (displayName) {
      await updateProfile(cred.user, { displayName });
    }
    try { localStorage.setItem('artp.role.' + email.trim().toLowerCase(), role); } catch { /* stockage indisponible */ }
    if (!environment.requireVerifiedEmail) await this.setRole(role, { uid: cred.user.uid, email: email.trim(), name: displayName });
    if (environment.requireVerifiedEmail) {
      await sendEmailVerification(cred.user);
      await signOut(this.auth);
    }
  }

  async resetPassword(email: string): Promise<void> {
    if (!this.auth) return;
    await sendPasswordResetEmail(this.auth, email.trim());
  }

  async logout(): Promise<void> {
    if (this.auth) {
      const u = this._user();
      await Promise.race([this.auditSvc?.log('DECONNEXION', u?.email ?? '') ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1500))]);
      await signOut(this.auth);
    }
  }
}

function toSession(u: User): SessionUser {
  const email = u.email ?? '';
  return { uid: u.uid, email, name: u.displayName || email.split('@')[0] || 'Utilisateur' };
}

/** Message lisible pour les erreurs d'authentification Firebase. */
export function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Adresse e-mail ou mot de passe incorrect.';
    case 'auth/email-already-in-use':
      return 'Un compte existe déjà avec cette adresse e-mail. Connectez-vous.';
    case 'auth/weak-password':
      return 'Mot de passe trop faible : utilisez au moins 8 caractères.';
    case 'auth/operation-not-allowed':
      return 'La création de compte n’est pas activée. Activez « E-mail/Mot de passe » dans Firebase Authentication.';
    case 'app/domain':
      return 'Accès réservé aux agents de l’ARTP : utilisez votre adresse professionnelle @artp.sn.';
    case 'app/not-verified':
      return 'Adresse e-mail non vérifiée. Un e-mail de vérification vient de vous être envoyé : cliquez sur le lien qu’il contient, puis reconnectez-vous.';
    case 'auth/invalid-email':
      return 'Adresse e-mail invalide.';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Réessayez dans quelques minutes.';
    case 'auth/network-request-failed':
      return 'Connexion réseau impossible. Vérifiez votre accès Internet.';
    default:
      return 'Opération impossible. Réessayez ou contactez l’administrateur.';
  }
}
