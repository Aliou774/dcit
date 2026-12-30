import { Libelle } from '../../../core/libelle.service';
import { OpBadge, OpList } from '../../../core/op-badge';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth.service';
import { DmsInput } from '../../../core/dms-input';
import { SigPad } from '../../interferences/components/sig-pad';
import { exportSaisie } from './fh-saisie-export';
import { importSaisie } from './fh-saisie-import';
import { downloadFichesPdf } from './fh-saisie-pdf';
import { Fiche, LiaisonB, LiaisonKey, OPERATEURS, SUPPORTS, Support, TECHNOS, emptyFiche, emptyLiaison, ficheValide } from './fh-saisie.models';
import { Dossier, FhSaisieService } from './fh-saisie.service';
import { SiteReferenceService } from '../poc/services/site-reference.service';
import { SiteInfo } from '../poc/engine/poc-sites';
import { parseCoordinate } from '../poc/engine/geo';
import { DEFAULT_POC_CONFIG } from '../poc/poc.models';
import { baseSiteKey } from '../engine/site-id';

const dms = (v: number, pos: string, neg: string) => {
  const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60 * 10) / 10;
  return `${d}°${m}'${s}"${v >= 0 ? pos : neg}`;
};

const fmt = (iso: string) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'fiche';

interface FieldDef { k: LiaisonKey; label: string; s: number; num?: boolean; ph?: string }
const FIELDS_B: FieldDef[] = [
  { k: 'siteIdB', label: 'Code du site B', s: 2, ph: 'STL_…' }, { k: 'nomB', label: 'Nom du site B', s: 3 }, { k: 'communeB', label: 'Commune', s: 1 },
  { k: 'tx', label: 'Tx (MHz)', s: 1, num: true }, { k: 'rx', label: 'Rx (MHz)', s: 1, num: true },
  { k: 'debit', label: 'Débit configuré (Mbit/s)', s: 2, num: true }, { k: 'largeurBande', label: 'Largeur de bande (MHz)', s: 2, num: true },
];
const FIELDS_EQ: FieldDef[] = [{ k: 'eqMarque', label: 'Marque', s: 2 }, { k: 'eqModele', label: 'Modèle', s: 2 }, { k: 'eqPuissance', label: 'P (dBm)', s: 1, num: true }];
const FIELDS_AN: FieldDef[] = [
  { k: 'anMarque', label: 'Marque', s: 2 }, { k: 'anModele', label: 'Modèle', s: 2 }, { k: 'anHauteur', label: 'Haut. (m)', s: 1, num: true },
  { k: 'anGain', label: 'Gain (dBi)', s: 1, num: true }, { k: 'anAzimut', label: 'Azimut (°)', s: 1, num: true }, { k: 'anPol', label: 'POL', s: 1, ph: 'H/V' },
];

