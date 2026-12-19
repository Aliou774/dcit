import { Injectable, effect, inject, signal } from '@angular/core';
import { Firestore, collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, writeBatch } from '@angular/fire/firestore';
import { firebaseConfigured } from '../../../../environments/environment';
import { AuditService } from '../../../core/audit.service';
import { AuthService } from '../../../core/auth.service';
import { Campagne, LocRow, mergeRows } from './couv.models';

const KEY = 'artp.qos.campagnes';
const KEY_ROWS = 'artp.qos.rows.';
const CHUNK = 250;
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** Campagnes de mesures : résumé + lignes agrégées par localité (Firestore), ou stockage local sans Firebase. */
@Injectable({ providedIn: 'root' })
export class CouvStore {
  private readonly auth = inject(AuthService);
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly audit = inject(AuditService);
  readonly campagnes = signal<Campagne[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  private unsub: (() => void) | null = null;
  private readonly cache = new Map<string, LocRow[]>();

  constructor() {
    if (!this.db) {
      try { this.campagnes.set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as Campagne[]); } catch { this.campagnes.set([]); }
      this.loading.set(false);
      return;
    }
    effect(() => {
      const u = this.auth.user();
      this.unsub?.(); this.unsub = null;
      if (!u) { this.campagnes.set([]); return; }
      this.unsub = onSnapshot(query(collection(this.db!, 'qosCampagnes'), orderBy('createdAt', 'desc')),
        (s) => { this.campagnes.set(s.docs.map((d) => ({ ...(d.data() as Campagne), id: d.id }))); this.error.set(''); this.loading.set(false); },
        (e) => { this.error.set(e.code === 'permission-denied' ? 'Accès refusé : publiez les règles Firestore (collection « qosCampagnes »).' : e.message); this.loading.set(false); });
    });
  }

  async save(c: Campagne, rows: LocRow[]): Promise<void> {
    this.cache.set(c.id, rows);
    if (!this.db) {
      this.campagnes.set([c, ...this.campagnes().filter((x) => x.id !== c.id)]);
      try { localStorage.setItem(KEY, JSON.stringify(this.campagnes())); localStorage.setItem(KEY_ROWS + c.id, JSON.stringify(rows)); }
      catch { this.error.set('Stockage local plein : la campagne reste disponible jusqu’à la fermeture de la page.'); }
    } else {
      const b = writeBatch(this.db);
      b.set(doc(this.db, 'qosCampagnes', c.id), clean(c));
      for (let i = 0; i * CHUNK < rows.length; i++) b.set(doc(this.db, 'qosCampagnes', c.id, 'localites', `c${String(i).padStart(3, '0')}`), { rows: clean(rows.slice(i * CHUNK, (i + 1) * CHUNK)) });
      await b.commit();
    }
    void this.audit.log('QOS_CAMPAGNE_IMPORT', c.nom, { type: 'qosCampagne', id: c.id });
  }

  async rows(id: string): Promise<LocRow[]> {
    const hit = this.cache.get(id); if (hit) return hit;
    let r: LocRow[] = [];
    if (!this.db) { try { r = JSON.parse(localStorage.getItem(KEY_ROWS + id) ?? '[]') as LocRow[]; } catch { r = []; } }
    else { const s = await getDocs(collection(this.db, 'qosCampagnes', id, 'localites')); r = s.docs.flatMap((d) => (d.data()['rows'] ?? []) as LocRow[]); }
    this.cache.set(id, r); return r;
  }

  /** Lignes de plusieurs campagnes, fusionnées localité par localité. */
  async merged(ids: string[]): Promise<LocRow[]> { return mergeRows((await Promise.all(ids.map((i) => this.rows(i)))).flat()); }

  async remove(id: string): Promise<void> {
    const nom = this.campagnes().find((c) => c.id === id)?.nom ?? id;
    this.cache.delete(id);
    if (!this.db) { this.campagnes.set(this.campagnes().filter((c) => c.id !== id)); try { localStorage.setItem(KEY, JSON.stringify(this.campagnes())); localStorage.removeItem(KEY_ROWS + id); } catch { /* */ } }
    else {
      const s = await getDocs(collection(this.db, 'qosCampagnes', id, 'localites'));
      for (const d of s.docs) await deleteDoc(d.ref);
      await deleteDoc(doc(this.db, 'qosCampagnes', id));
    }
    void this.audit.log('QOS_CAMPAGNE_SUPPRIME', nom, { type: 'qosCampagne', id });
  }
}
