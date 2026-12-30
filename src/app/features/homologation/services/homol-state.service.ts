import { Libelle } from '../../../core/libelle.service';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth.service';
import { readSheetMatrix, readSheetNames } from '../../fh/io/excel-reader';
import { toWorkbookBytes } from '../../fh/io/file-reader';
import { analyzeDossiers } from '../engine/analyze';
import { nextCertNumber } from '../engine/certificat';
import { parseRegistry, recordEntry } from '../engine/registry';
import { loadLocalModel, predictDossier, toAnnexe } from '../ai/local-model';
import { extractWithLlm } from '../ai/llm-extract';
import { LlmConfig, llmReady, loadLlmConfig, saveLlmConfig, DEFAULT_LLM } from '../ai/llm-config';
import { ingestFiles } from '../io/ingest';
import { AnnexeData, DEFAULT_HOMOL_CONFIG, DossierResult, EquipementRecord, HomolAnalysis, HomolConfig, RawDossier, RegistryEntry } from '../models';
import { HomolCloudService, recordId, toRecord } from './homol-cloud.service';

const CONFIG_KEY = 'artp.homol.config';
const nextFrame = () => new Promise<void>((r) => setTimeout(r, 30));

function loadConfig(): HomolConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<HomolConfig>;
      const d = DEFAULT_HOMOL_CONFIG;
      return { ...d, ...p, required: { ...d.required, ...p.required }, enabled: { ...d.enabled, ...p.enabled }, weights: { ...d.weights, ...p.weights }, thresholds: { ...d.thresholds, ...p.thresholds } };
    }
  } catch {
    /* stockage indisponible : valeurs par défaut */
  }
  return structuredClone(DEFAULT_HOMOL_CONFIG);
}

/** État du module Homologation : dossiers lus, registre (base), paramètres ; l'analyse est recalculée à chaque changement. */
@Injectable({ providedIn: 'root' })
export class HomolStateService {
  private readonly cloud = inject(HomolCloudService);
  private readonly auth = inject(AuthService);
  private readonly libelle = inject(Libelle);

  readonly dossiers = signal<RawDossier[]>([]);
  /** Équipements enregistrés dans la base. */
  readonly saved = signal<EquipementRecord[]>([]);
  readonly savedLoaded = signal(false);
  readonly savedError = signal('');
  readonly savedLoading = signal(false);
  /** Liste importée depuis Excel/CSV (référence de doublons, le temps de la session). */
  readonly imported = signal<RegistryEntry[]>([]);
  readonly importedName = signal('');
  readonly config = signal<HomolConfig>(loadConfig());
  readonly loading = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  /** Équipements enregistrés pendant cette session : ils ne comptent pas comme doublons de leur propre dossier. */
  private readonly sessionSaved = signal<ReadonlyMap<string, string>>(new Map());
  readonly saving = signal<string>('');
  /** Point de départ de la numérotation des certificats (dernier numéro déjà émis avant l'application). */
  readonly certSeed = signal<number>(Number(localStorage.getItem('artp.homol.certSeed') ?? 0) || 0);
  readonly nextCert = computed(() => nextCertNumber(this.saved().map((r) => r.numeroCertificat), this.certSeed()));
  setCertSeed(n: number) { const v = Math.max(0, Math.floor(n) || 0); this.certSeed.set(v); try { localStorage.setItem('artp.homol.certSeed', String(v)); } catch { /* stockage indisponible */ } }

  /** Attribue le prochain numéro de certificat à un équipement du registre qui n'en a pas encore, et l'enregistre. */
  async ensureCertificat(rec: EquipementRecord): Promise<EquipementRecord | null> {
    if (rec.numeroCertificat) return rec;
    this.savedError.set('');
    try {
      await this.loadSaved(true);
      const fresh = this.saved().find((x) => x.id === rec.id) ?? rec;
      if (fresh.numeroCertificat) return fresh;
      const next: EquipementRecord = { ...fresh, numeroCertificat: this.nextCert(), dateCertificat: new Date().toISOString() };
      await this.cloud.save(next);
      this.saved.update((l) => [next, ...l.filter((x) => x.id !== next.id)]);
      return next;
    } catch (e) {
      this.savedError.set(e instanceof Error ? e.message : 'Attribution du numéro de certificat impossible.');
      return null;
    }
  }
  readonly saveError = signal('');

  /** Extraction par IA (optionnelle). */
  readonly llm = signal<LlmConfig>(loadLlmConfig());
  readonly aiResults = signal<Record<string, { data: Partial<AnnexeData>; rejected: string[]; remarks: string; ms: number }>>({});
  readonly aiStatus = signal<Record<string, { state: 'run' | 'error'; msg: string }>>({});
  /** Valeurs complétées par le modèle entraîné localement (gratuit, dans le navigateur). */
  readonly localResults = signal<Record<string, { data: Partial<AnnexeData>; count: number }>>({});
  /** Corrections saisies par l'agent (prioritaires sur tout le reste). */
  readonly edits = signal<Record<string, Partial<AnnexeData>>>({});
  readonly aiReady = computed(() => llmReady(this.llm()));

