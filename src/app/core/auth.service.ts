import { Injectable, computed, inject, signal } from '@angular/core';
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
import { Firestore, doc, getDoc, setDoc } from '@angular/fire/firestore';
import { environment, firebaseConfigured } from '../../environments/environment';
import { ACCESS, Feature, Role, isRole } from './roles';

/** Seuls les agents de l'ARTP (adresse @artp.sn) peuvent créer un compte et se connecter. */
export const ALLOWED_DOMAIN = 'artp.sn';
export const isArtpEmail = (e: string) => e.trim().toLowerCase().endsWith('@' + ALLOWED_DOMAIN);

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

  readonly user = this._user.asReadonly();
  readonly ready = this._ready.asReadonly();
  readonly signedIn = computed(() => this._user() !== null);

  constructor() {
    if (this.auth) {
      onAuthStateChanged(this.auth, (u) => {
        const ok = !!u && (u.emailVerified || !environment.requireVerifiedEmail) && isArtpEmail(u.email ?? '');
        this._user.set(ok ? toSession(u) : null);
        if (ok) void this.loadRole(u.uid, u.email ?? '', u.displayName ?? ''); else this._role.set(undefined);
        this._ready.set(true);
      });
    } else {
      this._user.set({ uid: 'local', email: 'mode.local', name: 'Mode local' });
    }
  }

  private async loadRole(uid: string, email: string, name: string): Promise<void> {
    if (!this.db) return;
    try {
      const snap = await getDoc(doc(this.db, 'agents', uid));
      let r: unknown = snap.exists() ? snap.data()['role'] : null;
      if (!isRole(r)) {
        // fonction choisie à l'inscription (le compte n'était pas encore vérifié : l'écriture n'était pas possible à ce moment-là)
        let pending: string | null = null;
        try { pending = localStorage.getItem('artp.role.' + email.toLowerCase()); } catch { /* stockage indisponible */ }
        if (isRole(pending)) { r = pending; await this.setRole(pending, { uid, email, name }); }
      }
      this._role.set(isRole(r) ? r : null);
    } catch {
      this._role.set(null);
    }
  }

  /** Enregistre la fonction de l'agent connecté dans l'annuaire Firestore. */
  async setRole(role: Role, who?: { uid: string; email: string; name: string }): Promise<void> {
    const u = who ?? this._user();
    if (!this.db || !u) { this._role.set(role); return; }
    await setDoc(doc(this.db, 'agents', u.uid), { uid: u.uid, name: u.name, email: u.email, role, seenAt: new Date().toISOString() }, { merge: true });
    this._role.set(role);
  }

  /** Droit d'accès à une fonctionnalité selon la fonction de l'agent. */
  can(f: Feature): boolean {
    if (!this.cloud) return true;
    const r = this._role();
    return !!r && ACCESS[f].includes(r);
  }

  async login(email: string, password: string): Promise<void> {
    if (!this.auth) return;
    if (!isArtpEmail(email)) throw { code: 'app/domain' };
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
    if (this.auth) await signOut(this.auth);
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
