import { Injectable, effect, inject, signal } from '@angular/core';
import { Firestore, collection, deleteDoc, doc, documentId, getDocs, onSnapshot, orderBy, query, where, writeBatch } from '@angular/fire/firestore';
import { firebaseConfigured } from '../../../../environments/environment';
import { AuditService } from '../../../core/audit.service';
import { AuthService } from '../../../core/auth.service';
import { Campagne, HexStat, LocRow, mergeRows } from './couv.models';

const KEY = 'artp.qos.campagnes';
const KEY_ROWS = 'artp.qos.rows.';
const CHUNK = 250;
const KEY_PTS = 'artp.qos.pts.';
const PTS_CHUNK = 24500;
const KEY_HEX = 'artp.qos.hex.';
const HEX_CHUNK = 3000;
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
  private readonly cacheHex = new Map<string, HexStat[]>();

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
        (s) => { this.campagnes.set(s.docs.filter((d) => d.data()['type'] !== 'internet').map((d) => ({ ...(d.data() as Campagne), id: d.id }))); this.error.set(''); this.loading.set(false); },
        (e) => { this.error.set(e.code === 'permission-denied' ? 'Accès refusé : publiez les règles Firestore (collection « qosCampagnes »).' : e.message); this.loading.set(false); });
    });
  }

  async save(c: Campagne, rows: LocRow[], pts: number[] = [], hex: HexStat[] = []): Promise<void> {
    this.cache.set(c.id, rows); this.cacheHex.set(c.id, hex);
    if (!this.db) {
      this.campagnes.set([c, ...this.campagnes().filter((x) => x.id !== c.id)]);
      try { localStorage.setItem(KEY, JSON.stringify(this.campagnes())); localStorage.setItem(KEY_ROWS + c.id, JSON.stringify(rows)); if (pts.length) localStorage.setItem(KEY_PTS + c.id, JSON.stringify(pts)); if (hex.length) localStorage.setItem(KEY_HEX + c.id, JSON.stringify(hex)); }
      catch { this.error.set('Stockage local plein : la campagne reste disponible jusqu’à la fermeture de la page.'); }
    } else {
      const col = (k: string) => doc(this.db!, 'qosCampagnes', c.id, 'localites', k);
      const n3 = (i: number) => String(i).padStart(3, '0');
      const docs: { ref: ReturnType<typeof doc>; data: Record<string, unknown>; w: number }[] = [];
      const ajoute = (ref: ReturnType<typeof doc>, data: Record<string, unknown>) => docs.push({ ref, data, w: JSON.stringify(data).length });
      for (let i = 0; i * CHUNK < rows.length; i++) ajoute(col(`c${n3(i)}`), { rows: clean(rows.slice(i * CHUNK, (i + 1) * CHUNK)) });
      for (let i = 0; i * HEX_CHUNK < hex.length; i++) ajoute(col(`x${n3(i)}`), { hex: clean(hex.slice(i * HEX_CHUNK, (i + 1) * HEX_CHUNK)) });
      for (let i = 0; i * PTS_CHUNK < pts.length; i++) ajoute(col(`p${n3(i)}`), { pts: pts.slice(i * PTS_CHUNK, (i + 1) * PTS_CHUNK) });
      // La règle Firestore lit la campagne (getAfter) : elle est donc écrite d'abord, puis les lots par écritures de ≈ 1,2 Mo.
      const bc = writeBatch(this.db); bc.set(doc(this.db, 'qosCampagnes', c.id), clean(c)); await bc.commit();
      try {
        let b = writeBatch(this.db), w = 0, nbOp = 0;
        for (const d of docs) {
          if (nbOp && (w + d.w > 1_200_000 || nbOp >= 100)) { await b.commit(); b = writeBatch(this.db); w = 0; nbOp = 0; }
          b.set(d.ref, d.data); w += d.w; nbOp++;
        }
        if (nbOp) await b.commit();
      } catch (e) {
        try { await deleteDoc(doc(this.db, 'qosCampagnes', c.id)); } catch { /* */ }
        throw e;
      }
    }
    void this.audit.log('QOS_CAMPAGNE_IMPORT', c.nom, { type: 'qosCampagne', id: c.id });
  }

  /** Documents d'une campagne dont l'identifiant commence par une lettre (c : localités, p : points, x : hexagones). */
  private prefixe(id: string, l: string) {
    return query(collection(this.db!, 'qosCampagnes', id, 'localites'), where(documentId(), '>=', l), where(documentId(), '<', String.fromCharCode(l.charCodeAt(0) + 1)));
  }

  async rows(id: string): Promise<LocRow[]> {
    const hit = this.cache.get(id); if (hit) return hit;
    let r: LocRow[] = [];
    if (!this.db) { try { r = JSON.parse(localStorage.getItem(KEY_ROWS + id) ?? '[]') as LocRow[]; } catch { r = []; } }
    else { const s = await getDocs(this.prefixe(id, 'c')); r = s.docs.flatMap((d) => (d.data()['rows'] ?? []) as LocRow[]); }
    this.cache.set(id, r); return r;
  }

  /** Points de mesure échantillonnés d'une campagne : [lat, lon, opérateur, techno, dBm] répétés. */
  async points(id: string, version = 1): Promise<number[]> {
    let p: number[] = [];
    if (!this.db) { try { p = JSON.parse(localStorage.getItem(KEY_PTS + id) ?? '[]') as number[]; } catch { p = []; } }
    else { const s = await getDocs(this.prefixe(id, 'p')); p = s.docs.sort((a, b) => a.id.localeCompare(b.id)).flatMap((d) => (d.data()['pts'] ?? []) as number[]); }
    if (version >= 2) return p;
    // ancien format (5 valeurs) : on complète avec « date et référence inconnues »
    const out: number[] = []; for (let i = 0; i + 4 < p.length; i += 5) out.push(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], -1, -1);
    return out;
  }

  /** Statistiques par hexagone d'une campagne (vide pour une campagne importée avant cette fonction). */
  async hexStats(id: string): Promise<HexStat[]> {
    const hit = this.cacheHex.get(id); if (hit) return hit;
    let r: HexStat[] = [];
    if (!this.db) { try { r = JSON.parse(localStorage.getItem(KEY_HEX + id) ?? '[]') as HexStat[]; } catch { r = []; } }
    else { const s = await getDocs(this.prefixe(id, 'x')); r = s.docs.flatMap((d) => (d.data()['hex'] ?? []) as HexStat[]); }
    this.cacheHex.set(id, r); return r;
  }

  /** Lignes de plusieurs campagnes, fusionnées localité par localité. */
  async merged(ids: string[]): Promise<LocRow[]> { return mergeRows((await Promise.all(ids.map((i) => this.rows(i)))).flat()); }

  async remove(id: string): Promise<void> {
    const nom = this.campagnes().find((c) => c.id === id)?.nom ?? id;
    this.cache.delete(id); this.cacheHex.delete(id);
    if (!this.db) { this.campagnes.set(this.campagnes().filter((c) => c.id !== id)); try { localStorage.setItem(KEY, JSON.stringify(this.campagnes())); localStorage.removeItem(KEY_ROWS + id); localStorage.removeItem(KEY_PTS + id); localStorage.removeItem(KEY_HEX + id); } catch { /* */ } }
    else {
      const s = await getDocs(collection(this.db, 'qosCampagnes', id, 'localites'));
      for (const d of s.docs) await deleteDoc(d.ref);
      await deleteDoc(doc(this.db, 'qosCampagnes', id));
    }
    void this.audit.log('QOS_CAMPAGNE_SUPPRIME', nom, { type: 'qosCampagne', id });
  }
}
