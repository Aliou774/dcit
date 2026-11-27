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
import { environment, firebaseConfigured } from '../../environments/environment';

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

  /** Vrai quand Firebase est configuré ; sinon l'application tourne en mode local. */
  readonly cloud = firebaseConfigured;
  private readonly _user = signal<SessionUser | null>(null);
  private readonly _ready = signal(!firebaseConfigured);

  readonly user = this._user.asReadonly();
  readonly ready = this._ready.asReadonly();
  readonly signedIn = computed(() => this._user() !== null);

  constructor() {
    if (this.auth) {
      onAuthStateChanged(this.auth, (u) => {
        this._user.set(u && (u.emailVerified || !environment.requireVerifiedEmail) && isArtpEmail(u.email ?? '') ? toSession(u) : null);
        this._ready.set(true);
      });
    } else {
      this._user.set({ uid: 'local', email: 'mode.local', name: 'Mode local' });
    }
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
  async register(name: string, email: string, password: string): Promise<void> {
    if (!this.auth) return;
    if (!isArtpEmail(email)) throw { code: 'app/domain' };
    const cred = await createUserWithEmailAndPassword(this.auth, email.trim(), password);
    const displayName = name.trim();
    if (displayName) {
      await updateProfile(cred.user, { displayName });
    }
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
