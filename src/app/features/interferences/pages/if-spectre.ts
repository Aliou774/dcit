import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, signal, viewChild } from '@angular/core';
import { bandAt } from '../data/band-plan';
import { TEMPLATE_CSV, Trace, parseTrace } from '../engine/trace-parser';

type Cmap = 'classique' | 'chaud' | 'gris';
const STOPS: Record<Cmap, [number, number, number][]> = {
  classique: [[8, 8, 60], [20, 60, 170], [20, 170, 220], [40, 200, 90], [240, 220, 40], [240, 110, 30], [220, 30, 40], [255, 255, 255]],
  chaud: [[0, 0, 0], [80, 0, 80], [190, 20, 50], [250, 120, 20], [255, 220, 80], [255, 255, 255]],
  gris: [[0, 0, 0], [255, 255, 255]],
};
const color = (t: number, m: Cmap): [number, number, number] => {
  const s = STOPS[m]; const x = Math.min(0.9999, Math.max(0, t)) * (s.length - 1); const i = Math.floor(x); const f = x - i;
  return [0, 1, 2].map((k) => Math.round(s[i][k] + (s[i + 1][k] - s[i][k]) * f)) as [number, number, number];
};
const MEDIA_IMG = /\.(png|jpe?g|bmp|gif|webp)$/i;
const MEDIA_VID = /\.(mp4|webm|mov|avi|mkv|m4v)$/i;

