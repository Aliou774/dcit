import { Injectable, inject, signal } from '@angular/core';
import { Firestore, collection, doc, getDocs, writeBatch } from '@angular/fire/firestore';
import { firebaseConfigured } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth.service';
import { baseSiteKey } from '../../engine/site-id';
import { SiteInfo, SiteLookup, setSiteReference } from '../engine/poc-sites';

type Row = [string, string, number, number, string]; // identifiant, nom, latitude, longitude, opérateur
interface Pos { lat: number; lon: number; op: string }
interface Learned { key: string; lat: number; lon: number; name: string; op: string; updatedAt: string }

const LEARNED_KEY = 'artp.fh.sites.learned';
const LEARNED_TTL = 6 * 3600_000;
const COLLECTION = 'fhSites';
/** Emprise du Sénégal (marge incluse) : une position hors de cette zone n'est jamais mémorisée. */
const inCountry = (lat: number, lon: number) => lat >= 12 && lat <= 17 && lon >= -17.9 && lon <= -11.2;
const clean = (s: string) => (s ?? '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const isCode = (k: string) => /[A-Z]/.test(k) && /\d/.test(k) && k.length >= 4;

/**
 * Référentiel des sites : positions de tous les sites des opérateurs (fichier fourni avec l'application)
 * + positions apprises lors des analyses précédentes (mémorisées dans Firestore, partagées entre agents).
 * Un site B sans coordonnées dans un fichier de mesures reprend ainsi la position connue du site.
 */
@Injectable({ providedIn: 'root' })
export class SiteReferenceService {
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly auth = inject(AuthService);
  /** Change à chaque enrichissement du référentiel : les analyses se recalculent. */
  readonly version = signal(0);
  readonly size = signal(0);
  private readonly map = new Map<string, Pos>();
  private readonly learnedKeys = new Map<string, Pos>();
  private started: Promise<void> | null = null;

  constructor() { setSiteReference(this.lookup); }

  /** Charge le référentiel (une seule fois). À attendre avant d'importer un fichier. */
  ready(): Promise<void> { return (this.started ??= this.load()); }

  readonly lookup: SiteLookup = (siteId, name) => {
    const keys = [baseSiteKey(siteId), clean(siteId), baseSiteKey(name), clean(name)];
    for (const k of keys) {
      if (!k || !isCode(k) && k !== clean(name)) continue;
      const p = this.map.get(k);
      if (p) return p;
    }
    return this.byDigits(siteId, name);
  };

  /**
   * Identifiant saisi sans code région (« STL_2046 ») : on cherche le site portant ces chiffres, en privilégiant
   * le code région indiqué dans le nom du site (« TH_… »). Un résultat ambigu est ignoré.
   */
  private byDigits(siteId: string, name: string): Pos | null {
    const d = /(\d{3,5})\s*$/.exec(clean(siteId))?.[1] ?? '';
    if (!d) return null;
    const hits = [...this.map.keys()].filter((k) => isCode(k) && /^[A-Z]{2}\d{3,5}$/.test(k) && k.endsWith(d) && k.slice(2) === d);
    if (hits.length === 1) return this.map.get(hits[0])!;
    const region = /^\s*([A-Za-z]{2})[_\s-]/.exec(name ?? '')?.[1]?.toUpperCase();
    const pick = region ? hits.find((k) => k.startsWith(region)) : undefined;
    return pick ? this.map.get(pick)! : null;
  }

  private put(key: string, p: Pos, overwrite = false): void {
    if (!key || (!overwrite && this.map.has(key))) return;
    this.map.set(key, p);
  }

  private index(id: string, name: string, p: Pos, overwrite = false): void {
    for (const k of [baseSiteKey(id), clean(id)]) if (k && (isCode(k) || k === clean(id))) this.put(k, p, overwrite);
    if (name) {
      const k = clean(name);
      if (k.length >= 3) this.put(k, p, overwrite);
      const b = baseSiteKey(name);
      if (b && isCode(b)) this.put(b, p, overwrite);
    }
  }

  private async load(): Promise<void> {
    try {
      const res = await fetch('data/sites-ref.json');
      if (res.ok) {
        const json = (await res.json()) as { sites: Row[] };
        for (const [id, name, lat, lon, op] of json.sites) if (inCountry(lat, lon)) this.index(id, name, { lat, lon, op });
      }
    } catch { /* référentiel intégré indisponible : seules les positions apprises serviront */ }
    for (const l of await this.readLearned()) {
      const p = { lat: l.lat, lon: l.lon, op: l.op };
      this.learnedKeys.set(l.key, p);
      this.index(l.key, l.name, p, true); // une position apprise (terrain) prime sur le référentiel
    }
    this.size.set(this.map.size);
    this.version.update((v) => v + 1);
  }

  private async readLearned(): Promise<Learned[]> {
    try {
      const raw = localStorage.getItem(LEARNED_KEY);
      if (raw) {
        const c = JSON.parse(raw) as { at: number; rows: Learned[] };
        if (Date.now() - c.at < LEARNED_TTL) return c.rows;
      }
    } catch { /* cache illisible */ }
    if (!this.db || !this.auth.user()) return this.readCache();
    try {
      const snap = await getDocs(collection(this.db, COLLECTION));
      const rows = snap.docs.map((d) => d.data() as Learned).filter((l) => inCountry(l.lat, l.lon));
      try { localStorage.setItem(LEARNED_KEY, JSON.stringify({ at: Date.now(), rows })); } catch { /* quota */ }
      return rows;
    } catch { return this.readCache(); }
  }

  private readCache(): Learned[] {
    try { return (JSON.parse(localStorage.getItem(LEARNED_KEY) ?? '{}') as { rows?: Learned[] }).rows ?? []; } catch { return []; }
  }

  /**
   * Mémorise les positions de sites saisies dans les fichiers (une par identifiant, la plus fréquente) quand elles sont
   * nouvelles ou ont changé de plus de ~50 m. Retourne le nombre de sites enregistrés.
   */
  async learn(registry: Map<string, SiteInfo>, operatorOf: (key: string) => string): Promise<number> {
    const fresh: Learned[] = [];
    for (const s of registry.values()) {
      if (!isCode(s.key) || !inCountry(s.lat, s.lon) || s.conflictMeters > 500) continue; // positions contradictoires : on ne mémorise pas
      const known = this.learnedKeys.get(s.key) ?? this.map.get(s.key);
      if (known && Math.abs(known.lat - s.lat) < 0.0005 && Math.abs(known.lon - s.lon) < 0.0005) continue;
      fresh.push({ key: s.key, lat: +s.lat.toFixed(6), lon: +s.lon.toFixed(6), name: s.names[0] ?? '', op: operatorOf(s.key), updatedAt: new Date().toISOString() });
    }
    if (!fresh.length) return 0;
    for (const l of fresh) { const p = { lat: l.lat, lon: l.lon, op: l.op }; this.learnedKeys.set(l.key, p); this.index(l.key, l.name, p, true); }
    this.size.set(this.map.size);
    try { localStorage.setItem(LEARNED_KEY, JSON.stringify({ at: Date.now(), rows: [...this.learnedKeys].map(([key, p]) => ({ key, lat: p.lat, lon: p.lon, name: '', op: p.op, updatedAt: '' })) })); } catch { /* quota */ }
    if (this.db && this.auth.user()) {
      try {
        for (let i = 0; i < fresh.length; i += 400) {
          const b = writeBatch(this.db);
          for (const l of fresh.slice(i, i + 400)) b.set(doc(this.db, COLLECTION, l.key), l);
          await b.commit();
        }
      } catch { /* règles Firestore non publiées : la mémorisation reste locale */ }
    }
    return fresh.length;
  }
}
