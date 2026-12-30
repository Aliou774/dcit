import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

export interface CinemaStat { value: string; label: string }

interface Slide { kicker: string; title: string; text: string; link: string; cta: string; tag: string }

const SLIDES: Slide[] = [
  { tag: 'Terrain', kicker: 'Sur le terrain', title: 'Des agents au plus près des réseaux', text: 'Mesurer, localiser et démanteler les équipements qui brouillent les communications des Sénégalais.', link: '/interferences/tableau-de-bord', cta: 'Traitement des interférences' },
  { tag: 'Spectre', kicker: 'Analyse du spectre', title: 'Chaque brouillage a une origine', text: 'Les enregistrements des opérateurs sont analysés pour remonter à la source probable et la placer sur la carte.', link: '/interferences/spectre', cta: 'Analyser le spectre' },
  { tag: 'Homologation', kicker: 'Homologation', title: 'Un équipement sûr avant d’arriver au marché', text: 'Vérification technique, annexe radioélectrique et certificat d’agrément numéroté pour chaque équipement.', link: '/homologation/tableau-de-bord', cta: 'Module Homologation' },
  { tag: 'QoS / QoE', kicker: 'Qualité de service', title: 'Des constats qui deviennent des actions', text: 'Les PV de terrain alimentent le suivi QoS/QoE et la relance des opérateurs, au bénéfice des usagers.', link: '/qos/suivi', cta: 'Ouvrir le suivi' },
];

const DURATION = 8000;
const TICK = 80;

