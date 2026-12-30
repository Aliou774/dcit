import { Injectable, effect, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth.service';
import type { AnsdData } from './couv.models';
import type { Campagne } from './couv.models';
import type { WorkerIn, WorkerOut } from './mesures.worker';

export type ResMesures = NonNullable<WorkerOut['result']>;

/** État de la page « Mesures terrain » : conservé pendant la navigation, effacé à la déconnexion. */
@Injectable({ providedIn: 'root' })
export class MesuresSession {
  private readonly auth = inject(AuthService);
  readonly rayon = signal(1);
  readonly files = signal<File[]>([]);
  readonly busy = signal(false);
  readonly progress = signal('');
  readonly err = signal('');
  readonly res = signal<ResMesures | null>(null);
  readonly nom = signal('');
  readonly saved = signal('');
  readonly opsVis = signal<string[]>([]);
  readonly ouverte = signal<Campagne | null>(null);
  private worker: Worker | null = null;

  constructor() { effect(() => { if (!this.auth.user()) this.reset(); }); }

  reset() {
    this.worker?.terminate(); this.worker = null;
    this.rayon.set(1); this.files.set([]); this.busy.set(false); this.progress.set(''); this.err.set(''); this.res.set(null); this.nom.set(''); this.saved.set(''); this.opsVis.set([]); this.ouverte.set(null);
  }

  onPick(fs: File[]) { this.files.set(fs); this.res.set(null); this.ouverte.set(null); this.saved.set(''); this.err.set(''); }

  async run(d: AnsdData | null) {
    if (!d || !this.files().length) return;
    this.busy.set(true); this.err.set(''); this.res.set(null); this.ouverte.set(null); this.saved.set(''); this.progress.set('Lecture des fichiers…');
    try {
      const files = await Promise.all(this.files().map(async (f) => ({ name: f.name, buffer: await f.arrayBuffer() })));
      this.worker?.terminate();
      const w = new Worker(new URL('./mesures.worker', import.meta.url), { type: 'module' });
      this.worker = w;
      w.onmessage = (ev: MessageEvent<WorkerOut>) => {
        const m = ev.data;
        if (m.type === 'progress') this.progress.set(m.msg ?? '');
        else if (m.type === 'error') { this.err.set(m.msg ?? 'Erreur de traitement'); this.busy.set(false); this.progress.set(''); }
        else if (m.result) {
          this.res.set(m.result); this.opsVis.set([...m.result.ops]); this.busy.set(false); this.progress.set('');
          if (!this.nom()) this.nom.set(`Campagne ${m.result.periode ? m.result.periode[0] : new Date().toISOString().slice(0, 10)}`);
        }
      };
      w.onerror = (e) => { this.err.set('Le traitement a échoué : ' + (e.message || 'erreur inconnue')); this.busy.set(false); this.progress.set(''); };
      const msg: WorkerIn = { files, lat: d.lat, lon: d.lon, rayonKm: this.rayon() };
      w.postMessage(msg, files.map((f) => f.buffer));
    } catch (e) { this.err.set(String(e)); this.busy.set(false); this.progress.set(''); }
  }
}
