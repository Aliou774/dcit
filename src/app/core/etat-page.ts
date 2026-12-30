import { Injectable, WritableSignal, effect, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';

/** Conserve l'état d'une page tant que l'utilisateur reste connecté. */
@Injectable({ providedIn: 'root' })
export class EtatPages {
  private readonly auth = inject(AuthService);
  private readonly m = new Map<string, WritableSignal<unknown>>();
  private uid: string | null | undefined;
  constructor() {
    effect(() => {
      const u = this.auth.user()?.uid ?? null;
      if (this.uid !== undefined && u !== this.uid) this.m.clear();
      this.uid = u;
    });
  }
  get<T>(cle: string, init: T): WritableSignal<T> {
    let s = this.m.get(cle);
    if (!s) { s = signal<unknown>(init); this.m.set(cle, s); }
    return s as WritableSignal<T>;
  }
}

/** Signal conservé entre deux visites de la page (à appeler dans un initialiseur de champ). */
export function garder<T>(cle: string, init: T): WritableSignal<T> {
  return inject(EtatPages).get(cle, init);
}
