import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

/**
 * Logo officiel de l'ARTP.
 * Déposer le fichier dans public/logo-artp.png (fond transparent de préférence).
 * Tant qu'il est absent, le sigle texte « ARTP » s'affiche à la place.
 */
@Component({
  selector: 'app-brand-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!missing()) {
      <img class="logo" src="logo-artp.png" alt="ARTP" [style.height.px]="height()" (error)="missing.set(true)" />
    } @else {
      <span class="wordmark" [style.font-size.px]="height() * 0.7">ARTP</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
    }
    .logo {
      display: block;
      width: auto;
      max-width: 100%;
    }
    .wordmark {
      font-family: var(--font-display);
      font-weight: 700;
      letter-spacing: 0.08em;
      color: inherit;
    }
  `,
})
export class BrandLogo {
  readonly height = input(36);
  readonly missing = signal(false);
}
