import { Injectable, inject, signal } from '@angular/core';
import { Firestore, collection, doc, getDoc, getDocs, writeBatch } from '@angular/fire/firestore';
import { firebaseConfigured } from '../../../../environments/environment';
import { AuditService } from '../../../core/audit.service';
import { AuthService } from '../../../core/auth.service';
import { lireAnsd } from './ansd-import';
import { AnsdData } from './couv.models';

const KEY = 'artp.qos.ansd';
const PART = 350_000; // caractères par document (limite Firestore : 1 Mo)
export interface RefInfo { label: string; kind: 'importé' | 'intégré'; n: number; par?: string; le?: string }

/**
 * Référentiel des localités (ANSD). Il est importé depuis le fichier Excel de l'ANSD — à renouveler chaque année —
 * et enregistré (Firestore : `qosRef/ansd` + `parts`, ou stockage local sans Firebase). Faute d'import, le référentiel
 * intégré à l'application (version initiale) peut être utilisé.
 */
@Injectable({ providedIn: 'root' })
export class AnsdService {
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly auth = inject(AuthService);
  private readonly audit = inject(AuditService);
  readonly data = signal<AnsdData | null>(null);
  readonly info = signal<RefInfo | null>(null);
  readonly error = signal('');
  readonly checked = signal(false);
  private p: Promise<void> | null = null;

  /** Cherche un référentiel importé ; ne charge jamais le référentiel intégré. */
  init(): Promise<void> {
    this.p ??= this.readStored().then((r) => { if (r) { this.data.set(r.data); this.info.set(r.info); } }).catch(() => undefined).finally(() => this.checked.set(true));
    return this.p;
  }

  /** Référentiel importé s'il existe, sinon référentiel intégré. */
  async load(): Promise<AnsdData> {
    await this.init();
    const d = this.data(); if (d) return d;
    return this.useBuiltin();
  }

  async useBuiltin(): Promise<AnsdData> {
    try {
      const r = await fetch('/data/ansd.json'); if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as AnsdData; this.data.set(d); this.info.set({ label: d.source, kind: 'intégré', n: d.n }); this.error.set(''); return d;
    } catch (e) { this.error.set('Référentiel ANSD introuvable.'); throw e; }
  }

  /** Importe le fichier Excel de l'ANSD et le met à disposition de tous les agents. */
  async importFile(f: File, label: string): Promise<{ ignorees: number }> {
    const { data, ignorees } = lireAnsd(await f.arrayBuffer(), f.name);
    const u = this.auth.user();
    const info: RefInfo = { label: label.trim() || f.name, kind: 'importé', n: data.n, par: u?.name || u?.email?.split('@')[0] || 'Agent', le: new Date().toISOString() };
    const json = JSON.stringify(data);
    if (!this.db) {
      try { localStorage.setItem(KEY, JSON.stringify({ info, json })); } catch { this.error.set('Stockage local plein : le référentiel reste disponible jusqu’à la fermeture de la page.'); }
    } else {
      const b = writeBatch(this.db); const nb = Math.ceil(json.length / PART);
      b.set(doc(this.db, 'qosRef', 'ansd'), { ...info, nParts: nb, uid: u?.uid ?? '' });
      for (let i = 0; i < nb; i++) b.set(doc(this.db, 'qosRef', 'ansd', 'parts', `p${String(i).padStart(3, '0')}`), { s: json.slice(i * PART, (i + 1) * PART) });
      await b.commit();
    }
    this.data.set(data); this.info.set(info); this.error.set('');
    void this.audit.log('QOS_REF_IMPORT', `${info.label} (${data.n} localités)`, { type: 'qosRef', id: 'ansd' });
    return { ignorees };
  }

  private async readStored(): Promise<{ data: AnsdData; info: RefInfo } | null> {
    if (!this.db) {
      try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { info: RefInfo; json: string } | null; return s ? { info: s.info, data: JSON.parse(s.json) as AnsdData } : null; } catch { return null; }
    }
    if (!this.auth.user()) return null;
    const m = await getDoc(doc(this.db, 'qosRef', 'ansd')); if (!m.exists()) return null;
    const info = m.data() as RefInfo & { nParts: number };
    const parts = await getDocs(collection(this.db, 'qosRef', 'ansd', 'parts'));
    const json = parts.docs.sort((a, b) => a.id.localeCompare(b.id)).slice(0, info.nParts).map((d) => d.data()['s'] as string).join('');
    return { info, data: JSON.parse(json) as AnsdData };
  }

  regionOf(d: AnsdData, i: number): number { return d.depts[d.communes[d.commune[i]][1]][1]; }
  deptOf(d: AnsdData, i: number): number { return d.communes[d.commune[i]][1]; }
}
