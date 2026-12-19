import { within } from './firestore-timeout';
import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from '@angular/fire/firestore';
import { Storage, ref, uploadBytes } from '@angular/fire/storage';
import { Auth } from '@angular/fire/auth';
import { environment, firebaseConfigured } from '../../../../environments/environment';
import { FhAnalysis, FhResult, FhSummary, FhAnalysisOptions } from '../models/fh.models';
import { AuditService } from '../../../core/audit.service';

const COLLECTION = 'fhAnalyses';
const CHUNK_SIZE = 150;

export interface SavedAnalysisInfo {
  id: string;
  baseFileName: string;
  fieldFileName: string;
  createdAt: string;
  summary: FhSummary;
}

/**
 * Stockage Firebase des analyses FH :
 *   fhAnalyses/{id}               résumé, options, noms de fichiers, propriétaire
 *   fhAnalyses/{id}/chunks/{n}    résultats ligne par ligne, par blocs de 150
 *   Storage fh/{uid}/{id}/...     fichiers Excel importés
 */
@Injectable({ providedIn: 'root' })
export class FhCloudService {
  readonly enabled = firebaseConfigured;
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly audit = inject(AuditService);
  private readonly storage = firebaseConfigured ? inject(Storage) : null;
  private readonly auth = firebaseConfigured ? inject(Auth) : null;

  private get uid(): string {
    const uid = this.auth?.currentUser?.uid;
    if (!uid) throw new Error('Vous devez être connecté.');
    return uid;
  }

  saveAnalysis(analysis: FhAnalysis, files: (File | null)[]): Promise<string> {
    return within(this.saveImpl(analysis, files), 90000);
  }

  private async saveImpl(analysis: FhAnalysis, files: (File | null)[]): Promise<string> {
    if (!this.db) throw new Error('Firebase n’est pas configuré.');
    const uid = this.uid;
    const analysisRef = doc(collection(this.db, COLLECTION));
    const id = analysisRef.id;

    const storedFiles: { name: string; path: string }[] = [];
    for (const file of environment.useStorage && this.storage ? files : []) {
      if (!file) continue;
      try {
        const path = `fh/${uid}/${id}/${file.name}`;
        await within(uploadBytes(ref(this.storage!, path), file), 10000);
        storedFiles.push({ name: file.name, path });
      } catch {
        // Le stockage des fichiers sources est facultatif : les résultats restent enregistrés.
      }
    }

    await setDoc(analysisRef, {
      uid,
      createdAt: serverTimestamp(),
      createdAtIso: analysis.createdAt,
      baseFileName: analysis.baseFileName,
      fieldFileName: analysis.fieldFileName,
      options: analysis.options,
      summary: analysis.summary,
      rowCount: analysis.results.length,
      files: storedFiles,
    });

    for (let i = 0; i * CHUNK_SIZE < analysis.results.length; i++) {
      const batch = writeBatch(this.db);
      batch.set(doc(this.db, COLLECTION, id, 'chunks', String(i).padStart(4, '0')), {
        index: i,
        rows: analysis.results.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
      });
      await batch.commit();
    }
    void this.audit.log('FH_ANALYSE_CREEE', `${analysis.baseFileName} ↔ ${analysis.fieldFileName}`, { type: 'fh', id });
    return id;
  }

  list(): Promise<SavedAnalysisInfo[]> {
    return within(this.listImpl(), 20000);
  }

  private async listImpl(): Promise<SavedAnalysisInfo[]> {
    if (!this.db) return [];
    const snap = await getDocs(query(collection(this.db, COLLECTION), where('uid', '==', this.uid)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        const created = data['createdAt'] instanceof Timestamp ? data['createdAt'].toDate().toISOString() : data['createdAtIso'];
        return {
          id: d.id,
          baseFileName: data['baseFileName'] as string,
          fieldFileName: data['fieldFileName'] as string,
          createdAt: created as string,
          summary: data['summary'] as FhSummary,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  load(id: string): Promise<FhAnalysis> {
    return within(this.loadImpl(id), 20000);
  }

  private async loadImpl(id: string): Promise<FhAnalysis> {
    if (!this.db) throw new Error('Firebase n’est pas configuré.');
    const head = await getDoc(doc(this.db, COLLECTION, id));
    if (!head.exists()) throw new Error('Analyse introuvable.');
    const data = head.data();
    const chunks = await getDocs(query(collection(this.db, COLLECTION, id, 'chunks'), orderBy('index')));
    const results = chunks.docs.flatMap((c) => c.data()['rows'] as FhResult[]);
    return {
      options: data['options'] as FhAnalysisOptions,
      summary: data['summary'] as FhSummary,
      results,
      baseFileName: data['baseFileName'] as string,
      fieldFileName: data['fieldFileName'] as string,
      createdAt: data['createdAtIso'] as string,
    };
  }

  remove(id: string): Promise<void> {
    return within(this.removeImpl(id), 20000);
  }

  private async removeImpl(id: string): Promise<void> {
    if (!this.db) return;
    const chunks = await getDocs(collection(this.db, COLLECTION, id, 'chunks'));
    await Promise.all(chunks.docs.map((c) => deleteDoc(c.ref)));
    await deleteDoc(doc(this.db, COLLECTION, id));
    void this.audit.log('FH_ANALYSE_SUPPRIMEE', id, { type: 'fh', id });
  }
}
