import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { environment } from '../../environments/environment';
import { AuthService, authErrorMessage, isArtpEmail } from './auth.service';
import { BrandLogo } from './brand-logo';
import { SELF_ROLES, ROLE_LABEL, Role } from './roles';

@Component({
  selector: 'app-login',
  imports: [FormsModule, BrandLogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="login">
      <section class="hero">
        <app-brand-logo [height]="132" />
        <h1>Contrôle et inspection technique</h1>
        <p>Surveillance des liaisons hertziennes, du spectre, de la qualité de service et des équipements.</p>
        <div class="flag" role="img" aria-label="Couleurs nationales du Sénégal">
          <div class="bar">
            <span class="seg g"></span>
            <span class="seg y"></span>
            <svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5l3.1 6.6 7.2.9-5.3 5 1.4 7.2L12 17.6 5.6 21.2 7 14l-5.3-5 7.2-.9z"/></svg>
            <span class="seg y"></span>
            <span class="seg r"></span>
          </div>
          <div class="autorite">Autorité de Régulation des Télécommunications et des Postes</div>
        </div>
      </section>

      <section class="panel">
        @if (auth.cloud) {
          <form (ngSubmit)="submit()" class="form" #f="ngForm">
            <div class="tabs" role="tablist">
              <button type="button" role="tab" [attr.aria-selected]="!signup()" [class.on]="!signup()" (click)="setMode(false)">Connexion</button>
              <button type="button" role="tab" [attr.aria-selected]="signup()" [class.on]="signup()" (click)="setMode(true)">Créer un compte</button>
            </div>
            <h2>{{ signup() ? 'Créer un compte' : 'Connexion' }}</h2>
            @if (signup()) {
              <div class="field">
                <label for="name">Nom complet</label>
                <input id="name" name="name" class="input" type="text" autocomplete="name"
                       [ngModel]="name()" (ngModelChange)="name.set($event)" required />
              </div>
            }
            @if (signup()) {
              <div class="field">
                <label for="role">Votre fonction à l’ARTP</label>
                <select id="role" name="role" class="select" [ngModel]="role()" (ngModelChange)="role.set($event)" required>
                  <option value="" disabled>Choisir une fonction…</option>
                  @for (r of roles; track r) { <option [value]="r">{{ roleLabel[r] }}</option> }
                </select>
                <span class="muted small">Elle détermine vos notifications. Pour la modifier plus tard, une demande devra être validée par l’administrateur.</span>
              </div>
            }
            <div class="field">
              <label for="email">Adresse e-mail</label>
              <input id="email" name="email" class="input" type="email" autocomplete="username" placeholder="example@artp.sn"
                     [ngModel]="email()" (ngModelChange)="email.set($event)" required />
            </div>
            <div class="field">
              <label for="password">Mot de passe</label>
              <input id="password" name="password" class="input" type="password" [attr.autocomplete]="signup() ? 'new-password' : 'current-password'"
                     [ngModel]="password()" (ngModelChange)="password.set($event)" required />
              @if (signup()) { <span class="muted small">8 caractères minimum.</span> }
            </div>
            @if (signup()) {
              <div class="field">
                <label for="confirm">Confirmer le mot de passe</label>
                <input id="confirm" name="confirm" class="input" type="password" autocomplete="new-password"
                       [ngModel]="confirm()" (ngModelChange)="confirm.set($event)" required />
              </div>
            }
            @if (auth.blocked()) { <p class="error" role="alert">{{ auth.blocked() }}</p> }
            @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
            @if (info()) { <p class="info" role="status">{{ info() }}</p> }
            <button class="btn primary" type="submit" [disabled]="busy() || !valid()">
              {{ busy() ? 'Veuillez patienter…' : signup() ? 'Créer mon compte' : 'Se connecter' }}
            </button>
            @if (!signup()) {
              <button class="link" type="button" (click)="forgot()" [disabled]="!email()">Mot de passe oublié</button>
            }
          </form>
        } @else {
          <div class="form">
            <h2>Mode local</h2>
            <p class="muted">
              Firebase n'est pas encore configuré : l'application fonctionne sans connexion et sans
              historique en ligne. Renseignez <code>src/environments/environment.ts</code> pour activer
              la connexion et le stockage cloud.
            </p>
            <button class="btn primary" type="button" (click)="enter()">Ouvrir l'application</button>
          </div>
        }
      </section>
    </main>
  `,
  styles: `
    .login {
      min-height: 100vh;
      display: grid;
      grid-template-columns: 1.1fr 1fr;
      background: linear-gradient(120deg, #040f2b, #0a2358 45%, #0d2e6e 70%, #071a42);
      background-size: 240% 240%; animation: flow 18s ease-in-out infinite;
    }
    @keyframes flow { 0%, 100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }
    @media (prefers-reduced-motion: reduce) { .login { animation: none; } }
    .hero {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 18px;
      padding: 48px 56px;
      color: #fff;
    }
    .hero h1 { color: #fff; font-size: 42px; max-width: 16ch; font-weight: 800; letter-spacing: -.03em; }
    .hero p { color: var(--blue-200); max-width: 46ch; font-size: 15px; }
    .flag { margin-top: 18px; max-width: 560px; display: grid; gap: 12px; }
    .bar { display: flex; align-items: center; gap: 12px; }
    .seg { height: 5px; border-radius: 999px; }
    .seg.g { flex: 3; background: #0f9d4a; } .seg.y { flex: 1.1; background: #f6c90e; } .seg.r { flex: 3; background: #e0262d; }
    .star { width: 30px; height: 30px; flex: none; fill: #12b856; filter: drop-shadow(0 0 6px rgba(18, 184, 86, .85)); animation: shine 2.6s ease-in-out infinite; }
    @keyframes shine { 0%, 100% { filter: drop-shadow(0 0 4px rgba(18, 184, 86, .6)); transform: scale(1); } 50% { filter: drop-shadow(0 0 13px rgba(60, 235, 130, 1)); transform: scale(1.12); } }
    @media (prefers-reduced-motion: reduce) { .star { animation: none; } }
    .autorite { color: var(--blue-200); font-size: 13px; letter-spacing: .04em; text-align: center; font-weight: 600; }
    .panel { display: grid; place-items: center; padding: 32px; }
    .form {
      width: min(400px, 100%);
      background: #fff;
      border-radius: 16px;
      padding: 32px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
    }
    .tabs { display: grid; grid-template-columns: 1fr 1fr; background: var(--blue-50); border-radius: 10px; padding: 4px; gap: 4px; }
    .tabs button { border: 0; background: transparent; padding: 9px 8px; border-radius: 8px; font: inherit; font-weight: 600; color: var(--navy-700, #0d2d61); cursor: pointer; }
    .tabs button.on { background: #fff; box-shadow: 0 1px 4px rgba(13, 45, 97, .18); }
    .error { color: var(--st-both); font-weight: 500; }
    .info { color: var(--st-ok); font-weight: 500; }
    .link { background: none; border: 0; color: var(--blue-600); cursor: pointer; font-weight: 600; padding: 4px; }
    .link:disabled { opacity: 0.4; cursor: default; }
    code { background: var(--blue-50); padding: 1px 5px; border-radius: 4px; font-size: 12px; }
    @media (max-width: 820px) {
      .login { grid-template-columns: 1fr; }
      .hero { padding: 32px 24px 8px; }
    }
  `,
})
export class LoginPage {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly name = signal('');
  protected readonly confirm = signal('');
  protected readonly role = signal<Role | ''>('');
  protected readonly roles = SELF_ROLES;
  protected readonly roleLabel = ROLE_LABEL;
  protected readonly signup = signal(inject(ActivatedRoute).snapshot.data['signup'] === true);
  protected readonly valid = computed(() =>
    !!this.email() && !!this.password() && (!this.signup() || (!!this.name().trim() && !!this.confirm() && !!this.role())),
  );
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly info = signal('');

  protected async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.info.set('');
    try {
      if (this.signup()) {
        if (this.password().length < 8) throw { code: 'auth/weak-password' };
        if (this.password() !== this.confirm()) {
          this.error.set('Les deux mots de passe ne sont pas identiques.');
          return;
        }
        await this.auth.register(this.name(), this.email(), this.password(), this.role() as Role);
        if (environment.requireVerifiedEmail) {
          this.info.set('Compte créé. Un e-mail de vérification vient d’être envoyé à ' + this.email().trim() + ' : cliquez sur le lien, puis connectez-vous.');
          this.setMode(false, true);
          return;
        }
      } else {
        await this.auth.login(this.email(), this.password());
      }
      await this.router.navigateByUrl('/accueil');
    } catch (e) {
      this.error.set(authErrorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected setMode(signup: boolean, keepInfo = false): void {
    this.signup.set(signup);
    this.error.set('');
    if (!keepInfo) this.info.set('');
    void this.router.navigateByUrl(signup ? '/inscription' : '/connexion');
  }

  protected async forgot(): Promise<void> {
    this.error.set('');
    try {
      if (!isArtpEmail(this.email())) throw { code: 'app/domain' };
      await this.auth.resetPassword(this.email());
      this.info.set('Un e-mail de réinitialisation vient d’être envoyé.');
    } catch (e) {
      this.error.set(authErrorMessage(e));
    }
  }

  protected enter(): void {
    void this.router.navigateByUrl('/accueil');
  }
}
