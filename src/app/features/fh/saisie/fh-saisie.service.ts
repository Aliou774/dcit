import { Injectable, effect, inject, signal } from '@angular/core';
import { Firestore, collection, deleteDoc, deleteField, doc, getDocs, onSnapshot, query, setDoc, updateDoc, where, writeBatch } from '@angular/fire/firestore';
import { firebaseConfigured } from '../../../../environments/environment';
import { AuthService } from '../../../core/auth.service';
import { AuditService } from '../../../core/audit.service';
import { Fiche, SaisieRow, countLiaisons, liaisonBlank, rowsToFiches } from './fh-saisie.models';

const COLLECTION = 'fhSaisies';
const SUB = 'fiches';
const LOCAL_KEY = 'artp.fh.saisies.dossiers';
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/**
 * Un dossier de saisie (fichier de compilation) regroupe les fiches saisies.
 * Dans Firestore : un document `fhSaisies/{id}` (résumé) + une sous-collection `fiches` (un document par fiche, signatures comprises).
 */
export interface Dossier {
  id: string;
  /** Libellé choisi par l'agent à la création du dossier. */
  libelle?: string;
  uid: string;
  createdAt: string;
  updatedAt: string;
  operateurs: string[];
  nbFiches: number;
  nbLiaisons: number;
  apercu: string[];
  /** Ancien format : liaisons enregistrées dans le document (converties en fiches à la première modification). */
  legacyRows?: SaisieRow[];
}
interface LocalDossier extends Dossier { fiches: Fiche[] }

const summarize = (fiches: Fiche[]) => ({
  operateurs: [...new Set(fiches.map((f) => f.operateur).filter(Boolean))],
  nbFiches: fiches.length,
  nbLiaisons: countLiaisons(fiches),
  apercu: fiches.slice(0, 4).map((f) => f.nomA || f.siteIdA).filter(Boolean),
});

