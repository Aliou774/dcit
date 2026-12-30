import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, signal, untracked } from '@angular/core';
import { OpBadge } from '../../../../core/op-badge';
import { PocResult, PocStatus, PocStatusMeta } from '../poc.models';
import { PocStateService } from '../services/poc-state.service';
import { ScoreBadge } from './score-badge';

const RANK: Record<PocStatus, number> = { CONFORME: 0, ACCEPTABLE: 1, A_SURVEILLER: 2, NON_CONFORME: 3 };

interface SiteLink {
  r: PocResult;
  /** Rôle du site sélectionné dans la liaison : émetteur (A) ou récepteur (B). */
  role: 'A' | 'B';
  otherId: string;
  otherName: string;
  otherLat: number | null;
  otherLon: number | null;
}

interface SiteView {
  id: string;
  name: string;
  region: string;
  lat: number | null;
  lon: number | null;
  links: SiteLink[];
  counts: { tone: string; label: string; n: number }[];
}

/** Panneau d'un site de la carte : toutes les liaisons qui le touchent, en blocs déroulants. */
@Component({
  selector: 'app-site-drawer',
  imports: [OpBadge, ScoreBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (s(); as s) {
      <aside class="panel" role="complementary" [attr.aria-label]="'Liaisons du site ' + s.id">
        <header>
          <div>
            <div class="eyebrow">Site</div>
            <h2>{{ s.id }}</h2>
            <p class="muted small">{{ s.name || 'Nom non renseigné' }}@if (s.region) { · {{ s.region }} }</p>
            <p class="muted small">{{ coord(s.lat, s.lon) }}</p>
          </div>
          <button class="btn ghost sm" type="button" (click)="close()" aria-label="Fermer">✕</button>
        </header>

        <div class="sum">
          <div class="count"><b>{{ s.links.length }}</b> liaison{{ s.links.length > 1 ? 's' : '' }}</div>
          <div class="chips">
            @for (c of s.counts; track c.tone) { <span class="badge" [class]="c.tone">{{ c.n }} {{ c.label.toLowerCase() }}</span> }
          </div>
        </div>

        <div class="bar">
          <h3>Sites reliés</h3>
          @if (s.links.length > 1) {
            <button class="lnk" type="button" (click)="toggleAll(s)">{{ allOpen(s) ? 'Tout replier' : 'Tout déplier' }}</button>
          }
        </div>

        <ul class="acc">
          @for (l of s.links; track l.r.id) {
            <li [class.open]="isOpen(l.r.id)">
              <button type="button" class="head" [attr.aria-expanded]="isOpen(l.r.id)" [attr.aria-controls]="'lk-' + l.r.id" (click)="toggle(l.r.id)">
                <svg class="chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <span class="who"><b>{{ l.otherId }}</b><small>{{ l.otherName || 'Nom non renseigné' }}</small></span>
                <span class="km">{{ l.r.distanceKm === null ? '—' : l.r.distanceKm + ' km' }}</span>
                <app-score-badge [status]="l.r.status" [score]="l.r.score" />
              </button>
              @if (isOpen(l.r.id)) {
                <div class="body" [id]="'lk-' + l.r.id">
                  <dl>
                    <dt>Liaison</dt><dd>{{ l.r.id }}</dd>
                    <dt>Sens</dt><dd>{{ l.role === 'A' ? s.id + ' → ' + l.otherId : l.otherId + ' → ' + s.id }}</dd>
                    <dt>Opérateur</dt><dd>@if (l.r.operator) { <op-badge [op]="l.r.operator" /> } @else { Non renseigné }</dd>
                    <dt>Fréquences</dt><dd>Tx {{ l.r.tx || '—' }} MHz · Rx {{ l.r.rx || '—' }} MHz{{ l.r.pol ? ' · pol. ' + l.r.pol : '' }}</dd>
                    <dt>Distance</dt><dd>{{ l.r.distanceKm === null ? 'Non calculable' : l.r.distanceKm + ' km' }}</dd>
                    <dt>Site distant</dt><dd>{{ l.otherId }}{{ l.otherName ? ' · ' + l.otherName : '' }}<br><small>{{ coord(l.otherLat, l.otherLon) }}</small></dd>
                    <dt>Source</dt><dd>{{ l.r.fileName }}, ligne {{ l.r.row }}</dd>
                  </dl>
                  @if (l.r.penalties.length) {
                    <ul class="pens">
                      @for (p of l.r.penalties.slice(0, 3); track p.code + p.label) { <li><b>−{{ p.points }}</b> {{ p.label }}</li> }
                      @if (l.r.penalties.length > 3) { <li class="more">+ {{ l.r.penalties.length - 3 }} autre{{ l.r.penalties.length - 3 > 1 ? 's' : '' }} pénalité{{ l.r.penalties.length - 3 > 1 ? 's' : '' }}</li> }
                    </ul>
                  }
                  <button class="btn sm" type="button" (click)="detail(l.r.id)">Détail complet de la liaison</button>
                </div>
              }
            </li>
          }
        </ul>
      </aside>
    }
  `,
  styles: `
    .panel { position: fixed; top: 0; right: 0; bottom: 0; width: min(460px, 100vw); background: var(--surface); z-index: 39; overflow-y: auto;
      padding: 22px 22px 40px; box-shadow: -12px 0 40px rgba(6, 22, 48, 0.22); border-left: 1px solid var(--line); }
    header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
    h2 { margin: 2px 0 4px; font-size: 22px; }
    p { margin: 0; }
    .sum { margin-top: 16px; padding: 12px 14px; background: var(--blue-50); border-radius: 10px; display: flex; flex-direction: column; gap: 8px; }
    .count { font-size: 14px; color: var(--ink-soft); } .count b { font: 700 22px/1 var(--font-display); color: var(--navy-900); margin-right: 4px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .bar { display: flex; justify-content: space-between; align-items: baseline; margin: 20px 0 8px; }
    h3 { margin: 0; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--ink-soft); }
    .lnk { border: 0; background: none; padding: 0; cursor: pointer; font: inherit; font-size: 13px; font-weight: 600; color: var(--navy-800); }
    .lnk:hover { text-decoration: underline; }
    .acc { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    .acc > li { border: 1px solid var(--line); border-radius: 10px; background: var(--surface); overflow: hidden; }
    .acc > li.open { border-color: var(--blue-400); box-shadow: 0 2px 10px rgba(6, 22, 48, 0.08); }
    .head { width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 0; background: none; cursor: pointer; font: inherit; text-align: left; color: inherit; }
    .head:hover { background: var(--blue-50); }
    .head:focus-visible { outline: 2px solid var(--blue-400); outline-offset: -2px; }
    .chev { flex: none; color: var(--ink-soft); transition: transform 0.15s ease; }
    .open .chev { transform: rotate(90deg); }
    .who { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .who b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .who small { color: var(--ink-faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .km { color: var(--ink-soft); font-size: 13px; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .body { padding: 4px 14px 14px 38px; border-top: 1px solid var(--line); }
    dl { display: grid; grid-template-columns: 92px 1fr; gap: 8px 12px; margin: 12px 0; }
    dt { color: var(--ink-soft); font-size: 13px; } dd { margin: 0; min-width: 0; overflow-wrap: anywhere; } dd small { color: var(--ink-faint); }
    .pens { list-style: none; margin: 0 0 12px; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--ink-soft); }
    .pens b { color: var(--st-both); font-variant-numeric: tabular-nums; margin-right: 4px; }
    .pens .more { color: var(--ink-faint); }
    @media (prefers-reduced-motion: reduce) { .chev { transition: none; } }
  `,
})
export class SiteDrawer {
  private readonly state = inject(PocStateService);
  private readonly open = signal<ReadonlySet<string>>(new Set());

  protected readonly s = computed<SiteView | null>(() => {
    const id = this.state.selectedSiteId();
    const results = this.state.analysis()?.results;
    if (!id || !results) return null;
    const links: SiteLink[] = [];
    let name = '';
    let region = '';
    let lat: number | null = null;
    let lon: number | null = null;
    for (const r of results) {
      const isA = r.siteIdA === id;
      if (!isA && r.siteIdB !== id) continue;
      const own = isA ? { n: r.nomA, la: r.latA, lo: r.lonA } : { n: r.nomB, la: r.latB, lo: r.lonB };
      name ||= own.n;
      region ||= r.region;
      if (lat === null && own.la !== null && own.lo !== null) { lat = own.la; lon = own.lo; }
      links.push(isA
        ? { r, role: 'A', otherId: r.siteIdB, otherName: r.nomB, otherLat: r.latB, otherLon: r.lonB }
        : { r, role: 'B', otherId: r.siteIdA, otherName: r.nomA, otherLat: r.latA, otherLon: r.lonA });
    }
    if (!links.length) return null;
    links.sort((a, b) => RANK[b.r.status] - RANK[a.r.status] || a.otherId.localeCompare(b.otherId, 'fr', { numeric: true }));
    const counts = (Object.keys(RANK) as PocStatus[])
      .sort((a, b) => RANK[b] - RANK[a])
      .map((st) => ({ tone: PocStatusMeta[st].tone, label: PocStatusMeta[st].label, n: links.filter((l) => l.r.status === st).length }))
      .filter((c) => c.n > 0);
    return { id, name, region, lat, lon, links, counts };
  });

  constructor() {
    // À chaque nouveau site : tout replié, sauf s'il n'a qu'une liaison.
    effect(() => {
      const v = this.s();
      untracked(() => this.open.set(new Set(v && v.links.length === 1 ? [v.links[0].r.id] : [])));
    });
  }

  protected isOpen = (id: string) => this.open().has(id);
  protected toggle(id: string) {
    this.open.update((o) => {
      const n = new Set(o);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  }
  protected allOpen = (s: SiteView) => s.links.every((l) => this.open().has(l.r.id));
  protected toggleAll(s: SiteView) {
    this.open.set(this.allOpen(s) ? new Set() : new Set(s.links.map((l) => l.r.id)));
  }
  protected detail(id: string) {
    this.state.selectedId.set(id);
  }
  protected coord = (la: number | null, lo: number | null) => (la === null || lo === null ? 'Coordonnées absentes' : `${la.toFixed(5)}, ${lo.toFixed(5)}`);

  /** Échap ferme d'abord le détail d'une liaison (traité par son propre panneau), puis ce panneau. */
  @HostListener('document:keydown.escape') onEscape() {
    if (!this.state.selectedId()) this.close();
  }
  close() {
    this.state.selectedSiteId.set(null);
  }
}
