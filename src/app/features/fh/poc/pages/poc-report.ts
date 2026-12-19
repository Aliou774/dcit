import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { Router } from '@angular/router';
import { downloadPocReport } from '../io/poc-export';
import { downloadPocDocx } from '../io/poc-docx';
import { PocAnalysis } from '../poc.models';
import { PocCloudService, SavedPocInfo } from '../services/poc-cloud.service';
import { PocStateService } from '../services/poc-state.service';
import { PocEmpty } from './poc-empty';

@Component({
  selector: 'app-poc-report',
  imports: [DatePipe, DecimalPipe, PocEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Rapports</div>
          <h1>Rapport et archives</h1>
          <p>Exportez le rapport complet au format Excel et archivez l’analyse pour la retrouver plus tard.</p>
        </div>
      </header>

      @if (a(); as a) {
        <section class="card">
          <h2>Rapport de l’analyse du {{ a.createdAt | date: 'd MMMM y, HH:mm' }}</h2>
          <p>
            {{ a.summary.liaisons | number }} liaisons de {{ a.summary.operateurs || 1 }} opérateur(s) ont été contrôlées. Le score moyen est de <b>{{ a.summary.scoreMoyen | number: '1.0-1' }}/100</b> ;
            <b>{{ a.summary.parStatut.CONFORME }}</b> liaisons sont conformes et <b>{{ a.summary.parStatut.NON_CONFORME + a.summary.parStatut.A_SURVEILLER }}</b> sont à surveiller ou non conformes.
            {{ a.summary.alertes }} alertes ont été levées, dont {{ a.summary.alertesCritiques }} critiques :
            {{ a.summary.doublonsConfirmes + a.summary.doublonsProbables }} doublon(s) et {{ a.summary.commentairesCritiques }} commentaire(s) critique(s).
          </p>
          @if (a.systemicMissing.length) {
            <p class="warn"><b>Limites :</b> {{ a.systemicMissing.join(', ') }} absent(s) de tout le fichier. Les contrôles correspondants ne sont pas exécutables avec ces données.</p>
          }
          <div class="row">
            <button class="btn primary" type="button" (click)="word(a)">Télécharger le rapport Word</button>
            <button class="btn" type="button" (click)="export(a)">Télécharger le rapport Excel</button>
            @if (cloud.enabled && !state.snapshot()) {
              <input class="input title" type="text" placeholder="Titre de l’archive" [value]="title()" (input)="title.set($any($event.target).value)" aria-label="Titre de l’archive" />
              <button class="btn" type="button" [disabled]="saving() || archived(a)" (click)="save(a)">{{ saving() ? 'Archivage…' : archived(a) ? 'Déjà archivée' : 'Archiver' }}</button>
            }
          </div>
          @if (msg()) { <p role="status" [class.bad]="bad()">{{ msg() }}</p> }
          @if (!cloud.enabled) { <p class="muted small">Mode local : l’archivage dans Firebase s’active dès que la configuration Firebase est renseignée.</p> }
        </section>
      } @else { <app-poc-empty /> }

      @if (cloud.enabled) {
        <section class="card">
          <header class="row"><h2 class="grow">Analyses archivées</h2><button class="btn sm" type="button" (click)="refresh()">Actualiser</button></header>
          @if (listError()) { <p class="bad">{{ listError() }}</p> }
          <ul class="hist">
            @for (h of history(); track h.id) {
              <li>
                <div class="grow"><strong>{{ h.title }}</strong><span class="muted small">Archivé par {{ h.ownerName }} · {{ h.createdAt | date: 'd MMM y, HH:mm' }} · {{ h.summary.liaisons }} liaisons · score {{ h.summary.scoreMoyen }}</span></div>
                <button class="btn sm" type="button" (click)="open(h)">Ouvrir</button>
                @if (h.uid === cloud.currentUid) { <button class="btn ghost sm" type="button" (click)="remove(h)">Supprimer</button> }
              </li>
            } @empty { <li class="muted">Aucune analyse archivée.</li> }
          </ul>
        </section>
      }
    </div>
  `,
  styles: `
    .card + .card { margin-top: 16px; } h2 { margin-top: 0; } .row { flex-wrap: wrap; }
    .title { max-width: 260px; } .warn { background: var(--st-lb-bg); padding: 8px 12px; border-radius: 8px; } .bad { color: var(--st-both); }
    .hist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    .hist li { display: flex; gap: 10px; align-items: center; padding: 10px 12px; background: var(--blue-50); border-radius: 8px; flex-wrap: wrap; }
    .hist strong { display: block; }
  `,
})
export class PocReportPage {
  protected readonly state = inject(PocStateService);
  protected readonly cloud = inject(PocCloudService);
  private readonly router = inject(Router);
  protected readonly a = this.state.analysis;
  protected readonly title = signal('');
  protected readonly saving = signal(false);
  protected readonly msg = signal('');
  protected readonly bad = signal(false);
  protected readonly history = signal<SavedPocInfo[]>([]);
  protected readonly listError = signal('');

  constructor() {
    if (this.cloud.enabled) void this.refresh();
  }
  /** Cette analyse (même exécution) a déjà été archivée par l'utilisateur : évite les doublons. */
  protected archived(a: PocAnalysis): boolean {
    const me = this.cloud.currentUid;
    return this.history().some((h) => h.uid === me && h.runAt === a.createdAt);
  }
  protected word(a: PocAnalysis) { void downloadPocDocx(a); }
  protected export(a: PocAnalysis) {
    downloadPocReport(a);
  }
  protected async save(a: PocAnalysis) {
    if (this.saving() || this.archived(a)) return;
    this.saving.set(true);
    this.msg.set('');
    try {
      await this.cloud.save(a, this.title().trim() || `Analyse du ${new Date(a.createdAt).toLocaleDateString('fr-FR')}`);
      this.bad.set(false);
      this.msg.set('✓ Analyse archivée.');
      await this.refresh();
    } catch (e) {
      this.bad.set(true);
      this.msg.set(e instanceof Error ? e.message : 'Archivage impossible.');
    } finally {
      this.saving.set(false);
    }
  }
  protected async refresh() {
    try {
      this.listError.set('');
      this.history.set(await this.cloud.list());
    } catch (e) {
      this.listError.set(e instanceof Error ? e.message : 'Lecture de l’historique impossible.');
    }
  }
  protected async open(h: SavedPocInfo) {
    try {
      this.state.openSnapshot(await this.cloud.load(h.id));
      await this.router.navigateByUrl('/fh/tableau-de-bord');
    } catch (e) {
      this.listError.set(e instanceof Error ? e.message : 'Ouverture impossible.');
    }
  }
  protected async remove(h: SavedPocInfo) {
    await this.cloud.remove(h.id);
    await this.refresh();
  }
}
