import { Injectable, effect, inject, signal } from '@angular/core';
import { Firestore, collection, deleteDoc, doc, documentId, getDocs, onSnapshot, orderBy, query, where, writeBatch } from '@angular/fire/firestore';
import { firebaseConfigured } from '../../../../environments/environment';
import { AuditService } from '../../../core/audit.service';
import { AuthService } from '../../../core/auth.service';
import { Dict, Mes, STRIDE, decoder, encoder } from './internet.models';

/** Campagne de qualité de service « Internet mobile » (stockée dans la collection `qosCampagnes`, type `internet`). */
export interface CampInternet {
  id: string; type: 'internet'; nom: string; uid: string; ownerName: string; createdAt: string;
  ops: string[]; fichiers: string[]; periode: [string, string] | null; n: { web: number; dl: number; ul: number }; dict: Dict;
}
const KEY = 'artp.qos.internet.camps', KEY_D = 'artp.qos.internet.d.';
const CHUNK = 4000;
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

@Injectable({ providedIn: 'root' })
export class InternetStore {
  private readonly auth = inject(AuthService);
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly audit = inject(AuditService);
  readonly campagnes = signal<CampInternet[]>([]);
  readonly error = signal('');
  private unsub: (() => void) | null = null;
  private readonly cache = new Map<string, Mes[]>();

  constructor() {
    if (!this.db) { try { this.campagnes.set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as CampInternet[]); } catch { this.campagnes.set([]); } return; }
    effect(() => {
      const u = this.auth.user(); this.unsub?.(); this.unsub = null;
      if (!u) { this.campagnes.set([]); return; }
      this.unsub = onSnapshot(query(collection(this.db!, 'qosCampagnes'), orderBy('createdAt', 'desc')),
        (s) => { this.campagnes.set(s.docs.map((d) => ({ ...(d.data() as CampInternet), id: d.id })).filter((c) => c.type === 'internet')); this.error.set(''); },
        (e) => this.error.set(e.code === 'permission-denied' ? 'Accès refusé : publiez les règles Firestore (collection « qosCampagnes »).' : e.message));
    });
  }

  async save(nom: string, ms: Mes[], fichiers: string[]): Promise<CampInternet> {
    const u = this.auth.user(); const { dict, flat } = encoder(ms);
    let tmin = Infinity, tmax = 0; for (const m of ms) if (m.t > 0) { if (m.t < tmin) tmin = m.t; if (m.t > tmax) tmax = m.t; } const j = (t: number) => new Date(t).toISOString().slice(0, 10);
    const c: CampInternet = { id: `i${Date.now().toString(36)}`, type: 'internet', nom, uid: u?.uid ?? 'local', ownerName: u?.name || u?.email?.split('@')[0] || 'Agent ARTP', createdAt: new Date().toISOString(),
      ops: dict.ops, fichiers, periode: tmax > 0 ? [j(tmin), j(tmax)] : null,
      n: { web: ms.filter((m) => m.svc === 'web').length, dl: ms.filter((m) => m.svc === 'dl').length, ul: ms.filter((m) => m.svc === 'ul').length }, dict };
    this.cache.set(c.id, ms);
    if (!this.db) {
      this.campagnes.set([c, ...this.campagnes()]);
      try { localStorage.setItem(KEY, JSON.stringify(this.campagnes())); localStorage.setItem(KEY_D + c.id, JSON.stringify(flat)); }
      catch { this.error.set('Stockage local plein : la campagne reste disponible jusqu’à la fermeture de la page.'); }
    } else {
      const bc = writeBatch(this.db); bc.set(doc(this.db, 'qosCampagnes', c.id), clean(c)); await bc.commit();
      try {
        let b = writeBatch(this.db), w = 0, nb = 0;
        for (let i = 0; i * CHUNK * STRIDE < flat.length; i++) {
          const part = flat.slice(i * CHUNK * STRIDE, (i + 1) * CHUNK * STRIDE); const taille = part.length * 9;
          if (nb && (w + taille > 1_200_000 || nb >= 100)) { await b.commit(); b = writeBatch(this.db); w = 0; nb = 0; }
          b.set(doc(this.db, 'qosCampagnes', c.id, 'localites', `p${String(i).padStart(3, '0')}`), { v: part }); w += taille; nb++;
        }
        if (nb) await b.commit();
      } catch (e) { try { await deleteDoc(doc(this.db, 'qosCampagnes', c.id)); } catch { /* */ } this.cache.delete(c.id); throw e; }
    }
    void this.audit.log('QOS_CAMPAGNE_IMPORT', nom, { type: 'qosCampagne', id: c.id });
    return c;
  }

  async mesures(c: CampInternet): Promise<Mes[]> {
    const hit = this.cache.get(c.id); if (hit) return hit;
    let flat: number[] = [];
    if (!this.db) { try { flat = JSON.parse(localStorage.getItem(KEY_D + c.id) ?? '[]') as number[]; } catch { flat = []; } }
    else {
      const s = await getDocs(query(collection(this.db, 'qosCampagnes', c.id, 'localites'), where(documentId(), '>=', 'p'), where(documentId(), '<', 'q')));
      flat = s.docs.sort((a, b) => a.id.localeCompare(b.id)).flatMap((d) => (d.data()['v'] ?? []) as number[]);
    }
    const r = decoder(c.dict, flat); this.cache.set(c.id, r); return r;
  }

  async remove(c: CampInternet): Promise<void> {
    this.cache.delete(c.id);
    if (!this.db) { this.campagnes.set(this.campagnes().filter((x) => x.id !== c.id)); try { localStorage.setItem(KEY, JSON.stringify(this.campagnes())); localStorage.removeItem(KEY_D + c.id); } catch { /* */ } }
    else { const s = await getDocs(collection(this.db, 'qosCampagnes', c.id, 'localites')); for (const d of s.docs) await deleteDoc(d.ref); await deleteDoc(doc(this.db, 'qosCampagnes', c.id)); }
    void this.audit.log('QOS_CAMPAGNE_SUPPRIME', c.nom, { type: 'qosCampagne', id: c.id });
  }
}
