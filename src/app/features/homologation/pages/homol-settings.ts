import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { BackLink } from '../../fh/poc/components/back-link';
import { LlmConfig } from '../ai/llm-config';
import { DEFAULT_HOMOL_CONFIG, HomolConfig } from '../models';
import { HomolStateService } from '../services/homol-state.service';

@Component({
  selector: 'app-homol-settings',
  imports: [BackLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div><app-back-link to="/homologation/tableau-de-bord" /><h1>Paramètres</h1><p>Pièces exigées, tolérances, pondération et seuils de risque.</p></div>
        <div class="row">
          <button class="btn" type="button" (click)="defaults()">Valeurs par défaut</button>
          @if (editing()) { <button class="btn" type="button" (click)="cancel()">Annuler</button><button class="btn primary" type="button" (click)="validate()">Valider</button> }
          @else { <button class="btn primary" type="button" (click)="edit()">Modifier</button> }
        </div>
      </header>
      @if (msg()) { <p class="ok" role="status">{{ msg() }}</p> }
      <div class="grid cfg">
        <section class="card"><h2>Pièces exigées</h2>
          @for (p of pieces; track p.k) { <label class="chk"><input type="checkbox" [checked]="d().required[p.k]" [disabled]="!editing()" (change)="req(p.k)" /> {{ p.l }}</label> }
          <label class="chk"><input type="checkbox" [checked]="d().signatureRequired" [disabled]="!editing()" (change)="sig()" /> Signature du formulaire exigée</label></section>
        <section class="card"><h2>Contrôles actifs</h2>
          @for (p of ctl; track p.k) { <label class="chk"><input type="checkbox" [checked]="d().enabled[p.k]" [disabled]="!editing()" (change)="en(p.k)" /> {{ p.l }}</label> }</section>
        <section class="card"><h2>Tolérances</h2>
          @for (x of tol; track x.path) { <div class="wrow"><label [for]="x.path">{{ x.l }}</label><input class="input num" type="number" min="0" step="any" [id]="x.path" [value]="get(x.path)" [disabled]="!editing()" (change)="set(x.path, $event)" /><span class="muted small">{{ x.u }}</span></div> }</section>
        <section class="card"><h2>Pondération et seuils de risque</h2>
          @for (x of wt; track x.path) { <div class="wrow"><label [for]="x.path">{{ x.l }}</label><input class="input num" type="number" min="0" max="100" [id]="x.path" [value]="get(x.path)" [disabled]="!editing()" (change)="set(x.path, $event)" /><span class="muted small">{{ x.u }}</span></div> }</section>
      </div>

      <section class="card ai">
        <h2>Extraction par IA (optionnelle)</h2>
        <p class="muted small">Un modèle de langage (Claude) lit les documents et remplit l'annexe ; chaque valeur est ensuite revérifiée dans le texte source, et celles qui n'y figurent pas sont écartées. Sans IA, l'extraction par règles reste active.</p>
        <p class="warnbox">Le texte des documents importés est envoyé à l'API Anthropic. Obtenez l'accord de la direction (DCIT) avant de l'activer sur des dossiers confidentiels. La clé est conservée dans ce navigateur uniquement ; en production, passez par un serveur relais interne.</p>
        <label class="chk"><input type="checkbox" [checked]="ai().enabled" (change)="aiSet('enabled', !ai().enabled)" /> Activer l'extraction par IA à l'import</label>
        <div class="wrow2"><label for="ak">Clé API</label><input id="ak" class="input" type="password" autocomplete="off" [value]="ai().apiKey" (change)="aiSet('apiKey', $any($event.target).value)" placeholder="sk-ant-…" /></div>
        <div class="wrow2"><label for="am">Modèle</label><input id="am" class="input" type="text" [value]="ai().model" (change)="aiSet('model', $any($event.target).value)" /></div>
        <div class="wrow2"><label for="ae">Adresse de l'API</label><input id="ae" class="input" type="text" [value]="ai().endpoint" (change)="aiSet('endpoint', $any($event.target).value)" /></div>
        @if (state.aiReady()) { <p class="okline">IA prête : elle s'exécutera à chaque import.</p> }
      </section>
    </div>
  `,
  styles: `
    .ok { background: var(--st-ok-bg); color: var(--st-ok); font-weight: 700; padding: 10px 14px; border-radius: 12px; }
    .input:disabled { background: var(--blue-50); color: var(--ink); opacity: 1; border-color: transparent; }
    .cfg { grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); } h2 { margin-top: 0; } section.card { min-width: 0; }
    .wrow { display: grid; grid-template-columns: 1fr 100px 60px; gap: 10px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--line); } .num { text-align: right; }
    .ai { margin-top: 16px; } .wrow2 { display: grid; grid-template-columns: 160px 1fr; gap: 10px; align-items: center; padding: 6px 0; } .warnbox { background: var(--st-freq-bg, #fef3c7); padding: 10px 14px; border-radius: 12px; font-size: 13px; } .okline { color: var(--st-ok); font-weight: 600; }
    .chk { display: flex; gap: 8px; align-items: center; padding: 6px 0; cursor: pointer; }
  `,
})
export class HomolSettingsPage {
  protected readonly state = inject(HomolStateService);
  protected readonly ai = this.state.llm;
  protected aiSet<K extends keyof LlmConfig>(k: K, v: LlmConfig[K]) { this.state.saveLlm({ ...this.state.llm(), [k]: typeof v === 'string' ? v.trim() : v }); }
  protected readonly editing = signal(false);
  protected readonly msg = signal('');
  protected readonly draft = signal<HomolConfig>(structuredClone(this.state.config()));
  protected readonly d = () => (this.editing() ? this.draft() : this.state.config());
  protected readonly pieces = [{ k: 'formulaire', l: "Formulaire d'homologation" }, { k: 'fiche', l: 'Fiche technique' }, { k: 'certificat', l: 'Certificat international' }, { k: 'rapport', l: 'Rapport de test' }] as const;
  protected readonly ctl = [{ k: 'coherence', l: 'Cohérence entre documents' }, { k: 'dates', l: 'Dates (validité des certificats)' }, { k: 'doublons', l: 'Détection des doublons' }] as const;
  protected readonly tol = [
    { path: 'expiryWarnDays', l: 'Alerte avant expiration du certificat', u: 'jours' },
    { path: 'powerToleranceDb', l: 'Écart de puissance toléré', u: 'dB' },
    { path: 'fuzzyDistance', l: 'Référence « proche » : caractères de différence', u: '' },
  ];
  protected readonly wt = [
    { path: 'weights.critique', l: 'Poids alerte critique', u: 'pts' }, { path: 'weights.rouge', l: 'Poids alerte rouge', u: 'pts' },
    { path: 'weights.doublon', l: 'Poids doublon', u: 'pts' }, { path: 'weights.orange', l: 'Poids « à vérifier »', u: 'pts' },
    { path: 'thresholds.critique', l: 'Seuil risque critique', u: 'score' }, { path: 'thresholds.eleve', l: 'Seuil risque élevé', u: 'score' }, { path: 'thresholds.moyen', l: 'Seuil risque moyen', u: 'score' },
  ];
  protected get(path: string): number { return path.split('.').reduce((o: any, k) => o?.[k], this.d()) as number; }
  protected set(path: string, e: Event) {
    const v = Number((e.target as HTMLInputElement).value);
    if (!Number.isFinite(v) || v < 0) return;
    this.draft.update((c) => { const n = structuredClone(c) as any; const ks = path.split('.'); const last = ks.pop()!; ks.reduce((o, k) => o[k], n)[last] = v; return n; });
  }
  protected req(k: 'formulaire' | 'fiche' | 'certificat' | 'rapport') { this.draft.update((c) => ({ ...c, required: { ...c.required, [k]: !c.required[k] } })); }
  protected en(k: 'coherence' | 'dates' | 'doublons') { this.draft.update((c) => ({ ...c, enabled: { ...c.enabled, [k]: !c.enabled[k] } })); }
  protected sig() { this.draft.update((c) => ({ ...c, signatureRequired: !c.signatureRequired })); }
  protected edit() { this.draft.set(structuredClone(this.state.config())); this.msg.set(''); this.editing.set(true); }
  protected cancel() { this.editing.set(false); }
  protected validate() { this.state.saveConfig(this.draft()); this.editing.set(false); this.msg.set('Paramètres enregistrés : l’analyse est recalculée.'); }
  protected defaults() { this.state.resetConfig(); this.draft.set(structuredClone(DEFAULT_HOMOL_CONFIG)); this.editing.set(false); this.msg.set('Valeurs par défaut rétablies.'); }
}
