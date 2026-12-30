import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FhRapportService, RapportInfo } from '../../services/fh-rapport.service';

@Component({
  selector: 'app-poc-report',
  imports: [DatePipe, DecimalPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Rapports</div>
          <h1>Rapports de conformité</h1>
        </div>
        <a class="btn primary" routerLink="/fh/analyse">Nouvelle confrontation</a>
      </header>

      @if (svc.error()) { <p class="bad" role="alert">{{ svc.error() }}</p> }
      @if (msg()) { <p class="msg" [class.bad]="isErr()" role="status">{{ msg() }}</p> }

      <section class="card">
        <h2>Archives des rapports</h2>
        <ul class="hist">
          @for (r of svc.rapports(); track r.id) {
            <li>
              <div class="grow">
                <strong>{{ r.libelle }}</strong>
                <span class="muted small">Généré par {{ r.ownerName || '—' }} le {{ r.createdAt | date: 'd MMM y, HH:mm' }} · {{ r.fieldFileName }} ↔ {{ r.baseFileName }}</span>
                <span class="muted small">{{ r.controlees | number }} liaisons contrôlées · {{ r.conformes | number }} conformes · {{ r.nonConformes | number }} non conformes · conformité {{ r.tauxConformite | number: '1.0-1' }} %</span>
              </div>
              <button class="btn sm primary" type="button" (click)="download(r)">Télécharger</button>
              @if (svc.canDelete(r)) {
                @if (confirm() === r.id) {
                  <button class="btn sm danger" type="button" (click)="remove(r)">Confirmer</button>
                  <button class="btn sm ghost" type="button" (click)="confirm.set('')">Annuler</button>
                } @else { <button class="btn sm ghost" type="button" (click)="confirm.set(r.id)">Supprimer</button> }
              }
            </li>
          } @empty { <li class="muted">{{ svc.loading() ? 'Chargement…' : 'Aucun rapport archivé. Lancez une confrontation « Conformité base / terrain », puis utilisez « Générer le rapport ».' }}</li> }
        </ul>
      </section>
    </div>
  `,
  styles: `
    h2 { margin-top: 0; } .bad { color: var(--st-both); }
    .msg { background: #e8f7ee; color: #14633a; border-radius: 10px; padding: 9px 12px; font-weight: 600; } .msg.bad { background: #fdeaea; color: #8a1c1c; }
    .hist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    .hist li { display: flex; gap: 10px; align-items: center; padding: 12px 14px; background: var(--blue-50); border-radius: 10px; flex-wrap: wrap; }
    .hist strong { display: block; } .hist .small { display: block; } .grow { flex: 1; min-width: 260px; }
    .danger { background: #c62828; color: #fff; border-color: #c62828; }
  `,
})
export class PocReportPage {
  protected readonly svc = inject(FhRapportService);
  protected readonly msg = signal('');
  protected readonly isErr = signal(false);
  protected readonly confirm = signal('');

  protected async download(r: RapportInfo) {
    try { await this.svc.download(r); } catch (e) { this.isErr.set(true); this.msg.set(e instanceof Error ? e.message : 'Téléchargement impossible.'); }
  }
  protected async remove(r: RapportInfo) {
    try { await this.svc.remove(r); this.confirm.set(''); this.isErr.set(false); this.msg.set('Rapport supprimé.'); }
    catch (e) { this.isErr.set(true); this.msg.set(e instanceof Error ? e.message : 'Suppression impossible.'); }
  }
}
