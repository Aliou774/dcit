import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from './auth.service';

@Component({
  selector: 'app-home',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hero">
      <div class="blob b1"></div><div class="blob b2"></div>
      <svg class="net" viewBox="0 0 560 360" aria-hidden="true">
        <defs>
          <linearGradient id="lk" x1="0" x2="1"><stop offset="0" stop-color="#7cc4ff" stop-opacity=".1"/><stop offset=".5" stop-color="#bfe3ff"/><stop offset="1" stop-color="#7cc4ff" stop-opacity=".1"/></linearGradient>
        </defs>
        <g class="links" stroke="url(#lk)" stroke-width="1.4" fill="none">
          <path id="p1" d="M70 280 L190 120 L330 200 L470 70"/>
          <path id="p2" d="M190 120 L260 40 L470 70"/>
          <path id="p3" d="M330 200 L430 300 L520 220"/>
          <path d="M70 280 L330 200M260 40 L330 200"/>
        </g>
        @for (n of nodes; track $index) {
          <g [attr.transform]="'translate(' + n[0] + ' ' + n[1] + ')'">
            <circle class="ring" r="9" [style.animation-delay.s]="$index * .45"/>
            <circle r="4.5" fill="#fff"/>
          </g>
        }
        <circle r="4" fill="#ffd15c"><animateMotion dur="7s" repeatCount="indefinite"><mpath href="#p1"/></animateMotion></circle>
        <circle r="3.5" fill="#9ff0c8"><animateMotion dur="5.5s" begin="1s" repeatCount="indefinite"><mpath href="#p2"/></animateMotion></circle>
        <circle r="3.5" fill="#ffd15c"><animateMotion dur="6s" begin="2s" repeatCount="indefinite"><mpath href="#p3"/></animateMotion></circle>
      </svg>

      <div class="hero-in">
        @if (denied) { <p class="denied" role="alert">Cette rubrique n’est pas accessible avec votre fonction. Contactez un directeur de département si votre profil doit évoluer.</p> }
        <p class="hello">{{ auth.cloud ? 'Bonjour ' + auth.user()?.name : 'Bienvenue' }}</p>
        <h1>Contrôle et inspection technique des <span>réseaux de télécommunications</span></h1>
        <p class="lead">Une plateforme unique pour surveiller les liaisons, le spectre, la qualité de service et les équipements.</p>
      </div>
    </section>

    <section class="mods" id="modules">
      <header>
        <div class="eyebrow">Modules de la plateforme</div>
        <h2>Quatre domaines de contrôle, une seule application</h2>
      </header>

      <div class="cards">
        <!-- FH -->
        <a class="mod live" routerLink="/fh/tableau-de-bord" style="--d:.05s">
          <div class="art fh">
            <svg viewBox="0 0 400 200" aria-hidden="true">
              <path class="hill" d="M0 200V160q60-30 110-8t110-6q90 6 180-24v78z"/>
              <g class="tower" transform="translate(70 70)"><path d="M0 0v80M-14 80L0 0l14 80M-9 50h18M-12 66h24"/><path class="dish" d="M-2 -14Q14 0 -2 14"/><path class="dish" d="M-2 0h-6"/></g>
              <g class="tower" transform="translate(330 56)"><path d="M0 0v94M-14 94L0 0l14 94M-9 56h18M-12 76h24"/><path class="dish" d="M2 -14Q-14 0 2 14"/><path class="dish" d="M2 0h6"/></g>
              <path class="beam" d="M90 70 Q200 20 312 56"/>
              <circle class="pulse" r="4"><animateMotion dur="3s" repeatCount="indefinite" path="M90 70 Q200 20 312 56"/></circle>
              <g class="waves"><circle cx="86" cy="70" r="10"/><circle cx="86" cy="70" r="10" style="animation-delay:.7s"/><circle cx="316" cy="56" r="10" style="animation-delay:.35s"/></g>
            </svg>
          </div>
          <div class="body">
            <div class="top"><h3>FH Contrôle</h3></div>
            <p>Surveille les liaisons hertziennes autorisées : repère les doublons, les coordonnées GPS incohérentes, analyse les commentaires et attribue un score de conformité à chaque liaison.</p>
            <ul><li>Doublons et incohérences GPS</li><li>Cartographie des liaisons</li><li>Score de conformité</li></ul>
            <span class="go">Ouvrir le module <svg viewBox="0 0 24 24"><path d="M5 12h14m-5-6l6 6-6 6"/></svg></span>
          </div>
        </a>

        <!-- Spectre -->
        <a class="mod live" routerLink="/interferences/tableau-de-bord" style="--d:.15s">
          <div class="art sp">
            <svg viewBox="0 0 400 200" aria-hidden="true">
              <g class="grid"><path d="M20 40h360M20 80h360M20 120h360M20 160h360"/></g>
              <g class="bars">
                @for (h of bars; track $index) { <rect [attr.x]="30 + $index * 22" [attr.y]="170 - h" width="14" [attr.height]="h" rx="3" [style.animation-delay.s]="$index * .12"/> }
              </g>
              <path class="curve" d="M20 150 C60 130 80 60 120 90 S180 150 220 70 S300 40 340 100 S370 140 380 120"/>
              <rect class="sweep" x="20" y="20" width="3" height="150"/>
            </svg>
          </div>
          <div class="body">
            <div class="top"><h3>Traitement des interférences</h3></div>
            <p>Archive les PV de démantèlement des équipements radioélectriques illicites, cartographie les zones impactées, analyse les enregistrements de spectre et anticipe les risques grâce à l'IA.</p>
            <ul><li>PV et notification des agents</li><li>Carte et statistiques des zones</li><li>Waterfall et prévisions IA</li></ul>
          </div>
        </a>

        <!-- QoS -->
        <a class="mod live" routerLink="/qos/suivi" style="--d:.25s">
          <div class="art qos">
            <svg viewBox="0 0 400 200" aria-hidden="true">
              <path class="arc" d="M110 160a90 90 0 0 1 180 0" pathLength="100"/>
              <path class="arc fill" d="M110 160a90 90 0 0 1 180 0" pathLength="100"/>
              <g class="ticks"><path d="M200 70v10M135 96l7 7M265 96l-7 7M110 160h10M290 160h-10"/></g>
              <g class="needle"><path d="M200 160L200 88"/><circle cx="200" cy="160" r="8"/></g>
              <g class="sig"><rect x="318" y="140" width="8" height="14" rx="2"/><rect x="332" y="128" width="8" height="26" rx="2"/><rect x="346" y="114" width="8" height="40" rx="2"/><rect x="360" y="98" width="8" height="56" rx="2"/></g>
              <text x="200" y="188" text-anchor="middle" class="lbl">QoS · QoE</text>
            </svg>
          </div>
          <div class="body">
            <div class="top"><h3>QoS / QoE</h3></div>
            <p>Reçoit les PV de démantèlement, suit les mesures de qualité de service sur le terrain, relance les opérateurs et clôture les tickets une fois le problème résolu.</p>
            <ul><li>PV reçus par e-mail</li><li>Suivi et clôture des tickets</li><li>Statistiques d'activité</li></ul>
          </div>
        </a>

        <!-- Homologation -->
        <a class="mod live" routerLink="/homologation/tableau-de-bord" style="--d:.35s">
          <div class="art ho">
            <svg viewBox="0 0 400 200" aria-hidden="true">
              <rect class="phone" x="150" y="22" width="100" height="160" rx="16"/>
              <rect class="scr" x="160" y="40" width="80" height="124" rx="6"/>
              <rect class="scan" x="160" y="40" width="80" height="4"/>
              <path class="shield" d="M200 70l28 10v22c0 18-12 30-28 36-16-6-28-18-28-36V80z"/>
              <path class="check" d="M188 104l9 9 17-19" pathLength="30"/>
              <g class="cert"><circle cx="318" cy="64" r="24"/><path d="M308 64l7 7 12-14"/></g>
              <g class="cert two"><circle cx="82" cy="136" r="20"/><path d="M73 136l6 6 11-12"/></g>
            </svg>
          </div>
          <div class="body">
            <div class="top"><h3>Homologation</h3></div>
            <p>Vérifie la conformité des équipements radio et des terminaux avant leur mise sur le marché et assure le suivi des décisions d'homologation.</p>
            <ul><li>Dossiers d'homologation</li><li>Conformité technique</li><li>Doublons et pièces manquantes</li></ul>
            <span class="go">Ouvrir le module <svg viewBox="0 0 24 24"><path d="M5 12h14m-5-6l6 6-6 6"/></svg></span>
          </div>
        </a>
      </div>
    </section>
  `,
  styles: `
    .denied { background: #fff4e5; color: #5a3a00; border: 1px solid #f0b45b; border-radius: 12px; padding: 10px 14px; font-weight: 600; max-width: 60ch; }
    :host { display: block; }
    .hero {
      position: relative; overflow: hidden; isolation: isolate; color: #fff; padding: 64px 56px 72px; min-height: 420px; display: flex; align-items: center;
      background: linear-gradient(120deg, #040f2b, #0a2358 45%, #0d2e6e 70%, #071a42 100%);
      background-size: 240% 240%; animation: flow 18s ease-in-out infinite;
    }
    .hero::after { content: ''; position: absolute; inset: 0; z-index: -1; background:
      radial-gradient(600px 300px at 80% 20%, rgba(90, 150, 230, .22), transparent 70%),
      repeating-linear-gradient(115deg, rgba(255,255,255,.035) 0 1px, transparent 1px 42px); }
    @keyframes flow { 0%, 100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }
    .blob { position: absolute; border-radius: 50%; filter: blur(60px); z-index: -1; opacity: .4; animation: float 14s ease-in-out infinite; }
    .b1 { width: 320px; height: 320px; background: #1f5fc0; left: -80px; top: -100px; }
    .b2 { width: 380px; height: 380px; background: #164a9c; right: 8%; bottom: -200px; animation-delay: -6s; }
    @keyframes float { 50% { transform: translate(40px, 30px) scale(1.1); } }
    .net { position: absolute; right: 1%; top: 50%; width: min(520px, 40%); transform: translateY(-50%); opacity: .95; }
    .ring { fill: none; stroke: #9fd4ff; stroke-width: 1.5; transform-box: fill-box; transform-origin: center; animation: ring 3.2s ease-out infinite; }
    @keyframes ring { 0% { transform: scale(.6); opacity: .9; } 100% { transform: scale(2.6); opacity: 0; } }
    .hero-in { max-width: 620px; animation: up .8s cubic-bezier(.2,.7,.2,1) both; }
    .hello { font-weight: 600; color: #a9d2ff; margin-bottom: 14px; letter-spacing: .02em; }
    h1 { color: #fff; font-size: clamp(28px, 3.3vw, 44px); line-height: 1.08; letter-spacing: -.03em; font-weight: 800; }
    h1 span { background: linear-gradient(90deg, #8fd0ff, #ffffff); -webkit-background-clip: text; background-clip: text; color: transparent; }
    .lead { margin-top: 18px; font-size: 17px; color: #d6e8ff; max-width: 52ch; }
    .row { margin-top: 30px; display: flex; gap: 14px; flex-wrap: wrap; }
    .cta { display: inline-flex; align-items: center; gap: 10px; height: 48px; padding: 0 24px; border-radius: 14px; background: #fff; color: #0a3585; font-weight: 700; text-decoration: none; box-shadow: 0 10px 30px rgba(0, 20, 70, .35); transition: transform .2s, box-shadow .2s; }
    .cta:hover { transform: translateY(-2px); box-shadow: 0 14px 34px rgba(0, 20, 70, .45); }
    .cta svg, .go svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .ghost { display: inline-flex; align-items: center; height: 48px; padding: 0 22px; border-radius: 14px; border: 1px solid rgba(255,255,255,.4); color: #fff; font-weight: 600; text-decoration: none; backdrop-filter: blur(6px); background: rgba(255,255,255,.08); transition: background .2s; }
    .ghost:hover { background: rgba(255,255,255,.18); }

    .mods { max-width: 1240px; margin: 0 auto; padding: 44px 32px 72px; }
    .mods header { margin-bottom: 26px; }
    .mods h2 { font-size: clamp(22px, 2.6vw, 30px); font-weight: 800; letter-spacing: -.02em; }
    .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 24px; }
    .mod {
      display: flex; flex-direction: column; text-decoration: none; color: inherit; overflow: hidden; border-radius: 22px;
      background: rgba(255,255,255,.94); border: 1px solid rgba(255,255,255,.9); box-shadow: var(--shadow);
      animation: up .7s cubic-bezier(.2,.7,.2,1) both; animation-delay: var(--d); transition: transform .25s, box-shadow .25s;
    }
    .mod.live { cursor: pointer; }
    .mod.live:hover { transform: translateY(-6px); box-shadow: 0 24px 50px rgba(14, 60, 140, .22); }
    .mod.soon .art { filter: saturate(.75); }
    @keyframes up { from { opacity: 0; transform: translateY(22px); } to { opacity: 1; transform: none; } }
    .art { height: 200px; background: linear-gradient(160deg, #061a45, #0e3a85); position: relative; overflow: hidden; }
    .art svg { width: 100%; height: 100%; display: block; }
    .body { padding: 22px 24px 24px; display: flex; flex-direction: column; gap: 12px; flex: 1; }
    .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    h3 { font-size: 20px; font-weight: 800; letter-spacing: -.015em; }
    .tag { font-size: 12px; font-weight: 700; padding: 5px 12px; border-radius: 999px; background: #e8eef8; color: #5a6b88; white-space: nowrap; }
    .tag.ok { background: #dff4ea; color: #12794d; }
    .body p { color: var(--ink-soft); }
    ul { list-style: none; margin: 2px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
    li { font-size: 12.5px; font-weight: 600; color: var(--navy-700); background: var(--blue-100); padding: 5px 11px; border-radius: 999px; }
    .go { margin-top: auto; padding-top: 6px; display: inline-flex; align-items: center; gap: 8px; font-weight: 700; color: var(--blue-600); }
    .live:hover .go svg { transform: translateX(5px); }
    .go svg { transition: transform .2s; }

    /* Illustrations */
    .art svg path, .art svg rect, .art svg circle { vector-effect: non-scaling-stroke; }
    .fh .hill { fill: #0a2c6e; opacity: .85; }
    .fh .tower path { stroke: #cfe6ff; stroke-width: 2; fill: none; }
    .fh .dish { fill: none; stroke: #fff; stroke-width: 4; stroke-linecap: round; }
    .fh .beam { stroke: #8fd0ff; stroke-width: 2.5; fill: none; stroke-dasharray: 6 7; animation: dash 1.2s linear infinite; }
    @keyframes dash { to { stroke-dashoffset: -26; } }
    .fh .pulse { fill: #ffd15c; filter: drop-shadow(0 0 6px #ffd15c); }
    .fh .waves circle { fill: none; stroke: #bfe3ff; stroke-width: 1.5; transform-box: fill-box; transform-origin: center; animation: ring 2.4s ease-out infinite; }
    .sp { background: linear-gradient(160deg, #051638, #0c2f70); }
    .sp .grid path { stroke: rgba(255,255,255,.12); }
    .sp .bars rect { fill: #6cc0ff; opacity: .9; transform-box: fill-box; transform-origin: bottom; animation: eq 2.2s ease-in-out infinite; }
    @keyframes eq { 0%, 100% { transform: scaleY(.35); } 50% { transform: scaleY(1.05); } }
    .sp .curve { fill: none; stroke: #ffd15c; stroke-width: 2.5; stroke-linecap: round; }
    .sp .sweep { fill: rgba(255,255,255,.55); animation: sweep 5s linear infinite; }
    @keyframes sweep { from { transform: translateX(0); } to { transform: translateX(355px); } }
    .qos { background: linear-gradient(160deg, #071c4a, #0f3d8a); }
    .qos .arc { fill: none; stroke: rgba(255,255,255,.2); stroke-width: 14; stroke-linecap: round; }
    .qos .arc.fill { stroke: #7be0b0; stroke-dasharray: 100; stroke-dashoffset: 100; animation: gauge 4s ease-in-out infinite; }
    @keyframes gauge { 0% { stroke-dashoffset: 100; } 45%, 70% { stroke-dashoffset: 24; } 100% { stroke-dashoffset: 100; } }
    .qos .ticks path { stroke: rgba(255,255,255,.6); stroke-width: 2; stroke-linecap: round; }
    .qos .needle { transform-origin: 200px 160px; animation: needle 4s ease-in-out infinite; }
    @keyframes needle { 0%, 100% { transform: rotate(-82deg); } 45%, 70% { transform: rotate(40deg); } }
    .qos .needle path { stroke: #fff; stroke-width: 3; stroke-linecap: round; } .qos .needle circle { fill: #fff; }
    .qos .sig rect { fill: #cfe6ff; transform-box: fill-box; transform-origin: bottom; animation: sig 2.4s ease-in-out infinite; }
    .qos .sig rect:nth-child(2) { animation-delay: .2s; } .qos .sig rect:nth-child(3) { animation-delay: .4s; } .qos .sig rect:nth-child(4) { animation-delay: .6s; }
    @keyframes sig { 0%, 100% { opacity: .35; } 50% { opacity: 1; } }
    .qos .lbl { fill: #cfe6ff; font: 700 12px var(--font-body); letter-spacing: .2em; }
    .ho { background: linear-gradient(160deg, #061a45, #0e3a85); }
    .ho .phone { fill: #082456; stroke: #cfe6ff; stroke-width: 2.5; }
    .ho .scr { fill: #0f3a8c; }
    .ho .scan { fill: #7be0ff; opacity: .9; animation: scan 3s ease-in-out infinite; filter: drop-shadow(0 0 6px #7be0ff); }
    @keyframes scan { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(118px); } }
    .ho .shield { fill: rgba(255,255,255,.12); stroke: #fff; stroke-width: 2.5; }
    .ho .check { fill: none; stroke: #7be0b0; stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 30; animation: check 3s ease-in-out infinite; }
    @keyframes check { 0%, 20% { stroke-dashoffset: 30; } 50%, 90% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: 30; } }
    .ho .cert circle { fill: #7be0b0; opacity: .9; animation: pop 3s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
    .ho .cert.two circle { animation-delay: 1s; fill: #ffd15c; }
    .ho .cert path { fill: none; stroke: #06204f; stroke-width: 3.5; stroke-linecap: round; stroke-linejoin: round; }
    @keyframes pop { 0%, 100% { transform: scale(.9); } 50% { transform: scale(1.1); } }

    @media (max-width: 900px) { .hero { padding: 44px 24px 56px; } .net { display: none; } .mods { padding: 32px 16px 56px; } .cards { grid-template-columns: 1fr; } }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; } animateMotion { display: none; } }
  `,
})
export class HomePage {
  protected readonly denied = new URLSearchParams(location.search).get('acces') === 'refuse';
  protected readonly auth = inject(AuthService);
  protected readonly nodes = [[70, 280], [190, 120], [330, 200], [470, 70], [260, 40], [430, 300], [520, 220]];
  protected readonly bars = [60, 90, 48, 110, 80, 130, 70, 100, 56, 120, 84, 66, 104, 52, 92];
}
