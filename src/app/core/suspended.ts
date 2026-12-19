import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { BrandLogo } from './brand-logo';

/** Page affichée à un agent dont le compte est suspendu : aucune donnée, aucun accès à l'application. */
@Component({
  selector: 'app-suspended',
  imports: [BrandLogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="wrap">
      <section class="box" role="alert" aria-live="assertive">
        <app-brand-logo [height]="120" />
        <div class="lock" aria-hidden="true">
          <svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 018 0v2.5M12 14.5v2"/></svg>
        </div>
        <h1>Compte suspendu</h1>
        <p>Votre compte est suspendu. Veuillez contacter l’administrateur pour retrouver l’accès à la plateforme.</p>
        <button type="button" (click)="back()">Retour à la connexion</button>
      </section>
    </main>
  `,
  styles: `
    .wrap {
      min-height: 100vh; display: grid; place-items: center; padding: 32px 20px; color: #fff; text-align: center;
      background: linear-gradient(120deg, #040f2b, #0a2358 45%, #0d2e6e 70%, #071a42); background-size: 240% 240%; animation: flow 18s ease-in-out infinite;
    }
    @keyframes flow { 0%, 100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }
    @media (prefers-reduced-motion: reduce) { .wrap { animation: none; } }
    .box { display: flex; flex-direction: column; align-items: center; gap: 16px; max-width: 520px; }
    .lock { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; background: rgba(255, 255, 255, .1); border: 1px solid rgba(255, 255, 255, .25); }
    .lock svg { width: 28px; height: 28px; fill: none; stroke: #fff; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    h1 { margin: 4px 0 0; color: #fff; font-size: 34px; font-weight: 800; letter-spacing: -.02em; }
    p { margin: 0; color: #c9dafb; font-size: 16px; line-height: 1.6; }
    button { margin-top: 10px; border: 1px solid rgba(255, 255, 255, .45); background: transparent; color: #fff; font: inherit; font-weight: 600; padding: 11px 22px; border-radius: 10px; cursor: pointer; }
    button:hover { background: rgba(255, 255, 255, .12); }
    button:focus-visible { outline: 3px solid #8ab4ff; outline-offset: 2px; }
  `,
})
export class SuspendedPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected back(): void { this.auth.clearBlocked(); void this.router.navigateByUrl('/connexion'); }
}
