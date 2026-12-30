import { Injectable, signal } from '@angular/core';

export interface DemandeLibelle { titre: string; valeur: string; invite: string; bouton: string; resolve: (v: string | null) => void }

/** Demande à l'utilisateur le libellé d'un enregistrement avant son écriture en base (fenêtre affichée par `LibelleDialog`). */
@Injectable({ providedIn: 'root' })
export class Libelle {
  readonly demande = signal<DemandeLibelle | null>(null);

  /** Retourne le libellé validé, ou `null` si l'utilisateur annule. */
  demander(titre: string, valeur = '', invite = 'Libellé', bouton = 'Enregistrer'): Promise<string | null> {
    return new Promise((resolve) => {
      this.demande()?.resolve(null);
      this.demande.set({ titre, valeur, invite, bouton, resolve });
    });
  }
  fermer(v: string | null) { const d = this.demande(); this.demande.set(null); d?.resolve(v); }
}
