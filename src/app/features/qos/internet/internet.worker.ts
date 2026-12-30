/// <reference lib="webworker" />
import { Fic, lireClasseur } from './internet.models';

export interface WIn { buffer: ArrayBuffer; nom: string; taille: number }
export interface WOut { fic?: Fic; diag?: string; erreur?: string }

addEventListener('message', (ev: MessageEvent<WIn>) => {
  try { const r = lireClasseur(ev.data.buffer, ev.data.nom, ev.data.taille); postMessage({ fic: r.fic, diag: r.diag } satisfies WOut); }
  catch (e) { postMessage({ erreur: String((e as Error).message ?? e) } satisfies WOut); }
});
