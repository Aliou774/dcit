import { OpBadge } from '../../../../core/op-badge';
import { PRIORITY_LABEL } from '../../ai/priority';
import { ChangeDetectionStrategy, Component, HostListener, computed, inject } from '@angular/core';
import { PocStateService } from '../services/poc-state.service';
import { COMMENT_CATEGORY_LABEL } from '../poc.models';
import { ScoreBadge } from './score-badge';

/** Panneau de détail d'une liaison (ouvert depuis n'importe quel tableau ou depuis la carte). */
@Component({
  selector: 'app-link-drawer',
  imports: [OpBadge, ScoreBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (r(); as r) {
      <div class="back" (click)="close()"></div>
      <aside class="drawer" role="dialog" aria-modal="true" [attr.aria-label]="'Détail de la liaison ' + r.id">
        <header>
          <div>
            <div class="eyebrow">Liaison {{ r.id }}</div>
            <h2>{{ r.siteIdA }} → {{ r.siteIdB }}</h2>
            <p class="muted small">@if (r.operator) { <op-badge [op]="r.operator" /> } @else { Opérateur non renseigné } · {{ r.region || 'Région non renseignée' }} · {{ r.fileName }}, ligne {{ r.row }}</p>
          </div>
          <button class="btn ghost sm" type="button" (click)="close()" aria-label="Fermer">✕</button>
        </header>

        <div class="score">
          <div class="num" [class]="tone()">{{ r.score }}<small>/100</small></div>
          <app-score-badge [status]="r.status" />
        </div>

        <h3>Détail du score</h3>
        @if (r.penalties.length) {
          <ul class="list">
            @for (p of r.penalties; track p.code + p.label) {
              <li><b class="pen">−{{ p.points }}</b><div><strong>{{ p.label }}</strong><span>{{ p.detail }}</span></div></li>
            }
          </ul>
        } @else {
          <p class="muted">Aucune pénalité : la liaison obtient le score maximal.</p>
        }

        <h3>Analyse IA</h3>
        <p class="muted">Score d’atypie <b>{{ r.iaScore }}/100</b> · priorité {{ prio(r.iaPriorite) }}. {{ r.iaAtypique ? r.iaMotif : 'Valeurs courantes pour ce lot.' }}</p>

        <h3>Caractéristiques</h3>
        <dl>
          <dt>Site A</dt><dd>{{ r.siteIdA }} {{ r.nomA ? '· ' + r.nomA : '' }}<br><small>{{ coord(r.latA, r.lonA) }}</small></dd>
          <dt>Site B</dt><dd>{{ r.siteIdB }} {{ r.nomB ? '· ' + r.nomB : '' }}<br><small>{{ coord(r.latB, r.lonB) }}{{ r.coordSourceB === 'registre' ? ' (reprises d’une autre ligne)' : r.coordSourceB === 'référentiel' ? ' (référentiel des sites ARTP)' : '' }}</small></dd>
          <dt>Fréquences</dt><dd>Tx {{ r.tx || '—' }} MHz · Rx {{ r.rx || '—' }} MHz {{ r.pol ? '· pol. ' + r.pol : '' }}</dd>
          <dt>Distance</dt><dd>{{ r.distanceKm === null ? 'Non calculable' : r.distanceKm + ' km' }}</dd>
        </dl>

        @if (r.duplicate !== 'AUCUN') {
          <h3>Doublon {{ r.duplicate === 'CONFIRME' ? 'confirmé' : 'probable' }} · groupe {{ r.duplicateGroup }}</h3>
          <p>{{ r.duplicateReason }}</p>
          <p class="muted small">Avec : {{ r.duplicateWith.join(', ') }}</p>
        }
        @if (r.comment; as c) {
          <h3>Commentaire analysé</h3>
          <blockquote>« {{ c.text }} »</blockquote>
          <p><span class="badge" [class]="c.critical ? 'both' : 'neutral'">{{ cat(c.category) }}</span> confiance {{ pct(c.confidence) }} % · {{ c.method }}</p>
          @if (c.evidence.length) { <p class="muted small">Indices : {{ c.evidence.join(', ') }}</p> }
        }
        @if (r.coordNotes.length) {
          <h3>Corrections de lecture</h3>
          <ul class="list">@for (n of r.coordNotes; track n) { <li><div>{{ n }}</div></li> }</ul>
        }
      </aside>
    }
  `,
  styles: `
    .back { position: fixed; inset: 0; background: rgba(6, 22, 48, 0.4); z-index: 40; }
    .drawer { position: fixed; top: 0; right: 0; bottom: 0; width: min(480px, 100vw); background: var(--surface); z-index: 41; overflow-y: auto;
      padding: 22px 22px 40px; box-shadow: -12px 0 40px rgba(6, 22, 48, 0.25); }
    header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
    h2 { margin: 2px 0 4px; font-size: 22px; }
    h3 { margin: 22px 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--ink-soft); }
    .score { display: flex; align-items: center; gap: 14px; margin-top: 14px; }
    .num { font: 700 44px/1 var(--font-display); color: var(--navy-900); }
    .num small { font-size: 16px; color: var(--ink-faint); margin-left: 2px; }
    .num.ok { color: var(--st-ok); } .num.bad { color: var(--st-both); } .num.warn { color: var(--st-freq); }
    .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    .list li { display: flex; gap: 10px; align-items: flex-start; background: var(--blue-50); border-radius: 8px; padding: 8px 10px; }
    .list strong { display: block; } .list span { color: var(--ink-soft); font-size: 13px; }
    .pen { color: var(--st-both); min-width: 28px; font-variant-numeric: tabular-nums; }
    dl { display: grid; grid-template-columns: 90px 1fr; gap: 8px 12px; margin: 0; }
    dt { color: var(--ink-soft); font-size: 13px; } dd { margin: 0; } dd small { color: var(--ink-faint); }
    blockquote { margin: 0 0 8px; padding: 8px 12px; border-left: 3px solid var(--blue-400); background: var(--blue-50); }
  `,
})
export class LinkDrawer {
  protected readonly prio = (p: keyof typeof PRIORITY_LABEL) => PRIORITY_LABEL[p].toLowerCase();
  private readonly state = inject(PocStateService);
  protected readonly r = this.state.selected;
  protected readonly tone = computed(() => {
    const s = this.r()?.status;
    return s === 'CONFORME' ? 'ok' : s === 'NON_CONFORME' ? 'bad' : s === 'A_SURVEILLER' ? 'warn' : '';
  });
  protected cat = (c: keyof typeof COMMENT_CATEGORY_LABEL) => COMMENT_CATEGORY_LABEL[c];
  protected pct = (v: number) => Math.round(v * 100);
  protected coord = (la: number | null, lo: number | null) => (la === null || lo === null ? 'Coordonnées absentes' : `${la.toFixed(5)}, ${lo.toFixed(5)}`);
  @HostListener('document:keydown.escape') close() {
    this.state.selectedId.set(null);
  }
}