@Component({
  selector: 'if-spectre',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">Traitement des interférences</div>
        <h1>Analyse du spectre</h1>
        <p>Rejouez un enregistrement de l’analyseur (Anritsu, PR200…) comme une vidéo : spectre, waterfall, maintien des maxima, marqueurs et liste des pics. Les captures d’écran et vidéos se visualisent aussi ici.</p>
      </div></header>

      <section class="card drop" [class.over]="over()" (dragover)="$event.preventDefault(); over.set(true)" (dragleave)="over.set(false)" (drop)="drop($event)">
        <div>
          <b>Déposez un fichier d’analyseur</b>
          <p class="muted small">Traces CSV / TXT (fréquence ; niveau, ou une colonne par balayage), captures PNG / JPG, vidéos MP4 / WebM. Le fichier reste dans votre navigateur.</p>
        </div>
        <div class="row">
          <label class="btn primary">Choisir un fichier<input type="file" hidden accept=".csv,.txt,.tsv,.png,.jpg,.jpeg,.bmp,.gif,.webp,.mp4,.webm,.mov,.m4v,image/*,video/*" (change)="pick($event)" /></label>
          <button class="btn ghost" type="button" (click)="template()">Gabarit CSV</button>
        </div>
      </section>

      @if (error()) { <p class="card err" role="alert">{{ error() }}</p> }
      @if (needRange()) {
        <section class="card range" aria-label="Bornes de fréquence">
          <p><b>Fichier « un balayage par ligne » :</b> indiquez la plage de fréquences de l’analyseur.</p>
          <div class="row"><label>Début (MHz) <input class="input" inputmode="decimal" [value]="start()" (input)="start.set(val($event))" /></label>
            <label>Fin (MHz) <input class="input" inputmode="decimal" [value]="stop()" (input)="stop.set(val($event))" /></label>
            <button class="btn primary" type="button" (click)="retry()">Analyser</button></div>
        </section>
      }

      @if (imageUrl(); as u) {
        <section class="card media"><h3>{{ fileName() }}</h3>
          <div class="row"><button class="btn sm" type="button" (click)="zoom.set(zoom() * 1.25)">Zoom +</button><button class="btn sm" type="button" (click)="zoom.set(Math.max(.25, zoom() / 1.25))">Zoom −</button><button class="btn sm ghost" type="button" (click)="zoom.set(1)">100 %</button></div>
          <div class="imgbox"><img [src]="u" [style.width.%]="zoom() * 100" alt="Capture d’écran de l’analyseur de spectre" /></div></section>
      }
      @if (videoUrl(); as v) {
        <section class="card media"><h3>{{ fileName() }}</h3><video [src]="v" controls playsinline preload="metadata" aria-label="Enregistrement vidéo du spectre"></video>
          <p class="muted small">Si la vidéo ne se lit pas (codec propriétaire de l’analyseur), convertissez-la en MP4 (H.264) ou WebM.</p></section>
      }

      @if (tr(); as t) {
        <section class="card">
          <div class="head">
            <div><h3>{{ fileName() }}</h3><p class="muted small">{{ t.note }}</p></div>
            <div class="row">
              @for (c of cmaps; track c) { <button type="button" class="chip" [class.on]="cmap() === c" (click)="cmap.set(c)">{{ c }}</button> }
              <button class="btn sm" type="button" (click)="exportPng()">Exporter PNG</button>
            </div>
          </div>

          <div class="player">
            <button class="btn primary" type="button" (click)="toggle()" [attr.aria-label]="playing() ? 'Pause' : 'Lecture'">{{ playing() ? '❚❚ Pause' : '▶ Lecture' }}</button>
            <input type="range" class="grow" min="0" [max]="t.sweeps.length - 1" [value]="cur()" (input)="seek(+val($event))" aria-label="Position dans l’enregistrement" />
            <span class="muted small tab">Balayage {{ cur() + 1 }} / {{ t.sweeps.length }}</span>
            <select class="select" aria-label="Vitesse" (change)="speed.set(+val($event)); setSpeed()"><option value="0.5">×0,5</option><option value="1" selected>×1</option><option value="2">×2</option><option value="4">×4</option></select>
          </div>

          <div class="plots">
            <div class="plot"><div class="lbl">Spectre — balayage courant <span class="k a">■ Courant</span> <span class="k m">■ Maximum</span> <span class="k v">■ Moyenne</span></div>
              <canvas #spec class="cv" height="440" (mousemove)="hover($event)" (mouseleave)="mark.set(null)" aria-label="Spectre"></canvas>
              @if (mark(); as m) { <div class="read">{{ m.f.toFixed(3) }} MHz · courant {{ m.c.toFixed(1) }} · max {{ m.mx.toFixed(1) }} {{ t.unit }}@if (m.band) { · {{ m.band }} }</div> } @else { <div class="read muted">Survolez le spectre pour lire un marqueur.</div> }
              <label class="thr">Seuil de détection <input type="range" [min]="lo()" [max]="hi()" step="1" [value]="thr()" (input)="thr.set(+val($event))" /> <b>{{ thr() }} {{ t.unit }}</b></label></div>
            <div class="plot"><div class="lbl">Waterfall — temps vers le bas, cliquer pour se positionner</div>
              <canvas #wf class="cv" height="560" (click)="clickWf($event)" aria-label="Waterfall"></canvas>
              <div class="scale" [style.background]="grad()"><span>{{ lo() }}</span><span>{{ hi() }} {{ t.unit }}</span></div></div>
          </div>

          <h4>Pics détectés au-dessus du seuil</h4>
          <div class="table-wrap"><table class="data"><thead><tr><th>Fréquence (MHz)</th><th>Niveau ({{ t.unit }})</th><th>Bande (plan national)</th><th>Présence</th></tr></thead>
            <tbody>@for (p of peaks(); track p.f) { <tr><td>{{ p.f.toFixed(3) }}</td><td>{{ p.v.toFixed(1) }}</td><td>{{ p.band }}</td><td><span class="badge" [class.both]="p.pres < 60" [class.ok]="p.pres >= 60">{{ p.pres }} % des balayages</span></td></tr> }
              @empty { <tr><td colspan="4" class="muted">Aucun pic au-dessus du seuil pour ce balayage.</td></tr> }</tbody></table></div>
          <p class="muted small">Une présence faible indique une émission intermittente : à rapprocher de l’heure du constat sur le terrain.</p>
        </section>
      } @else if (!imageUrl() && !videoUrl()) {
        <section class="card empty">
          <h3>Aucun fichier chargé</h3>
          <p class="muted">Cet espace accueillera les enregistrements de vos analyseurs. Les formats natifs (.spa Anritsu, exports PR200) seront pris en charge dès réception de fichiers réels ; en attendant, tout export CSV / TXT est lisible.</p>
        </section>
      }
    </div>
  `,
  styles: `
    .drop { display: flex; gap: 16px; justify-content: space-between; align-items: center; flex-wrap: wrap; border: 2px dashed var(--blue-300); background: var(--blue-50); margin-bottom: 16px; transition: .15s; } .drop.over { background: var(--blue-100); border-color: var(--blue-500); }
    .drop p { margin: 4px 0 0; } .err { color: var(--st-both); margin-bottom: 16px; } .range, .media, .empty { margin-bottom: 16px; } .empty { text-align: center; padding: 40px; }
    .range label { display: grid; gap: 4px; font-size: 12px; font-weight: 600; } .head { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; } h3 { margin: 0 0 4px; }
    .chip { border: 1px solid var(--line); background: var(--surface); border-radius: 999px; padding: 6px 12px; cursor: pointer; font: 600 12px var(--font-body); text-transform: capitalize; } .chip.on { background: var(--navy-800); color: #fff; border-color: var(--navy-800); }
    .player { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 14px; } .tab { font-variant-numeric: tabular-nums; min-width: 120px; }
    .plots { display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; } .plot { min-width: 0; } .lbl { font-weight: 700; font-size: 13px; margin-bottom: 6px; }
    .k { font-weight: 600; font-size: 11px; margin-left: 8px; } .k.a { color: #1b6fd1; } .k.m { color: #e0474f; } .k.v { color: #8a98b3; }
    .cv { width: 100%; display: block; border-radius: 10px; background: #0b1730; cursor: crosshair; } .read { font-size: 12.5px; margin: 6px 0; min-height: 18px; font-variant-numeric: tabular-nums; }
    .thr { display: flex; gap: 10px; align-items: center; font-size: 12.5px; } .thr input { flex: 1; }
    .scale { height: 12px; border-radius: 6px; margin-top: 8px; position: relative; } .scale span { position: absolute; top: 14px; font-size: 11px; color: var(--ink-faint); } .scale span:first-child { left: 0; } .scale span:last-child { right: 0; }
    h4 { margin: 28px 0 8px; } video, .imgbox img { max-width: 100%; border-radius: 10px; } .imgbox { overflow: auto; max-height: 70vh; margin-top: 10px; background: #0b1730; border-radius: 10px; } .imgbox img { max-width: none; display: block; }
    video { width: 100%; max-height: 70vh; background: #000; }
    
  `,
})
export class IfSpectre implements OnDestroy {
  protected readonly Math = Math;
  protected readonly cmaps: Cmap[] = ['classique', 'chaud', 'gris'];
  private readonly specCv = viewChild<ElementRef<HTMLCanvasElement>>('spec');
  private readonly wfCv = viewChild<ElementRef<HTMLCanvasElement>>('wf');

  protected readonly over = signal(false);
  protected readonly error = signal('');
  protected readonly fileName = signal('');
  protected readonly tr = signal<Trace | null>(null);
  protected readonly imageUrl = signal('');
  protected readonly videoUrl = signal('');
  protected readonly zoom = signal(1);
  protected readonly needRange = signal(false);
  protected readonly start = signal('');
  protected readonly stop = signal('');
  private pending = '';
  protected readonly cmap = signal<Cmap>('classique');
  protected readonly cur = signal(0);
  protected readonly playing = signal(false);
  protected readonly speed = signal(1);
  protected readonly thr = signal(-80);
  protected readonly mark = signal<{ f: number; c: number; mx: number; band: string } | null>(null);
  private timer: ReturnType<typeof setInterval> | null = null;

  protected readonly range = computed(() => {
    const t = this.tr(); if (!t) return { lo: -120, hi: -20 };
    let lo = Infinity; let hi = -Infinity;
    for (const s of t.sweeps) for (const v of s) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return { lo: Math.floor(lo / 5) * 5, hi: Math.ceil(hi / 5) * 5 };
  });
  protected lo = () => this.range().lo;
  protected hi = () => this.range().hi;
  protected readonly maxHold = computed(() => { const t = this.tr(); if (!t) return [] as number[]; const c = this.cur(); const m = t.sweeps[0].map(() => -Infinity); for (let s = 0; s <= c; s++) t.sweeps[s].forEach((v, i) => { if (v > m[i]) m[i] = v; }); return m; });
  protected readonly avg = computed(() => { const t = this.tr(); if (!t) return [] as number[]; const c = this.cur(); const a = t.sweeps[0].map(() => 0); for (let s = 0; s <= c; s++) t.sweeps[s].forEach((v, i) => (a[i] += 10 ** (v / 10))); return a.map((x) => 10 * Math.log10(x / (c + 1))); });
  protected readonly peaks = computed(() => {
    const t = this.tr(); if (!t) return [];
    const s = t.sweeps[this.cur()]; const th = this.thr(); const out: { f: number; v: number; band: string; pres: number }[] = [];
    for (let i = 1; i < s.length - 1; i++) if (s[i] >= th && s[i] >= s[i - 1] && s[i] > s[i + 1]) {
      const f = t.freqs[i]; let n = 0; for (const sw of t.sweeps) if (sw[i] >= th) n++;
      out.push({ f, v: s[i], band: bandAt(f)?.name ?? 'Hors plan national', pres: Math.round((n / t.sweeps.length) * 100) });
    }
    return out.sort((a, b) => b.v - a.v).slice(0, 10);
  });
  protected readonly grad = computed(() => `linear-gradient(90deg, ${Array.from({ length: 12 }, (_, i) => { const c = color(i / 11, this.cmap()); return `rgb(${c})`; }).join(',')})`);
  private wfImg: HTMLCanvasElement | null = null;

  constructor() {
    effect(() => { // image du waterfall (pré-calculée)
      const t = this.tr(); const cm = this.cmap(); const { lo, hi } = this.range();
      if (!t) { this.wfImg = null; return; }
      const W = Math.min(1024, t.freqs.length); const H = t.sweeps.length;
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d')!; const im = g.createImageData(W, H);
      const bin = t.freqs.length / W;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let m = -Infinity; for (let k = Math.floor(x * bin); k < Math.max(Math.floor(x * bin) + 1, Math.floor((x + 1) * bin)); k++) if (t.sweeps[y][k] > m) m = t.sweeps[y][k];
        const col = color((m - lo) / Math.max(1, hi - lo), cm); const o = (y * W + x) * 4; im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 255;
      }
      g.putImageData(im, 0, 0); this.wfImg = c;
    });
    effect(() => { // dessin
      this.tr(); this.cur(); this.cmap(); this.thr(); this.mark();
      const sc = this.specCv(); const wc = this.wfCv();
      if (sc) queueMicrotask(() => this.drawSpec(sc.nativeElement));
      if (wc) queueMicrotask(() => this.drawWf(wc.nativeElement));
    });
  }

  ngOnDestroy() { this.stopTimer(); this.revoke(); }
  protected val = (e: Event) => (e.target as HTMLInputElement).value;
  private revoke() { if (this.imageUrl()) URL.revokeObjectURL(this.imageUrl()); if (this.videoUrl()) URL.revokeObjectURL(this.videoUrl()); }
  private reset() { this.stopTimer(); this.revoke(); this.error.set(''); this.tr.set(null); this.imageUrl.set(''); this.videoUrl.set(''); this.needRange.set(false); this.cur.set(0); this.zoom.set(1); }

  protected pick(e: Event) { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void this.load(f); (e.target as HTMLInputElement).value = ''; }
  protected drop(e: DragEvent) { e.preventDefault(); this.over.set(false); const f = e.dataTransfer?.files?.[0]; if (f) void this.load(f); }
  protected template() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([TEMPLATE_CSV], { type: 'text/csv' })); a.download = 'gabarit-trace-spectre.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

  private async load(f: File) {
    this.reset(); this.fileName.set(f.name);
    if (MEDIA_IMG.test(f.name) || f.type.startsWith('image/')) { this.imageUrl.set(URL.createObjectURL(f)); return; }
    if (MEDIA_VID.test(f.name) || f.type.startsWith('video/')) { this.videoUrl.set(URL.createObjectURL(f)); return; }
    if (f.size > 60e6) { this.error.set('Fichier trop volumineux (> 60 Mo) pour une lecture dans le navigateur.'); return; }
    if (/\.(spa|mta|trc|bin)$/i.test(f.name)) { this.error.set('Format natif de l’analyseur non encore pris en charge : exportez la trace en CSV/TXT depuis l’appareil, ou transmettez-nous un fichier réel pour ajouter ce format.'); return; }
    this.pending = await f.text(); this.analyse();
  }
  private analyse() {
    try { this.setTrace(parseTrace(this.pending, this.start() ? Number(this.start().replace(',', '.')) : undefined, this.stop() ? Number(this.stop().replace(',', '.')) : undefined)); this.needRange.set(false); this.error.set(''); }
    catch (e) { if (e instanceof Error && e.message === 'RANGE') { this.needRange.set(true); } else this.error.set(e instanceof Error ? e.message : 'Fichier illisible.'); }
  }
  protected retry() { this.analyse(); }
  private setTrace(t: Trace) {
    this.tr.set(t); this.cur.set(0);
    const { lo, hi } = (() => { let l = Infinity; let h = -Infinity; for (const s of t.sweeps) for (const v of s) { if (v < l) l = v; if (v > h) h = v; } return { lo: l, hi: h }; })();
    this.thr.set(Math.round(lo + (hi - lo) * 0.45));
  }

  protected toggle() { if (this.playing()) { this.stopTimer(); return; } const t = this.tr(); if (!t) return; if (this.cur() >= t.sweeps.length - 1) this.cur.set(0); this.playing.set(true); this.restartTimer(); }
  private restartTimer() { if (this.timer) clearInterval(this.timer); this.timer = setInterval(() => { const t = this.tr(); if (!t) return; if (this.cur() >= t.sweeps.length - 1) { this.stopTimer(); return; } this.cur.update((c) => c + 1); }, 120 / this.speed()); }
  private stopTimer() { if (this.timer) clearInterval(this.timer); this.timer = null; this.playing.set(false); }
  protected seek(i: number) { this.cur.set(i); }
  protected setSpeed() { if (this.playing()) this.restartTimer(); }

  private fit(c: HTMLCanvasElement) { const dpr = window.devicePixelRatio || 1; const w = c.clientWidth || 600; const h = Number(c.getAttribute('height')) || 440; if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; } const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g, w, h }; }
  private drawSpec(c: HTMLCanvasElement) {
    const t = this.tr(); if (!t) return;
    const { g, w, h } = this.fit(c); const L = 44; const B = 22; const T = 8; const R = 8; const { lo, hi } = this.range();
    g.clearRect(0, 0, w, h); g.font = '11px sans-serif'; g.fillStyle = '#8fa6cc'; g.strokeStyle = 'rgba(143,166,204,.2)';
    const X = (i: number) => L + (i / Math.max(1, t.freqs.length - 1)) * (w - L - R); const Y = (v: number) => T + (1 - (v - lo) / Math.max(1, hi - lo)) * (h - T - B);
    for (let v = lo; v <= hi; v += 10) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.fillText(String(v), 6, Y(v) + 4); }
    for (let k = 0; k <= 5; k++) { const i = Math.round((k / 5) * (t.freqs.length - 1)); g.fillText(t.freqs[i].toFixed(1), X(i) - 12, h - 6); }
    const line = (a: number[], col: string, lw: number) => { g.beginPath(); a.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)))); g.strokeStyle = col; g.lineWidth = lw; g.stroke(); };
    line(this.avg(), '#8a98b3', 1); line(this.maxHold(), 'rgba(224,71,79,.9)', 1.2); line(t.sweeps[this.cur()], '#4fb0ff', 1.6);
    g.setLineDash([5, 4]); g.strokeStyle = '#f2a24b'; g.lineWidth = 1; g.beginPath(); g.moveTo(L, Y(this.thr())); g.lineTo(w - R, Y(this.thr())); g.stroke(); g.setLineDash([]);
    const m = this.mark(); if (m) { const i = t.freqs.findIndex((f) => f >= m.f); g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(X(i), T); g.lineTo(X(i), h - B); g.stroke(); }
  }
  private drawWf(c: HTMLCanvasElement) {
    const t = this.tr(); if (!t || !this.wfImg) return; const { g, w, h } = this.fit(c);
    g.fillStyle = '#0b1730'; g.fillRect(0, 0, w, h); g.imageSmoothingEnabled = false;
    const cur = this.cur(); const vis = Math.min(t.sweeps.length, 260); const start = Math.max(0, cur - vis + 1); const rh = h / vis;
    for (let k = cur; k >= start; k--) g.drawImage(this.wfImg, 0, k, this.wfImg.width, 1, 0, (cur - k) * rh, w, Math.ceil(rh) + 0.5);
    g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, w - 1, 1.5);
  }
  protected hover(e: MouseEvent) {
    const t = this.tr(); const c = e.target as HTMLCanvasElement; if (!t) return;
    const r = c.getBoundingClientRect(); const L = 44; const R = 8; const x = (e.clientX - r.left - L) / (r.width - L - R);
    const i = Math.min(t.freqs.length - 1, Math.max(0, Math.round(x * (t.freqs.length - 1))));
    this.mark.set({ f: t.freqs[i], c: t.sweeps[this.cur()][i], mx: this.maxHold()[i], band: bandAt(t.freqs[i])?.name ?? '' });
  }
  protected clickWf(e: MouseEvent) {
    const t = this.tr(); if (!t) return; const c = e.target as HTMLCanvasElement; const r = c.getBoundingClientRect();
    const vis = Math.min(t.sweeps.length, 260); const cur = this.cur(); const row = Math.floor(((e.clientY - r.top) / r.height) * vis);
    this.cur.set(Math.max(0, Math.min(t.sweeps.length - 1, cur - row)));
  }
  protected exportPng() {
    const w = this.wfCv()?.nativeElement; const s = this.specCv()?.nativeElement; if (!w || !s) return;
    const o = document.createElement('canvas'); o.width = Math.max(w.width, s.width); o.height = w.height + s.height; const g = o.getContext('2d')!; g.fillStyle = '#0b1730'; g.fillRect(0, 0, o.width, o.height); g.drawImage(s, 0, 0); g.drawImage(w, 0, s.height);
    o.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'spectre-waterfall.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
  }
}
