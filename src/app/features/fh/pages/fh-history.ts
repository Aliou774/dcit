import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ConfTabs } from '../components/conf-tabs';
import { DatePipe, DecimalPipe } from '@angular/common';
import { Router } from '@angular/router';
import { FhCloudService, SavedAnalysisInfo } from '../services/fh-cloud.service';
import { FhStateService } from '../services/fh-state.service';

@Component({
  selector: 'app-fh-history',
  imports: [ConfTabs, DatePipe, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <app-conf-tabs />
          <h1>Historique des analyses</h1>
          <p>Analyses enregistrées, de la plus récente à la plus ancienne.</p>
        </div>
      </header>

      @if (!cloud.enabled) {
        <div class="card empty">
          <h2>Historique indisponible en mode local</h2>
          <p class="muted">Renseignez la configuration Firebase dans <code>src/environments/environment.ts</code> pour enregistrer et retrouver vos analyses.</p>
        </div>
      } @else if (loading()) {
        <div class="card empty"><p class="muted">Chargement…</p></div>
      } @else if (error()) {
        <div class="card empty"><p class="err" role="alert">{{ error() }}</p><button class="btn" type="button" (click)="refresh()">Réessayer</button></div>
      } @else if (!items().length) {
        <div class="card empty"><h2>Aucune analyse enregistrée</h2><p class="muted">Lancez une analyse : elle apparaîtra ici automatiquement.</p></div>
      } @else {
        <ul class="list">
          @for (it of items(); track it.id) {
            <li class="card item">
              <div class="grow">
                <strong>{{ it.createdAt | date: 'd MMMM y, HH:mm' }}</strong>
                <p class="muted small">Base : {{ it.baseFileName }} · Terrain : {{ it.fieldFileName }}</p>
              </div>
              <dl>
                <div><dt>Contrôlées</dt><dd>{{ it.summary.controlees | number }}</dd></div>
                <div><dt>Conformes</dt><dd class="ok">{{ it.summary.conformes | number }}</dd></div>
                <div><dt>Non conformes</dt><dd class="bad">{{ it.summary.nonConformes | number }}</dd></div>
                <div><dt>Non trouvées</dt><dd>{{ it.summary.nonTrouvees | number }}</dd></div>
              </dl>
              <div class="row">
                <button class="btn sm primary" type="button" (click)="open(it)" [disabled]="busyId() === it.id">Ouvrir</button>
                <button class="btn sm" type="button" (click)="remove(it)" [disabled]="busyId() === it.id">Supprimer</button>
              </div>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    .empty { text-align: center; padding: 40px 20px; display: flex; flex-direction: column; gap: 10px; align-items: center; }
    .err { color: var(--st-both); }
    .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
    .item { display: flex; flex-wrap: wrap; align-items: center; gap: 16px 28px; }
    dl { display: flex; gap: 22px; margin: 0; }
    dt { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-faint); font-weight: 600; }
    dd { margin: 0; font: 700 20px var(--font-display); font-variant-numeric: tabular-nums; }
    dd.ok { color: var(--st-ok); }
    dd.bad { color: var(--st-both); }
    code { background: var(--blue-50); padding: 1px 5px; border-radius: 4px; }
  `,
})
export class FhHistoryPage {
  protected readonly cloud = inject(FhCloudService);
  private readonly state = inject(FhStateService);
  private readonly router = inject(Router);

  protected readonly items = signal<SavedAnalysisInfo[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly busyId = signal('');

  constructor() {
    void this.refresh();
  }

  protected async refresh(): Promise<void> {
    if (!this.cloud.enabled) return;
    this.loading.set(true);
    this.error.set('');
    try {
      this.items.set(await this.cloud.list());
    } catch (e) {
      this.error.set(e instanceof Error && e.message ? e.message : 'Impossible de charger l’historique. Vérifiez votre connexion et les règles Firestore.');
    } finally {
      this.loading.set(false);
    }
  }

  protected async open(it: SavedAnalysisInfo): Promise<void> {
    this.busyId.set(it.id);
    try {
      this.state.open(await this.cloud.load(it.id), it.id);
      await this.router.navigateByUrl('/fh/resultats');
    } catch {
      this.error.set('Impossible d’ouvrir cette analyse.');
    } finally {
      this.busyId.set('');
    }
  }

  protected async remove(it: SavedAnalysisInfo): Promise<void> {
    this.busyId.set(it.id);
    try {
      await this.cloud.remove(it.id);
      this.items.update((list) => list.filter((x) => x.id !== it.id));
    } catch {
      this.error.set('Suppression impossible.');
    } finally {
      this.busyId.set('');
    }
  }
}
