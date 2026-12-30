import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Kpi } from '../../fh/poc/components/kpi';
import { EQUIP_SHORT, EquipType } from '../models';
import { ModeleIaService } from '../services/modele-ia.service';
import { chargerReseau } from '../engine/reseau-loc';

const fd = (iso: string) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : 'jamais');
const teinte = (v: number) => (v >= 0.999 ? '#22c55e' : v >= 0.5 ? mix([245, 158, 11], [34, 197, 94], (v - 0.5) / 0.5) : mix([239, 68, 68], [245, 158, 11], v / 0.5));
const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',')})`;
const nomType = (t: string) => EQUIP_SHORT[t as EquipType] ?? t;

/** Mémoire du modèle d'apprentissage : état, progression et sauvegarde indépendante de la base des PV. */
@Component({
  selector: 'if-modele',
  imports: [Kpi],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">Traitement des interférences</div>
        <h1>Mémoire IA</h1>
      </div></header>

      <section class="card brain">
        <div class="bl">
          <svg viewBox="0 0 400 290" role="img" aria-label="Progression de l’apprentissage du modèle par domaine" class="cerveau">
            <defs><filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
            @for (r of regions(); track r.cle) {
              <g class="lobe" [class.vert]="r.v >= 0.999" [style.--c]="r.couleur" [style.--d]="r.delai">
                <path [attr.d]="r.d" [attr.fill]="r.couleur" fill-opacity=".88" stroke="#fff" stroke-width="3" stroke-linejoin="round"><title>{{ r.nom }} : {{ r.pct }} %</title></path>
                @for (n of r.noeuds; track $index) { <circle class="nd" [attr.cx]="n[0]" [attr.cy]="n[1]" r="3.2" [style.animation-delay]="($index * .35) + 's'" /> }
              </g>
            }
            <g class="reseau" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.2" stroke-dasharray="3 5"><path d="M118 112L215 82L305 125M215 82L205 165M205 165L285 200M118 112L205 165" /></g>
          </svg>
        </div>
        <div class="br">
          <div class="score"><span class="num">{{ score() }}</span><span class="sur">/ 100</span><span class="niv" [style.color]="couleurScore()">{{ niveau() }}</span></div>
          <div class="echelle" role="meter" aria-label="Score d’apprentissage" [attr.aria-valuenow]="score()" aria-valuemin="0" aria-valuemax="100">
            <div class="barre"><i [style.width.%]="score()" [style.background]="couleurScore()"></i></div>
            <div class="grad"><span>Initial</span><span>En apprentissage</span><span>Avancé</span><span>Expert</span></div>
          </div>
          <ul class="doms">
            @for (r of regions(); track r.cle) { <li><span class="pt" [style.background]="r.couleur"></span><span class="nm">{{ r.nom }}</span><span class="mini"><i [style.width.%]="r.pct" [style.background]="r.couleur"></i></span><b>{{ r.pct }} %</b></li> }
          </ul>
          <div class="leg"><i class="v"></i> appris <i class="o"></i> en cours <i class="r"></i> à apprendre</div>
        </div>
        <div class="acts">
          <button class="btn primary" type="button" (click)="svc.exporter()" [disabled]="!m().memoire.echantillons.length">Exporter la mémoire</button>
          <label class="btn file">Importer une mémoire<input type="file" hidden accept=".json,application/json" (change)="importer($event)" /></label>
          @if (svc.cloudActif && svc.manquantsCloud()) { <button class="btn" type="button" (click)="sync()">Resynchroniser ({{ svc.manquantsCloud() }})</button> }
          @if (msg()) { <span class="ok" role="status">{{ msg() }}</span> } @if (err()) { <span class="err" role="alert">{{ err() }}</span> }
          @if (svc.erreur()) { <span class="err" role="alert">{{ svc.erreur() }}</span> }
        </div>
      </section>

      <section class="grid kpis">
        <app-kpi icon="star" label="Démantèlements appris" [value]="m().memoire.echantillons.length" [sub]="avecReleves() + ' avec relevés de spectre'" />
        <app-kpi icon="link" label="Exposant de propagation" [value]="m().params.n === null ? '—' : m().params.n!.toFixed(1)" [sub]="m().params.n === null ? 'En attente de cas avec relevés' : 'appris sur ' + m().params.nEch + ' cas'" />
        <app-kpi icon="pin" label="Erreur médiane de localisation" [value]="m().params.erreurMed === null ? '—' : m().params.erreurMed + ' m'" [sub]="m().params.biaisEch + ' cas comparés'" />
        <app-kpi icon="star" label="Prédictions réussies" [value]="m().params.taux === null ? '—' : m().params.taux + ' %'" [sub]="m().params.reussites + ' sur ' + m().params.biaisEch" />
      </section>

      @if (reseaux().length) {
        <section class="card"><h3>Réseaux de neurones</h3>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>Réseau</th><th>Version</th><th>Entraîné le</th><th>Cas réels</th><th>Erreur médiane</th></tr></thead>
            <tbody>@for (r of reseaux(); track r.nom) { <tr><td>{{ r.nom }}</td><td>{{ r.version }}</td><td>{{ r.date }}</td><td>{{ r.cas }}</td><td>{{ r.erreur }}</td></tr> }</tbody>
          </table></div></section>
      }

      @if (m().courbe.length > 1) {
        <section class="card"><h3>Progression de la précision</h3>
          <svg viewBox="0 0 520 150" role="img" aria-label="Erreur de localisation par démantèlement" class="chart">
            <polyline [attr.points]="courbe()" fill="none" stroke="#1f5fbf" stroke-width="2" />
            @for (p of pointsCourbe(); track $index) { <circle [attr.cx]="p.x" [attr.cy]="p.y" r="3.5" fill="#1f5fbf"><title>{{ p.t }}</title></circle> }
          </svg></section>
      }

      <section class="card"><h3>Équipements selon la bande de fréquences</h3>
        @if (!m().bandes.length) { <p class="muted">Aucune donnée : les fréquences saisies dans les PV alimenteront ce profil.</p> }
        @else { <div class="tw"><table><thead><tr><th>Bande</th><th>Cas</th><th>Équipements les plus fréquents</th></tr></thead>
          <tbody>@for (b of m().bandes; track b.bande) { <tr><td>{{ b.bande }}</td><td>{{ b.total }}</td><td>{{ top(b.types) }}</td></tr> }</tbody></table></div> }
      </section>

    </div>
  `,
  styles: `
    .brain { display: grid; grid-template-columns: minmax(260px, 1fr) minmax(280px, 1fr); gap: 18px 28px; align-items: center; margin-bottom: 14px; background: linear-gradient(160deg, #071a42, #0d2e6e); color: #e8f0ff; border: 0; }
    @media (max-width: 800px) { .brain { grid-template-columns: 1fr; } }
    .cerveau { width: 100%; max-height: 330px; }
    .lobe path { transition: fill .8s ease; } .lobe.vert path { filter: url(#glow); animation: respire 3.2s ease-in-out infinite; animation-delay: calc(var(--d) * 1s); }
    .lobe:not(.vert) path { animation: alerte 2.6s ease-in-out infinite; animation-delay: calc(var(--d) * 1s); }
    .nd { fill: #fff; opacity: .85; animation: pulse 2s ease-in-out infinite; } .reseau path { animation: flux 2.5s linear infinite; }
    @keyframes respire { 0%, 100% { fill-opacity: .82; } 50% { fill-opacity: 1; } } @keyframes alerte { 0%, 100% { fill-opacity: .55; } 50% { fill-opacity: .88; } }
    @keyframes pulse { 0%, 100% { r: 2.4; opacity: .5; } 50% { r: 4.4; opacity: 1; } } @keyframes flux { to { stroke-dashoffset: -16; } }
    @media (prefers-reduced-motion: reduce) { .lobe path, .nd, .reseau path { animation: none !important; } }
    .score { display: flex; align-items: baseline; gap: 8px; } .num { font-size: 54px; font-weight: 800; line-height: 1; } .sur { opacity: .7; font-size: 16px; } .niv { margin-left: 12px; font-weight: 700; font-size: 16px; filter: brightness(1.3); }
    .echelle { margin: 10px 0 14px; } .barre { height: 12px; border-radius: 8px; background: rgba(255,255,255,.14); overflow: hidden; } .barre i { display: block; height: 100%; border-radius: 8px; transition: width 1s ease; }
    .grad { display: flex; justify-content: space-between; font-size: 11px; opacity: .75; margin-top: 4px; }
    .doms { list-style: none; margin: 0; padding: 0; display: grid; gap: 7px; } .doms li { display: grid; grid-template-columns: 12px 1fr 90px 44px; gap: 10px; align-items: center; font-size: 13px; } .doms b { text-align: right; }
    .pt { width: 10px; height: 10px; border-radius: 50%; } .mini { height: 6px; border-radius: 4px; background: rgba(255,255,255,.14); overflow: hidden; } .mini i { display: block; height: 100%; transition: width 1s ease; }
    .leg { margin-top: 10px; font-size: 11px; opacity: .8; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; } .leg i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; margin-left: 8px; } .leg .v { background: #22c55e; } .leg .o { background: #f59e0b; } .leg .r { background: #ef4444; }
    .acts { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; border-top: 1px solid rgba(255,255,255,.15); padding-top: 12px; }
    .acts .btn:not(.primary) { background: rgba(255,255,255,.1); color: #fff; border-color: rgba(255,255,255,.25); } .acts .ok { color: #86efac; } .acts .err { color: #fca5a5; }
    .grid.kpis { margin-bottom: 14px; } .card { margin-bottom: 14px; } h3 { margin: 0 0 8px; font-size: 16px; } .chart { width: 100%; max-width: 640px; height: auto; background: #f3f7fd; border-radius: 10px; border: 1px solid var(--line); }
    .tw { overflow-x: auto; margin-bottom: 10px; } table { border-collapse: collapse; width: 100%; font-size: 13px; min-width: 520px; } th, td { border-bottom: 1px solid var(--line); padding: 7px 8px; text-align: left; } thead th { background: #e6eefb; font-size: 12px; }
    .row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin: 10px 0; } .file { cursor: pointer; } .ok { color: #1b6e3c; font-weight: 600; } .err { color: #b42318; }
    .alerte { background: #fff4e5; border-left: 4px solid #d9731a; padding: 8px 12px; border-radius: 8px; } code { background: #eef3fb; padding: 1px 5px; border-radius: 5px; font-size: 12px; } details { margin-top: 6px; }
  `,
})
export class IfModele {
  protected readonly svc = inject(ModeleIaService);
  protected readonly m = this.svc.modele;
  protected readonly s = this.svc.sources;
  protected readonly msg = signal(''); protected readonly err = signal('');
  protected readonly fd = fd;
  protected readonly reseaux = signal<{ nom: string; version: string; date: string; cas: string; erreur: string }[]>([]);
  constructor() {
    const lire = (nom: string, url: string) => chargerReseau(url).then((r) => {
      const mt = r.meta as { cas?: number; reel_val_mediane_m?: { apres?: number }; synth_mediane_m?: { apres?: number }; test_mediane_m?: number };
      const e = mt.reel_val_mediane_m?.apres ?? mt.synth_mediane_m?.apres ?? mt.test_mediane_m;
      return { nom, version: r.version, date: new Date(r.date).toLocaleDateString('fr-FR'), cas: String(mt.cas ?? 0), erreur: e !== undefined && Number.isFinite(e) ? Math.round(e) + ' m' + (mt.reel_val_mediane_m ? '' : ' (synthétique)') : '—' };
    }).catch(() => null);
    Promise.all([lire('Relevés d’analyseur', '/model-releves.json'), lire('Stations perturbées', '/model-loc.json')]).then((l) => this.reseaux.set(l.filter((x) => !!x)));
  }
  private static readonly FORMES: { cle: string; nom: string; d: string; noeuds: [number, number][] }[] = [
    { cle: 'zones', nom: 'Zones de brouillage', d: 'M62 142C50 92 92 52 150 56C176 59 186 76 181 102L176 150C166 176 130 181 101 176C76 171 64 159 62 142Z', noeuds: [[100, 110], [135, 90], [120, 145]] },
    { cle: 'propagation', nom: 'Propagation du signal', d: 'M152 56C190 36 262 40 286 72C293 86 286 100 271 108L182 112C191 90 182 66 152 56Z', noeuds: [[205, 78], [245, 70], [230, 98]] },
    { cle: 'localisation', nom: 'Précision de localisation', d: 'M286 72C331 80 356 116 346 151C339 173 316 181 296 173L263 151C276 136 286 121 271 108C286 100 293 86 286 72Z', noeuds: [[312, 118], [325, 150], [292, 140]] },
    { cle: 'equipements', nom: 'Types d’équipements', d: 'M101 177C131 182 166 176 176 151L182 112L271 108C286 121 276 136 263 151L251 176C236 201 181 206 141 201C116 198 101 191 101 177Z', noeuds: [[150, 178], [200, 160], [235, 150]] },
    { cle: 'frequences', nom: 'Bandes de fréquences', d: 'M251 176L263 151L296 173C331 183 336 206 311 219C286 231 256 221 246 201Z', noeuds: [[285, 195], [305, 190]] },
    { cle: 'operateurs', nom: 'Opérateurs concernés', d: 'M214 204C224 226 224 246 219 270L246 270C249 246 251 226 246 201Z', noeuds: [[232, 235], [232, 255]] },
  ];
  protected readonly regions = computed(() => {
    const m = this.m(); const e = m.memoire.echantillons;
    const types = new Set(e.flatMap((x) => x.types)).size, ops = new Set(e.flatMap((x) => x.operateurs.map((o) => o.toLowerCase()))).size;
    const v: Record<string, number> = {
      zones: Math.min(1, e.length / 20), propagation: Math.min(1, m.params.nEch / 10), localisation: Math.min(1, m.params.biaisEch / 10) * (0.4 + 0.6 * ((m.params.taux ?? 0) / 100)),
      equipements: Math.min(1, types / 4), frequences: Math.min(1, m.bandes.length / 5), operateurs: Math.min(1, ops / 3),
    };
    return IfModele.FORMES.map((f, i) => ({ ...f, v: v[f.cle], pct: Math.round(v[f.cle] * 100), couleur: teinte(v[f.cle]), delai: (i * 0.4).toFixed(1) }));
  });
  protected readonly score = computed(() => Math.round((this.regions().reduce((s, r) => s + r.v, 0) / this.regions().length) * 100));
  protected readonly niveau = computed(() => { const s = this.score(); return s >= 80 ? 'Expert' : s >= 50 ? 'Avancé' : s >= 20 ? 'En apprentissage' : 'Initial'; });
  protected readonly couleurScore = computed(() => teinte(this.score() / 100));
  protected readonly avecReleves = computed(() => this.m().memoire.echantillons.filter((e) => (e.releves?.length ?? 0) >= 3).length);
  protected top(t: Record<string, number>): string { return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${nomType(k)} (${v})`).join(' · '); }
  protected readonly pointsCourbe = computed(() => {
    const c = this.m().courbe; const mx = Math.max(...c.map((x) => x.erreurM), 1);
    return c.map((x, i) => ({ x: 20 + (i / Math.max(1, c.length - 1)) * 480, y: 135 - (x.erreurM / mx) * 120, t: `${new Date(x.at).toLocaleDateString('fr-FR')} : ${x.erreurM} m` }));
  });
  protected readonly courbe = computed(() => this.pointsCourbe().map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
  protected async importer(ev: Event) {
    const i = ev.target as HTMLInputElement; const f = i.files?.[0]; i.value = ''; if (!f) return;
    this.msg.set(''); this.err.set('');
    try { const n = await this.svc.importer(f); this.msg.set(`${n} nouvel(aux) échantillon(s) ajouté(s) à la mémoire.`); } catch (e) { this.err.set(e instanceof Error ? e.message : 'Import impossible.'); }
  }
  protected async sync() { const n = await this.svc.resynchroniser(); this.msg.set(`${n} échantillon(s) réécrit(s) dans Firestore.`); }
}
