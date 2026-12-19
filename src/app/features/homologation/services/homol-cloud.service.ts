import { Injectable, inject } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { Firestore, collection, deleteDoc, doc, getDocs, setDoc } from '@angular/fire/firestore';
import { firebaseConfigured } from '../../../../environments/environment';
import { within } from '../../fh/services/firestore-timeout';
import { normKey } from '../engine/text-utils';
import { DossierResult, EquipementRecord } from '../models';
import { AuditService } from '../../../core/audit.service';

const COLLECTION = 'homologations';
const LOCAL_KEY = 'artp.homol.registre';

/** Identifiant stable : une même marque + un même modèle écrasent l'enregistrement précédent au lieu de le dupliquer. */
export function recordId(marque: string, modele: string): string {
  return `${normKey(marque)}__${normKey(modele)}`.replace(/[^a-z0-9_]/g, '').slice(0, 120);
}

export function toRecord(r: DossierResult, user: { uid: string; email: string }): EquipementRecord {
  const a = r.annexe;
  const marque = a.marque || r.fields.marque.value;
  const modele = a.modele || r.fields.modele.value;
  return {
    id: recordId(marque, modele),
    uid: user.uid,
    savedBy: user.email,
    savedAtIso: new Date().toISOString(),
    marque, modele,
    modeles: a.modeles,
    designation: a.designation,
    constructeur: a.constructeur || r.fields.fabricant.value,
    paysConstructeur: a.paysConstructeur,
    technologies: a.technologies,
    espacement: a.espacement, modulation: a.modulation, typeAntenne: a.typeAntenne, gainAntenne: a.gainAntenne,
    puissance: a.puissance || r.fields.puissance.value,
    normes: a.normes,
    numeroAgrement: a.numeroAgrement, dateDemande: a.dateDemande,
    demandeur: a.demandeur,
    certificat: r.fields.certificat.value,
    risk: r.risk, riskScore: r.riskScore,
    anomalies: r.anomalies.slice(0, 40).map((x) => ({ severity: x.severity, title: x.title })),
    documents: r.documents.map((d) => d.name),
  };
}

/** Registre des équipements étudiés : Firestore si Firebase est configuré, sinon navigateur local. */
@Injectable({ providedIn: 'root' })
export class HomolCloudService {
  readonly enabled = firebaseConfigured;
  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly audit = inject(AuditService);
  private readonly auth = firebaseConfigured ? inject(Auth) : null;

  save(rec: EquipementRecord): Promise<void> {
    if (!rec.marque && !rec.modele) return Promise.reject(new Error('Marque et modèle introuvables : impossible d’enregistrer cet équipement.'));
    if (!this.db) {
      const all = this.readLocal().filter((x) => x.id !== rec.id);
      localStorage.setItem(LOCAL_KEY, JSON.stringify([rec, ...all]));
      return Promise.resolve();
    }
    if (!this.auth?.currentUser) return Promise.reject(new Error('Vous devez être connecté.'));
    return within(setDoc(doc(this.db, COLLECTION, rec.id), { ...rec, uid: this.auth.currentUser.uid }), 15000).then(() => { void this.audit.log('HOMOL_ENREGISTRE', `${rec.marque ?? ''} ${rec.modele ?? ''}`.trim(), { type: 'homologation', id: rec.id }); });
  }

  list(): Promise<EquipementRecord[]> {
    if (!this.db) return Promise.resolve(this.readLocal());
    return within(
      getDocs(collection(this.db, COLLECTION)).then((snap) =>
        snap.docs.map((d) => ({ ...(d.data() as EquipementRecord), id: d.id })).sort((a, b) => (b.savedAtIso ?? '').localeCompare(a.savedAtIso ?? '')),
      ),
      20000,
    );
  }

  remove(id: string): Promise<void> {
    if (!this.db) {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(this.readLocal().filter((x) => x.id !== id)));
      return Promise.resolve();
    }
    return within(deleteDoc(doc(this.db, COLLECTION, id)), 15000).then(() => { void this.audit.log('HOMOL_SUPPRIME', id, { type: 'homologation', id }); });
  }

  private readLocal(): EquipementRecord[] {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as EquipementRecord[];
    } catch {
      return [];
    }
  }
}
