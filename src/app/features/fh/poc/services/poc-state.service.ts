import { isSupported, toWorkbookBytes } from '../../io/file-reader';
import { Injectable, computed, inject, signal } from '@angular/core';
import { guessSheet, readSheetMatrix, readSheetNames } from '../../io/excel-reader';
import { DEFAULT_POC_CONFIG, ImportedFile, PocAnalysis, PocConfig, PocRecord, PocResult } from '../poc.models';
import { runPocAnalysis } from '../engine/poc-engine';
import { buildSiteRegistry } from '../engine/poc-sites';
import { importFromMatrix } from '../engine/poc-import';
import { SiteReferenceService } from './site-reference.service';

const CONFIG_KEY = 'artp.fh.poc.config';
const nextFrame = () => new Promise<void>((r) => setTimeout(r, 30));

interface Source {
  matrix: unknown[][] | null;
  data: Uint8Array | null;
}

function loadConfig(): PocConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<PocConfig>;
      return {
        ...DEFAULT_POC_CONFIG,
        ...p,
        country: { ...DEFAULT_POC_CONFIG.country, ...p.country },
        weights: { ...DEFAULT_POC_CONFIG.weights, ...p.weights },
        enabled: { ...DEFAULT_POC_CONFIG.enabled, ...p.enabled },
        bands: { ...DEFAULT_POC_CONFIG.bands, ...p.bands },
      };
    }
  } catch {
    // stockage indisponible ou contenu invalide : valeurs par défaut
  }
  return structuredClone(DEFAULT_POC_CONFIG);
}

/**
 * État du POC : fichiers importés, paramètres et analyse.
 * L'analyse est recalculée automatiquement dès qu'un fichier ou un paramètre change.
 */
@Injectable({ providedIn: 'root' })
export class PocStateService {
  readonly files = signal<ImportedFile[]>([]);
  readonly config = signal<PocConfig>(loadConfig());
  readonly loading = signal(false);
  readonly error = signal('');
  /** Analyse relue depuis l'historique : prend le pas sur le calcul tant qu'elle est affichée. */
  readonly snapshot = signal<PocAnalysis | null>(null);
  readonly selectedId = signal<string | null>(null);
  /** Site ouvert depuis la carte : le panneau liste toutes ses liaisons. */
  readonly selectedSiteId = signal<string | null>(null);

  private sources: Source[] = [];
  private readonly siteRef = inject(SiteReferenceService);
  private learnedFor = '';

  readonly analysis = computed<PocAnalysis | null>(() => {
    const snap = this.snapshot();
    if (snap) return snap;
    this.siteRef.version(); // le référentiel des sites s'est enrichi : on recalcule
    const files = this.files();
    if (!files.length || files.every((f) => f.blocking.length)) return null;
    return runPocAnalysis(files.filter((f) => !f.blocking.length), this.config());
  });

  readonly selected = computed<PocResult | null>(() => {
    const id = this.selectedId();
    return id ? (this.analysis()?.results.find((r) => r.id === id) ?? null) : null;
  });

  readonly issues = computed(() => this.files().flatMap((f) => f.issues));
  readonly hasData = computed(() => !!this.analysis());

  async addFile(file: File, operator: string): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    await nextFrame();
    await this.siteRef.ready();
    try {
      if (!isSupported(file.name)) {
        throw new Error('Format non pris en charge : choisissez un fichier Excel, CSV, Word (.docx) ou PowerPoint (.pptx).');
      }
      const data = await toWorkbookBytes(file);
      const sheets = readSheetNames(data);
      if (!sheets.length) throw new Error('Le classeur ne contient aucune feuille.');
      const first = guessSheet(sheets, 'field');
      const order = [first, ...sheets.filter((s) => s !== first)];
      let best: ImportedFile | null = null;
      let matrix: unknown[][] | null = null;
      for (const sheet of order) {
        const m = readSheetMatrix(data, sheet);
        const imp = importFromMatrix(m, { fileName: file.name, size: file.size, sheet, sheets, operator, config: this.config() });
        if (!best) {
          best = imp;
          matrix = m;
        }
        if (!imp.blocking.length) {
          best = imp;
          matrix = m;
          break;
        }
      }
      this.snapshot.set(null);
      this.sources.push({ matrix, data });
      this.files.update((l) => [...l, best!]);
      void this.memorise(best!.records);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Lecture impossible.');
    } finally {
      this.loading.set(false);
    }
  }

  /** Nombre de nouveaux sites mémorisés lors du dernier import (information affichée à l'agent). */
  readonly memorised = signal(0);

  /** Mémorise les positions de sites présentes dans le fichier importé : elles serviront aux fichiers suivants. */
  private async memorise(records: PocRecord[]): Promise<void> {
    try {
      const op = new Map<string, string>();
      for (const r of records) { op.set(r.keyA, r.operator); op.set(r.keyB, r.operator); }
      const n = await this.siteRef.learn(buildSiteRegistry(records), (k) => op.get(k) ?? '');
      this.memorised.set(n);
      if (n) this.siteRef.version.update((v) => v + 1);
    } catch { /* mémorisation facultative */ }
  }

  setOperator(index: number, operator: string): void {
    this.reimport(index, { operator });
  }

  setSheet(index: number, sheet: string): void {
    const src = this.sources[index];
    if (src?.data) src.matrix = readSheetMatrix(src.data, sheet);
    this.reimport(index, { sheet });
  }

  private reimport(index: number, patch: { operator?: string; sheet?: string }): void {
    const f = this.files()[index];
    const src = this.sources[index];
    if (!f || !src?.matrix) return;
    const imp = importFromMatrix(src.matrix, {
      fileName: f.fileName,
      size: f.size,
      sheet: patch.sheet ?? f.sheet,
      sheets: f.sheets,
      operator: patch.operator ?? f.operator,
      config: this.config(),
    });
    this.snapshot.set(null);
    this.files.update((l) => l.map((x, i) => (i === index ? imp : x)));
  }

  removeFile(index: number): void {
    this.sources.splice(index, 1);
    this.files.update((l) => l.filter((_, i) => i !== index));
    this.selectedId.set(null);
    this.selectedSiteId.set(null);
  }

  clear(): void {
    this.sources = [];
    this.files.set([]);
    this.snapshot.set(null);
    this.selectedId.set(null);
    this.selectedSiteId.set(null);
    this.error.set('');
  }

  setConfig(patch: (c: PocConfig) => PocConfig): void {
    const next = patch(structuredClone(this.config()));
    this.config.set(next);
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
    } catch {
      // paramètres conservés pour la session seulement
    }
  }

  resetConfig(): void {
    this.config.set(structuredClone(DEFAULT_POC_CONFIG));
    try {
      localStorage.removeItem(CONFIG_KEY);
    } catch {
      // ignoré
    }
  }

  openSnapshot(a: PocAnalysis): void {
    this.snapshot.set(a);
    this.selectedId.set(null);
    this.selectedSiteId.set(null);
  }
  closeSnapshot(): void {
    this.snapshot.set(null);
  }
}
