import { Injectable, Injector, inject } from '@angular/core';
import { Firestore, collection, doc, serverTimestamp, writeBatch } from '@angular/fire/firestore';
import { firebaseConfigured } from '../../environments/environment';
import { AuthService } from './auth.service';

/** Actions tracées dans le journal d'audit. */
export type AuditAction =
  | 'CONNEXION' | 'DECONNEXION'
  | 'ROLE_DEMANDE' | 'ROLE_APPROUVE' | 'ROLE_REFUSE' | 'ROLE_ASSIGNE'
  | 'COMPTE_DESACTIVE' | 'COMPTE_REACTIVE'
  | 'PLAINTE_CREE' | 'PLAINTE_MODIFIEE' | 'PLAINTE_SUPPRIMEE'
  | 'PV_CREE' | 'PV_MODIFIE' | 'PV_SUPPRIME'
  | 'HOMOL_ENREGISTRE' | 'HOMOL_SUPPRIME'
  | 'QOS_MAJ'
  | 'QOS_REF_IMPORT' | 'QOS_CAMPAGNE_IMPORT' | 'QOS_CAMPAGNE_SUPPRIME' | 'RPI_PV_CREE' | 'RPI_PV_MODIFIE' | 'RPI_PV_SUPPRIME'
  | 'FH_COMPARAISON' | 'FH_ANALYSE_CREEE' | 'FH_ANALYSE_SUPPRIMEE'
  | 'EXPORT' | 'IMPORT'
  | 'EMAIL_ENVOYE';

export const AUDIT_LABEL: Record<AuditAction, string> = {
  CONNEXION: 'Connexion', DECONNEXION: 'Déconnexion',
  ROLE_DEMANDE: 'Demande de changement de fonction', ROLE_APPROUVE: 'Changement de fonction approuvé', ROLE_REFUSE: 'Changement de fonction refusé', ROLE_ASSIGNE: 'Fonction attribuée par l’administrateur',
  COMPTE_DESACTIVE: 'Compte désactivé', COMPTE_REACTIVE: 'Compte réactivé',
  PLAINTE_CREE: 'Plainte enregistrée', PLAINTE_MODIFIEE: 'Plainte modifiée', PLAINTE_SUPPRIMEE: 'Plainte supprimée',
  PV_CREE: 'PV enregistré', PV_MODIFIE: 'PV modifié', PV_SUPPRIME: 'PV supprimé',
  HOMOL_ENREGISTRE: 'Dossier d’homologation enregistré', HOMOL_SUPPRIME: 'Dossier d’homologation supprimé',
  QOS_MAJ: 'Suivi QoS mis à jour',
  QOS_REF_IMPORT: 'Référentiel ANSD importé', QOS_CAMPAGNE_IMPORT: 'Campagne de mesures importée', QOS_CAMPAGNE_SUPPRIME: 'Campagne de mesures supprimée',
  RPI_PV_CREE: 'PV RPI enregistré', RPI_PV_MODIFIE: 'PV RPI modifié', RPI_PV_SUPPRIME: 'PV RPI supprimé',
  FH_COMPARAISON: 'Comparaison base / terrain', FH_ANALYSE_CREEE: 'Analyse FH enregistrée', FH_ANALYSE_SUPPRIMEE: 'Analyse FH supprimée',
  EMAIL_ENVOYE: 'E-mail envoyé',
  EXPORT: 'Fichier téléchargé', IMPORT: 'Fichier importé',
};

/**
 * Journal d'audit en écriture seule, rangé par agent :
 *   auditLogs/{uid}            → fiche résumé de l'agent (identité, dernière action)
 *   auditLogs/{uid}/events/{…} → une ligne par action, horodatée par le serveur
 * Chaque agent n'y ajoute que ses propres actions ; seul l'administrateur peut lire ; aucune modification ni suppression.
 */
@Injectable({ providedIn: 'root' })
export class AuditService {
  /** Accès global pour tracer depuis les fonctions d'export/import qui ne sont pas des services. */
  static instance: AuditService | null = null;

  private readonly db = firebaseConfigured ? inject(Firestore) : null;
  private readonly injector = inject(Injector);

  constructor() { AuditService.instance = this; this.injector.get(AuthService).attachAudit(this); }

  /** Trace une action sans jamais bloquer ni faire échouer l'opération métier. */
  log(action: AuditAction, label = '', target?: { type: string; id: string }): Promise<void> {
    if (!this.db) return Promise.resolve();
    // résolution tardive : évite la dépendance circulaire avec AuthService
    const auth = this.injector.get(AuthService);
    const u = auth.user();
    if (!u) return Promise.resolve();
    const role = auth.role() ?? '';
    const batch = writeBatch(this.db);
    batch.set(doc(this.db, 'auditLogs', u.uid), { uid: u.uid, name: u.name, email: u.email, role, lastAt: serverTimestamp(), lastAction: action }, { merge: true });
    batch.set(doc(collection(this.db, 'auditLogs', u.uid, 'events')), {
      at: serverTimestamp(), uid: u.uid, name: u.name, email: u.email, role,
      action, label: label.slice(0, 200), targetType: target?.type ?? '', targetId: target?.id ?? '',
    });
    return batch.commit().then(() => undefined, () => undefined);
  }
}

/** Trace une action depuis n'importe quel code (exports, imports…). Sans effet hors connexion ou en mode local. */
export function audit(action: AuditAction, label = '', target?: { type: string; id: string }): void {
  void AuditService.instance?.log(action, label, target);
}
