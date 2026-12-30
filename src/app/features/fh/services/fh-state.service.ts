import { Injectable, computed, inject, signal } from '@angular/core';
import { BaseLink, DEFAULT_OPTIONS, FhAnalysis, FhAnalysisOptions, FieldLink } from '../models/fh.models';
import { MappingReport, SheetKind, detectColumns } from '../engine/column-mapper';
import { analyze } from '../engine/fh-engine';
import { parseBaseRows, parseFieldRows } from '../engine/fh-parser';
import { isSupported, toWorkbookBytes } from '../io/file-reader';
import { guessSheet, readSheetMatrix, readSheetNames } from '../io/excel-reader';
import { downloadAnalysisWorkbook } from '../io/excel-export';
import { buildFhRapport } from '../io/fh-rapport-docx';
import { saveDocx } from '../../../core/report/docx-kit';
import { AuthService } from '../../../core/auth.service';
import { FhRapportService } from './fh-rapport.service';
import { audit } from '../../../core/audit.service';

export interface SlotState {
  kind: SheetKind;
  fileName: string;
  size: number;
  sheets: string[];
  sheet: string;
  report: MappingReport | null;
  rowCount: number;
  loading: boolean;
  error: string;
}

const emptySlot = (kind: SheetKind): SlotState => ({
  kind,
  fileName: '',
  size: 0,
  sheets: [],
  sheet: '',
  report: null,
  rowCount: 0,
  loading: false,
  error: '',
});

/** Laisse le navigateur afficher l'indicateur de chargement avant un calcul lourd. */
const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 30));

/**
 * État du module FH : fichiers chargés, options, résultat de l'analyse.
 * Le service survit à la navigation entre les pages du module.
 */
@Injectable({ providedIn: 'root' })
export class FhStateService {
  private readonly rapports = inject(FhRapportService);
  private readonly auth = inject(AuthService);

  readonly base = signal<SlotState>(emptySlot('base'));
  readonly field = signal<SlotState>(emptySlot('field'));
  readonly options = signal<FhAnalysisOptions>({ ...DEFAULT_OPTIONS });
  readonly analysis = signal<FhAnalysis | null>(null);
  readonly running = signal(false);
  readonly runError = signal('');

  readonly canRun = computed(
    () => !!this.base().report?.ok && !!this.field().report?.ok && !this.running() && !this.base().loading && !this.field().loading,
  );

  private buffers: Record<SheetKind, ArrayBuffer | null> = { base: null, field: null };
  private files: Record<SheetKind, File | null> = { base: null, field: null };
  private matrices: Record<SheetKind, unknown[][] | null> = { base: null, field: null };
  private baseLinks: BaseLink[] = [];
  private fieldLinks: FieldLink[] = [];

  slot(kind: SheetKind) {
    return kind === 'base' ? this.base : this.field;
  }

  async loadFile(kind: SheetKind, file: File): Promise<void> {
    const slot = this.slot(kind);
    slot.set({ ...emptySlot(kind), fileName: file.name, size: file.size, loading: true });
    this.matrices[kind] = null;
    this.analysis.set(null);
    await nextFrame();
    try {
      if (!isSupported(file.name)) {
        throw new Error('Format non pris en charge : choisissez un fichier Excel, CSV, Word (.docx) ou PowerPoint (.pptx).');
      }
      const bytes = await toWorkbookBytes(file);
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      this.buffers[kind] = buffer;
      this.files[kind] = file;
      const sheets = readSheetNames(new Uint8Array(buffer));
      if (!sheets.length) throw new Error('Le classeur ne contient aucune feuille.');
      slot.update((s) => ({ ...s, sheets, sheet: guessSheet(sheets, kind) }));
      await this.parse(kind, true);
    } catch (e) {
      slot.update((s) => ({ ...s, loading: false, error: errorText(e) }));
    }
  }

  async selectSheet(kind: SheetKind, sheet: string): Promise<void> {
    this.slot(kind).update((s) => ({ ...s, sheet, loading: true, error: '' }));
    this.analysis.set(null);
    await nextFrame();
    try {
      await this.parse(kind, false);
    } catch (e) {
      this.slot(kind).update((s) => ({ ...s, loading: false, error: errorText(e) }));
    }
  }

