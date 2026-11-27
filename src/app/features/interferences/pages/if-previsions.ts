import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AuthService } from '../../../core/auth.service';
import { BarList } from '../../fh/poc/components/bar-list';
import { Kpi } from '../../fh/poc/components/kpi';
import { IfCols } from '../components/charts';
import { analyser } from '../engine/analysis';
import { monthLabel } from '../engine/stats';
import { downloadAnalysePdf } from '../io/report-pdf';
import { InterfStore } from '../services/interf-store.service';

@Component({
  selector: 'if-previsions',
  imports: [Kpi, IfCols, BarList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Traitement des interférences · IA</div>
          <h1>Prévisions et aide à la décision</h1>
          <p>Analyse prédictive à partir de l’historique des interventions, de la géographie et des caractéristiques des équipements saisis.</p>
        </div>
        <button class="btn primary" type="button" (click)="rapport()" [disabled]="!a().stats.pv">Générer le rapport (PDF)</button>
      </header>

      <div class="card conf" [class.low]="!a().prediction.suffisant">
        <b>Fiabilité : {{ a().prediction.confiance }}</b> · {{ a().stats.pv }} PV analysé(s).
        @if (!a().prediction.suffisant) { L’historique est encore court : les prévisions sont indicatives et gagneront en précision à mesure que les PV s’accumulent. } @else { {{ a().prediction.methode }} }
      </div>

      @if (a().stats.pv) {
        <div class="grid kpis">
          <app-kpi label="Prévision du mois prochain" [value]="'≈ ' + a().prediction.prochainMois" sub="PV attendus" icon="chat" tone="warn" />
          <app-kpi label="Zones prioritaires" [value]="a().priorites.length + ''" sub="à contrôler en priorité" icon="alert" tone="bad" />
          <app-kpi label="Secteurs exposés" [value]="a().secteursExposes.length + ''" sub="risque de nouvelles perturbations" icon="compass" />
          <app-kpi label="Zones récurrentes" [value]="a().recurrentes.length + ''" sub="plusieurs interventions" icon="pin" tone="ok" />
        </div>

        <section class="card">
          <h3><span class="n">1</span> Zones présentant une forte récurrence</h3>
          @if (a().recurrentes.length) {
            <div class="two">
              <app-bar-list [items]="recBars()" />
              <div class="table-wrap"><table class="data"><thead><tr><th>Zone</th><th>PV</th><th>Équipements</th><th>Part des interventions</th></tr></thead>
                <tbody>@for (r of a().recurrentes; track r.zone) { <tr><td><b>{{ r.zone }}</b></td><td>{{ r.pv }}</td><td>{{ r.equip }}</td><td>{{ r.part }} %</td></tr> }</tbody></table></div>
            </div>
          } @else { <p class="muted">Aucune zone n’a encore fait l’objet de plusieurs interventions.</p> }
        </section>

        <section class="card">
          <h3><span class="n">2</span> Tendances dans les interventions</h3>
          <div class="two">
            <div><if-cols [data]="cols()" label="PV par mois, observés puis prévus" /><p class="muted small">Barres hachurées : prévision avec marge d’incertitude.</p></div>
            <ul class="list">
              @if (a().tendanceMensuelle; as t) { <li><span class="badge" [class.both]="t.sens === 'hausse'" [class.ok]="t.sens === 'baisse'" [class.neutral]="t.sens === 'stable'">{{ t.sens }}</span> {{ t.texte }}</li> }
              @if (a().zonesHausse.length) { <li><span class="badge both">en progression</span> {{ a().zonesHausse.join(', ') }}</li> }
              @if (a().zonesBaisse.length) { <li><span class="badge ok">en recul</span> {{ a().zonesBaisse.join(', ') }}</li> }
              @for (m of a().prediction.mois_atypiques; track m.ym) { <li><span class="badge freq">atypique</span> {{ label(m.ym) }} : {{ m.value }} PV, nettement au-dessus de la normale.</li> }
              @if (!a().tendanceMensuelle && !a().zonesHausse.length) { <li class="muted">Historique insuffisant pour dégager une tendance.</li> }
            </ul>
          </div>
        </section>

        <section class="card">
          <h3><span class="n">3</span> Secteurs susceptibles de connaître de nouvelles perturbations</h3>
          @if (a().secteursExposes.length) { <ul class="list">@for (s of a().secteursExposes; track s.zone) { <li><b>{{ s.zone }}</b> — {{ s.motif }}</li> }</ul> }
          @else { <p class="muted">Aucun secteur supplémentaire identifié pour le moment.</p> }
          <div class="table-wrap"><table class="data"><thead><tr><th>Zone</th><th>Niveau de risque</th><th>Indice</th><th>90 derniers jours</th><th>Précédemment</th><th>Prochains 30 jours</th></tr></thead>
            <tbody>@for (z of a().prediction.zones.slice(0, 10); track z.zone) { <tr><td><b>{{ z.zone }}</b></td><td><span class="badge" [class]="lvl(z.niveau)">{{ z.niveau }}</span></td><td>{{ z.score }}/100</td><td>{{ z.recent }}</td><td>{{ z.precedent }}</td><td>≈ {{ z.prochain30.toFixed(1) }}</td></tr> }</tbody></table></div>
        </section>

        <section class="card">
          <h3><span class="n">4</span> Catégories d’équipements fréquemment impliquées</h3>
          <div class="two">
            <app-bar-list [items]="catBars()" />
            <ul class="list">
              @for (c of a().categories; track c.name) { <li><b>{{ c.name }}</b> : {{ c.value }} équipement(s), {{ c.part }} %</li> }
              @if (a().multiRoles) { <li>{{ a().multiRoles }} équipement(s) cumulent plusieurs rôles.</li> }
              @if (a().stats.parBande.length) { <li>Bandes les plus concernées : {{ bandes() }}.</li> }
            </ul>
          </div>
        </section>

        <section class="card">
          <h3><span class="n">5</span> Zones prioritaires pour les prochaines opérations de contrôle</h3>
          @if (a().priorites.length) {
            <div class="table-wrap"><table class="data"><thead><tr><th>#</th><th>Zone</th><th>Niveau</th><th>Indice</th><th>Action recommandée</th><th>Délai</th></tr></thead>
              <tbody>@for (p of a().priorites; track p.zone) { <tr><td>{{ p.rang }}</td><td><b>{{ p.zone }}</b></td><td><span class="badge" [class]="lvl(p.niveau)">{{ p.niveau }}</span></td><td>{{ p.score }}/100</td><td>{{ p.action }}</td><td>{{ p.delai }}</td></tr> }</tbody></table></div>
          } @else { <p class="muted">Aucune zone prioritaire pour le moment.</p> }
        </section>

        <section class="card">
          <h3><span class="n">6</span> Analyse et rapport automatiques</h3>
          <ul class="list">@for (t of a().synthese; track $index) { <li>{{ t }}</li> }</ul>
          <h4>Recommandations</h4>
          <ul class="list">@for (r of a().prediction.recommandations; track $index) { <li>{{ r }}</li> }</ul>
          <button class="btn primary" type="button" (click)="rapport()">Télécharger le rapport complet (PDF)</button>
        </section>
      } @else {
        <div class="card empty"><h3>Pas encore de PV</h3><p class="muted">Enregistrez des PV de démantèlement pour activer les analyses et prévisions.</p></div>
      }
    </div>
  `,
  styles: `
    .conf { margin-bottom: 16px; background: var(--st-ok-bg); color: #0e5a3a; } .conf.low { background: var(--st-lb-bg); color: #7a5b00; }
    section.card { margin-top: 16px; } h3 { display: flex; align-items: center; gap: 10px; margin: 0 0 14px; font-size: 17px; } h4 { margin: 18px 0 8px; }
    .n { width: 26px; height: 26px; border-radius: 8px; background: linear-gradient(135deg, var(--blue-500), var(--navy-700)); color: #fff; display: grid; place-items: center; font-size: 13px; flex: none; }
    .two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; align-items: start; }
    .list { margin: 0 0 14px; padding-left: 18px; display: grid; gap: 9px; font-size: 14px; } .empty { text-align: center; padding: 48px; }
    .badge.crit { background: #fbd5d7; color: #8a1118; } .badge.elev { background: #ffe1c2; color: #8a4a00; } .badge.mod { background: #fff1b8; color: #735900; } .badge.fai { background: #dff3e8; color: #0e5a3a; }
    @media (max-width: 900px) { .two { grid-template-columns: 1fr; } }
  `,
})
export class IfPrevisions {
  private readonly store = inject(InterfStore);
  private readonly auth = inject(AuthService);
  protected readonly a = computed(() => analyser(this.store.items()));
  protected readonly cols = computed(() => [
    ...this.a().prediction.historique.map((h) => ({ label: monthLabel(h.ym), value: h.value })),
    ...this.a().prediction.forecast.map((f) => ({ label: monthLabel(f.ym), value: Math.round(f.value * 10) / 10, forecast: true, low: f.low, high: f.high })),
  ]);
  protected readonly recBars = computed(() => this.a().recurrentes.map((r) => ({ label: r.zone, value: r.pv, color: 'linear-gradient(90deg,#f28b8b,#c8202b)' })));
  protected readonly catBars = computed(() => this.a().categories.map((c) => ({ label: c.name, value: c.value })));
  protected readonly bandes = computed(() => this.a().stats.parBande.slice(0, 3).map((b) => `${b.name} (${b.value})`).join(' ; '));
  protected label = monthLabel;
  protected lvl = (n: string) => (n === 'Critique' ? 'crit' : n === 'Élevé' ? 'elev' : n === 'Modéré' ? 'mod' : 'fai');
  protected rapport() { void downloadAnalysePdf(this.a(), this.auth.user()?.name ?? 'ARTP'); }
}
