import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { ConfTabs } from '../components/conf-tabs';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DonutChart, DonutSegment } from '../components/donut-chart';
import { RegionBars } from '../components/region-bars';
import { StatusBadge } from '../components/status-badge';
import { PRIORITY_LABEL, PRIORITY_TONE, Priority } from '../ai/priority';
import { FH_STATUS_META, FhResult, FhStatus, NON_CONFORM_STATUSES } from '../models/fh.models';
import { FhStateService } from '../services/fh-state.service';

type StatusFilter = 'ALL' | 'NON_CONFORME' | FhStatus;

const PAGE_SIZE = 25;

@Component({
  selector: 'app-fh-results',
  imports: [ConfTabs, DecimalPipe, DatePipe, RouterLink, StatusBadge, DonutChart, RegionBars],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (analysis(); as a) {
      <div class="page">
        <header class="page-head garde-p">
          <div>
            <app-conf-tabs />
            <h1>Conformité des faisceaux hertziens</h1>
            <p>
              {{ a.fieldFileName }} comparé à {{ a.baseFileName }} · {{ a.createdAt | date: 'd MMMM y, HH:mm' }}
            </p>
          </div>
          <div class="row">
            <a class="btn" routerLink="/fh/analyse">Nouvelle analyse</a>
            <button class="btn" type="button" (click)="state.exportExcel()">
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 4v12m0 0l-4-4m4 4l4-4M4 18v2h16v-2"/></svg>
              Exporter en Excel
            </button>
            <button class="btn primary" type="button" (click)="askReport.set(!askReport())">Générer le rapport</button>
          </div>
        </header>

        @if (askReport()) {
          <form class="card repform" (submit)="$event.preventDefault(); generate()">
            <div class="grow">
              <label for="rep-lib">Libellé du rapport <b>*</b></label>
              <input class="input" id="rep-lib" [value]="libelle()" (input)="libelle.set($any($event.target).value)" placeholder="Ex. : Contrôle des FH YAS — région de Thiès" autocomplete="off" />
            </div>
            <div class="row">
              <button class="btn primary" type="submit" [disabled]="generating() || !libelle().trim()">{{ generating() ? 'Génération…' : 'Générer et enregistrer' }}</button>
              <button class="btn ghost" type="button" (click)="askReport.set(false)">Annuler</button>
            </div>
          </form>
        }
        @if (repMsg()) { <p class="save" [class.bad]="repErr()" role="status">{{ repMsg() }} @if (!repErr()) { <a routerLink="/fh/rapport">Voir les rapports</a> }</p> }

        <section class="grid kpis" aria-label="Indicateurs">
          <button type="button" class="kpi" (click)="setFilter('ALL')" [class.on]="filter() === 'ALL'">
            <span>Liaisons contrôlées</span><b>{{ s().controlees | number }}</b><small>{{ s().planifiees | number }} liaisons totales (base ARTP)</small>
          </button>
          <button type="button" class="kpi ok" (click)="setFilter('CONFORME')" [class.on]="filter() === 'CONFORME'">
            <span>Conformes</span><b>{{ s().conformes | number }}</b><small>{{ s().tauxConformite | number: '1.0-1' }} % des liaisons comparées</small>
          </button>
          <button type="button" class="kpi bad" (click)="setFilter('NON_CONFORME')" [class.on]="filter() === 'NON_CONFORME'">
            <span>Non conformes</span><b>{{ s().nonConformes | number }}</b><small>{{ (s().evaluees ?? s().conformes + s().nonConformes) | number }} comparées à la base</small>
          </button>
          <button type="button" class="kpi freq" (click)="setFilter('NC_FREQUENCE')" [class.on]="filter() === 'NC_FREQUENCE'">
            <span>En fréquence</span><b>{{ s().ncFrequence | number }}</b><small>largeur de bande conforme</small>
          </button>
          <button type="button" class="kpi lb" (click)="setFilter('NC_LB')" [class.on]="filter() === 'NC_LB'">
            <span>En largeur de bande</span><b>{{ s().ncLb | number }}</b><small>fréquences conformes</small>
          </button>
          <button type="button" class="kpi bad" (click)="setFilter('NC_FREQUENCE_LB')" [class.on]="filter() === 'NC_FREQUENCE_LB'">
            <span>Fréquence + LB</span><b>{{ s().ncFrequenceLb | number }}</b><small>les deux écarts</small>
          </button>
          <button type="button" class="kpi miss" (click)="setFilter('NON_TROUVEE')" [class.on]="filter() === 'NON_TROUVEE'">
            <span>New Link</span><b>{{ s().nonTrouvees | number }}</b><small>absentes de la base ARTP</small>
          </button>
          <button type="button" class="kpi bad" (click)="setFilter('COUPLE_ILLICITE')" [class.on]="filter() === 'COUPLE_ILLICITE'">
            <span>Couple Freq Add illicite</span><b>{{ s().couplesIllicites | number }}</b><small>fréquences additionnelles</small>
          </button>
          <button type="button" class="kpi miss" (click)="setFilter('NON_MESUREE')" [class.on]="filter() === 'NON_MESUREE'">
            <span>FH non trouvées</span><b>{{ s().nonMesurees | number }}</b><small>Tx/Rx non relevés</small>
          </button>
          <button type="button" class="kpi miss" (click)="setFilter('RESILIEE')" [class.on]="filter() === 'RESILIEE'">
            <span>Résiliations</span><b>{{ s().resiliationsTerrain | number }}</b><small>marquées « R »</small>
          </button>
        </section>

        <p class="avance" role="status">
          <b>Avancement du contrôle :</b> {{ pctControlees() | number: '1.0-1' }} % des liaisons de la base ARTP contrôlées ({{ s().planifiees - s().baseNonControlees | number }} sur {{ s().planifiees | number }}) ·
          <b>{{ pctRestantes() | number: '1.0-1' }} %</b> restantes à contrôler ({{ s().baseNonControlees | number }}).
        </p>

        <div class="grid cols-2">
          <section class="card">
            <h2>Répartition des liaisons contrôlées</h2>
            <p class="muted small chart-sub">{{ s().controlees | number }} liaisons relevées sur le terrain</p>
            <app-donut-chart [segments]="segments()" [centerValue]="(s().tauxConformite | number: '1.0-0') + ' %'" centerLabel="conformes" />
          </section>
          <section class="card">
            <h2>Par région</h2>
            <p class="muted small chart-sub">Nombre de liaisons contrôlées et leur résultat</p>
            <app-region-bars [regions]="s().parRegion" />
          </section>
        </div>

        @if (s().idsApproches || s().idsCorriges || s().nonMesurees || s().doublonsTerrain || s().resiliees) {
          <section class="card notes">
            <h2>Points à vérifier</h2>
            <ul>
              @if (s().idsApproches) {
                <li><b>{{ s().idsApproches }}</b> liaisons rapprochées par numéro de site (identifiant mal saisi). <button class="inline" type="button" (click)="onlyApprox.set(true); setFilter('ALL')">Les afficher</button></li>
              }
              @if (s().idsCorriges) {
                <li><b>{{ s().idsCorriges }}</b> liaisons dont l'identifiant a été corrigé (code entre parenthèses).</li>
              }
              @if (s().nonMesurees) {
                <li><b>{{ s().nonMesurees }}</b> lignes sans fréquence Tx/Rx relevée (« FH non trouvées ») : elles ne sont comptées ni conformes ni non conformes. <button class="inline" type="button" (click)="setFilter('NON_MESUREE')">Les afficher</button></li>
              }
              @if (s().doublonsTerrain) {
                <li><b>{{ s().doublonsTerrain }}</b> lignes en double dans le fichier de terrain (mêmes sites, mêmes fréquences).</li>
              }
              @if (s().resiliees) {
                <li><b>{{ s().resiliees }}</b> liaisons résiliées dans la base ; les liaisons du terrain qui s'y rattachent le signalent dans leur détail.</li>
              }
              <li><b>{{ s().baseNonControlees | number }}</b> liaisons de la base ne figurent dans aucune mesure de terrain.</li>
            </ul>
          </section>
        }

        <section class="card list">
          <div class="tools">
            <div class="chips" role="tablist" aria-label="Filtrer par résultat">
              @for (c of chips(); track c.key) {
                <button type="button" role="tab" class="chip" [class.on]="filter() === c.key" [attr.aria-selected]="filter() === c.key" (click)="setFilter(c.key)">
                  {{ c.label }} <em>{{ c.count | number }}</em>
                </button>
              }
            </div>
            <div class="row">
              <div class="field">
                <label for="region">Région</label>
                <select id="region" class="select" (change)="onRegion($event)">
                  <option value="">Toutes</option>
                  @for (r of regions(); track r) { <option [value]="r" [selected]="r === region()">{{ r }}</option> }
                </select>
              </div>
              <div class="field grow">
                <label for="search">Recherche</label>
                <input id="search" class="input" type="search" placeholder="Site, identifiant, fréquence…" [value]="search()" (input)="onSearch($event)" />
              </div>
              @if (onlyApprox()) {
                <button class="chip on" type="button" (click)="onlyApprox.set(false); page.set(0)">Identifiants approchés ✕</button>
              }
            </div>
          </div>

          <div class="table-wrap">
            <table class="data">
              <thead>
                <tr>
                  <th>N°</th><th>Région</th><th>Site A → Site B</th>
                  <th class="num">Tx terrain</th><th class="num">Rx terrain</th><th class="num">LB</th>
                  <th class="num">Tx ARTP</th><th class="num">Rx ARTP</th><th class="num">LB ARTP</th>
                  <th>Résultat</th><th>Priorité IA</th>
                </tr>
              </thead>
              <tbody>
                @for (r of pageRows(); track r.n) {
                  <tr (click)="selected.set(r)" tabindex="0" (keydown.enter)="selected.set(r)">
                    <td class="faint">{{ r.n }}</td>
                    <td>{{ r.region }}</td>
                    <td>
                      <div class="sites">
                        <span>{{ r.nomA || r.siteIdA }} → {{ r.nomB || r.siteIdB }}</span>
                        <small class="faint">{{ r.siteIdA }} · {{ r.siteIdB }}
                          @if (r.idQuality === 'approche') { <span class="flag" title="Identifiant retrouvé par son numéro">ID approché</span> }
                          @if (r.idQuality === 'corrige') { <span class="flag" title="Identifiant corrigé">ID corrigé</span> }
                        </small>
                      </div>
                    </td>
                    <td class="num" [class.diff]="r.freqOk === false">{{ r.tx || '—' }}</td>
                    <td class="num" [class.diff]="r.freqOk === false">{{ r.rx || '—' }}</td>
                    <td class="num" [class.diff]="r.lbOk === false">{{ r.lb || '—' }}</td>
                    <td class="num">{{ r.baseTx || '—' }}</td>
                    <td class="num">{{ r.baseRx || '—' }}</td>
                    <td class="num">{{ r.baseLb || '—' }}</td>
                    <td><app-status-badge [status]="r.status" /></td>
                    <td>@if (r.iaPriorite) { <span class="badge" [class]="tone(r.iaPriorite)" [title]="r.iaMotif || ''">{{ prioLabel(r.iaPriorite) }} · {{ r.iaScore }}</span> }</td>
                  </tr>
                } @empty {
                  <tr class="none"><td colspan="11">Aucune liaison ne correspond à ces filtres.</td></tr>
                }
              </tbody>
            </table>
          </div>

          <div class="pager">
            <span class="muted small">{{ filtered().length | number }} liaisons</span>
            <div class="row">
              <button class="btn sm" type="button" (click)="page.set(page() - 1)" [disabled]="page() === 0">Précédent</button>
              <span class="small">Page {{ page() + 1 }} / {{ pageCount() }}</span>
              <button class="btn sm" type="button" (click)="page.set(page() + 1)" [disabled]="page() + 1 >= pageCount()">Suivant</button>
            </div>
          </div>
        </section>
      </div>

      @if (selected(); as r) {
        <div class="scrim" (click)="selected.set(null)"></div>
        <aside class="drawer" role="dialog" aria-modal="true" aria-label="Détail de la liaison">
          <header>
            <div>
              <app-status-badge [status]="r.status" [compact]="false" />
              <h2>{{ r.nomA || r.siteIdA }} → {{ r.nomB || r.siteIdB }}</h2>
              <p class="muted small">{{ r.siteIdA }} · {{ r.siteIdB }} · {{ r.region }}</p>
            </div>
            <button class="btn ghost sm" type="button" (click)="selected.set(null)" aria-label="Fermer">✕</button>
          </header>

          <p class="detail">{{ r.detail }}</p>

          @if (r.baseRow) {
            <table class="data cmp">
              <thead><tr><th>Paramètre</th><th>Terrain</th><th>Base ARTP</th><th></th></tr></thead>
              <tbody>
                <tr><td>Tx (MHz)</td><td>{{ r.tx || '—' }}</td><td>{{ r.baseTx || '—' }}</td><td rowspan="2" class="verdict" [class.diff]="r.freqOk === false" [class.same]="r.freqOk === true">{{ r.freqOk === null ? '' : r.freqOk ? 'Conformes' : 'Écart' }}</td></tr>
                <tr><td>Rx (MHz)</td><td>{{ r.rx || '—' }}</td><td>{{ r.baseRx || '—' }}</td></tr>
                <tr><td>Largeur de bande (MHz)</td><td>{{ r.lb || '—' }}</td><td>{{ r.baseLb || '—' }}</td><td class="verdict" [class.diff]="r.lbOk === false" [class.same]="r.lbOk === true">{{ r.lbOk === null ? '' : r.lbOk ? 'Conforme' : 'Écart' }}</td></tr>
              </tbody>
            </table>
          }

          @if (r.iaPriorite) {
            <div class="ia">
              <div class="iah"><b>Analyse IA</b><span class="badge" [class]="tone(r.iaPriorite)">Priorité {{ prioLabel(r.iaPriorite).toLowerCase() }}</span></div>
              <p>Score d’atypie <b>{{ r.iaScore }}/100</b> : {{ r.iaAtypique ? (r.iaMotif || 'valeurs inhabituelles pour ce lot.') : 'valeurs courantes pour ce lot.' }}</p>
            </div>
          }

          <dl class="facts">
            @if (r.baseId) { <div><dt>Id liaison (base)</dt><dd>{{ r.baseId }}</dd></div> }
            @if (r.baseRow) { <div><dt>Ligne dans la base</dt><dd>{{ r.baseRow }}@if (r.baseCandidates > 1) { · {{ r.baseCandidates }} liaisons entre ces sites }</dd></div> }
            <div><dt>Ligne dans le fichier terrain</dt><dd>{{ r.fieldRow }}</dd></div>
            @if (r.orientation) { <div><dt>Sens des fréquences</dt><dd>{{ r.orientation === 'direct' ? 'Tx mesuré = Tx de la base' : 'Tx mesuré = Rx de la base (inversé)' }}</dd></div> }
            <div><dt>Identifiants de site</dt><dd>{{ qualityText(r) }}</dd></div>
            @if (r.baseComment) { <div><dt>Commentaire base</dt><dd>{{ r.baseComment }}</dd></div> }
            @if (r.fieldComment) { <div><dt>Commentaire terrain</dt><dd>{{ r.fieldComment }}</dd></div> }
            @if (r.date) { <div><dt>Date du contrôle</dt><dd>{{ r.date }}</dd></div> }
            @if (r.doublonTerrain) { <div><dt>Doublon</dt><dd>Mesure en double dans le fichier terrain</dd></div> }
          </dl>
        </aside>
      }
    } @else {
      <div class="page">
        <div class="card empty">
          <h2>Aucune analyse à afficher</h2>
          <p class="muted">Importez la base ARTP et les mesures de terrain pour obtenir les résultats.</p>
          <a class="btn primary" routerLink="/fh/analyse">Lancer une analyse</a>
        </div>
      </div>
    }
  `,
  styles: `
    .avance { background: #eaf2fd; border-radius: 12px; padding: 10px 14px; margin: 14px 0; }
    .empty { text-align: center; padding: 48px 20px; display: flex; flex-direction: column; gap: 12px; align-items: center; }
    .repform { display: flex; gap: 14px; align-items: flex-end; flex-wrap: wrap; margin-bottom: 12px; } .repform .grow { flex: 1; min-width: 280px; display: grid; gap: 4px; } .repform label { font-weight: 600; font-size: 13px; }
    .save { margin: -6px 0 0; color: var(--st-ok); font-weight: 500; }
    .save.bad { color: var(--st-both); }
    .inline { background: none; border: 0; padding: 0; color: var(--blue-600); font-weight: 600; cursor: pointer; text-decoration: underline; }
    .chart-sub { margin: 2px 0 16px; }

    .kpi { text-align: left; border: 1px solid var(--line); background: #fff; border-radius: var(--radius); padding: 14px 16px; display: flex; flex-direction: column; gap: 2px; cursor: pointer; box-shadow: var(--shadow); border-top: 4px solid var(--blue-500); transition: transform .1s, box-shadow .15s; }
    .kpi:hover { transform: translateY(-1px); }
    .kpi.on { outline: 2px solid var(--blue-500); outline-offset: 1px; }
    .kpi span { font: 600 11.5px/1.2 var(--font-body); color: var(--ink-soft); text-transform: uppercase; letter-spacing: .05em; }
    .kpi b { font: 700 30px/1.15 var(--font-display); color: var(--navy-900); font-variant-numeric: tabular-nums; }
    .kpi small { color: var(--ink-faint); font-size: 12px; }
    .kpi.ok { border-top-color: var(--st-ok); } .kpi.bad { border-top-color: var(--st-both); }
    .kpi.freq { border-top-color: var(--st-freq); } .kpi.lb { border-top-color: var(--st-lb); } .kpi.miss { border-top-color: var(--st-missing); }

    .notes ul { margin: 10px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; color: var(--ink-soft); }
    .notes b { color: var(--navy-800); }

    .list { display: flex; flex-direction: column; gap: 16px; }
    .tools { display: flex; flex-direction: column; gap: 14px; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .chip { height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line); background: #fff; color: var(--ink-soft); font-weight: 600; font-size: 13px; cursor: pointer; }
    .chip em { font-style: normal; margin-left: 4px; color: var(--ink-faint); font-variant-numeric: tabular-nums; }
    .chip:hover { border-color: var(--blue-300); background: var(--blue-50); }
    .chip.on { background: var(--navy-800); border-color: var(--navy-800); color: #fff; }
    .chip.on em { color: var(--blue-200); }
    .tools .row { align-items: flex-end; }
    .tools .select { min-width: 170px; }

    .table-wrap { max-height: 620px; }
    .sites { display: flex; flex-direction: column; min-width: 230px; }
    .sites small { font-size: 11.5px; }
    .flag { margin-left: 6px; padding: 1px 6px; border-radius: 4px; background: var(--st-lb-bg); color: var(--st-lb); font-weight: 600; font-size: 10.5px; }
    .none td { text-align: center; color: var(--ink-faint); padding: 32px; cursor: default; }
    .pager { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }

    .scrim { position: fixed; inset: 0; background: rgba(6, 22, 48, .45); z-index: 40; }
    .drawer { position: fixed; top: 0; right: 0; bottom: 0; width: min(520px, 100vw); z-index: 41; background: #fff; box-shadow: -12px 0 40px rgba(6, 22, 48, .25); padding: 24px; overflow: auto; display: flex; flex-direction: column; gap: 18px; }
    .drawer header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
    .drawer header > div { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
    .detail { background: var(--blue-50); border-left: 3px solid var(--blue-500); padding: 12px 14px; border-radius: 0 8px 8px 0; }
    .cmp td, .cmp th { white-space: normal; }
    .cmp tbody tr { cursor: default; }
    .verdict { font-weight: 700; text-align: center; }
    .facts { margin: 0; display: grid; gap: 10px; }
    .ia { margin: 14px 0; padding: 12px 14px; border-radius: 12px; background: var(--blue-50); border: 1px solid var(--blue-200); }
    .ia .iah { display: flex; justify-content: space-between; align-items: center; } .ia p { margin: 6px 0 0; }
    .facts div { display: grid; grid-template-columns: 160px 1fr; gap: 12px; }
    dt { color: var(--ink-faint); font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; padding-top: 2px; }
    dd { margin: 0; }
  `,
})
export class FhResultsPage {
  protected readonly state = inject(FhStateService);
  protected readonly askReport = signal(false);
  protected readonly libelle = signal('');
  protected readonly generating = signal(false);
  protected readonly repMsg = signal('');
  protected readonly repErr = signal(false);

  protected async generate(): Promise<void> {
    const lib = this.libelle().trim();
    if (!lib || this.generating()) return;
    this.generating.set(true); this.repMsg.set('');
    try {
      await this.state.generateReport(lib);
      this.repErr.set(false); this.repMsg.set(`✓ Rapport « ${lib} » généré, téléchargé et enregistré dans les archives.`);
      this.askReport.set(false); this.libelle.set('');
    } catch (e) { this.repErr.set(true); this.repMsg.set(e instanceof Error ? `Génération impossible : ${e.message}` : 'Génération impossible.'); }
    finally { this.generating.set(false); }
  }
  protected readonly analysis = this.state.analysis;
  protected readonly s = computed(() => this.analysis()!.summary);
  protected readonly pctControlees = computed(() => { const x = this.s(); return x.planifiees ? ((x.planifiees - x.baseNonControlees) / x.planifiees) * 100 : 0; });
  protected readonly pctRestantes = computed(() => { const x = this.s(); return x.planifiees ? (x.baseNonControlees / x.planifiees) * 100 : 0; });

  protected readonly filter = signal<StatusFilter>('ALL');
  protected readonly region = signal('');
  protected readonly search = signal('');
  protected readonly onlyApprox = signal(false);
  protected readonly page = signal(0);
  protected readonly selected = signal<FhResult | null>(null);

  protected readonly regions = computed(() =>
    [...new Set((this.analysis()?.results ?? []).map((r) => r.region).filter(Boolean))].sort(),
  );

  protected readonly segments = computed<DonutSegment[]>(() => {
    const s = this.s();
    return [
      { label: 'Conformes', value: s.conformes, color: 'var(--st-ok)' },
      { label: 'Non conformes en fréquence', value: s.ncFrequence, color: 'var(--st-freq)' },
      { label: 'Non conformes en largeur de bande', value: s.ncLb, color: 'var(--st-lb)' },
      { label: 'Non conformes en fréquence et LB', value: s.ncFrequenceLb, color: 'var(--st-both)' },
      { label: 'New Link', value: s.nonTrouvees, color: 'var(--st-missing)' },
      { label: 'Couple Freq Add illicite', value: s.couplesIllicites, color: '#8e1b2a' },
      { label: 'FH non trouvées', value: s.nonMesurees, color: 'var(--blue-300)' },
      { label: 'Résiliations', value: s.resiliationsTerrain, color: '#9aa7bd' },
    ];
  });

  protected readonly chips = computed(() => {
    const s = this.s();
    return [
      { key: 'ALL' as StatusFilter, label: 'Toutes', count: s.controlees },
      { key: 'CONFORME' as StatusFilter, label: 'Conformes', count: s.conformes },
      { key: 'NON_CONFORME' as StatusFilter, label: 'Non conformes', count: s.nonConformes },
      { key: 'NC_FREQUENCE' as StatusFilter, label: 'Fréquence', count: s.ncFrequence },
      { key: 'NC_LB' as StatusFilter, label: 'Largeur de bande', count: s.ncLb },
      { key: 'NC_FREQUENCE_LB' as StatusFilter, label: 'Fréquence + LB', count: s.ncFrequenceLb },
      { key: 'NON_TROUVEE' as StatusFilter, label: 'New Link', count: s.nonTrouvees },
      { key: 'COUPLE_ILLICITE' as StatusFilter, label: 'Couple Freq Add illicite', count: s.couplesIllicites },
      { key: 'NON_MESUREE' as StatusFilter, label: 'FH non trouvées', count: s.nonMesurees },
      { key: 'RESILIEE' as StatusFilter, label: 'Résiliations', count: s.resiliationsTerrain },
    ];
  });

  protected readonly filtered = computed(() => {
    const f = this.filter();
    const region = this.region();
    const q = this.search().trim().toLowerCase();
    const approx = this.onlyApprox();
    return (this.analysis()?.results ?? []).filter((r) => {
      if (f === 'NON_CONFORME' ? !NON_CONFORM_STATUSES.includes(r.status) : f !== 'ALL' && r.status !== f) return false;
      if (region && r.region !== region) return false;
      if (approx && r.idQuality !== 'approche') return false;
      if (!q) return true;
      return [r.siteIdA, r.siteIdB, r.nomA, r.nomB, r.baseId, r.tx, r.rx, r.lb, r.region, FH_STATUS_META[r.status].label]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  });

  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE_SIZE)));
  protected readonly pageRows = computed(() => {
    const start = Math.min(this.page(), this.pageCount() - 1) * PAGE_SIZE;
    return this.filtered().slice(start, start + PAGE_SIZE);
  });

  protected setFilter(f: StatusFilter): void {
    this.filter.set(f);
    this.page.set(0);
  }

  protected onRegion(e: Event): void {
    this.region.set((e.target as HTMLSelectElement).value);
    this.page.set(0);
  }

  protected onSearch(e: Event): void {
    this.search.set((e.target as HTMLInputElement).value);
    this.page.set(0);
  }

  protected qualityText(r: FhResult): string {
    return {
      exact: 'Identiques à la base',
      corrige: 'Corrigés (code entre parenthèses ou préfixe)',
      approche: 'Retrouvés par le numéro du site : à vérifier',
      inconnu: 'Site absent de la base',
    }[r.idQuality];
  }

  @HostListener('document:keydown.escape')
  protected closeDrawer(): void {
    this.selected.set(null);
  }
  protected tone = (p: Priority) => PRIORITY_TONE[p];
  protected prioLabel = (p: Priority) => PRIORITY_LABEL[p];
}
