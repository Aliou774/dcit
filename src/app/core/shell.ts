import { LibelleDialog } from './libelle-dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from './auth.service';
import { BrandLogo } from './brand-logo';
import { ROLES, ROLE_LABEL, Role, SELF_ROLES } from './roles';
import { NotifyService } from '../features/interferences/services/notify.service';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, BrandLogo, LibelleDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="layout" [class.collapsed]="replie()">
      <button type="button" class="tg" (click)="basculer()" [attr.aria-expanded]="!replie()" [attr.aria-label]="replie() ? 'Afficher le menu' : 'Masquer le menu'" [title]="replie() ? 'Afficher le menu' : 'Masquer le menu'">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="replie() ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'"/></svg>
      </button>
      <aside class="side">
        <a class="brand" routerLink="/accueil" aria-label="ARTP, retour à l'accueil">
          <app-brand-logo [height]="46" />
          <span class="brand-text"><b>ARTP</b><small>Contrôle technique</small></span>
        </a>

        <nav aria-label="Navigation principale">
          <a routerLink="/accueil" routerLinkActive="active">
            <span class="ic"><svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/></svg></span>Accueil
          </a>

          @if (auth.can('fh')) {
          <p class="group">Faisceaux hertziens et RPI</p>
          <a routerLink="/fh/tableau-de-bord" routerLinkActive="active">
            <span class="ic"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg></span>Tableau de bord
          </a>
          <a routerLink="/fh/import" routerLinkActive="active">
            <span class="ic"><svg viewBox="0 0 24 24"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M4 15v3.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V15"/></svg></span>Analyse
          </a>
          <a routerLink="/fh/saisie" routerLinkActive="active">
            <span class="ic"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg></span>Saisie FH
          </a>
          <a routerLink="/fh/geographie" routerLinkActive="active">
            <span class="ic"><svg viewBox="0 0 24 24"><path d="M12 21s7-6.1 7-11.2A7 7 0 005 9.8C5 14.9 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.5"/></svg></span>Cartographie
          </a>
          <a routerLink="/fh/analyse" [class.active]="conformite()">
            <span class="ic"><svg viewBox="0 0 24 24"><path d="M9 12l2 2 4-4.5M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6z"/></svg></span>Conformité base / terrain
          </a>
          <a routerLink="/fh/rapport" routerLinkActive="active">
            <span class="ic"><svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/></svg></span>Rapports FH
          </a>
          }
          @if (auth.can('rpi')) {
          <button type="button" class="navbtn" [class.active]="onPath(['/rpi'])" [attr.aria-expanded]="rpiOpen() || onPath(['/rpi'])" (click)="rpiOpen.set(!rpiOpen())">
            <span class="ic"><svg viewBox="0 0 24 24"><path d="M5 12a7 7 0 0114 0M8.5 12a3.5 3.5 0 017 0M12 12v8M9 20h6"/></svg></span>RPI<span class="chev">{{ rpiOpen() || onPath(['/rpi']) ? '▾' : '▸' }}</span>
          </button>
          @if (rpiOpen() || onPath(['/rpi'])) {
            <a class="sub" routerLink="/rpi/vsat" routerLinkActive="active">VSAT</a>
            <a class="sub" routerLink="/rpi/blr" routerLinkActive="active">BLR</a>
            <a class="sub" routerLink="/rpi/pmr" routerLinkActive="active">PMR</a>
            <a class="sub" routerLink="/rpi/statistiques" routerLinkActive="active">Statistiques</a>
          }
          }

          @if (auth.can('interf')) {
          <p class="group">Traitement des interférences</p>
          <a routerLink="/interferences/tableau-de-bord" routerLinkActive="active"><span class="ic"><svg viewBox="0 0 24 24"><path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z"/></svg></span>Tableau de bord</a>
          @if (auth.can('interfWrite')) { <a routerLink="/interferences/plainte" [class.active]="onPath(['/interferences/plainte', '/interferences/nouveau'])"><span class="ic"><svg viewBox="0 0 24 24"><path d="M5 4h14v12H9l-4 4zM9 9h6M9 12h4"/></svg></span>Plainte et Nouveau PV</a> }
          <a routerLink="/interferences/registre" routerLinkActive="active"><span class="ic"><svg viewBox="0 0 24 24"><path d="M8 8h11v11H8zM5 16V5h11"/></svg></span>Registre</a>
          <a routerLink="/interferences/carte" routerLinkActive="active"><span class="ic"><svg viewBox="0 0 24 24"><path d="M12 21s7-6.1 7-11.2A7 7 0 005 9.8C5 14.9 12 21 12 21z"/></svg></span>Carte</a>
          <a routerLink="/interferences/statistiques" [class.active]="onPath(['/interferences/statistiques', '/interferences/previsions', '/interferences/modele-ia'])"><span class="ic"><svg viewBox="0 0 24 24"><path d="M5 20V10M12 20V4M19 20v-7"/></svg></span>Statistiques</a>
          @if (auth.can('interfWrite')) { <a routerLink="/interferences/spectre" routerLinkActive="active"><span class="ic"><svg viewBox="0 0 24 24"><path d="M3 12h3l2-6 4 12 3-9 2 3h4"/></svg></span>Spectre</a> }
          }

          @if (auth.can('homologation')) {
          <p class="group">Homologation</p>
          <a routerLink="/homologation/tableau-de-bord" routerLinkActive="active">
            <span class="ic"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg></span>Tableau de bord
          </a>
          <a routerLink="/homologation/import" routerLinkActive="active">
            <span class="ic"><svg viewBox="0 0 24 24"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M4 15v3.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V15"/></svg></span>Import des dossiers
          </a>
          <a routerLink="/homologation/dossiers" routerLinkActive="active">
            <span class="ic"><svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/></svg></span>Dossiers
          </a>
          <a routerLink="/homologation/registre" routerLinkActive="active">
            <span class="ic"><svg viewBox="0 0 24 24"><path d="M8 8h11v11H8zM5 16V5h11"/></svg></span>Registre
          </a>
          }

          @if (auth.can('qos')) {
            <p class="group">QoS / QoE</p>
            <button type="button" class="navbtn" [class.active]="onPath(['/qos/suivi', '/qos/statistiques'])" [attr.aria-expanded]="qosSuiviOpen() || onPath(['/qos/suivi', '/qos/statistiques'])" (click)="qosSuiviOpen.set(!qosSuiviOpen())">
              <span class="ic"><svg viewBox="0 0 24 24"><path d="M9 12l2 2 4-4.5M5 4h14v16H5z"/></svg></span>Suivi des interférences<span class="chev">{{ qosSuiviOpen() || onPath(['/qos/suivi', '/qos/statistiques']) ? '▾' : '▸' }}</span>
            </button>
            @if (qosSuiviOpen() || onPath(['/qos/suivi', '/qos/statistiques'])) {
              <a class="sub" routerLink="/qos/suivi" routerLinkActive="active">Suivi</a>
              <a class="sub" routerLink="/qos/statistiques" routerLinkActive="active">Statistiques</a>
            }
            <a routerLink="/qos/couverture" routerLinkActive="active"><span class="ic"><svg viewBox="0 0 24 24"><path d="M12 21s7-6.1 7-11.2A7 7 0 005 9.8C5 14.9 12 21 12 21z"/></svg></span>Carte de Couverture</a>
            <a routerLink="/qos/qualite" routerLinkActive="active"><span class="ic"><svg viewBox="0 0 24 24"><path d="M5 20V10M12 20V4M19 20v-7"/></svg></span>Qualité de service</a>
            <a routerLink="/qos/mesures" routerLinkActive="active"><span class="ic"><svg viewBox="0 0 24 24"><path d="M3 12h3l2-6 4 12 3-9 2 3h4"/></svg></span>Mesures terrain</a>
            <a routerLink="/qos/localites" routerLinkActive="active"><span class="ic"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg></span>Localités visitées</a>
          }

          @if (auth.isAdmin()) {
            <p class="group">Administrateur</p>
            <a routerLink="/administration" routerLinkActive="active"><span class="ic"><svg viewBox="0 0 24 24"><path d="M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6zM12 9v4m0 3h.01"/></svg></span>Gestion des accès @if (auth.pending().length) { <span class="badge">{{ auth.pending().length }}</span> }</a>
          }
        </nav>

        <div class="user">
          @if (auth.user(); as u) {
            <div class="avatar" aria-hidden="true">{{ u.name.charAt(0).toUpperCase() }}</div>
            <div class="who">
              <strong>{{ u.name }}</strong>
              <span>{{ auth.cloud ? u.email : 'Mode local' }}</span>
              @if (auth.cloud && auth.role()) { <span class="role">{{ roleLabel[auth.role()!] }}</span> @if (auth.requested(); as rq) { <span class="wait">Demande en attente : {{ roleLabel[rq] }}</span> }
                @else { <button type="button" class="chg" (click)="pick.set(''); roleErr.set(''); editRole.set(true)">Demander un changement de fonction</button> }
                @if (auth.decision() === 'REFUSEE' && !auth.requested()) { <span class="wait no">Dernière demande refusée</span> } }
            </div>
            @if (auth.cloud) {
              <button class="out" type="button" (click)="logout()" aria-label="Se déconnecter" title="Se déconnecter">
                <svg class="ico" viewBox="0 0 24 24"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/></svg>
              </button>
            }
          }
        </div>
      </aside>

      <div class="main">
        <router-outlet />
        <app-libelle-dialog />
      </div>
      @if (auth.cloud && (auth.role() === null || editRole())) {
        <div class="veil" role="dialog" aria-modal="true" aria-labelledby="rp-t">
          <form class="rp" (submit)="$event.preventDefault(); saveRole()">
            @if (auth.role() === null) {
              <h2 id="rp-t">Quelle est votre fonction à l’ARTP ?</h2>
              <p class="muted">Cette information détermine vos notifications. Elle est enregistrée dans l’annuaire des agents.</p>
            } @else {
              <h2 id="rp-t">Demander un changement de fonction</h2>
              <p class="muted">Votre fonction actuelle ({{ roleLabel[auth.role()!] }}) reste active tant que l’administrateur n’a pas validé votre demande.</p>
            }
            <div class="opts">
              @for (r of choices(); track r) { <label class="opt" [class.on]="pick() === r"><input type="radio" name="fn" [value]="r" [checked]="pick() === r" (change)="pick.set(r)" />{{ roleLabel[r] }}</label> }
            </div>
            @if (roleErr()) { <p class="err" role="alert">{{ roleErr() }}</p> }
            <div class="row"><button class="btn primary" type="submit" [disabled]="!pick()">{{ auth.role() === null ? 'Valider' : 'Envoyer la demande' }}</button>
              @if (editRole()) { <button class="btn ghost" type="button" (click)="editRole.set(false)">Annuler</button> }</div>
          </form>
        </div>
      }
    </div>
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 268px 1fr; min-height: 100vh; position: relative; transition: grid-template-columns .2s ease; }
    .layout.collapsed { grid-template-columns: 0 1fr; } .layout.collapsed .side { visibility: hidden; overflow: hidden; padding-inline: 0; } .layout.collapsed .main::before { left: 50%; }
    .tg { position: fixed; top: 14px; left: 250px; z-index: 40; width: 34px; height: 34px; border-radius: 50%; border: 1px solid rgba(13,45,97,.18); background: #fff; color: #0d2d61; display: grid; place-items: center; cursor: pointer; box-shadow: 0 2px 10px rgba(6,22,61,.25); transition: left .2s ease; }
    .tg svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; } .tg:hover { background: #eef3fb; }
    .layout.collapsed .tg { left: 10px; }
    .side {
      position: sticky; top: 0; height: 100vh; z-index: 5;
      display: flex; flex-direction: column; gap: 14px;
      padding: 22px 14px 16px;
      color: #cfe0fb;
      background:
        radial-gradient(380px 240px at 0% 0%, rgba(40, 90, 190, .35), transparent 70%),
        linear-gradient(175deg, #0c2a66 0%, #081f4f 45%, #051434 100%);
      box-shadow: 6px 0 30px rgba(6, 22, 61, .25);
    }
    .brand { display: flex; align-items: center; gap: 12px; padding: 2px 8px 14px; color: #fff; text-decoration: none; border-bottom: 1px solid rgba(255,255,255,.14); }
    .brand-text { display: flex; flex-direction: column; line-height: 1.1; }
    .brand-text b { font-size: 22px; font-weight: 800; letter-spacing: .06em; }
    .brand-text small { font-size: 11.5px; color: #a9c8f5; font-weight: 500; letter-spacing: .02em; margin-top: 3px; }
    nav { display: flex; flex-direction: column; gap: 3px; flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding-right: 6px; scrollbar-width: thin; scrollbar-color: #153a7a transparent; }
    nav::-webkit-scrollbar { width: 7px; }
    nav::-webkit-scrollbar-track { background: transparent; }
    nav::-webkit-scrollbar-thumb { background: #153a7a; border-radius: 8px; }
    nav::-webkit-scrollbar-thumb:hover { background: #1d4b99; }
    .badge { margin-left: auto; min-width: 20px; padding: 1px 6px; border-radius: 999px; background: #ff6b5e; color: #fff; font-size: 11.5px; font-weight: 800; text-align: center; }
    .who .wait { color: #ffd27a; font-weight: 600; white-space: normal; } .who .wait.no { color: #ff9d94; }
    nav a, .soon {
      position: relative; display: flex; align-items: center; gap: 12px; min-height: 42px; padding: 5px 10px;
      border-radius: 12px; color: inherit; text-decoration: none; font-weight: 600; font-size: 14px; line-height: 1.25;
      transition: background .18s, color .18s, transform .18s;
    }
    .ic {
      flex: none; width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center;
      background: rgba(255,255,255,.08); transition: background .18s;
    }
    .ic svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    nav a:hover { background: rgba(255,255,255,.09); color: #fff; }
    nav a:hover .ic { background: rgba(255,255,255,.16); }
    nav a.active {
      color: #fff;
      background: linear-gradient(90deg, rgba(120, 190, 255, .38), rgba(120, 190, 255, .10));
      box-shadow: inset 0 0 0 1px rgba(160, 210, 255, .25);
    }
    nav a.active::before { content: ''; position: absolute; left: -14px; top: 9px; bottom: 9px; width: 4px; border-radius: 0 4px 4px 0; background: #7cc4ff; box-shadow: 0 0 12px #7cc4ff; }
    nav a.active .ic { background: linear-gradient(135deg, #5db4ff, #2a7be0); box-shadow: 0 4px 12px rgba(40, 120, 230, .5); }
    .navbtn { display: flex; align-items: center; gap: 12px; width: 100%; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; text-align: left; padding: 8px 10px; border-radius: 12px; position: relative; }
    .navbtn:hover { background: rgba(255,255,255,.09); color: #fff; } .navbtn:hover .ic { background: rgba(255,255,255,.16); }
    .navbtn.active { color: #fff; } .chev { margin-left: auto; font-size: 11px; opacity: .8; }
    nav a.sub { margin-left: 30px; padding-top: 6px; padding-bottom: 6px; font-size: 13.5px; }
    .group { font: 700 10.5px/1 var(--font-body); letter-spacing: .14em; text-transform: uppercase; color: #7fb4f2; padding: 20px 10px 8px; }
    .soon { opacity: .5; cursor: default; font-weight: 500; font-size: 13.5px; }
    .chg { background: none; border: 0; color: #9cc3ff; font: 600 11px var(--font-body); text-decoration: underline; cursor: pointer; padding: 0; display: block; }
    .rp .row { display: flex; gap: 8px; }
    .user { display: flex; align-items: center; gap: 10px; padding: 14px 6px 0; border-top: 1px solid rgba(255,255,255,.14); }
    .avatar { width: 36px; height: 36px; border-radius: 12px; display: grid; place-items: center; background: linear-gradient(135deg, #3b86e0, #1d56b0); color: #fff; font-weight: 800; }
    .who { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
    .who strong { color: #fff; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .who span { font-size: 11.5px; color: #a9c8f5; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .who .role { color: #7cc4ff; font-weight: 600; }
    .veil { position: fixed; inset: 0; z-index: 50; background: rgba(5, 20, 52, .65); display: grid; place-items: center; padding: 16px; }
    .rp { width: min(460px, 100%); background: #fff; border-radius: 16px; padding: 28px; display: grid; gap: 14px; box-shadow: 0 24px 70px rgba(0,0,0,.4); } .rp h2 { margin: 0; font-size: 20px; }
    .opts { display: grid; gap: 8px; } .opt { display: flex; gap: 10px; align-items: center; border: 1px solid var(--line); border-radius: 12px; padding: 11px 14px; cursor: pointer; font-weight: 600; } .opt.on { border-color: var(--blue-500); background: var(--blue-50); } .err { color: var(--st-both); }
    .out { margin-left: auto; background: none; border: 0; color: inherit; cursor: pointer; padding: 6px; border-radius: 8px; }
    .out:hover { background: rgba(255,255,255,.1); color: #fff; }
    .out .ico { fill: none; stroke: currentColor; stroke-width: 1.8; }

    .main {
      position: relative; min-width: 0; min-height: 100vh;
      background:
        radial-gradient(900px 520px at 90% -8%, rgba(120, 180, 255, .55), transparent 65%),
        radial-gradient(800px 520px at -5% 105%, rgba(150, 200, 255, .55), transparent 60%),
        linear-gradient(180deg, #e6f0ff, #d5e6fb);
    }
    /* Logo ARTP en grand filigrane, lisible entre les cartes. */
    .main::before {
      content: ''; position: fixed; left: calc(268px + (100vw - 268px) / 2); top: 50%; transform: translate(-50%, -50%); width: min(640px, 56vw); aspect-ratio: 1; z-index: 0; pointer-events: none;
      background: url('/logo-artp.png') no-repeat center / contain;
      opacity: .15; filter: saturate(1.15);
    }
    .main > * { position: relative; z-index: 1; }
    @media (max-width: 900px) {
      .main::before { left: 50%; }
      .layout, .layout.collapsed { grid-template-columns: 1fr; } .tg { display: none; }
      .side { position: static; height: auto; flex-direction: row; flex-wrap: wrap; align-items: center; }
      nav { flex-direction: row; flex-wrap: wrap; overflow: visible; }
      .group, .soon { display: none; }
    }
  `,
})
export class Shell {
  protected onPath(ps: string[]): boolean { const u = this.url() ?? ''; return ps.some((p) => u === p || u.startsWith(p + '?') || u.startsWith(p + '/')); }
  protected readonly auth = inject(AuthService);
  // Enregistre l'agent connecté (annuaire des notifications du module Interférences).
  private readonly notifier = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), map((e) => e.urlAfterRedirects)),
    { initialValue: this.router.url },
  );
  /** « Conformité base / terrain » regroupe nouvelle analyse et résultats. */
  protected readonly roles = ROLES;
  protected readonly roleLabel = ROLE_LABEL;
  protected readonly pick = signal<Role | ''>('');
  protected readonly roleErr = signal('');
  protected readonly editRole = signal(false);
  /** Premier choix : fonctions opérationnelles ; changement : toutes les autres fonctions (sur demande). */
  protected readonly choices = computed<Role[]>(() => (this.auth.role() === null ? SELF_ROLES : ROLES.filter((r) => r !== this.auth.role())));
  protected async saveRole(): Promise<void> {
    const r = this.pick();
    if (!r) return;
    this.roleErr.set('');
    try {
      if (this.auth.role() === null) await this.auth.setRole(r); else await this.auth.requestRole(r);
      this.editRole.set(false);
    } catch { this.roleErr.set('Opération impossible : publiez les règles Firestore (collection « agents ») puis réessayez.'); }
  }
  protected readonly replie = signal((() => { try { return localStorage.getItem('artp.menu') === '0'; } catch { return false; } })());
  protected basculer() { const v = !this.replie(); this.replie.set(v); try { localStorage.setItem('artp.menu', v ? '0' : '1'); } catch { /* préférence non conservée */ } }
  protected readonly rpiOpen = signal(false);
  protected readonly qosSuiviOpen = signal(false);
  protected readonly conformite = computed(() => /\/fh\/(analyse|resultats)/.test(this.url()));

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      if (!this.auth.cloud) return;
      const DELAI = 7 * 60_000; let t: ReturnType<typeof setTimeout> | undefined; let dernier = 0;
      const expirer = () => { if (!this.auth.user()) return; try { sessionStorage.setItem('artp.idle', '1'); } catch { /* sans message */ } void this.logout(); };
      const armer = () => { clearTimeout(t); t = setTimeout(expirer, DELAI); };
      const activite = () => { const n = Date.now(); if (n - dernier < 1000) return; dernier = n; armer(); };
      const evts = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel'];
      evts.forEach((e) => document.addEventListener(e, activite, { passive: true, capture: true }));
      armer();
      destroy.onDestroy(() => { clearTimeout(t); evts.forEach((e) => document.removeEventListener(e, activite, { capture: true })); });
    });
  }

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/connexion');
  }
}