  readonly registry = computed<RegistryEntry[]>(() => [
    ...this.saved().map((r) => { const e = recordEntry(r); e.owner = this.sessionSaved().get(r.id); return e; }),
    ...this.imported(),
  ]);

  readonly analysis = computed<HomolAnalysis | null>(() => {
    const d = this.dossiers();
    const ai: Record<string, Partial<AnnexeData>> = {};
    for (const [id, r] of Object.entries(this.aiResults())) ai[id] = r.data;
    const local: Record<string, Partial<AnnexeData>> = {};
    for (const [id, r] of Object.entries(this.localResults())) local[id] = r.data;
    return d.length ? analyzeDossiers(d, this.registry(), this.config(), undefined, ai, local, this.edits()) : null;
  });

  result(id: string): DossierResult | undefined {
    return this.analysis()?.results.find((r) => r.id === id);
  }

  isSaved(r: DossierResult): boolean {
    return this.saved().some((x) => x.id === recordId(r.annexe.marque || r.fields.marque.value, r.annexe.modele || r.fields.modele.value));
  }

  /** Enregistrement du registre correspondant à un dossier (même marque + modèle). */
  savedFor(r: DossierResult): EquipementRecord | undefined {
    const id = recordId(r.annexe.marque || r.fields.marque.value, r.annexe.modele || r.fields.modele.value);
    return this.saved().find((x) => x.id === id);
  }

  async loadSaved(force = false): Promise<void> {
    if (this.savedLoading() || (this.savedLoaded() && !force)) return;
    this.savedLoading.set(true);
    this.savedError.set('');
    try {
      this.saved.set(await this.cloud.list());
      this.savedLoaded.set(true);
    } catch (e) {
      this.savedError.set(e instanceof Error ? e.message : 'Lecture du registre impossible.');
    } finally {
      this.savedLoading.set(false);
    }
  }

  /** Modification d'un équipement déjà enregistré (bouton « Modifier » du registre). */
  async updateSaved(rec: EquipementRecord, oldId: string): Promise<boolean> {
    this.savedError.set('');
    try {
      const next = { ...rec, id: recordId(rec.marque, rec.modele), savedAtIso: new Date().toISOString() };
      await this.cloud.save(next);
      if (next.id !== oldId) await this.cloud.remove(oldId);
      this.saved.update((l) => [next, ...l.filter((x) => x.id !== next.id && x.id !== oldId)]);
      return true;
    } catch (e) {
      this.savedError.set(e instanceof Error ? e.message : 'Modification impossible (seul l’agent qui a enregistré l’équipement peut le modifier).');
      return false;
    }
  }

  async save(r: DossierResult): Promise<boolean> {
    this.saving.set(r.id);
    this.saveError.set('');
    try {
      const u = this.auth.user();
      await this.loadSaved(true);
      const base = toRecord(r, { uid: u?.uid ?? 'local', email: u?.email ?? '' });
      const old = this.saved().find((x) => x.id === base.id);
      // un équipement déjà enregistré conserve son numéro de certificat ; sinon le suivant lui est attribué
      let lib = old?.libelle;
      if (!old) { const l = await this.libelle.demander('Libellé de l\'enregistrement', [base.marque, base.modele].filter(Boolean).join(' '), 'Libellé de l\'équipement'); if (l === null) return false; lib = l; }
      const rec: EquipementRecord = { ...base, ...(lib ? { libelle: lib } : {}), numeroCertificat: old?.numeroCertificat || this.nextCert(), dateCertificat: old?.dateCertificat || new Date().toISOString() };
      await this.cloud.save(rec);
      this.sessionSaved.update((s) => new Map(s).set(rec.id, r.id));
      this.saved.update((l) => [rec, ...l.filter((x) => x.id !== rec.id)]);
      return true;
    } catch (e) {
      this.saveError.set(e instanceof Error ? e.message : 'Enregistrement impossible.');
      return false;
    } finally {
      this.saving.set('');
    }
  }

  async removeSaved(id: string): Promise<void> {
    this.savedError.set('');
    try {
      await this.cloud.remove(id);
      this.saved.update((l) => l.filter((x) => x.id !== id));
      this.sessionSaved.update((s) => { const n = new Map(s); n.delete(id); return n; });
    } catch (e) {
      this.savedError.set(e instanceof Error ? e.message : 'Suppression impossible (seul l’agent qui a enregistré l’équipement peut le supprimer).');
    }
  }