@Component({
  selector: 'app-fh-saisie',
  imports: [OpBadge, OpList, DmsInput, SigPad],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head">
        <div>
          <div class="eyebrow">Faisceaux hertziens</div>
          <h1>Saisie FH</h1>
        </div>
        <div class="row">
          <button class="btn" type="button" (click)="file.click()">Importer un fichier de compilation</button>
          <input #file type="file" hidden accept=".xlsx,.xlsm,.xls" (change)="pick($event)" />
          <button class="btn" type="button" (click)="newDossier()">Nouveau dossier</button>
        </div>
      </header>

      <div class="state" [class.new]="!active()">
        @if (active(); as d) {
          <span><b>Dossier en cours</b> · commencé le {{ fmt(d.createdAt) }} · {{ d.nbFiches }} fiche(s) · {{ d.nbLiaisons }} liaison(s)@if (d.operateurs.length) { · <op-list [value]="d.operateurs" /> }</span>
        } @else {
          <span><b>Nouveau dossier</b> · la prochaine fiche enregistrée crée un nouveau dossier</span>
        }
      </div>
      @if (svc.error()) { <p class="msg bad" role="alert">{{ svc.error() }}</p> }
      @if (msg()) { <p class="msg" [class.bad]="isErr()" role="status">{{ msg() }}</p> }

      <form class="card fiche" (submit)="$event.preventDefault(); save()">
        <div class="ftitle">
          <h2>{{ editing() ? 'Modification de la fiche' : 'Fiche de contrôle des liaisons FH' }}</h2>
          <span class="ref">R-CONCONF-cir-ENR/05-00</span>
        </div>

        <fieldset>
          <legend>Contrôle</legend>
          <div class="grid">
            <div class="field" style="--s: 2"><label for="f-op">Opérateur <b>*</b></label>
              <select class="select" id="f-op" [value]="opSelect()" (change)="setOp($event)">
                <option value="">— Choisir —</option>
                @for (o of operateurs; track o) { <option [value]="o" [selected]="opSelect() === o">{{ o }}</option> }
                <option value="__autre" [selected]="opSelect() === '__autre'">Autre opérateur…</option>
              </select>@if (f().operateur) { <div class="opprev"><op-badge [op]="f().operateur" /></div> }</div>
            @if (opSelect() === '__autre') {
              <div class="field" style="--s: 2"><label for="f-op2">Nom de l’opérateur</label>
                <input class="input" id="f-op2" [value]="f().operateur" (input)="setF('operateur', val($event))" autocomplete="off" /></div>
            }
            <div class="field" style="--s: 2"><label for="f-reg">Région</label><input class="input" id="f-reg" [value]="f().region" (input)="setF('region', val($event))" autocomplete="off" /></div>
            <div class="field" style="--s: 2"><label for="f-date">Date du contrôle</label><input class="input" type="date" id="f-date" [value]="f().dateControle" (input)="setF('dateControle', val($event))" /></div>
            <div class="field" style="--s: 2"><label for="f-lieu">Fait à</label><input class="input" id="f-lieu" [value]="f().lieu" (input)="setF('lieu', val($event))" autocomplete="off" /></div>
          </div>
        </fieldset>

        <fieldset>
          <legend>Site A — description du site</legend>
          <div class="grid">
            <div class="field" style="--s: 3"><label for="a-nom">Nom du site</label><input class="input" id="a-nom" [value]="f().nomA" (input)="setF('nomA', val($event))" autocomplete="off" /></div>
            <div class="field" style="--s: 3"><label for="a-id">Code du site <b>*</b></label><input class="input" id="a-id" [value]="f().siteIdA" (input)="setF('siteIdA', val($event))" (change)="fillFromRef()" placeholder="STL_…" autocomplete="off" /></div>
            <div class="field" style="--s: 3"><label for="a-adr">Adresse</label><input class="input" id="a-adr" [value]="f().adresse" (input)="setF('adresse', val($event))" autocomplete="off" /></div>
            <div class="field" style="--s: 3"><label for="a-com">Commune</label><input class="input" id="a-com" [value]="f().communeA" (input)="setF('communeA', val($event))" autocomplete="off" /></div>
            <div class="field" style="--s: 2"><label for="a-lon">Longitude</label><input class="input" dms="lon" id="a-lon" [value]="f().longitude" (input)="setF('longitude', val($event))" placeholder="16°57'52&quot;O" autocomplete="off" /></div>
            <div class="field" style="--s: 2"><label for="a-lat">Latitude</label><input class="input" dms="lat" id="a-lat" [value]="f().latitude" (input)="setF('latitude', val($event))" placeholder="14°39'21&quot;N" autocomplete="off" /></div>
            <div class="field" style="--s: 2"><label for="a-asml">AMSL (m)</label><input class="input" id="a-asml" inputmode="decimal" [value]="f().asml" (input)="setF('asml', val($event))" autocomplete="off" /></div>
          </div>
        </fieldset>

        <fieldset>
          <legend>Sites B — liaisons depuis le site A <span class="cnt">{{ f().liaisons.length }}</span></legend>
          @for (l of f().liaisons; track l.id; let i = $index) {
            <article class="liaison">
              <header>
                <b>Site B n° {{ i + 1 }}</b>
                <span class="grow"></span>
                <button class="btn sm ghost" type="button" (click)="dupLiaison(l)" title="Ajoute une ligne identique, par exemple pour une seconde paire de fréquences vers le même site B">Dupliquer</button>
                <button class="btn sm ghost" type="button" (click)="delLiaison(l.id)" [disabled]="f().liaisons.length < 2" [attr.aria-label]="'Retirer le site B ' + (i + 1)">Retirer</button>
              </header>
              <div class="grid">
                @for (d of fieldsB; track d.k) { <div class="field" [style.--s]="d.s"><label [attr.for]="'b' + i + d.k">{{ d.label }}</label>
                  <input class="input" [id]="'b' + i + d.k" [attr.inputmode]="d.num ? 'decimal' : 'text'" [attr.placeholder]="d.ph" [value]="l[d.k]" (input)="setL(l.id, d.k, val($event))" autocomplete="off" /></div> }
              </div>
              <div class="two">
                <div><div class="sub">Caractéristiques de l’équipement</div>
                  <div class="grid" style="--cols: 5">@for (d of fieldsEq; track d.k) { <div class="field" [style.--s]="d.s"><label [attr.for]="'b' + i + d.k">{{ d.label }}</label>
                    <input class="input" [id]="'b' + i + d.k" [attr.inputmode]="d.num ? 'decimal' : 'text'" [value]="l[d.k]" (input)="setL(l.id, d.k, val($event))" autocomplete="off" /></div> }</div></div>
                <div><div class="sub">Caractéristiques de l’antenne</div>
                  <div class="grid" style="--cols: 8">@for (d of fieldsAn; track d.k) { <div class="field" [style.--s]="d.s"><label [attr.for]="'b' + i + d.k">{{ d.label }}</label>
                    <input class="input" [id]="'b' + i + d.k" [attr.inputmode]="d.num ? 'decimal' : 'text'" [attr.placeholder]="d.ph" [value]="l[d.k]" (input)="setL(l.id, d.k, val($event))" autocomplete="off" /></div> }</div></div>
              </div>
            </article>
          }
          <button class="btn" type="button" (click)="addLiaison()">+ Ajouter un site B</button>
        </fieldset>

        <fieldset>
          <legend>Supports, technologies et commentaires</legend>
          <div class="grid">
            <div class="field" style="--s: 3"><label>Autres supports de transmission disponibles</label>
              <div class="opts">@for (s of supports; track s) { <label class="opt"><input type="checkbox" [checked]="f().supports.includes(s)" (change)="toggleSupport(s)" /> {{ s === 'FIBRE OPTIQUE' ? 'Fibre optique' : s }}</label> }</div></div>
            <div class="field" style="--s: 3"><label>Technologies disponibles</label>
              <div class="opts">@for (t of technos; track t) { <label class="opt"><input type="checkbox" [checked]="f().technologies.includes(t)" (change)="toggleTech(t)" /> {{ t }}</label> }</div></div>
            <div class="field" style="--s: 6"><label for="f-com">Commentaires</label><textarea class="input" id="f-com" rows="2" [value]="f().commentaires" (input)="setF('commentaires', val($event))"></textarea></div>
          </div>
        </fieldset>

        <fieldset>
          <legend>Signatures</legend>
          <div class="sigs">
            <div class="field"><label for="s-op">Pour {{ f().operateur || 'l’opérateur' }} — nom du signataire</label>
              <input class="input" id="s-op" [value]="f().repNom" (input)="setF('repNom', val($event))" placeholder="Prénom et nom" autocomplete="off" />
              <if-sig-pad [label]="'de l’opérateur ' + f().repNom" [value]="f().repSig" (signed)="setF('repSig', $event)" /></div>
            <div class="field"><label for="s-ag">Pour l’ARTP — nom de l’agent</label>
              <input class="input" id="s-ag" [value]="f().agentNom" (input)="setF('agentNom', val($event))" placeholder="Prénom et nom" autocomplete="off" />
              <if-sig-pad [label]="'de l’agent ' + f().agentNom" [value]="f().agentSig" (signed)="setF('agentSig', $event)" /></div>
          </div>
        </fieldset>

        <div class="row bar">
          <button class="btn primary" type="submit" [disabled]="saving()">{{ saving() ? 'Enregistrement…' : editing() ? 'Enregistrer les modifications' : 'Enregistrer la fiche' }}</button>
          <button class="btn" type="button" (click)="pdfCurrent()" [disabled]="!valide()">Exporter la fiche en PDF</button>
          <button class="btn" type="button" (click)="xlsCurrent()" [disabled]="!valide()">Exporter la fiche en Excel</button>
          <button class="btn ghost" type="button" (click)="reset()">{{ editing() ? 'Annuler la modification' : 'Effacer la fiche' }}</button>
        </div>
      </form>

      <section class="card hist">
        <h2>Archives</h2>
        @for (d of dossiers(); track d.id) {
          <article class="lot" [class.cur]="d.id === activeId()">
            <div class="lot-h">
              <div class="info"><b>{{ d.libelle || 'Dossier du ' + fmt(d.createdAt) }}</b>@if (d.id === activeId()) { <span class="tag">en cours</span> }
                <div class="muted small">{{ d.nbFiches }} fiche(s) · {{ d.nbLiaisons }} liaison(s)@if (d.operateurs.length) { · <op-list [value]="d.operateurs" /> } · modifié le {{ fmt(d.updatedAt) }}</div>
                @if (d.apercu.length) { <div class="muted small">{{ d.apercu.join(' · ') }}{{ d.nbFiches > d.apercu.length ? ' …' : '' }}</div> }
              </div>
              <div class="row">
                @if (d.id !== activeId()) { <button class="btn sm primary" type="button" (click)="resume(d)">Continuer la saisie</button> }
                <button class="btn sm" type="button" (click)="toggle(d)">{{ openId() === d.id ? 'Masquer les fiches' : 'Voir les fiches' }}</button>
                <button class="btn sm" type="button" (click)="exportDossier(d, 'pdf')">PDF</button>
                <button class="btn sm" type="button" (click)="exportDossier(d, 'xlsx')">Excel</button>
                @if (confirmDel() === d.id) {
                  <button class="btn sm danger" type="button" (click)="removeDossier(d)">Confirmer la suppression</button>
                  <button class="btn sm ghost" type="button" (click)="confirmDel.set('')">Annuler</button>
                } @else { <button class="btn sm ghost" type="button" (click)="confirmDel.set(d.id)">Supprimer</button> }
              </div>
            </div>
            @if (openId() === d.id) {
              <div class="tw">
                @if (openFiches().length) {
                  <table class="mini"><thead><tr><th>N°</th><th>Site A</th><th>Opérateur</th><th>Sites B</th><th>Date</th><th>Signatures</th><th></th></tr></thead>
                    <tbody>@for (x of openFiches(); track x.id; let i = $index) { <tr>
                      <td>{{ i + 1 }}</td><td><b>{{ x.nomA || x.siteIdA }}</b><div class="muted">{{ x.siteIdA }}</div></td><td><op-badge [op]="x.operateur" /></td><td>{{ x.liaisons.length }}</td><td>{{ x.dateControle }}</td>
                      <td>{{ x.agentSig ? 'Agent ✓' : 'Agent —' }} · {{ x.repSig ? 'Opérateur ✓' : 'Opérateur —' }}</td>
                      <td class="act"><button class="btn sm" type="button" (click)="editFiche(d, x)">Modifier</button>
                        <button class="btn sm" type="button" (click)="pdfFiche(x)">PDF</button>
                        <button class="btn sm" type="button" (click)="xlsFiche(x)">Excel</button>
                        <button class="btn sm ghost" type="button" (click)="delFiche(d, x)">Supprimer</button></td></tr> }</tbody></table>
                } @else { <p class="muted small">{{ openLoading() ? 'Chargement…' : 'Aucune fiche dans ce dossier.' }}</p> }
              </div>
            }
          </article>
        } @empty { <p class="muted">{{ svc.loading() ? 'Chargement…' : 'Aucun dossier enregistré pour le moment.' }}</p> }
      </section>
    </div>
  `,
  styles: `
    .opprev { margin-top: 6px; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; } .grow { flex: 1; }
    .state { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; align-items: center; background: #eaf2fd; border-radius: 12px; padding: 10px 14px; margin-bottom: 10px; } .state.new { background: #fff4e5; }
    .msg { background: #e8f7ee; color: #14633a; border-radius: 10px; padding: 9px 12px; font-weight: 600; } .msg.bad { background: #fdeaea; color: #8a1c1c; }
    .fiche { display: grid; gap: 14px; padding: 16px; }
    .ftitle { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; flex-wrap: wrap; } .ftitle h2 { margin: 0; font-size: 18px; } .ref { font-size: 12px; color: var(--ink-faint); font-weight: 600; }
    fieldset { border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px 14px; margin: 0; min-width: 0; display: grid; gap: 10px; }
    legend { font-weight: 700; font-size: 13px; color: var(--navy, #0d2d61); padding: 0 6px; } .cnt { background: var(--blue-500); color: #fff; border-radius: 999px; font-size: 11px; padding: 1px 8px; margin-left: 6px; }
    .grid { display: grid; grid-template-columns: repeat(var(--cols, 6), minmax(0, 1fr)); gap: 10px 12px; }
    .field { grid-column: span var(--s, 6); display: grid; gap: 4px; align-content: start; min-width: 0; }
    label { font-size: 12px; font-weight: 600; color: var(--ink-soft); } label b { color: #b42318; }
    .opts { display: flex; flex-wrap: wrap; gap: 6px 16px; padding-top: 4px; } .opt { display: inline-flex; gap: 6px; align-items: center; font-weight: 500; font-size: 13px; }
    .liaison { border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px 12px; background: #fafcff; display: grid; gap: 10px; }
    .liaison > header { display: flex; align-items: center; gap: 8px; color: var(--navy, #0d2d61); }
    .two { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); gap: 14px; } .sub { font-size: 12px; font-weight: 700; color: var(--blue-500); margin-bottom: 6px; }
    .sigs { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; align-items: start; } if-sig-pad { display: block; min-width: 0; }
    .bar { padding-top: 4px; }
    .hist { margin-top: 18px; } .hist h2 { margin: 0 0 6px; font-size: 18px; }
    .lot { border: 1px solid var(--line); border-radius: 12px; padding: 10px 14px; margin-top: 8px; background: #fff; } .lot.cur { outline: 2px solid var(--blue-500); }
    .lot-h { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; align-items: center; } .lot .info { flex: 1; min-width: 260px; }
    .tag { background: var(--blue-500); color: #fff; border-radius: 999px; font-size: 11px; padding: 2px 8px; margin-left: 6px; font-weight: 700; }
    .tw { overflow: auto; max-height: 340px; margin-top: 8px; }
    .mini { border-collapse: collapse; font-size: 12.5px; width: 100%; } .mini th, .mini td { border: 1px solid var(--line); padding: 5px 8px; text-align: left; vertical-align: middle; } .mini th { background: #eef3fb; position: sticky; top: 0; } .act { white-space: nowrap; } .muted { color: var(--ink-faint); }
    .danger { background: #c62828; color: #fff; border-color: #c62828; }
    @media (max-width: 800px) { .field { grid-column: 1 / -1; } .two, .sigs { grid-template-columns: 1fr; } }
  `,
})
export class FhSaisiePage {
  protected readonly svc = inject(FhSaisieService);
  private readonly auth = inject(AuthService);
  private readonly libelle = inject(Libelle);
  private readonly siteRef = inject(SiteReferenceService);
  protected readonly operateurs = OPERATEURS;
  protected readonly supports = SUPPORTS;
  protected readonly technos = TECHNOS;
  protected readonly fieldsB = FIELDS_B;
  protected readonly fieldsEq = FIELDS_EQ;
  protected readonly fieldsAn = FIELDS_AN;
  protected readonly fmt = fmt;
  protected readonly f = signal<Fiche>(emptyFiche({ agentNom: this.auth.user()?.name ?? '' }));
  protected readonly editing = signal(false);
  protected readonly activeId = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly msg = signal('');
  protected readonly isErr = signal(false);
  protected readonly confirmDel = signal('');
  protected readonly openId = signal('');
  protected readonly openFiches = signal<Fiche[]>([]);
  protected readonly openLoading = signal(false);
  protected readonly dossiers = this.svc.dossiers;
  protected readonly active = computed(() => this.dossiers().find((d) => d.id === this.activeId()) ?? null);
  protected readonly valide = computed(() => ficheValide(this.f()));
  protected readonly opSelect = computed(() => { const o = this.f().operateur; return !o ? (this.other() ? '__autre' : '') : (OPERATEURS as readonly string[]).includes(o) ? o : '__autre'; });
  private readonly other = signal(false);

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  /** Site A connu du référentiel (ou déjà mémorisé) : ses coordonnées sont reprises dès que le code est saisi. */
  protected async fillFromRef() {
    const f = this.f();
    if (!f.siteIdA.trim() || (f.longitude.trim() && f.latitude.trim())) return;
    await this.siteRef.ready();
    const p = this.siteRef.lookup(f.siteIdA, f.nomA);
    if (p) this.f.update((x) => ({ ...x, longitude: x.longitude.trim() || dms(p.lon, 'E', 'O'), latitude: x.latitude.trim() || dms(p.lat, 'N', 'S') }));
  }

  /** Un site absent du référentiel est considéré comme nouveau : sa position est mémorisée pour les prochaines saisies. */
  private async memorise(fiches: Fiche[]) {
    try {
      await this.siteRef.ready();
      const reg = new Map<string, SiteInfo>();
      for (const f of fiches) {
        const lat = parseCoordinate(f.latitude, 'lat', DEFAULT_POC_CONFIG.country).value, lon = parseCoordinate(f.longitude, 'lon', DEFAULT_POC_CONFIG.country).value;
        const key = baseSiteKey(f.siteIdA);
        if (key && lat !== null && lon !== null) reg.set(key, { key, lat, lon, names: [f.nomA].filter(Boolean), observations: 1, conflictMeters: 0 });
      }
      if (reg.size) await this.siteRef.learn(reg, () => fiches[0]?.operateur ?? '');
    } catch { /* mémorisation facultative */ }
  }

  protected setF<K extends keyof Fiche>(k: K, v: Fiche[K]) { this.f.update((x) => ({ ...x, [k]: v })); }
  protected setL(id: string, k: LiaisonKey, v: string) { this.f.update((x) => ({ ...x, liaisons: x.liaisons.map((l) => (l.id === id ? { ...l, [k]: v } : l)) })); }
  protected setOp(e: Event) {
    const v = this.val(e);
    this.other.set(v === '__autre');
    this.setF('operateur', v === '__autre' ? '' : v);
  }
  protected addLiaison() { this.f.update((x) => ({ ...x, liaisons: [...x.liaisons, emptyLiaison()] })); }
  protected dupLiaison(l: LiaisonB) { this.f.update((x) => { const i = x.liaisons.findIndex((y) => y.id === l.id); const c = { ...l, id: crypto.randomUUID() }; return { ...x, liaisons: [...x.liaisons.slice(0, i + 1), c, ...x.liaisons.slice(i + 1)] }; }); }
  protected delLiaison(id: string) { this.f.update((x) => ({ ...x, liaisons: x.liaisons.length > 1 ? x.liaisons.filter((l) => l.id !== id) : x.liaisons })); }
  protected toggleSupport(s: Support) { this.f.update((x) => ({ ...x, supports: x.supports.includes(s) ? x.supports.filter((y) => y !== s) : [...x.supports, s] })); }
  protected toggleTech(t: string) { this.f.update((x) => ({ ...x, technologies: x.technologies.includes(t) ? x.technologies.filter((y) => y !== t) : [...x.technologies, t] })); }

  private ok(m: string) { this.isErr.set(false); this.msg.set(m); }
  private ko(m: string) { this.isErr.set(true); this.msg.set(m); }
  private top() { window.scrollTo({ top: 0, behavior: 'smooth' }); }

  /** Nouvelle fiche vierge : seuls l'opérateur et l'agent (avec sa signature) sont conservés pour accélérer la saisie suivante. */
  private blankNext() { const c = this.f(); this.f.set(emptyFiche({ operateur: c.operateur, agentNom: c.agentNom, agentSig: c.agentSig })); this.editing.set(false); }
  protected reset() { this.f.set(emptyFiche({ agentNom: this.auth.user()?.name ?? '' })); this.editing.set(false); this.msg.set(''); }

  protected async save() {
    const f = this.f();
    if (!ficheValide(f)) { this.ko('Renseignez au moins le code ou le nom du site A.'); this.top(); return; }
    if (!f.operateur.trim()) { this.ko('Renseignez l’opérateur concerné.'); this.top(); return; }
    if (!f.liaisons.some((l) => l.siteIdB || l.nomB)) { this.ko('Renseignez au moins un site B.'); this.top(); return; }
    this.saving.set(true);
    try {
      let lib = ''; if (!this.activeId()) { const l = await this.libelle.demander('Libellé du dossier', `Dossier FH — ${f.operateur.trim() || f.nomA || f.siteIdA}`, 'Nom du dossier'); if (l === null) { this.saving.set(false); return; } lib = l; }
      const id = await this.svc.saveFiche(this.activeId(), f, lib);
      void this.memorise([f]);
      this.activeId.set(id);
      const was = this.editing();
      this.ok(`Fiche « ${f.nomA || f.siteIdA} » ${was ? 'modifiée' : 'enregistrée'} dans le dossier en cours. Vous pouvez saisir la fiche suivante.`);
      this.blankNext();
      if (this.openId() === id) await this.load(id);
      this.top();
    } catch (e) { this.ko(e instanceof Error ? `Enregistrement impossible : ${e.message}` : 'Enregistrement impossible.'); }
    finally { this.saving.set(false); }
  }

  protected async pdfCurrent() { const f = this.f(); await downloadFichesPdf([f], `Fiche_FH_${slug(f.nomA || f.siteIdA)}.pdf`); }
  protected xlsCurrent() { const f = this.f(); exportSaisie([f], `Fiche_FH_${slug(f.nomA || f.siteIdA)}`); }
  protected pdfFiche(f: Fiche) { return downloadFichesPdf([f], `Fiche_FH_${slug(f.nomA || f.siteIdA)}.pdf`); }
  protected xlsFiche(f: Fiche) { exportSaisie([f], `Fiche_FH_${slug(f.nomA || f.siteIdA)}`); }

  protected async exportDossier(d: Dossier, kind: 'pdf' | 'xlsx') {
    try {
      const fs = await this.svc.fiches(d.id);
      if (!fs.length) { this.ko('Ce dossier ne contient aucune fiche.'); return; }
      const day = (d.createdAt || '').slice(0, 10);
      if (kind === 'pdf') await downloadFichesPdf(fs, `Dossier_FH_${day}.pdf`); else exportSaisie(fs, `FH_compilation_${day}`);
    } catch (e) { this.ko(e instanceof Error ? e.message : 'Export impossible.'); }
  }

  protected async pick(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const r = await importSaisie(file);
      const lib = await this.libelle.demander('Libellé du dossier', file.name.replace(/\.[^.]+$/, ''), 'Nom du dossier'); if (lib === null) return;
      const id = await this.svc.importFiches(r.fiches, lib);
      void this.memorise(r.fiches);
      this.activeId.set(id);
      this.ok(`« ${file.name} » importé : ${r.fiches.length} fiche(s) de site A et ${r.liaisons} ligne(s) de liaison, regroupées dans un nouveau dossier (feuille ${r.sheet}). Utilisez « Voir les fiches » pour les compléter, notamment les signatures${r.ignored.length ? ` · colonnes non reconnues ignorées : ${r.ignored.join(', ')}` : ''}.`);
      this.openId.set(id); await this.load(id);
    } catch (err) { this.ko(err instanceof Error ? err.message : 'Lecture du fichier impossible.'); }
  }

  protected async resume(d: Dossier) {
    this.activeId.set(d.id);
    this.ok(`Dossier du ${fmt(d.createdAt)} repris : les prochaines fiches y seront ajoutées.`);
    this.top();
  }
  protected newDossier() { this.activeId.set(null); this.reset(); this.ok('Nouveau dossier : la prochaine fiche enregistrée le créera.'); }

  private async load(id: string) { this.openLoading.set(true); try { this.openFiches.set(await this.svc.fiches(id)); } finally { this.openLoading.set(false); } }
  protected async toggle(d: Dossier) {
    if (this.openId() === d.id) { this.openId.set(''); return; }
    this.openId.set(d.id); this.openFiches.set([]);
    await this.load(d.id);
  }
  protected editFiche(d: Dossier, x: Fiche) {
    this.activeId.set(d.id); this.f.set(JSON.parse(JSON.stringify(x)) as Fiche); this.editing.set(true);
    this.ok(`Modification de la fiche « ${x.nomA || x.siteIdA} » : enregistrez pour la mettre à jour dans le dossier.`); this.top();
  }
  protected async delFiche(d: Dossier, x: Fiche) {
    try { await this.svc.removeFiche(d.id, x.id); await this.load(d.id); this.ok('Fiche supprimée du dossier.'); } catch (e) { this.ko(e instanceof Error ? e.message : 'Suppression impossible.'); }
  }
  protected async removeDossier(d: Dossier) {
    try { await this.svc.remove(d.id); if (this.activeId() === d.id) this.activeId.set(null); if (this.openId() === d.id) this.openId.set(''); this.confirmDel.set(''); this.ok('Dossier supprimé.'); }
    catch (e) { this.ko(e instanceof Error ? e.message : 'Suppression impossible.'); }
  }
}
