import { Injectable, effect, inject, signal } from '@angular/core';
import { Firestore, collection, deleteDoc, doc, onSnapshot, orderBy, query, setDoc } from '@angular/fire/firestore';
import { AuthService } from '../../../core/auth.service';
import { firebaseConfigured } from '../../../../environments/environment';
import { Demantelement } from '../models';
import { AuditService } from '../../../core/audit.service';

const COLLECTION = 'demantelements';
const LOCAL_KEY = 'artp.interf.pv';

export type NewPv = Omit<Demantelement, 'id' | 'numero' | 'createdAt' | 'uid' | 'ownerName' | 'ownerEmail'>;

const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** Registre des PV de démantèlement : Firestore (partagé entre agents, temps réel) ou stockage local sans Firebase. */
@Injectable({ providedIn: 'root' })
export class InterfStore {
  private readonly auth = inject(AuthService);
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly audit = inject(AuditService);
  readonly items = signal<Demantelement[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly cloud = firebaseConfigured;
  private unsub: (() => void) | null = null;

  constructor() {
    if (!this.db) {
      try { this.items.set(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as Demantelement[]); } catch { this.items.set([]); }
      this.loading.set(false);
      return;
    }
    effect(() => {
      const u = this.auth.user();
      this.unsub?.();
      this.unsub = null;
      if (!u) { this.items.set([]); return; }
      this.loading.set(true);
      this.unsub = onSnapshot(
        query(collection(this.db!, COLLECTION), orderBy('createdAt', 'desc')),
        (snap) => {
          this.items.set(snap.docs.map((d) => ({ ...(d.data() as Demantelement), id: d.id })));
          this.error.set('');
          this.loading.set(false);
        },
        (e) => {
          this.error.set(e.code === 'permission-denied' ? 'Accès refusé : publiez les règles Firestore (collection « demantelements ») et vérifiez que votre adresse e-mail est confirmée.' : `Lecture impossible : ${e.message}`);
          this.loading.set(false);
        },
      );
    });
  }

  get(id: string): Demantelement | undefined {
    return this.items().find((d) => d.id === id);
  }

  private persistLocal(list: Demantelement[]) {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list)); } catch { /* stockage indisponible */ }
  }

  async add(p: NewPv): Promise<Demantelement> {
    const u = this.auth.user();
    const now = new Date();
    const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
    const numero = `DEM-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${rnd}`;
    const d: Demantelement = { ...clean(p), id: numero, numero, createdAt: now.toISOString(), uid: u?.uid ?? 'local', ownerName: u?.name ?? 'Mode local', ownerEmail: u?.email ?? '' };
    if (!this.db) {
      const list = [d, ...this.items()];
      this.items.set(list);
      this.persistLocal(list);
      return d;
    }
    const ref = doc(collection(this.db, COLLECTION));
    const saved = { ...d, id: ref.id };
    await setDoc(ref, clean(saved));
    void this.audit.log('PV_CREE', `${saved.numero} · ${saved.raisonSociale}`, { type: 'pv', id: saved.id });
    return saved;
  }

  /** Modifie un PV existant (réservé à son auteur par les règles Firestore) en conservant numéro, date de création et auteur. */
  async update(id: string, p: NewPv): Promise<Demantelement> {
    const old = this.get(id);
    if (!old) throw new Error('PV introuvable');
    const d: Demantelement = { ...clean(p), id: old.id, numero: old.numero, createdAt: old.createdAt, uid: old.uid, ownerName: old.ownerName, ownerEmail: old.ownerEmail };
    if (!this.db) {
      const list = this.items().map((x) => (x.id === id ? d : x));
      this.items.set(list);
      this.persistLocal(list);
      return d;
    }
    await setDoc(doc(this.db, COLLECTION, id), clean(d));
    void this.audit.log('PV_MODIFIE', `${d.numero} · ${d.raisonSociale}`, { type: 'pv', id });
    return d;
  }

  async remove(id: string): Promise<void> {
    if (!this.db) {
      const list = this.items().filter((d) => d.id !== id);
      this.items.set(list);
      this.persistLocal(list);
      return;
    }
    const old = this.get(id);
    await deleteDoc(doc(this.db, COLLECTION, id));
    void this.audit.log('PV_SUPPRIME', old?.numero ?? id, { type: 'pv', id });
  }
}