@Injectable({ providedIn: 'root' })
export class FhSaisieService {
  private readonly auth = inject(AuthService);
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly audit = inject(AuditService);
  readonly dossiers = signal<Dossier[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  private unsub: (() => void) | null = null;
  private local: LocalDossier[] = [];

  constructor() {
    if (!this.db) {
      try { this.local = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as LocalDossier[]; } catch { this.local = []; }
      this.publishLocal();
      this.loading.set(false);
      return;
    }
    effect(() => {
      const u = this.auth.user();
      this.unsub?.(); this.unsub = null;
      if (!u) { this.dossiers.set([]); return; }
      this.loading.set(true);
      this.unsub = onSnapshot(query(collection(this.db!, COLLECTION), where('uid', '==', u.uid)),
        (snap) => {
          const list = snap.docs.map((d) => {
            const x = d.data() as Partial<Dossier> & { rows?: SaisieRow[] };
            const legacy = Array.isArray(x.rows) ? x.rows : undefined;
            const base = { operateurs: x.operateurs ?? [], nbFiches: x.nbFiches ?? 0, nbLiaisons: x.nbLiaisons ?? 0, apercu: x.apercu ?? [] };
            if (legacy) Object.assign(base, summarize(rowsToFiches(legacy)));
            return { id: d.id, uid: x.uid ?? u.uid, createdAt: x.createdAt ?? x.updatedAt ?? '', updatedAt: x.updatedAt ?? '', ...base, legacyRows: legacy } as Dossier;
          }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          this.dossiers.set(list); this.error.set(''); this.loading.set(false);
        },
        (e) => { this.error.set(e.code === 'permission-denied' ? 'Accès refusé : publiez les règles Firestore (collection « fhSaisies » et sa sous-collection « fiches »).' : `Lecture impossible : ${e.message}`); this.loading.set(false); });
    });
  }

  private publishLocal() { this.dossiers.set(this.local.map(({ fiches: _f, ...d }) => d).sort((a, b) => b.createdAt.localeCompare(a.createdAt))); }
  private persistLocal() { this.publishLocal(); try { localStorage.setItem(LOCAL_KEY, JSON.stringify(this.local)); } catch { /* stockage indisponible */ } }

  /** Fiches d'un dossier (chargées à la demande). */
  async fiches(dossierId: string): Promise<Fiche[]> {
    if (!this.db) return clean(this.local.find((d) => d.id === dossierId)?.fiches ?? []);
    const d = this.dossiers().find((x) => x.id === dossierId);
    const snap = await getDocs(collection(this.db, COLLECTION, dossierId, SUB));
    const list = snap.docs.map((x) => x.data() as Fiche);
    if (d?.legacyRows?.length) list.push(...rowsToFiches(d.legacyRows));
    return list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  }

  /** Convertit un ancien dossier (liaisons à plat) en fiches avant d'y ajouter quoi que ce soit. */
  private async migrate(dossierId: string) {
    const d = this.dossiers().find((x) => x.id === dossierId);
    if (!this.db || !d?.legacyRows?.length) return;
    const fs = rowsToFiches(d.legacyRows);
    const b = writeBatch(this.db);
    fs.forEach((f) => b.set(doc(this.db!, COLLECTION, dossierId, SUB, f.id), clean(f)));
    b.update(doc(this.db, COLLECTION, dossierId), { rows: deleteField(), ...summarize(fs) });
    await b.commit();
  }

  private async newDossier(fiches: Fiche[], libelle = ''): Promise<string> {
    const now = new Date().toISOString();
    const uid = this.auth.user()?.uid ?? 'local';
    const id = crypto.randomUUID();
    const meta = { id, uid, createdAt: now, updatedAt: now, ...(libelle ? { libelle } : {}), ...summarize(fiches) };
    if (!this.db) { this.local.unshift({ ...meta, fiches: clean(fiches) }); this.persistLocal(); return id; }
    await setDoc(doc(this.db, COLLECTION, id), meta);
    await this.writeFiches(id, fiches);
    void this.audit.log('FH_ANALYSE_CREEE', `Saisie FH ${libelle || id}`, { type: 'fh-saisie', id });
    return id;
  }

  private async writeFiches(dossierId: string, fiches: Fiche[]) {
    for (let i = 0; i < fiches.length; i += 20) {
      const b = writeBatch(this.db!);
      fiches.slice(i, i + 20).forEach((f) => b.set(doc(this.db!, COLLECTION, dossierId, SUB, f.id), clean(f)));
      await b.commit();
    }
  }

  /** Enregistre une fiche dans le dossier `dossierId` (créé si nul) ; une fiche déjà présente est remplacée. Retourne l'identifiant du dossier. */
  async saveFiche(dossierId: string | null, fiche: Fiche, libelle = ''): Promise<string> {
    const f = clean({ ...fiche, createdAt: fiche.createdAt || new Date().toISOString(), liaisons: fiche.liaisons.filter((l) => !liaisonBlank(l)) });
    if (!dossierId) return this.newDossier([f], libelle);
    if (!this.db) {
      const d = this.local.find((x) => x.id === dossierId);
      if (!d) return this.newDossier([f], libelle);
      const i = d.fiches.findIndex((x) => x.id === f.id);
      if (i >= 0) d.fiches[i] = f; else d.fiches.push(f);
      Object.assign(d, summarize(d.fiches), { updatedAt: new Date().toISOString() });
      this.persistLocal();
      return dossierId;
    }
    await this.migrate(dossierId);
    await setDoc(doc(this.db, COLLECTION, dossierId, SUB, f.id), f);
    await this.refresh(dossierId);
    return dossierId;
  }

  /** Crée un nouveau dossier à partir de fiches importées. */
  async importFiches(fiches: Fiche[], libelle = ''): Promise<string> {
    const id = await this.newDossier(fiches.map((f) => clean(f)), libelle);
    return id;
  }

  async removeFiche(dossierId: string, ficheId: string): Promise<void> {
    if (!this.db) {
      const d = this.local.find((x) => x.id === dossierId);
      if (d) { d.fiches = d.fiches.filter((f) => f.id !== ficheId); Object.assign(d, summarize(d.fiches), { updatedAt: new Date().toISOString() }); this.persistLocal(); }
      return;
    }
    await this.migrate(dossierId);
    await deleteDoc(doc(this.db, COLLECTION, dossierId, SUB, ficheId));
    await this.refresh(dossierId);
  }

  /** Recalcule le résumé d'un dossier après ajout ou suppression d'une fiche. */
  private async refresh(dossierId: string) {
    const snap = await getDocs(collection(this.db!, COLLECTION, dossierId, SUB));
    const fs = snap.docs.map((x) => x.data() as Fiche).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    await updateDoc(doc(this.db!, COLLECTION, dossierId), { ...summarize(fs), updatedAt: new Date().toISOString() });
  }

  async remove(dossierId: string): Promise<void> {
    if (!this.db) { this.local = this.local.filter((d) => d.id !== dossierId); this.persistLocal(); return; }
    const snap = await getDocs(collection(this.db, COLLECTION, dossierId, SUB));
    for (let i = 0; i < snap.docs.length; i += 20) {
      const b = writeBatch(this.db);
      snap.docs.slice(i, i + 20).forEach((x) => b.delete(x.ref));
      await b.commit();
    }
    await deleteDoc(doc(this.db, COLLECTION, dossierId));
    void this.audit.log('FH_ANALYSE_SUPPRIMEE', `Saisie FH ${dossierId}`, { type: 'fh-saisie', id: dossierId });
  }
}