  clear(kind: SheetKind): void {
    this.slot(kind).set(emptySlot(kind));
    this.buffers[kind] = null;
    this.files[kind] = null;
    this.matrices[kind] = null;
    if (kind === 'base') this.baseLinks = [];
    else this.fieldLinks = [];
    this.analysis.set(null);
  }

  setOptions(patch: Partial<FhAnalysisOptions>): void {
    this.options.update((o) => ({ ...o, ...patch }));
  }

  /**
   * Lit la feuille choisie. À l'import, si cette feuille n'a pas les colonnes attendues,
   * les autres feuilles du classeur sont essayées avant d'afficher une erreur.
   */
  private async parse(kind: SheetKind, tryOthers: boolean): Promise<void> {
    const slot = this.slot(kind);
    const buffer = this.buffers[kind];
    if (!buffer) return;
    const data = new Uint8Array(buffer);
    const order = [slot().sheet, ...(tryOthers ? slot().sheets.filter((n) => n !== slot().sheet) : [])];
    let lastReport: MappingReport | null = null;
    for (const name of order) {
      const matrix = readSheetMatrix(data, name);
      const report = detectColumns(matrix);
      lastReport = report;
      if (report.ok && report.map) {
        this.matrices[kind] = matrix;
        const rows = kind === 'base' ? parseBaseRows(matrix, report.map) : parseFieldRows(matrix, report.map);
        if (kind === 'base') this.baseLinks = rows as BaseLink[];
        else this.fieldLinks = rows as FieldLink[];
        slot.update((s) => ({ ...s, sheet: name, report, rowCount: rows.length, loading: false, error: '' }));
        return;
      }
    }
    if (kind === 'base') this.baseLinks = [];
    else this.fieldLinks = [];
    slot.update((s) => ({
      ...s,
      report: lastReport,
      rowCount: 0,
      loading: false,
      error: lastReport?.missing.length
        ? `Colonnes introuvables : ${lastReport.missing.join(', ')}. Choisissez une autre feuille ou vérifiez les en-têtes.`
        : 'Aucune donnée exploitable dans ce fichier.',
    }));
  }

  async run(): Promise<boolean> {
    if (!this.canRun()) return false;
    this.running.set(true);
    this.runError.set('');
    await nextFrame();
    try {
      const { results, summary } = analyze(this.baseLinks, this.fieldLinks, this.options());
      this.analysis.set({
        options: this.options(),
        results,
        summary,
        baseFileName: this.base().fileName,
        fieldFileName: this.field().fileName,
        createdAt: new Date().toISOString(),
      });
      audit('FH_COMPARAISON', `${this.base().fileName} ↔ ${this.field().fileName}`);
      return true;
    } catch (e) {
      this.runError.set(errorText(e));
      return false;
    } finally {
      this.running.set(false);
    }
  }

  /** Génère le rapport Word de la confrontation, l'enregistre dans les archives (page « Rapports ») et le télécharge. */
  async generateReport(libelle: string): Promise<void> {
    const a = this.analysis();
    if (!a) return;
    const docx = await buildFhRapport(a, { libelle, auteur: this.auth.user()?.name ?? '' });
    const day = new Date().toISOString().slice(0, 10);
    const fileName = `Rapport_conformite_FH_${libelle.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 50)}_${day}.docx`;
    await this.rapports.save(docx, {
      libelle, baseFileName: a.baseFileName, fieldFileName: a.fieldFileName, fileName,
      controlees: a.summary.controlees, conformes: a.summary.conformes, nonConformes: a.summary.nonConformes, tauxConformite: Math.round(a.summary.tauxConformite * 10) / 10,
    });
    saveDocx(docx, fileName);
  }

  exportExcel(): void {
    const a = this.analysis();
    if (a) downloadAnalysisWorkbook(a);
  }
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : 'Erreur inattendue.';
}
