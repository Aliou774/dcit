import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Firestore, collection, deleteDoc, doc, onSnapshot, setDoc } from '@angular/fire/firestore';
import { AuthService } from '../../../core/auth.service';
import { firebaseConfigured } from '../../../../environments/environment';
import { Echantillon, MEMOIRE_VIDE, MemoireIA, ModeleIA, apprendre, entrainer, fusionner, memoireValide } from '../engine/modele-ia';

const COLLECTION = 'ifModeleEchantillons';
const LOCAL_KEY = 'artp.ia.memoire';
const EXPORT_KEY = 'artp.ia.export';
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/**
 * Mémoire du modèle d'apprentissage. Elle est conservée à quatre endroits indépendants de la base des PV :
 *  1. fichier `data/modele-ia.json` livré avec l'application (sauvegarde durable, versionnée sur GitHub) ;
 *  2. collection Firestore dédiée `ifModeleEchantillons` (partagée entre agents, distincte de `demantelements`) ;
 *  3. copie locale du navigateur ;
 *  4. fichier exporté à la demande.
 * Au démarrage, ces sources sont fusionnées : supprimer ou réinitialiser la base des PV ne fait rien perdre au modèle.
 */
@Injectable({ providedIn: 'root' })
export class ModeleIaService {
  private readonly auth = inject(AuthService);
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private seed: MemoireIA = MEMOIRE_VIDE();
  private local: MemoireIA = MEMOIRE_VIDE();
  private cloud: MemoireIA = MEMOIRE_VIDE();
  readonly modele = signal<ModeleIA>(apprendre(MEMOIRE_VIDE()));
  readonly sources = signal({ livre: 0, local: 0, cloud: 0 });
  readonly erreur = signal('');
  readonly dernierExport = signal<string>(this.lireExport());
  readonly cloudActif = firebaseConfigured;
  /** Échantillons présents dans la mémoire mais absents de Firestore (base réinitialisée, règles non publiées…). */
  readonly manquantsCloud = computed(() => { const s = this.sources(); return this.cloudActif ? Math.max(0, this.modele().memoire.echantillons.length - s.cloud) : 0; });
  private unsub: (() => void) | null = null;

  constructor() {
    try { const raw = localStorage.getItem(LOCAL_KEY); if (raw) { const o = JSON.parse(raw); if (memoireValide(o)) this.local = o; } } catch { /* copie locale illisible */ }
    void this.chargerLivre();
    if (this.db) {
      effect(() => {
        const u = this.auth.user();
        this.unsub?.(); this.unsub = null;
        if (!u) return;
        this.unsub = onSnapshot(collection(this.db!, COLLECTION), (snap) => {
          this.cloud = { ...MEMOIRE_VIDE(), echantillons: snap.docs.map((d) => d.data() as Echantillon) };
          this.erreur.set('');
          this.recalculer();
        }, (e) => { this.erreur.set(e.code === 'permission-denied' ? 'Collection « ifModeleEchantillons » inaccessible : publiez les règles Firestore. La mémoire reste conservée localement et dans le fichier livré.' : e.message); this.recalculer(); });
      });
    }
    this.recalculer();
  }

  private lireExport(): string { try { return localStorage.getItem(EXPORT_KEY) ?? ''; } catch { return ''; } }

  private async chargerLivre(): Promise<void> {
    try {
      const r = await fetch('data/modele-ia.json', { cache: 'no-cache' });
      if (r.ok) { const o: unknown = await r.json(); if (memoireValide(o)) this.seed = o; }
    } catch { /* aucun fichier livré : mémoire vide au départ */ }
    this.recalculer();
  }

  private recalculer(): void {
    const tout = fusionner(fusionner(this.seed, this.local), this.cloud);
    this.sources.set({ livre: this.seed.echantillons.length, local: this.local.echantillons.length, cloud: this.cloud.echantillons.length });
    this.modele.set(apprendre(tout));
  }

  private persisterLocal(): void { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(this.modele().memoire)); } catch { /* quota */ } }
  /** Après chaque apprentissage, la copie locale reprend toute la mémoire. */
  private mettreAJourLocal(m: ModeleIA): void { this.local = m.memoire; this.persisterLocal(); }

  /** Apprend un démantèlement : la mémoire s'enrichit, les paramètres sont recalculés, tout est sauvegardé. */
  async apprendre(e: Echantillon): Promise<ModeleIA> {
    const m = entrainer(this.modele(), e);
    this.modele.set(m);
    this.mettreAJourLocal(m);
    this.sources.update((s) => ({ ...s, local: m.memoire.echantillons.length }));
    const ech = m.memoire.echantillons.find((x) => x.id === e.id)!;
    if (this.db && this.auth.user()) {
      try { await setDoc(doc(this.db, COLLECTION, e.id), clean(ech)); }
      catch (err) { this.erreur.set(err instanceof Error ? `Sauvegarde en ligne impossible (${err.message}) : copie locale conservée, exportez la mémoire.` : 'Sauvegarde en ligne impossible.'); }
    }
    return m;
  }

  /** Oublie un échantillon (administrateur) : à n'utiliser que pour retirer un PV saisi par erreur. */
  async oublier(id: string): Promise<void> {
    const ech = this.modele().memoire.echantillons.filter((x) => x.id !== id);
    this.local = { ...this.local, echantillons: this.local.echantillons.filter((x) => x.id !== id) };
    this.seed = { ...this.seed, echantillons: this.seed.echantillons.filter((x) => x.id !== id) };
    this.cloud = { ...this.cloud, echantillons: this.cloud.echantillons.filter((x) => x.id !== id) };
    this.modele.set(apprendre({ ...this.modele().memoire, echantillons: ech }));
    this.persisterLocal();
    if (this.db) await deleteDoc(doc(this.db, COLLECTION, id)).catch(() => undefined);
  }

  /** Télécharge la mémoire complète. À placer dans `public/data/modele-ia.json` pour qu'elle accompagne chaque déploiement. */
  exporter(): void {
    const m = this.modele().memoire;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(m, null, 1)], { type: 'application/json' }));
    a.download = `modele-ia-brouillage_${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    const d = new Date().toISOString();
    try { localStorage.setItem(EXPORT_KEY, d); } catch { /* ignoré */ }
    this.dernierExport.set(d);
  }

  async importer(file: File): Promise<number> {
    const o: unknown = JSON.parse(await file.text());
    if (!memoireValide(o)) throw new Error('Ce fichier n’est pas une mémoire du modèle (fichier « modele-ia-brouillage_….json »).');
    const avant = this.modele().memoire.echantillons.length;
    this.local = fusionner(this.local, o);
    this.recalculer();
    this.persisterLocal();
    await this.resynchroniser();
    return this.modele().memoire.echantillons.length - avant;
  }

  /** Réécrit dans Firestore tous les échantillons de la mémoire (après une réinitialisation de la base, par exemple). */
  async resynchroniser(): Promise<number> {
    if (!this.db || !this.auth.user()) return 0;
    const connus = new Set(this.cloud.echantillons.map((e) => e.id));
    let n = 0;
    for (const e of this.modele().memoire.echantillons) {
      if (connus.has(e.id)) continue;
      try { await setDoc(doc(this.db, COLLECTION, e.id), clean(e)); n++; } catch (err) { this.erreur.set(err instanceof Error ? err.message : 'Écriture refusée.'); break; }
    }
    return n;
  }
}
