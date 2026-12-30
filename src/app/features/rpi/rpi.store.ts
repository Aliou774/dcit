import { Injectable, effect, inject, signal } from '@angular/core';
import { Firestore, collection, deleteDoc, doc, onSnapshot, orderBy, query, setDoc } from '@angular/fire/firestore';
import { firebaseConfigured } from '../../../environments/environment';
import { AuditService } from '../../core/audit.service';
import { AuthService } from '../../core/auth.service';
import { Planning, RpiKind, RpiPv, RpiType } from './rpi.models';

const LOCAL_KEY = 'artp.rpi.pv';
const LOCAL_PLAN = 'artp.rpi.planning';
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** PV RPI (VSAT, BLR, PMR et mises sous scellé) et planning annuel : Firestore ou stockage local sans Firebase. */
@Injectable({ providedIn: 'root' })
export class RpiStore {
  private readonly auth = inject(AuthService);
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly audit = inject(AuditService);
  readonly items = signal<RpiPv[]>([]);
  readonly plans = signal<Record<string, Planning>>({});
  readonly loading = signal(true);
  readonly error = signal('');
  private unsub: (() => void)[] = [];

  constructor() {
    if (!this.db) {
      try { this.items.set(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as RpiPv[]); } catch { this.items.set([]); }
      try { this.plans.set(JSON.parse(localStorage.getItem(LOCAL_PLAN) ?? '{}') as Record<string, Planning>); } catch { this.plans.set({}); }
      this.loading.set(false);
      return;
    }
    effect(() => {
      const u = this.auth.user();
      this.unsub.forEach((f) => f()); this.unsub = [];
      if (!u) { this.items.set([]); this.plans.set({}); return; }
      this.loading.set(true);
      const denied = (e: { code?: string; message: string }) => { this.error.set(e.code === 'permission-denied' ? 'Accès refusé : publiez les règles Firestore (collections « rpiPv » et « rpiPlanning »).' : `Lecture impossible : ${e.message}`); this.loading.set(false); };
      this.unsub.push(onSnapshot(query(collection(this.db!, 'rpiPv'), orderBy('createdAt', 'desc')),
        (snap) => { this.items.set(snap.docs.map((d) => ({ ...(d.data() as RpiPv), id: d.id }))); this.error.set(''); this.loading.set(false); }, denied));
      this.unsub.push(onSnapshot(collection(this.db!, 'rpiPlanning'),
        (snap) => { const m: Record<string, Planning> = {}; snap.docs.forEach((d) => { m[d.id] = (d.data()['cats'] ?? {}) as Planning; }); this.plans.set(m); }, () => undefined));
    });
  }

  private persist(list: RpiPv[]) { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list)); } catch { /* stockage indisponible */ } }
  get(id: string) { return this.items().find((p) => p.id === id); }

  /** Numéro suivant : VSAT-2026-001 (contrôle) ou VSAT-R-2026-001 (résiliation). */
  nextNumero(type: RpiType, kind: RpiKind, year = new Date().getFullYear()): string {
    const pre = `${type}-${kind === 'RESILIATION' ? 'R-' : ''}${year}-`;
    const max = this.items().filter((p) => p.numero.startsWith(pre)).reduce((m, p) => Math.max(m, Number(p.numero.slice(pre.length)) || 0), 0);
    return `${pre}${String(max + 1).padStart(3, '0')}`;
  }

  async save(pv: RpiPv, isNew: boolean): Promise<void> {
    if (!this.db) {
      const list = [pv, ...this.items().filter((x) => x.id !== pv.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      this.items.set(list); this.persist(list);
    } else await setDoc(doc(this.db, 'rpiPv', pv.id), clean(pv));
    void this.audit.log(isNew ? 'RPI_PV_CREE' : 'RPI_PV_MODIFIE', pv.numero, { type: 'rpiPv', id: pv.id });
  }

  async remove(id: string): Promise<void> {
    const n = this.get(id)?.numero ?? id;
    if (!this.db) { const list = this.items().filter((x) => x.id !== id); this.items.set(list); this.persist(list); } else await deleteDoc(doc(this.db, 'rpiPv', id));
    void this.audit.log('RPI_PV_SUPPRIME', n, { type: 'rpiPv', id });
  }

  async savePlanning(year: number, cats: Planning): Promise<void> {
    const next = { ...this.plans(), [String(year)]: cats };
    if (!this.db) { this.plans.set(next); try { localStorage.setItem(LOCAL_PLAN, JSON.stringify(next)); } catch { /* */ } return; }
    await setDoc(doc(this.db, 'rpiPlanning', String(year)), clean({ cats, updatedAt: new Date().toISOString() }));
  }
}
