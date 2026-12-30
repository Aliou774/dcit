import { Injectable, effect, inject, signal } from '@angular/core';
import { Firestore, collection, deleteDoc, doc, onSnapshot, orderBy, query, setDoc, updateDoc } from '@angular/fire/firestore';
import { AuthService } from '../../../core/auth.service';
import { firebaseConfigured } from '../../../../environments/environment';
import { Plainte } from '../models';
import { AuditService } from '../../../core/audit.service';

const COLLECTION = 'plaintes';
const LOCAL_KEY = 'artp.interf.plaintes';
export type NewPlainte = Omit<Plainte, 'id' | 'numero' | 'createdAt' | 'uid' | 'ownerName' | 'ownerEmail' | 'statut' | 'pvIds'>;
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** Plaintes de brouillage : Firestore (partagé entre agents, temps réel) ou stockage local sans Firebase. */
@Injectable({ providedIn: 'root' })
export class PlainteStore {
  private readonly auth = inject(AuthService);
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly audit = inject(AuditService);
  readonly items = signal<Plainte[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  private unsub: (() => void) | null = null;

  constructor() {
    if (!this.db) {
      try { this.items.set(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as Plainte[]); } catch { this.items.set([]); }
      this.loading.set(false);
      return;
    }
    effect(() => {
      const u = this.auth.user();
      this.unsub?.(); this.unsub = null;
      if (!u) { this.items.set([]); return; }
      this.loading.set(true);
      this.unsub = onSnapshot(query(collection(this.db!, COLLECTION), orderBy('createdAt', 'desc')),
        (snap) => { this.items.set(snap.docs.map((d) => ({ ...(d.data() as Plainte), id: d.id }))); this.error.set(''); this.loading.set(false); },
        (e) => { this.error.set(e.code === 'permission-denied' ? 'Accès refusé : publiez les règles Firestore (collection « plaintes »).' : `Lecture impossible : ${e.message}`); this.loading.set(false); });
    });
  }

  get(id: string) { return this.items().find((p) => p.id === id); }
  private persist(list: Plainte[]) { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list)); } catch { /* stockage indisponible */ } }

  async add(p: NewPlainte): Promise<Plainte> {
    const u = this.auth.user();
    const now = new Date();
    const numero = `PL-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const d: Plainte = { ...clean(p), id: numero, numero, createdAt: now.toISOString(), uid: u?.uid ?? 'local', ownerName: u?.name ?? 'Mode local', ownerEmail: u?.email ?? '', statut: 'NOUVELLE', pvIds: [] };
    if (!this.db) { const list = [d, ...this.items()]; this.items.set(list); this.persist(list); return d; }
    const ref = doc(collection(this.db, COLLECTION));
    const saved = { ...d, id: ref.id };
    await setDoc(ref, clean(saved));
    void this.audit.log('PLAINTE_CREE', `${saved.numero} · ${saved.localite}`, { type: 'plainte', id: saved.id });
    return saved;
  }

  async remove(id: string): Promise<void> {
    if (!this.db) { const list = this.items().filter((p) => p.id !== id); this.items.set(list); this.persist(list); return; }
    await deleteDoc(doc(this.db, COLLECTION, id));
    void this.audit.log('PLAINTE_SUPPRIMEE', id, { type: 'plainte', id });
  }

  async patch(id: string, patch: Partial<Plainte>): Promise<void> {
    if (!this.db) { const list = this.items().map((p) => (p.id === id ? { ...p, ...patch } : p)); this.items.set(list); this.persist(list); return; }
    await updateDoc(doc(this.db, COLLECTION, id), clean(patch) as Record<string, unknown>);
    void this.audit.log('PLAINTE_MODIFIEE', `${id} (${Object.keys(patch).join(', ')})`, { type: 'plainte', id });
  }
}
