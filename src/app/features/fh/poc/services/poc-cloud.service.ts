import { within } from '../../services/firestore-timeout';
import { Injectable, inject } from '@angular/core';
import {
  Firestore, Timestamp, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, writeBatch,
} from '@angular/fire/firestore';
import { Auth } from '@angular/fire/auth';
import { firebaseConfigured } from '../../../../../environments/environment';
import { PocAnalysis, PocConfig, PocResult, PocSummary } from '../poc.models';
import { AuditService } from '../../../../core/audit.service';

const COLLECTION = 'fhPocRuns';
const CHUNK = 60;

export interface SavedPocInfo {
  id: string;
  title: string;
  createdAt: string;
  uid: string;
  runAt: string;
  ownerName: string;
  summary: PocSummary;
  files: { fileName: string; operator: string; rows: number }[];
}

/**
 * Archivage Firebase des analyses du POC :
 *   fhPocRuns/{id}              titre, paramètres, synthèse, fichiers, propriétaire
 *   fhPocRuns/{id}/chunks/{n}   résultats par liaison, par blocs de 60
 */
@Injectable({ providedIn: 'root' })
export class PocCloudService {
  readonly enabled = firebaseConfigured;
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly audit = inject(AuditService);
  private readonly auth = firebaseConfigured ? inject(Auth) : null;

  get currentUid(): string { return this.auth?.currentUser?.uid ?? ''; }

  private get uid(): string {
    const uid = this.auth?.currentUser?.uid;
    if (!uid) throw new Error('Vous devez être connecté.');
    return uid;
  }

  save(a: PocAnalysis, title: string): Promise<string> {
    return within(this.saveImpl(a, title), 60000);
  }

  private async saveImpl(a: PocAnalysis, title: string): Promise<string> {
    if (!this.db) throw new Error('Firebase n’est pas configuré.');
    const head = doc(collection(this.db, COLLECTION));
    await setDoc(head, {
      uid: this.uid,
      ownerName: this.auth?.currentUser?.displayName || (this.auth?.currentUser?.email ?? '').split('@')[0],
      ownerEmail: this.auth?.currentUser?.email ?? '',
      title,
      createdAt: serverTimestamp(),
      createdAtIso: a.createdAt,
      config: a.config,
      summary: a.summary,
      files: a.files,
      systemicMissing: a.systemicMissing,
      rowCount: a.results.length,
    });
    for (let i = 0; i * CHUNK < a.results.length; i++) {
      const batch = writeBatch(this.db);
      batch.set(doc(this.db, COLLECTION, head.id, 'chunks', String(i).padStart(4, '0')), {
        index: i,
        rows: JSON.parse(JSON.stringify(a.results.slice(i * CHUNK, (i + 1) * CHUNK))),
      });
      await batch.commit();
    }
    void this.audit.log('FH_ANALYSE_CREEE', title, { type: 'fh-poc', id: head.id });
    return head.id;
  }

  list(): Promise<SavedPocInfo[]> {
    return within(this.listImpl(), 20000);
  }

  private async listImpl(): Promise<SavedPocInfo[]> {
    if (!this.db) return [];
    const snap = await getDocs(collection(this.db, COLLECTION));
    return snap.docs
      .map((d) => {
        const x = d.data();
        const created = x['createdAt'] instanceof Timestamp ? x['createdAt'].toDate().toISOString() : (x['createdAtIso'] as string);
        return { id: d.id, title: x['title'] as string, createdAt: created, uid: (x['uid'] ?? '') as string, runAt: (x['createdAtIso'] ?? '') as string, ownerName: ((x['ownerName'] as string) || 'Agent ARTP'), summary: x['summary'] as PocSummary, files: (x['files'] ?? []) as SavedPocInfo['files'] };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  load(id: string): Promise<PocAnalysis> {
    return within(this.loadImpl(id), 20000);
  }

  private async loadImpl(id: string): Promise<PocAnalysis> {
    if (!this.db) throw new Error('Firebase n’est pas configuré.');
    const head = await getDoc(doc(this.db, COLLECTION, id));
    if (!head.exists()) throw new Error('Analyse introuvable.');
    const x = head.data();
    const chunks = await getDocs(query(collection(this.db, COLLECTION, id, 'chunks'), orderBy('index')));
    return {
      config: x['config'] as PocConfig,
      summary: x['summary'] as PocSummary,
      results: chunks.docs.flatMap((c) => c.data()['rows'] as PocResult[]),
      files: x['files'] as PocAnalysis['files'],
      systemicMissing: (x['systemicMissing'] ?? []) as string[],
      createdAt: x['createdAtIso'] as string,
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
    void this.audit.log('FH_ANALYSE_SUPPRIMEE', id, { type: 'fh-poc', id });
  }
}