  async addFiles(files: File[]): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    this.notice.set('');
    await nextFrame();
    try {
      void this.loadSaved();
      const { dossiers, ignored } = await ingestFiles(files, this.dossiers().length);
      if (!dossiers.length) this.error.set('Aucun document exploitable : formats acceptés PDF, Word (.docx), texte ou archive ZIP.');
      else {
        this.dossiers.update((l) => [...l, ...dossiers]);
        void this.runLocal(dossiers);
        if (this.aiReady()) for (const d of dossiers) void this.runAi(d.id);
      }
      if (ignored.length) this.notice.set(`${ignored.length} fichier(s) ignoré(s) (format non pris en charge) : ${ignored.slice(0, 4).join(', ')}${ignored.length > 4 ? '…' : ''}`);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Lecture impossible.');
    } finally {
      this.loading.set(false);
    }
  }

  /** Ajoute des documents à un dossier déjà importé : la synthèse est recalculée avec toutes les pièces. */
  async addToDossier(id: string, files: File[]): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    await nextFrame();
    try {
      const { dossiers, ignored } = await ingestFiles(files, 0);
      const extra = dossiers[0]?.documents ?? [];
      if (!extra.length) this.error.set('Aucun document exploitable : formats acceptés PDF, Word (.docx), texte ou archive ZIP.');
      else {
        const names = new Set(this.dossiers().find((d) => d.id === id)?.documents.map((x) => x.name));
        const fresh = extra.map((d) => { let n = d.name, k = 2; while (names.has(n)) n = d.name.replace(/(\.[^.]+)?$/, ` (${k++})$1`); names.add(n); return { ...d, name: n }; });
        this.dossiers.update((l) => l.map((d) => (d.id === id ? { ...d, documents: [...d.documents, ...fresh] } : d)));
        const d = this.dossiers().find((x) => x.id === id)!;
        void this.runLocal([d]);
        if (this.aiReady()) void this.runAi(id);
      }
      if (ignored.length) this.notice.set(`${ignored.length} fichier(s) ignoré(s) (format non pris en charge).`);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Lecture impossible.');
    } finally {
      this.loading.set(false);
    }
  }

  private async runLocal(list: RawDossier[]): Promise<void> {
    const model = await loadLocalModel();
    if (!model) return;
    const add: Record<string, { data: Partial<AnnexeData>; count: number }> = {};
    for (const d of list) {
      const preds = predictDossier(d.documents, model);
      if (preds.length) add[d.id] = { data: toAnnexe(preds), count: preds.length };
    }
    if (Object.keys(add).length) this.localResults.update((m) => ({ ...m, ...add }));
  }

  setEdit(id: string, patch: Partial<AnnexeData> | null) {
    this.edits.update((m) => { const n = { ...m }; if (patch) n[id] = patch; else delete n[id]; return n; });
  }

  async runAi(id: string): Promise<void> {
    const d = this.dossiers().find((x) => x.id === id);
    if (!d || !this.aiReady()) return;
    this.aiStatus.update((m) => ({ ...m, [id]: { state: 'run', msg: 'Analyse par l’IA en cours…' } }));
    try {
      const out = await extractWithLlm(d.documents, this.llm(), this.saved());
      this.aiResults.update((m) => ({ ...m, [id]: out }));
      this.aiStatus.update((m) => { const n = { ...m }; delete n[id]; return n; });
    } catch (e) {
      this.aiStatus.update((m) => ({ ...m, [id]: { state: 'error', msg: e instanceof Error ? e.message : 'Analyse IA impossible.' } }));
    }
  }

  saveLlm(c: LlmConfig) {
    this.llm.set(c);
    saveLlmConfig(c);
  }
  resetLlm() { this.saveLlm({ ...DEFAULT_LLM }); }

  removeDossier(id: string) {
    this.dossiers.update((l) => l.filter((d) => d.id !== id));
  }

  clear() {
    this.dossiers.set([]);
    this.error.set('');
    this.notice.set('');
  }

  async importList(file: File) {
    this.error.set('');
    try {
      const bytes = await toWorkbookBytes(file);
      let best: { entries: RegistryEntry[]; error: string } = { entries: [], error: 'Aucune feuille lisible.' };
      for (const n of readSheetNames(bytes)) {
        const r = parseRegistry(readSheetMatrix(bytes, n));
        if (r.entries.length > best.entries.length || !best.entries.length) best = r;
        if (r.entries.length) break;
      }
      if (!best.entries.length) this.error.set(best.error || 'Aucun modèle trouvé dans la liste.');
      else {
        this.imported.set(best.entries);
        this.importedName.set(file.name);
      }
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Liste illisible.');
    }
  }
  clearImported() {
    this.imported.set([]);
    this.importedName.set('');
  }

  saveConfig(c: HomolConfig) {
    this.config.set(c);
    try { localStorage.setItem(CONFIG_KEY, JSON.stringify(c)); } catch { /* ignoré */ }
  }
  resetConfig() {
    this.config.set(structuredClone(DEFAULT_HOMOL_CONFIG));
    try { localStorage.removeItem(CONFIG_KEY); } catch { /* ignoré */ }
  }
}
