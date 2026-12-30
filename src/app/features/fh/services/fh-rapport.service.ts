import { Injectable, effect, inject, signal } from '@angular/core';
import { Firestore, collection, deleteDoc, doc, getDoc, onSnapshot, setDoc } from '@angular/fire/firestore';
import { firebaseConfigured } from '../../../../environments/environment';
import { AuditService } from '../../../core/audit.service';
import { AuthService } from '../../../core/auth.service';
import { saveDocx } from '../../../core/report/docx-kit';

const COLLECTION = 'fhRapports';
const LOCAL_KEY = 'artp.fh.rapports';

/** Rapport de conformité archivé. Le fichier Word est dans `fhRapports/{id}/fichier/docx` (le document principal reste léger pour la liste). */
export interface RapportInfo {
  id: string;
  uid: string;
  ownerName: string;
  libelle: string;
  createdAt: string;
  baseFileName: string;
  fieldFileName: string;
  fileName: string;
  size: number;
  controlees: number;
  conformes: number;
  nonConformes: number;
  tauxConformite: number;
}

const toB64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Archive des rapports Word générés après la confrontation « Conformité base / terrain ». */
@Injectable({ providedIn: 'root' })
export class FhRapportService {
  private readonly auth = inject(AuthService);
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly audit = inject(AuditService);
  readonly rapports = signal<RapportInfo[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  private unsub: (() => void) | null = null;
  private local: (RapportInfo & { b64: string })[] = [];

  constructor() {
    if (!this.db) {
      try { this.local = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]'); } catch { this.local = []; }
      this.publishLocal(); this.loading.set(false);
      return;
    }
    effect(() => {
      const u = this.auth.user();
      this.unsub?.(); this.unsub = null;
      if (!u) { this.rapports.set([]); return; }
      this.unsub = onSnapshot(collection(this.db!, COLLECTION),
        (snap) => {
          this.rapports.set(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RapportInfo, 'id'>) })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
          this.error.set(''); this.loading.set(false);
        },
        (e) => { this.error.set(e.code === 'permission-denied' ? 'Accès refusé : publiez les règles Firestore mises à jour (collection « fhRapports »).' : `Lecture impossible : ${e.message}`); this.loading.set(false); });
    });
  }

  private publishLocal() { this.rapports.set(this.local.map(({ b64: _b, ...r }) => r).sort((a, b) => b.createdAt.localeCompare(a.createdAt))); }

  /** Enregistre un rapport Word ; retourne son identifiant. */
  async save(docx: Uint8Array, info: Omit<RapportInfo, 'id' | 'uid' | 'ownerName' | 'createdAt' | 'size'>): Promise<string> {
    const u = this.auth.user();
    const id = crypto.randomUUID();
    const meta: RapportInfo = { ...info, id, uid: u?.uid ?? 'local', ownerName: u?.name ?? '', createdAt: new Date().toISOString(), size: docx.length };
    const b64 = toB64(docx);
    if (!this.db) { this.local.unshift({ ...meta, b64 }); try { localStorage.setItem(LOCAL_KEY, JSON.stringify(this.local)); } catch { /* quota */ } this.publishLocal(); return id; }
    const { id: _i, ...data } = meta;
    await setDoc(doc(this.db, COLLECTION, id), data);
    await setDoc(doc(this.db, COLLECTION, id, 'fichier', 'docx'), { b64 });
    void this.audit.log('FH_ANALYSE_CREEE', `Rapport FH « ${info.libelle} »`, { type: 'fh-rapport', id });
    return id;
  }

  async download(r: RapportInfo): Promise<void> {
    let b64 = '';
    if (!this.db) b64 = this.local.find((x) => x.id === r.id)?.b64 ?? '';
    else b64 = ((await getDoc(doc(this.db, COLLECTION, r.id, 'fichier', 'docx'))).data()?.['b64'] as string) ?? '';
    if (!b64) throw new Error('Fichier du rapport introuvable.');
    saveDocx(fromB64(b64), r.fileName);
  }

  /** Suppression réservée à l'auteur du rapport et à l'administrateur. */
  canDelete(r: RapportInfo): boolean { return this.auth.isAdmin() || r.uid === (this.auth.user()?.uid ?? ''); }

  async remove(r: RapportInfo): Promise<void> {
    if (!this.canDelete(r)) throw new Error('Seul l’auteur du rapport ou l’administrateur peut le supprimer.');
    if (!this.db) { this.local = this.local.filter((x) => x.id !== r.id); try { localStorage.setItem(LOCAL_KEY, JSON.stringify(this.local)); } catch { /* quota */ } this.publishLocal(); return; }
    await deleteDoc(doc(this.db, COLLECTION, r.id, 'fichier', 'docx'));
    await deleteDoc(doc(this.db, COLLECTION, r.id));
    void this.audit.log('FH_ANALYSE_SUPPRIMEE', `Rapport FH « ${r.libelle} »`, { type: 'fh-rapport', id: r.id });
  }
}
