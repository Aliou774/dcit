import { Injectable, effect, inject, signal } from '@angular/core';
import { Firestore, collection, doc, onSnapshot, orderBy, query, setDoc, updateDoc } from '@angular/fire/firestore';
import { AuthService } from '../../core/auth.service';
import { firebaseConfigured } from '../../../environments/environment';
import { Ticket } from './qos.models';
import { AuditService } from '../../core/audit.service';

const COLLECTION = 'suivis';
const LOCAL_KEY = 'artp.qos.suivis';
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** Tickets de suivi QoS/QoE : Firestore (partagé, temps réel) ou stockage local sans Firebase. */
@Injectable({ providedIn: 'root' })
export class QosStore {
  private readonly auth = inject(AuthService);
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly audit = inject(AuditService);
  readonly items = signal<Ticket[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  private unsub: (() => void) | null = null;

  constructor() {
    if (!this.db) {
      try { this.items.set(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as Ticket[]); } catch { this.items.set([]); }
      this.loading.set(false);
      return;
    }
    effect(() => {
      const u = this.auth.user();
      this.unsub?.(); this.unsub = null;
      if (!u) { this.items.set([]); return; }
      this.loading.set(true);
      this.unsub = onSnapshot(query(collection(this.db!, COLLECTION), orderBy('createdAt', 'desc')),
        (snap) => { this.items.set(snap.docs.map((d) => ({ ...(d.data() as Ticket), id: d.id }))); this.error.set(''); this.loading.set(false); },
        (e) => { this.error.set(e.code === 'permission-denied' ? 'Accès refusé : publiez les règles Firestore (collection « suivis »).' : `Lecture impossible : ${e.message}`); this.loading.set(false); });
    });
  }

  private persist(list: Ticket[]) { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list)); } catch { /* stockage indisponible */ } }
  get(id: string) { return this.items().find((t) => t.id === id); }

  /** Création du ticket à l'enregistrement d'un PV (idempotente : l'identifiant du ticket est celui du PV). */
  async create(t: Ticket): Promise<void> {
    if (!this.db) { const list = [t, ...this.items().filter((x) => x.id !== t.id)]; this.items.set(list); this.persist(list); return; }
    await setDoc(doc(this.db, COLLECTION, t.id), clean(t));
  }

  async patch(id: string, patch: Partial<Ticket>): Promise<void> {
    if (!this.db) { const list = this.items().map((t) => (t.id === id ? { ...t, ...patch } : t)); this.items.set(list); this.persist(list); return; }
    await updateDoc(doc(this.db, COLLECTION, id), clean(patch) as Record<string, unknown>);
    void this.audit.log('QOS_MAJ', `${this.get(id)?.pvNumero ?? id} (${Object.keys(patch).join(', ')})`, { type: 'ticket', id });
  }
}
