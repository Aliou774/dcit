import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { AnnexeTable } from '../components/annexe-table';
import { downloadAnnexe } from '../io/annexe-docx';
import { downloadCertificat } from '../io/certificat-docx';
import { BackLink } from '../../fh/poc/components/back-link';
import { fmtDate } from '../engine/text-utils';
import { downloadSynthese } from '../io/synthese-docx';
import { DOC_KIND_LABEL, FIELD_KEYS, FIELD_LABEL, RISK_LABEL, RISK_TONE, SEVERITY_LABEL, SEVERITY_TONE } from '../models';
import { HomolStateService } from '../services/homol-state.service';

@Component({
  selector: 'app-homol-detail',
  imports: [BackLink, RouterLink, AnnexeTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <app-back-link to="/homologation/dossiers" label="Dossiers" />
      @if (r(); as r) {
        <header class="page-head">
          <div><div class="eyebrow">Fiche de synthèse · {{ r.id }}</div><h1>{{ r.name }}</h1><p>{{ r.summary }}</p></div>
          <div class="row"><span class="badge big" [class]="tone(r.risk)">Risque {{ label(r.risk) }} · {{ r.riskScore }}/100</span></div>
        </header>

        <section class="card actions">
          <div class="grow">
            @if (state.isSaved(r)) { <span class="badge ok">Enregistré dans le registre</span> <span class="muted small">Cliquer sur « Mettre à jour » remplace l'enregistrement existant.</span> }
            @else { <span class="muted">Une fois l'annexe vérifiée, enregistrez l'équipement dans le registre (base Firestore).</span> }
            @if (state.saveError()) { <p class="error" role="alert">{{ state.saveError() }}</p> }
            @if (justSaved()) { <p class="okmsg" role="status">Équipement enregistré dans le registre@if (state.savedFor(r)?.numeroCertificat; as n) { — certificat d’agrément n° <b>{{ n }}</b> }.</p> }
          </div>
          <button class="btn primary" type="button" [disabled]="state.saving() === r.id" (click)="save(r)">{{ state.saving() === r.id ? 'Enregistrement…' : state.isSaved(r) ? 'Mettre à jour' : 'Enregistrer' }}</button>
          @if (state.aiReady()) { <button class="btn" type="button" [disabled]="!!state.aiStatus()[r.id]" (click)="state.runAi(r.id)">{{ state.aiResults()[r.id] ? 'Relancer l’IA' : 'Analyser avec l’IA' }}</button> }
          <button class="btn" type="button" (click)="annexeWord()">Générer le Word (Homologation)</button>
          <button class="btn" type="button" (click)="certWord()">Certificat d’agrément (Word)</button>
          <button class="btn" type="button" (click)="word()">Fiche de synthèse (Word)</button>
        </section>

        @if (homologue(); as h) {
          <section class="card homol" role="status"><strong>Cet équipement est déjà homologué.</strong>
            <p>{{ h.detail }} Il figure au registre sous « {{ h.with }} ». Vérifiez la décision existante avant d'instruire une nouvelle demande.</p></section>
        }
        @if (r.documents.length === 1) {
          <p class="muted small">Dossier d'un seul document : seules les informations contenues dans ce fichier sont présentées ; les rubriques absentes sont indiquées « Non trouvé ».</p>
        }
        <section class="card sec"><h2>Synthèse du dossier — informations extraites</h2>
          <p class="muted small">Informations relevées dans les documents importés ; la colonne de droite indique le document d'origine.</p>
          @if (state.aiStatus()[r.id]; as st) { <p [class]="st.state === 'error' ? 'error' : 'muted small'">{{ st.msg }}</p> }
          @if (state.aiResults()[r.id]; as ai) {
            <p class="muted small"><span class="badge ok">IA</span> Les valeurs marquées « IA » ont été lues par le modèle puis vérifiées dans le texte des documents.</p>
            @if (ai.rejected.length) { <p class="small warn">Écartées (introuvables dans les documents) : {{ ai.rejected.join(' ; ') }}</p> }
            @if (ai.remarks) { <p class="small">Remarque de l'IA : {{ ai.remarks }}</p> }
          }
          @if (state.localResults()[r.id]; as lm) { <p class="muted small"><span class="badge freq">Modèle local</span> {{ lm.count }} rubrique(s) proposée(s) par le modèle entraîné pour ARTP (gratuit, exécuté dans votre navigateur) ; à vérifier.</p> }
          <div class="row"><button class="btn sm" type="button" (click)="toggleEdit(r)">{{ editing() ? 'Fermer la correction' : 'Corriger les valeurs' }}</button>
            @if (state.edits()[r.id]) { <button class="btn ghost sm" type="button" (click)="state.setEdit(r.id, null)">Annuler mes corrections</button> }</div>
          @if (editing()) {
            <div class="edit">
              @for (f of editFields; track f.k) {
                <label>{{ f.l }}<input class="input" type="text" [value]="draft()[f.k]" (input)="setDraft(f.k, $any($event.target).value)" /></label>
              }
              <div class="row"><button class="btn primary sm" type="button" (click)="applyEdit(r)">Appliquer</button></div>
            </div>
          }
          @if (r.annexe.divergences?.length) {
            <div class="diverg" role="status"><strong>Valeurs différentes selon les documents</strong> — la fiche du constructeur est retenue ; à vérifier.
              @for (d of r.annexe.divergences; track d.champ) { <div><b>{{ d.champ }}</b>@for (v of d.valeurs; track v.doc) { <div class="small">{{ v.doc }} : {{ v.valeur }}</div> }</div> }</div>
          }
          <app-annexe-table [a]="r.annexe" [sources]="r.annexe.sources" /></section>

        <div class="grid cols-2 sec">
          <section class="card"><h2>1. Informations générales</h2>
            <table class="data"><tbody>
              @for (k of keys; track k) { <tr><th scope="row">{{ lab[k] }}</th><td>@if (r.fields[k].found) { {{ r.fields[k].value }} } @else { <span class="badge both">Non trouvé</span> }
                @if (r.fields[k].conflict) { <span class="badge freq">Valeurs divergentes</span> }</td></tr> }
              <tr><th scope="row">Numéro de série</th><td>{{ r.serie || '—' }}</td></tr>
              <tr><th scope="row">Demandeur</th><td>{{ r.demandeur || '—' }}</td></tr>
              <tr><th scope="row">Date de la demande</th><td>{{ r.dateDemande ? date(r.dateDemande) : '—' }}</td></tr>
            </tbody></table></section>

          <section class="card"><h2>2. Pièces reçues</h2>
            <table class="data"><tbody>
              @for (p of r.pieces; track p.kind) { <tr><th scope="row">{{ p.label }}</th><td>
                @if (p.present) { <span class="badge ok">Reçue</span> } @else if (p.required) { <span class="badge both">Manquante</span> } @else { <span class="badge neutral">Non fournie</span> }
                <span class="muted small">{{ p.docs.join(', ') }}</span></td></tr> }
            </tbody></table>
            <h3>Documents lus</h3>
            <table class="data"><thead><tr><th>Document</th><th>Pages</th><th>Signature</th></tr></thead><tbody>
              @for (d of r.documents; track d.name) { <tr><td>{{ d.name }}<br><span class="muted small">{{ kinds[d.kind] }}</span></td><td>{{ d.pages }}</td>
                <td>@if (d.scanned) { <span class="badge freq">Illisible</span> } @else { {{ sig[d.signature] }} }</td></tr> }
            </tbody></table></section>
        </div>

        <section class="card sec"><h2>3. Anomalies détectées ({{ r.anomalies.length }})</h2>
          @if (!r.anomalies.length) { <p class="muted">Aucune anomalie détectée par les règles automatiques.</p> }
          @for (x of r.anomalies; track $index) {
            <article class="an"><span class="badge" [class]="stone[x.severity]">{{ slabel[x.severity] }}</span>
              <div><b>{{ x.title }}</b><p>{{ x.message }}</p><p class="muted small">→ {{ x.recommendation }}</p></div></article>
          }</section>

        @if (r.duplicates.length) {
          <section class="card sec"><h2>4. Doublons</h2>
            @for (d of r.duplicates; track $index) { <article class="an"><span class="badge" [class]="d.type === 'PROCHE' ? 'freq' : 'lb'">{{ d.type === 'HOMOLOGUE' ? 'Déjà homologué' : d.type === 'DEMANDE' ? 'Déjà demandé' : 'Proche' }}</span>
              <div><b>{{ d.with }}</b><p>{{ d.detail }}</p></div></article> }</section>
        }

        <section class="card sec"><h2>Valeurs extraites par document</h2>
          <div class="table-wrap"><table class="data"><thead><tr><th>Champ</th><th>Document</th><th>Valeur lue</th></tr></thead><tbody>
            @for (k of keys; track k) { @for (s of r.fields[k].sources; track $index) { <tr><td>{{ lab[k] }}</td><td>{{ s.doc }}</td><td>{{ s.value }}</td></tr> } }
          </tbody></table></div></section>

        <section class="card sec reco"><h2>Recommandations</h2><ul>@for (x of r.recommendations; track $index) { <li>{{ x }}</li> }</ul>
          <p class="muted small">Aide à la décision : l'agent instructeur reste responsable de l'avis. La présence d'une signature est constatée, sa validité n'est pas vérifiée.</p></section>
      } @else {
        <section class="card"><p>Dossier introuvable (les données sont conservées en mémoire pendant la session). <a routerLink="/homologation/import">Réimporter</a></p></section>
      }
    </div>
  `,
  styles: `
    h2 { margin-top: 0; font-size: 17px; } h3 { margin: 16px 0 6px; font-size: 14px; } .sec { margin-top: 16px; }
    table.data th[scope=row] { background: transparent; text-transform: none; letter-spacing: 0; font-size: 13px; text-align: left; width: 38%; color: var(--ink-soft); font-weight: 600; } .grid.cols-2 { grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); } section.card { min-width: 0; }
    .big { font-size: 14px; padding: 8px 14px; } .an { display: flex; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); } .an:last-child { border: none; } .an p { margin: 4px 0 0; } .an .badge { align-self: flex-start; white-space: nowrap; }
    .homol { background: #fff4e5; border: 1px solid #f0b45b; border-left: 6px solid #e08a00; color: #5a3a00; margin-bottom: 14px; } .homol p { margin: 4px 0 0; }
    .edit { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px 16px; margin: 12px 0; padding: 14px; background: var(--blue-50); border-radius: 12px; } .edit label { display: grid; gap: 4px; font-size: 12px; font-weight: 600; color: var(--ink-soft); } .edit .row { grid-column: 1 / -1; }
    .diverg { background: #fff4e5; border: 1px solid #f0b45b; border-radius: 12px; padding: 10px 14px; margin: 10px 0; color: #5a3a00; display: grid; gap: 6px; }
    .warn { color: var(--st-freq, #b45309); font-weight: 600; } .reco li { margin: 6px 0; } .actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 16px; } .error { color: var(--st-both); font-weight: 500; margin: 6px 0 0; } .okmsg { color: var(--st-ok); font-weight: 600; margin: 6px 0 0; }
  `,
})
export class HomolDetailPage {
  protected readonly state = inject(HomolStateService);
  protected readonly justSaved = signal(false);
  protected readonly editing = signal(false);
  protected readonly draft = signal<Record<string, string>>({});
  protected readonly editFields = [
    { k: 'designation', l: 'Désignation' }, { k: 'marque', l: 'Marque' }, { k: 'modele', l: 'Modèle' }, { k: 'constructeur', l: 'Constructeur' }, { k: 'paysConstructeur', l: 'Pays du constructeur' },
    { k: 'espacement', l: 'Espacement des canaux' }, { k: 'modulation', l: 'Modulation' }, { k: 'typeAntenne', l: 'Type d’antenne' }, { k: 'gainAntenne', l: 'Gain d’antenne' }, { k: 'puissance', l: 'Puissance' },
    { k: 'numeroAgrement', l: 'N° d’agrément' }, { k: 'dateDemande', l: 'Date de la demande (AAAA-MM-JJ)' },
    { k: 'd.nom', l: 'Demandeur : nom' }, { k: 'd.fonction', l: 'Demandeur : fonction' }, { k: 'd.societe', l: 'Demandeur : société' }, { k: 'd.adresse', l: 'Demandeur : adresse' }, { k: 'd.email', l: 'Demandeur : e-mail' }, { k: 'd.telephone', l: 'Demandeur : téléphone' },
  ];
  protected toggleEdit(r: NonNullable<ReturnType<typeof this.r>>) {
    if (!this.editing()) {
      const a = r.annexe as any;
      const d: Record<string, string> = {};
      for (const f of this.editFields) d[f.k] = f.k.startsWith('d.') ? a.demandeur[f.k.slice(2)] ?? '' : a[f.k] ?? '';
      this.draft.set(d);
    }
    this.editing.update((v) => !v);
  }
  protected setDraft(k: string, v: string) { this.draft.update((d) => ({ ...d, [k]: v })); }
  protected applyEdit(r: NonNullable<ReturnType<typeof this.r>>) {
    const d = this.draft(); const a = r.annexe as any;
    const patch: any = { demandeur: { nom: '', fonction: '', societe: '', adresse: '', email: '', telephone: '' } };
    for (const f of this.editFields) {
      const v = (d[f.k] ?? '').trim();
      if (f.k.startsWith('d.')) { if (v !== (a.demandeur[f.k.slice(2)] ?? '')) patch.demandeur[f.k.slice(2)] = v; }
      else if (v !== (a[f.k] ?? '')) patch[f.k] = v;
    }
    this.state.setEdit(r.id, { ...(this.state.edits()[r.id] ?? {}), ...patch, demandeur: { ...(this.state.edits()[r.id]?.demandeur ?? {}), ...Object.fromEntries(Object.entries(patch.demandeur).filter(([, v]) => v)) } as any });
    this.editing.set(false);
  }
  private readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('id') ?? '')), { initialValue: '' });
  protected readonly r = computed(() => this.state.result(this.id()));
  protected readonly keys = FIELD_KEYS;
  protected readonly lab = FIELD_LABEL;
  protected readonly kinds = DOC_KIND_LABEL;
  protected readonly stone = SEVERITY_TONE;
  protected readonly slabel = SEVERITY_LABEL;
  protected readonly sig = { PRESENTE: 'Présente', VIDE: 'Cadre vide', ABSENTE: 'Absente', NUMERIQUE: 'Numérique' } as const;
  protected tone = (k: keyof typeof RISK_TONE) => RISK_TONE[k];
  protected label = (k: keyof typeof RISK_LABEL) => RISK_LABEL[k];
  protected date = fmtDate;
  protected word() { const r = this.r(); if (r) downloadSynthese(r); }
  protected homologue() { return this.r()?.duplicates.find((h) => h.type === 'HOMOLOGUE'); }
  protected annexeWord() { const r = this.r(); if (r) void downloadAnnexe(r.annexe, r.documents.map((d) => d.name)); }
  protected certWord() { const r = this.r(); if (!r) return; const rec = this.state.savedFor(r); void downloadCertificat(r.annexe, rec?.numeroCertificat || '………/AG/ER', rec?.dateCertificat ?? ''); }
  protected async save(r: NonNullable<ReturnType<typeof this.r>>) {
    this.justSaved.set(false);
    this.justSaved.set(await this.state.save(r));
  }
}
