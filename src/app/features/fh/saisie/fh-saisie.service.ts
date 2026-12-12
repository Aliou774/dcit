import { Injectable, effect, inject, signal } from '@angular/core';
import { Firestore, arrayUnion, collection, deleteDoc, doc, onSnapshot, query, setDoc, updateDoc, where } from '@angular/fire/firestore';
import { firebaseConfigured } from '../../../../environments/environment';
import { AuthService } from '../../../core/auth.service';
import { SaisieRow, isBlank } from './fh-saisie.models';

const COLLECTION = 'fhSaisies';
const LOCAL_KEY = 'artp.fh.saisies.lots';
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** Une saisie = un document regroupant toutes les liaisons saisies (1 à plusieurs centaines). */
export interface SaisieLot {
  id: string;
  uid: string;
  createdAt: string;
  updatedAt: string;
  rows: SaisieRow[];
}

/** Saisie directe des liaisons FH : un document Firestore par saisie (lot), complété à chaque enregistrement. */
@Injectable({ providedIn: 'root' })
export class FhSaisieService {
  private readonly auth = inject(AuthService);
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  readonly lots = signal<SaisieLot[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  private unsub: (() => void) | null = null;

  constructor() {
    if (!this.db) {
      try { this.lots.set(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as SaisieLot[]); } catch { this.lots.set([]); }
      this.loading.set(false);
      return;
    }
    effect(() => {
      const u = this.auth.user();
      this.unsub?.(); this.unsub = null;
      if (!u) { this.lots.set([]); return; }
      this.loading.set(true);
      this.unsub = onSnapshot(query(collection(this.db!, COLLECTION), where('uid', '==', u.uid)),
        (snap) => {
          const lots = snap.docs.map((d) => {
            const x = d.data() as Partial<SaisieLot> & Partial<SaisieRow>;
            // anciens documents (une liaison par document) : présentés comme des saisies d'une ligne
            const rows = Array.isArray(x.rows) ? x.rows : [x as SaisieRow];
            return { id: d.id, uid: x.uid ?? u.uid, createdAt: x.createdAt ?? (x as { updatedAt?: string }).updatedAt ?? '', updatedAt: (x as { updatedAt?: string }).updatedAt ?? '', rows } as SaisieLot;
          }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          this.lots.set(lots); this.error.set(''); this.loading.set(false);
        },
        (e) => { this.error.set(e.code === 'permission-denied' ? 'Accès refusé : publiez les règles Firestore (collection « fhSaisies »).' : `Lecture impossible : ${e.message}`); this.loading.set(false); });
    });
  }

  /**
   * Ajoute les liaisons non vides au document `lotId`, ou crée un nouveau document si `lotId` est nul.
   * Retourne l'identifiant du document et le nombre de liaisons ajoutées.
   */
  async append(lotId: string | null, rows: SaisieRow[]): Promise<{ id: string; added: number }> {
    const add = rows.filter((r) => !isBlank(r)).map((r) => clean({ ...r }));
    if (!add.length) return { id: lotId ?? '', added: 0 };
    const now = new Date().toISOString();
    const uid = this.auth.user()?.uid ?? 'local';
    if (!this.db) {
      const lots = [...this.lots()];
      const i = lots.findIndex((l) => l.id === lotId);
      if (i >= 0) lots[i] = { ...lots[i], rows: [...lots[i].rows, ...add], updatedAt: now };
      else lots.unshift({ id: lotId ?? crypto.randomUUID(), uid, createdAt: now, updatedAt: now, rows: add });
      this.lots.set(lots);
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(lots)); } catch { /* stockage indisponible */ }
      return { id: i >= 0 ? lots[i].id : lots[0].id, added: add.length };
    }
    if (lotId && this.lots().some((l) => l.id === lotId)) {
      await updateDoc(doc(this.db, COLLECTION, lotId), { rows: arrayUnion(...add), updatedAt: now });
      return { id: lotId, added: add.length };
    }
    const id = crypto.randomUUID();
    await setDoc(doc(this.db, COLLECTION, id), { id, uid, createdAt: now, updatedAt: now, rows: add });
    return { id, added: add.length };
  }

  async remove(lotId: string): Promise<void> {
    if (!this.db) {
      const lots = this.lots().filter((l) => l.id !== lotId);
      this.lots.set(lots);
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(lots)); } catch { /* stockage indisponible */ }
      return;
    }
    await deleteDoc(doc(this.db, COLLECTION, lotId));
  }
}