/** Hero « cinéma » de l'accueil : quatre scènes illustrées animées, défilement chronométré, défilement continu (pause manuelle uniquement). */
@Component({
  selector: 'app-home-cinema',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="stage" role="region" aria-roledescription="carrousel" aria-label="Le travail des agents de l’ARTP"
      tabindex="0" (keydown)="key($event)">

      @for (s of slides; track $index) {
        <div class="scene" [class.on]="i() === $index" [attr.aria-hidden]="i() !== $index">
          <div class="art">
            @switch ($index) {
              @case (0) {
                <svg viewBox="0 0 1600 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                  <defs>
                    <linearGradient id="sk0" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#040b22"/><stop offset=".42" stop-color="#1c2a69"/><stop offset=".66" stop-color="#78407f"/><stop offset=".86" stop-color="#f08a40"/><stop offset="1" stop-color="#ffd682"/></linearGradient>
                    <radialGradient id="sun0"><stop offset="0" stop-color="#fff2c4"/><stop offset=".35" stop-color="#ffc766" stop-opacity=".85"/><stop offset="1" stop-color="#ff8a3c" stop-opacity="0"/></radialGradient>
                  </defs>
                  <rect width="1600" height="800" fill="url(#sk0)"/>
                  @for (st of stars; track $index) { <circle class="star" [attr.cx]="st[0]" [attr.cy]="st[1]" [attr.r]="st[2]" [style.animation-delay.s]="st[3]"/> }
                  <circle cx="1130" cy="590" r="260" fill="url(#sun0)"/>
                  <circle cx="1130" cy="600" r="70" fill="#ffe6a8"/>
                  <path class="far" d="M0 640 L140 600 L300 628 L520 575 L720 622 L940 590 L1180 626 L1400 584 L1600 618 V800 H0Z" fill="#26205a"/>
                  <g fill="#15123b">@for (b of city; track $index) { <rect [attr.x]="b[0]" [attr.y]="690 - b[1]" [attr.width]="b[2]" [attr.height]="b[1] + 20"/> }</g>
                  <g fill="#ffd27a">@for (w of windows; track $index) { <rect class="win" [attr.x]="w[0]" [attr.y]="w[1]" width="4" height="5" [style.animation-delay.s]="w[2]"/> }</g>
                  <path d="M0 690 L220 662 L460 684 L760 656 L1060 688 L1340 664 L1600 686 V800 H0Z" fill="#0b0a24"/>
                  <g class="beams" transform="translate(1130 250)">
                    <circle class="ring" r="60"/><circle class="ring" r="60" style="animation-delay:1.3s"/><circle class="ring" r="60" style="animation-delay:2.6s"/>
                  </g>
                  <path [attr.d]="pylon" stroke="#08071d" stroke-width="5" fill="none" stroke-linejoin="round"/>
                  <circle class="blink" cx="1134" cy="246" r="8" fill="#ff5a4d"/>
                  <g fill="#08071d">
                    <circle cx="470" cy="640" r="13"/><path d="M450 712 q0-60 20-60 q20 0 20 60z"/>
                    <circle cx="520" cy="647" r="12"/><path d="M503 712 q0-54 17-54 q17 0 17 54z"/>
                    <path d="M538 668 l56 -46" stroke="#08071d" stroke-width="5" stroke-linecap="round"/><path d="M594 622 l-10 -2 m10 2 l1 10" stroke="#08071d" stroke-width="4" stroke-linecap="round"/>
                  </g>
                </svg>
              }
              @case (1) {
                <svg viewBox="0 0 1600 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                  <defs>
                    <linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#040f2a"/><stop offset="1" stop-color="#0b5068"/></linearGradient>
                    <linearGradient id="bar1" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#1f8fd0" stop-opacity=".25"/><stop offset="1" stop-color="#7defff"/></linearGradient>
                  </defs>
                  <rect width="1600" height="800" fill="url(#bg1)"/>
                  <g stroke="#7cc4ff" stroke-opacity=".12">@for (y of [150, 230, 310, 390, 470, 550, 630]; track y) { <path [attr.d]="'M0 ' + y + 'H1600'"/> } @for (x of grid; track x) { <path [attr.d]="'M' + x + ' 0V800'"/> }</g>
                  <g class="eq">@for (b of eqBars; track $index) { <rect class="eqb" [attr.x]="40 + $index * 24" [attr.y]="700 - b[0]" width="14" [attr.height]="b[0]" rx="4" fill="url(#bar1)" [style.animation-delay.s]="b[1]"/> }</g>
                  <rect class="sweep" x="30" y="120" width="3" height="590" fill="#bff6ff" opacity=".7"/>
                  <g transform="translate(1010 330)">
                    <circle class="ping" r="12" fill="#ff5a4d"/>
                    <circle class="ring2" r="26" fill="none" stroke="#ff5a4d" stroke-width="2.5"/><circle class="ring2" r="26" fill="none" stroke="#ff5a4d" stroke-width="2.5" style="animation-delay:1.1s"/>
                    <rect x="40" y="-24" width="250" height="46" rx="12" fill="#0a1f4d" stroke="#ff5a4d" stroke-width="1.5"/><text x="58" y="5" fill="#ffd8d4" font-size="19" font-family="Plus Jakarta Sans Variable, Segoe UI, sans-serif" font-weight="600">Source probable · 1 805 MHz</text>
                  </g>
                </svg>
              }
              @case (2) {
                <svg viewBox="0 0 1600 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                  <defs>
                    <linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#04231f"/><stop offset="1" stop-color="#0f7a58"/></linearGradient>
                    <linearGradient id="sh2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34e0a1"/><stop offset="1" stop-color="#0d9a6c"/></linearGradient>
                  </defs>
                  <rect width="1600" height="800" fill="url(#bg2)"/>
                  <g fill="none" stroke="#c9ffe9" stroke-opacity=".1"><circle cx="1150" cy="400" r="190"/><circle cx="1150" cy="400" r="290"/><circle cx="1150" cy="400" r="400"/></g>
                  <circle class="orbit-path" cx="1150" cy="400" r="270" fill="none" stroke="#c9ffe9" stroke-opacity=".35" stroke-dasharray="3 10" stroke-width="2"/>
                  <g class="orbit" transform-origin="1150 400">
                    <g transform="translate(1150 130)"><rect x="-24" y="-40" width="48" height="80" rx="9" fill="#0a3a30" stroke="#bfffe2" stroke-width="3"/><circle cy="28" r="4" fill="#bfffe2"/></g>
                    <g transform="translate(1420 400)"><rect x="-44" y="-18" width="88" height="36" rx="8" fill="#0a3a30" stroke="#bfffe2" stroke-width="3"/><path d="M-26 -18l-8 -30M26 -18l8 -30" stroke="#bfffe2" stroke-width="3" stroke-linecap="round"/></g>
                    <g transform="translate(1150 670)"><rect x="-38" y="-28" width="76" height="56" rx="8" fill="#0a3a30" stroke="#bfffe2" stroke-width="3"/><path d="M-20 4h40" stroke="#bfffe2" stroke-width="3"/></g>
                    <g transform="translate(880 400)"><path d="M0 -40V40M-22 40L0 -40l22 80" fill="none" stroke="#bfffe2" stroke-width="3" stroke-linejoin="round"/><circle cy="-44" r="5" fill="#bfffe2"/></g>
                  </g>
                  <g class="shield">
                    <path d="M1150 220 l140 54 v118 c0 98 -60 160 -140 196 c-80 -36 -140 -98 -140 -196 V274z" fill="url(#sh2)" stroke="#e3fff3" stroke-width="6"/>
                    <path class="chk" d="M1082 410 l50 52 l98 -112" fill="none" stroke="#fff" stroke-width="20" stroke-linecap="round" stroke-linejoin="round" pathLength="100"/>
                  </g>
                </svg>
              }
              @case (3) {
                <svg viewBox="0 0 1600 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                  <defs>
                    <linearGradient id="bg3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#110f35"/><stop offset="1" stop-color="#4a3ab5"/></linearGradient>
                    <linearGradient id="bar3" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#7b6cf0" stop-opacity=".4"/><stop offset="1" stop-color="#c9c0ff"/></linearGradient>
                  </defs>
                  <rect width="1600" height="800" fill="url(#bg3)"/>
                  <g stroke="#fff" stroke-opacity=".08">@for (y of [200, 280, 360, 440, 520, 600]; track y) { <path [attr.d]="'M760 ' + y + 'H1520'"/> }</g>
                  <g>@for (h of qBars; track $index) { <rect class="grow" [attr.x]="800 + $index * 88" [attr.y]="640 - h" width="52" [attr.height]="h" rx="10" fill="url(#bar3)" [style.animation-delay.s]="$index * .14"/> }</g>
                  <polyline class="draw" points="826,520 914,470 1002,490 1090,400 1178,350 1266,310 1354,250 1442,200" fill="none" stroke="#ffd36e" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" pathLength="100"/>
                  <g fill="#ffd36e">@for (p of qPts; track $index) { <circle class="dot" [attr.cx]="p[0]" [attr.cy]="p[1]" r="9" [style.animation-delay.s]="1 + $index * .18"/> }</g>
                  <g transform="translate(1230 160)">
                    <path d="M-120 0 a120 120 0 0 1 240 0" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="22" stroke-linecap="round"/>
                    <path class="gauge" d="M-120 0 a120 120 0 0 1 240 0" fill="none" stroke="#7dffc6" stroke-width="22" stroke-linecap="round" pathLength="100"/>
                  </g>
                </svg>
              }
            }
            <img class="photo" [src]="'/accueil/scene-' + ($index + 1) + '.jpg'" alt="" loading="lazy" (error)="hidePhoto($event)" />
          </div>
          <div class="shade"></div>

          <div class="copy">
            <div class="kick"><span></span>{{ s.kicker }}</div>
            <h1>{{ s.title }}</h1>
            <p>{{ s.text }}</p>
            <div class="acts">
              <a class="btn-cta" [routerLink]="s.link">{{ s.cta }}
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-6l6 6-6 6"/></svg></a>
              @if (stats()[$index]; as st) { <div class="stat"><b>{{ st.value }}</b><span>{{ st.label }}</span></div> }
            </div>
          </div>
        </div>
      }

      <div class="greet">
        <span class="live"></span>
        <b>{{ hello() }}</b><span class="sep">·</span><span>{{ today }}</span>
      </div>

      <button class="nav prev" type="button" aria-label="Scène précédente" (click)="go(i() - 1)"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
      <button class="nav next" type="button" aria-label="Scène suivante" (click)="go(i() + 1)"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>

      <div class="rail">
        <div class="count"><b>0{{ i() + 1 }}</b> / 0{{ slides.length }}</div>
        <div class="ticks" role="tablist" aria-label="Scènes">
          @for (s of slides; track $index) {
            <button type="button" role="tab" class="tick" [class.on]="i() === $index" [attr.aria-selected]="i() === $index" (click)="go($index)">
              <span class="bar"><i [style.transform]="'scaleX(' + (i() === $index ? p() : $index < i() ? 1 : 0) + ')'"></i></span>
              <span class="tg">{{ s.tag }}</span>
            </button>
          }
        </div>
        <button class="pp" type="button" [attr.aria-label]="playing() ? 'Mettre en pause' : 'Lecture'" (click)="playing.set(!playing())">
          @if (playing()) { <svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg> } @else { <svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg> }
        </button>
      </div>
    </section>
  `,
  styles: `
    :host { display: block; }
    .stage { position: relative; overflow: hidden; isolation: isolate; color: #fff; background: #050d24; height: clamp(600px, 84vh, 820px); outline-offset: -3px; }
    .scene { position: absolute; inset: 0; opacity: 0; visibility: hidden; transition: opacity 1.3s ease, visibility 0s 1.3s; }
    .scene.on { opacity: 1; visibility: visible; transition: opacity 1.3s ease, visibility 0s; }
    .art, .art svg, .photo { position: absolute; inset: 0; width: 100%; height: 100%; }
    .art { transform: scale(1.02); }
    .scene.on .art { animation: kb 11s ease-out forwards; }
    @keyframes kb { from { transform: scale(1.02) translate3d(0, 0, 0); } to { transform: scale(1.12) translate3d(-1.4%, -1%, 0); } }
    .photo { object-fit: cover; }
    .shade { position: absolute; inset: 0; background:
      linear-gradient(90deg, rgba(4, 11, 32, .9) 0%, rgba(4, 11, 32, .62) 36%, rgba(4, 11, 32, 0) 68%),
      linear-gradient(0deg, rgba(4, 11, 32, .85) 0%, rgba(4, 11, 32, 0) 34%),
      linear-gradient(180deg, rgba(4, 11, 32, .55) 0%, rgba(4, 11, 32, 0) 24%); }
    .copy { position: absolute; left: clamp(24px, 5vw, 72px); bottom: clamp(150px, 22vh, 200px); max-width: min(640px, calc(100% - 48px)); display: grid; gap: 14px; }
    .kick { display: flex; align-items: center; gap: 12px; font-size: 13px; letter-spacing: .22em; text-transform: uppercase; font-weight: 700; color: #ffcf6b; }
    .kick span { width: 38px; height: 2px; background: #ffcf6b; transform-origin: left; }
    h1 { color: #fff; font-size: clamp(30px, 4.2vw, 56px); line-height: 1.05; letter-spacing: -.035em; font-weight: 800; text-wrap: balance; margin: 0; text-shadow: 0 4px 30px rgba(0, 0, 0, .35); }
    .copy p { margin: 0; font-size: clamp(15px, 1.4vw, 18px); line-height: 1.6; color: #d4e2fb; max-width: 52ch; }
    .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 14px 26px; margin-top: 8px; }
    .btn-cta { display: inline-flex; align-items: center; gap: 10px; height: 50px; padding: 0 26px; border-radius: 14px; background: #fff; color: #0a3585; font-weight: 800; text-decoration: none; box-shadow: 0 10px 30px rgba(0, 10, 40, .4); transition: transform .2s, box-shadow .2s; }
    .btn-cta:hover { transform: translateY(-2px); box-shadow: 0 16px 36px rgba(0, 10, 40, .5); }
    .btn-cta svg, .nav svg, .pp svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
    .stat { display: flex; align-items: baseline; gap: 10px; padding-left: 26px; border-left: 1px solid rgba(255, 255, 255, .3); }
    .stat b { font-size: 38px; font-weight: 800; letter-spacing: -.03em; }
    .stat span { font-size: 13.5px; color: #bdd2f7; max-width: 15ch; line-height: 1.3; }

    /* apparition échelonnée du texte à chaque scène */
    .scene .copy > * { opacity: 0; transform: translateY(26px); }
    .scene.on .copy > * { animation: rise .9s cubic-bezier(.2, .7, .2, 1) both; }
    .scene.on .copy > :nth-child(1) { animation-delay: .35s; } .scene.on .copy > :nth-child(2) { animation-delay: .5s; }
    .scene.on .copy > :nth-child(3) { animation-delay: .68s; } .scene.on .copy > :nth-child(4) { animation-delay: .85s; }
    @keyframes rise { from { opacity: 0; transform: translateY(26px); } to { opacity: 1; transform: none; } }
    .scene.on .kick span { animation: grow-x .9s .5s cubic-bezier(.2, .7, .2, 1) both; }
    @keyframes grow-x { from { transform: scaleX(0); } to { transform: scaleX(1); } }

    .greet { position: absolute; left: clamp(24px, 5vw, 72px); top: 26px; z-index: 3; display: inline-flex; align-items: center; gap: 10px; padding: 8px 16px; border-radius: 999px; background: rgba(8, 20, 52, .55); border: 1px solid rgba(255, 255, 255, .22); backdrop-filter: blur(10px); font-size: 13.5px; color: #dce8ff; }
    .greet b { color: #fff; } .greet .sep { opacity: .5; } .greet span:last-child { text-transform: capitalize; }
    .live { width: 8px; height: 8px; border-radius: 50%; background: #3ee59a; box-shadow: 0 0 0 0 rgba(62, 229, 154, .7); animation: livep 2s infinite; }
    @keyframes livep { 70% { box-shadow: 0 0 0 9px rgba(62, 229, 154, 0); } 100% { box-shadow: 0 0 0 0 rgba(62, 229, 154, 0); } }

    .nav { position: absolute; top: 50%; z-index: 3; width: 46px; height: 46px; margin-top: -23px; border-radius: 50%; border: 1px solid rgba(255, 255, 255, .3); background: rgba(8, 20, 52, .45); color: #fff; display: grid; place-items: center; cursor: pointer; backdrop-filter: blur(8px); opacity: 0; transition: opacity .25s, background .2s; }
    .stage:hover .nav, .stage:focus-within .nav { opacity: 1; } .nav:hover { background: rgba(255, 255, 255, .22); }
    .prev { right: 84px; } .next { right: 24px; }

    .rail { position: absolute; left: 0; right: 0; bottom: 0; z-index: 3; display: flex; align-items: center; gap: 22px; padding: 20px clamp(24px, 5vw, 72px) 78px; background: linear-gradient(0deg, rgba(4, 11, 32, .85), rgba(4, 11, 32, 0)); }
    .count { font-size: 13px; color: #9fb6e6; white-space: nowrap; } .count b { color: #fff; font-size: 20px; font-weight: 800; }
    .ticks { flex: 1; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; max-width: 760px; }
    .tick { all: unset; cursor: pointer; display: grid; gap: 9px; }
    .bar { height: 3px; border-radius: 3px; background: rgba(255, 255, 255, .22); overflow: hidden; display: block; }
    .bar i { display: block; height: 100%; background: linear-gradient(90deg, #ffcf6b, #ffe9b0); transform-origin: left; }
    .tg { font-size: 12.5px; font-weight: 700; letter-spacing: .04em; color: #8fa8d8; transition: color .2s; }
    .tick.on .tg, .tick:hover .tg { color: #fff; } .tick:focus-visible .tg { text-decoration: underline; }
    .pp { all: unset; cursor: pointer; width: 38px; height: 38px; border-radius: 50%; border: 1px solid rgba(255, 255, 255, .3); display: grid; place-items: center; color: #fff; }
    .pp:hover { background: rgba(255, 255, 255, .18); } .pp svg { width: 16px; height: 16px; }

    /* ——— Scène 1 : terrain ——— */
    .star { fill: #fff; opacity: .5; animation: tw 3.4s ease-in-out infinite; } @keyframes tw { 50% { opacity: 1; } }
    .win { opacity: .2; animation: tw 4s ease-in-out infinite; }
    .ring { fill: none; stroke: #ffe7b0; stroke-width: 2.5; transform-box: fill-box; transform-origin: center; animation: ringo 4s ease-out infinite; opacity: 0; }
    @keyframes ringo { 0% { transform: scale(.3); opacity: .85; } 100% { transform: scale(7); opacity: 0; } }
    .blink { animation: blink 1.4s steps(2) infinite; } @keyframes blink { 50% { opacity: .15; } }
    /* ——— Scène 2 : spectre ——— */
    .eqb { transform-box: fill-box; transform-origin: bottom; animation: eq 2.6s ease-in-out infinite; }
    @keyframes eq { 0%, 100% { transform: scaleY(.3); } 50% { transform: scaleY(1.08); } }
    .sweep { animation: sweep 7s linear infinite; } @keyframes sweep { from { transform: translateX(0); } to { transform: translateX(1560px); } }
    .ring2 { transform-box: fill-box; transform-origin: center; animation: ringo2 2.2s ease-out infinite; opacity: 0; }
    @keyframes ringo2 { 0% { transform: scale(.4); opacity: .95; } 100% { transform: scale(3.4); opacity: 0; } }
    .ping { animation: pingp 1.2s ease-in-out infinite; transform-box: fill-box; transform-origin: center; } @keyframes pingp { 50% { transform: scale(1.35); } }
    /* ——— Scène 3 : homologation ——— */
    .orbit { animation: spin 48s linear infinite; transform-origin: 1150px 400px; } @keyframes spin { to { transform: rotate(360deg); } }
    .shield { transform-origin: 1150px 400px; animation: breathe 4s ease-in-out infinite; } @keyframes breathe { 50% { transform: scale(1.05); } }
    .chk { stroke-dasharray: 100; stroke-dashoffset: 100; }
    .scene.on .chk { animation: chk 1.1s .9s ease-out forwards; } @keyframes chk { to { stroke-dashoffset: 0; } }
    /* ——— Scène 4 : QoS ——— */
    .grow { transform-box: fill-box; transform-origin: bottom; transform: scaleY(0); }
    .scene.on .grow { animation: growy 1.2s cubic-bezier(.2, .7, .2, 1) forwards; } @keyframes growy { to { transform: scaleY(1); } }
    .draw { stroke-dasharray: 100; stroke-dashoffset: 100; } .scene.on .draw { animation: chk 2.2s .6s ease-out forwards; }
    .dot { opacity: 0; } .scene.on .dot { animation: dotin .5s ease-out forwards; } @keyframes dotin { from { opacity: 0; transform: scale(.2); } to { opacity: 1; transform: none; } }
    .gauge { stroke-dasharray: 100; stroke-dashoffset: 100; } .scene.on .gauge { animation: gauge 2.4s .8s ease-out forwards; } @keyframes gauge { to { stroke-dashoffset: 26; } }

    @media (max-width: 760px) {
      .stage { height: 600px; } .nav { display: none; } .stat { padding-left: 0; border-left: 0; }
      .ticks { gap: 8px; } .tg { font-size: 11px; } .count { display: none; } .greet { top: 16px; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; transition-duration: .01ms !important; }
      .scene .copy > * { opacity: 1; transform: none; } .chk, .draw, .gauge { stroke-dashoffset: 0; } .grow { transform: none; } .dot { opacity: 1; }
    }
  `,
})
export class HomeCinema {
  /** Texte de salutation et chiffres vivants (un par scène, optionnels). */
  readonly hello = input('Bienvenue');
  readonly stats = input<(CinemaStat | null)[]>([null, null, null, null]);

  protected readonly slides = SLIDES;
  protected readonly i = signal(0);
  protected readonly p = signal(0);
  protected readonly playing = signal(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  protected readonly today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  private readonly running = computed(() => this.playing());

  // éléments décoratifs fixes (générés une fois : pas de hasard au rendu)
  protected readonly stars = Array.from({ length: 46 }, (_, k) => [((k * 331) % 1560) + 20, ((k * 157) % 330) + 20, 0.8 + ((k * 7) % 12) / 10, ((k * 13) % 30) / 10]);
  protected readonly city = Array.from({ length: 34 }, (_, k) => [30 + k * 46 + ((k * 11) % 13), 30 + ((k * 37) % 96), 22 + ((k * 5) % 22)]);
  protected readonly windows = this.city.flatMap((b, k) => [[b[0] + 6, 690 - b[1] + 12, (k % 9) / 3], [b[0] + 14, 690 - b[1] + 28, ((k + 4) % 9) / 3]]);
  protected readonly grid = Array.from({ length: 18 }, (_, k) => 40 + k * 90);
  protected readonly eqBars = Array.from({ length: 62 }, (_, k) => {
    const peak = Math.exp(-Math.pow((k - 40) / 3.2, 2)) * 250;
    return [60 + ((k * 53) % 150) + peak + 40 * Math.sin(k / 3), ((k * 17) % 26) / 10];
  });
  protected readonly qBars = [120, 170, 150, 230, 280, 340, 400, 450];
  protected readonly qPts = [[826, 520], [914, 470], [1002, 490], [1090, 400], [1178, 350], [1266, 310], [1354, 250], [1442, 200]];
  /** Pylône en treillis : montants et croisillons. */
  protected readonly pylon = (() => {
    const x = 1130, base = 705, h = 455, w = 78, n = 7;
    let d = `M${x - w} ${base} L${x - 4} ${base - h} M${x + w} ${base} L${x + 4} ${base - h}`;
    for (let k = 0; k < n; k++) {
      const y1 = base - (h * k) / n, y2 = base - (h * (k + 1)) / n;
      const l1 = w - ((w - 4) * k) / n, l2 = w - ((w - 4) * (k + 1)) / n;
      d += ` M${x - l1} ${y1} L${x + l2} ${y2} M${x + l1} ${y1} L${x - l2} ${y2} M${x - l2} ${y2} H${x + l2}`;
    }
    return d;
  })();

  constructor() {
    let elapsed = 0;
    const timer = setInterval(() => {
      if (!this.running() || document.hidden) return;
      elapsed += TICK;
      if (elapsed >= DURATION) { elapsed = 0; this.i.update((v) => (v + 1) % SLIDES.length); this.p.set(0); } else this.p.set(elapsed / DURATION);
    }, TICK);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    this.reset = () => { elapsed = 0; this.p.set(0); };
  }

  private reset: () => void = () => undefined;

  protected go(n: number): void { this.i.set((n + SLIDES.length) % SLIDES.length); this.reset(); }
  protected key(e: KeyboardEvent): void {
    if (e.key === 'ArrowRight') { this.go(this.i() + 1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { this.go(this.i() - 1); e.preventDefault(); }
  }
  /** Photo réelle absente (public/accueil/scene-N.jpg) : on garde l'illustration. */
  protected hidePhoto(e: Event): void { (e.target as HTMLElement).style.display = 'none'; }
}
