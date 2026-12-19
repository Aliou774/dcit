import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, signal, viewChild } from '@angular/core';
import { bandAt } from '../data/band-plan';
import { Trace, parseTrace } from '../engine/trace-parser';
import { GpxTrack, gpxCsv, parseGpx } from '../engine/gpx-parser';
import { RtrMeta, isRtrBinary, parseRtr } from '../engine/rtr-parser';
import { audit } from '../../../core/audit.service';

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

const WF_ROW = 6; // hauteur fixe d'une ligne du waterfall (px)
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
          <p class="muted small">Enregistrements PR200 .RTR, parcours .GPX, traces CSV / TXT (fréquence ; niveau, ou une colonne par balayage), captures PNG / JPG, vidéos MP4 / WebM. Le fichier reste dans votre navigateur.</p>
        </div>
        <div class="row">
          <label class="btn primary">Choisir un fichier<input type="file" hidden accept=".csv,.txt,.tsv,.gpx,.rtr,.png,.jpg,.jpeg,.bmp,.gif,.webp,.mp4,.webm,.mov,.m4v,image/*,video/*" (change)="pick($event)" /></label>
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
          <div class="row"><button class="btn sm" type="button" (click)="zoomBy(1.25)">Zoom +</button><button class="btn sm" type="button" (click)="zoomBy(1 / 1.25)">Zoom −</button><button class="btn sm ghost" type="button" (click)="zoom.set(1)">Ajuster à la fenêtre</button><span class="muted small">{{ Math.round(zoom() * 100) }} % · Ctrl + molette pour zoomer</span></div>
          <div class="imgbox" (wheel)="wheel($event)"><img [src]="u" [style.width.%]="zoom() * 100" [style.maxHeight]="zoom() === 1 ? '70vh' : 'none'" alt="Capture d’écran de l’analyseur de spectre" /></div></section>
      }
      @if (gpx(); as g) {
        <section class="card media"><h3>{{ gpxName() }}{{ g.name ? ' — ' + g.name : '' }}</h3>
          <div class="row"><span class="badge ok">{{ g.points.length }} points</span><span class="badge neutral">{{ g.distanceKm.toFixed(2) }} km</span>
            @if (g.durationMin !== null) { <span class="badge neutral">{{ g.durationMin.toFixed(0) }} min</span> }
            @if (g.levelName) { <span class="badge freq">Niveau : {{ g.levelName }}</span> } @else { <span class="muted small">Ce GPX ne contient que le parcours GPS ; les niveaux sont dans le fichier .RTR de la même session (chargez-le aussi).</span> }
            <button class="btn sm" type="button" (click)="gpxExport()">Exporter en CSV</button></div>
          <svg class="gpx" viewBox="0 0 700 360" role="img" aria-label="Tracé du parcours GPS"><rect width="700" height="360" rx="12" fill="#0b1730" />
            <path [attr.d]="gpxPath().d" fill="none" stroke="#4fb0ff" stroke-width="2" stroke-linejoin="round" opacity=".8" />
            @for (p of gpxPath().dots; track $index) { <circle [attr.cx]="p.x" [attr.cy]="p.y" r="3" [attr.fill]="p.c" /> }
            @if (cursor(); as c) { <circle [attr.cx]="c.x" [attr.cy]="c.y" r="9" fill="none" stroke="#ffd24a" stroke-width="2.5" /><circle [attr.cx]="c.x" [attr.cy]="c.y" r="3.5" fill="#ffd24a" /> }</svg>
          <div class="table-wrap"><table class="data"><thead><tr><th>#</th><th>Latitude</th><th>Longitude</th><th>Altitude</th><th>Heure</th>@if (g.levelName) {<th>Niveau</th>}</tr></thead><tbody>
            @for (p of g.points.slice(0, 100); track $index) { <tr><td>{{ $index + 1 }}</td><td>{{ p.lat.toFixed(6) }}</td><td>{{ p.lon.toFixed(6) }}</td><td>{{ p.ele ?? '—' }}</td><td>{{ p.time ?? '—' }}</td>@if (g.levelName) {<td>{{ p.level ?? '—' }}</td>}</tr> }</tbody></table></div>
          @if (g.points.length > 100) { <p class="muted small">100 premiers points affichés sur {{ g.points.length }} ; l’export CSV contient tout le parcours.</p> }</section>
      }
      @if (videoUrl(); as v) {
        <section class="card media"><h3>{{ fileName() }}</h3><video [src]="v" controls playsinline preload="metadata" aria-label="Enregistrement vidéo du spectre"></video>
          <p class="muted small">Si la vidéo ne se lit pas (codec propriétaire de l’analyseur), convertissez-la en MP4 (H.264) ou WebM.</p></section>
      }

      @if (tr(); as t) {
        <section class="card">
          <div class="head">
            <div><h3>{{ fileName() }}</h3><p class="muted small">{{ t.note }}</p>
              @if (rtrMeta(); as m) { <p class="muted small">{{ m.device }} · {{ m.demod }}@if (m.date) { · début {{ m.date }} }@if (m.lat !== null) { · position {{ m.lat }} ; {{ m.lon }} } · niveaux en dBµV</p> }</div>
            <div class="row">
              @for (c of cmaps; track c) { <button type="button" class="chip" [class.on]="cmap() === c" (click)="cmap.set(c)">{{ c }}</button> }
              <button class="btn sm" type="button" (click)="exportPng()">Exporter PNG</button>
            </div>
          </div>

          <div class="player">
            <button class="btn primary" type="button" (click)="toggle()" [attr.aria-label]="playing() ? 'Pause' : 'Lecture'">{{ playing() ? '❚❚ Pause' : '▶ Lecture' }}</button>
            <input type="range" class="grow" min="0" [max]="t.sweeps.length - 1" [value]="cur()" (input)="seek(+val($event))" aria-label="Position dans l’enregistrement" />
            <span class="muted small tab">Balayage {{ cur() + 1 }} / {{ t.sweeps.length }}@if (sweepTime()) { · {{ sweepTime() }} }</span>
            <select class="select" aria-label="Vitesse" (change)="speed.set(+val($event)); setSpeed()"><option value="0.5">×0,5</option><option value="1" selected>×1</option><option value="2">×2</option><option value="4">×4</option></select>
          </div>

          <div class="plots">
            <div class="plot"><div class="lbl">Spectre — balayage courant <span class="k a">■ Courant</span> <span class="k m">■ Maximum</span> <span class="k v">■ Moyenne</span></div>
              <canvas #spec class="cv" height="440" (mousemove)="hover($event)" (mouseleave)="mark.set(null)" (click)="addMarker($event)" aria-label="Spectre — cliquer pour placer un marqueur"></canvas>
              @if (mark(); as m) { <div class="read">{{ m.f.toFixed(3) }} MHz · courant {{ m.c.toFixed(1) }} · max {{ m.mx.toFixed(1) }} {{ t.unit }}@if (m.band) { · {{ m.band }} }</div> } @else { <div class="read muted">Survolez le spectre pour lire un niveau ; cliquez pour placer un marqueur.</div> }
              <div class="row mk"><button class="btn sm" type="button" (click)="markPeak()">Marqueur sur le pic max</button><button class="btn sm ghost" type="button" (click)="markers.set([])" [disabled]="!markers().length">Effacer les marqueurs</button></div>
              @if (markerRows(); as mr) { @if (mr.length) {
                <div class="table-wrap"><table class="data"><thead><tr><th>Marqueur</th><th>Fréquence (MHz)</th><th>Niveau ({{ t.unit }})</th><th>Max ({{ t.unit }})</th><th>Δ vs précédent</th><th>Bande</th><th></th></tr></thead><tbody>
                  @for (r of mr; track r.i) { <tr><td><b>M{{ $index + 1 }}</b></td><td>{{ r.f.toFixed(3) }}</td><td>{{ r.c.toFixed(1) }}</td><td>{{ r.mx.toFixed(1) }}</td><td>@if (r.df !== null) { {{ r.df.toFixed(3) }} MHz · {{ r.dv!.toFixed(1) }} dB } @else { — }</td><td>{{ r.band || '—' }}</td><td><button class="btn sm ghost" type="button" (click)="rmMarker(r.i)" aria-label="Supprimer le marqueur">✕</button></td></tr> }</tbody></table></div> } }
              <label class="thr">Seuil de détection <input type="range" [min]="lo()" [max]="hi()" step="1" [value]="thr()" (input)="thr.set(+val($event))" /> <b>{{ thr() }} {{ t.unit }}</b></label></div>
            <div class="plot"><div class="lbl">Waterfall — le plus récent en haut, les anciens glissent vers le bas</div>
              <canvas #wf class="cv wfc" height="360" (click)="clickWf($event)" aria-label="Waterfall"></canvas>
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
    .plots { max-width: 1000px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; } .plot { min-width: 0; } .lbl { font-weight: 700; font-size: 13px; margin-bottom: 6px; }
    .k { font-weight: 600; font-size: 11px; margin-left: 8px; } .k.a { color: #1b6fd1; } .k.m { color: #e0474f; } .k.v { color: #8a98b3; }
    .mk { margin: 6px 0 10px; gap: 8px; } .cv { width: 100%; display: block; border-radius: 10px; background: #0b1730; cursor: crosshair; } .read { font-size: 12.5px; margin: 6px 0; min-height: 18px; font-variant-numeric: tabular-nums; }
    .thr { display: flex; gap: 10px; align-items: center; font-size: 12.5px; } .thr input { flex: 1; }
    .scale { height: 12px; border-radius: 6px; margin-top: 8px; position: relative; } .scale span { position: absolute; top: 14px; font-size: 11px; color: var(--ink-faint); } .scale span:first-child { left: 0; } .scale span:last-child { right: 0; }
    .gpx { width: 100%; height: auto; margin: 12px 0; display: block; }
    h4 { margin: 28px 0 8px; } video, .imgbox img { max-width: 100%; border-radius: 10px; } .imgbox { overflow: auto; max-height: 70vh; margin-top: 10px; background: #0b1730; border-radius: 10px; } .imgbox { text-align: center; } .imgbox img { max-width: none; display: block; margin: 0 auto; object-fit: contain; height: auto; }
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
  /** Zoom 100 % = image ajustée à la largeur de la fenêtre (proportions conservées) ; on ne descend jamais en dessous. */
  protected zoomBy(f: number) { this.zoom.set(Math.min(8, Math.max(1, Math.round(this.zoom() * f * 100) / 100))); }
  protected wheel(e: WheelEvent) { if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15); } }
  protected readonly gpx = signal<GpxTrack | null>(null);
  protected readonly gpxName = signal('');
  protected readonly rtrMeta = signal<RtrMeta | null>(null);
  protected readonly gpxPath = computed(() => {
    const g = this.gpx(); if (!g) return { d: '', dots: [] as { x: number; y: number; c: string }[], pts: [] as { x: number; y: number; t: number }[] };
    const la = g.points.map((p) => p.lat), lo = g.points.map((p) => p.lon);
    const [a0, a1, o0, o1] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
    const k = Math.cos(((a0 + a1) / 2) * Math.PI / 180), W = 700, H = 360, pad = 24;
    const sx = (o1 - o0) * k || 1e-6, sy = a1 - a0 || 1e-6, sc = Math.min((W - 2 * pad) / sx, (H - 2 * pad) / sy);
    const X = (o: number) => pad + (o - o0) * k * sc + ((W - 2 * pad) - sx * sc) / 2, Y = (a: number) => H - pad - (a - a0) * sc - ((H - 2 * pad) - sy * sc) / 2;
    const lv = g.points.map((p) => p.level).filter((v): v is number => v !== null); const l0 = Math.min(...lv), l1 = Math.max(...lv);
    const col = (v: number | null) => (v === null || l1 === l0 ? '#4fb0ff' : `hsl(${Math.round(((v - l0) / (l1 - l0)) * 120)} 80% 45%)`);
    const step = Math.max(1, Math.floor(g.points.length / 400));
    return { pts: g.points.map((p) => ({ x: X(p.lon), y: Y(p.lat), t: p.time ? Date.parse(p.time) : NaN })), d: g.points.map((p, i) => `${i ? 'L' : 'M'}${X(p.lon).toFixed(1)} ${Y(p.lat).toFixed(1)}`).join(' '), dots: g.points.filter((_, i) => i % step === 0).map((p) => ({ x: X(p.lon), y: Y(p.lat), c: col(p.level) })) };
  });
  /** Heure UTC du balayage courant (RTR) et position GPX la plus proche dans le temps. */
  protected readonly sweepTime = computed(() => { const m = this.rtrMeta(); const t = m?.times[this.cur()]; return t ? new Date(t).toISOString().slice(11, 19) + ' UTC' : ''; });
  protected readonly cursor = computed(() => {
    const m = this.rtrMeta(); const t = m?.times[this.cur()]; const pts = this.gpxPath().pts; if (!t || !pts.length) return null;
    let best: { x: number; y: number; t: number } | null = null; let bd = Infinity;
    for (const p of pts) { const d = Math.abs(p.t - t); if (d < bd) { bd = d; best = p; } }
    return best && bd < 60_000 ? best : null;
  });
  protected gpxExport() { const g = this.gpx(); if (!g) return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([gpxCsv(g)], { type: 'text/csv' })); a.download = 'parcours-gpx.csv'; audit('EXPORT', 'parcours-gpx.csv'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  protected readonly needRange = signal(false);
  protected readonly start = signal('');
  protected readonly stop = signal('');
  private pending = '';
  protected readonly cmap = signal<Cmap>('classique');
  protected readonly cur = signal(0);
  protected readonly playing = signal(false);
  protected readonly speed = signal(1);
  protected readonly thr = signal(-80);
  protected readonly markers = signal<number[]>([]);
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
  protected readonly markerRows = computed(() => {
    const t = this.tr(); if (!t) return [];
    const mh = this.maxHold(); const cur = t.sweeps[this.cur()]; const ms = this.markers();
    return ms.map((i, k) => ({ i, f: t.freqs[i], c: cur[i], mx: mh[i], band: bandAt(t.freqs[i])?.name ?? '', df: k ? t.freqs[i] - t.freqs[ms[k - 1]] : null as number | null, dv: k ? cur[i] - cur[ms[k - 1]] : null as number | null }));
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
      this.tr(); this.cur(); this.cmap(); this.thr(); this.mark(); this.markers();
      const sc = this.specCv(); const wc = this.wfCv();
      if (sc) queueMicrotask(() => this.drawSpec(sc.nativeElement));
      if (wc) queueMicrotask(() => this.drawWf(wc.nativeElement));
    });
  }

  ngOnDestroy() { this.stopTimer(); this.revoke(); }
  protected val = (e: Event) => (e.target as HTMLInputElement).value;
  private revoke() { if (this.imageUrl()) URL.revokeObjectURL(this.imageUrl()); if (this.videoUrl()) URL.revokeObjectURL(this.videoUrl()); }
  private reset() { this.stopTimer(); this.revoke(); this.error.set(''); this.tr.set(null); this.imageUrl.set(''); this.videoUrl.set(''); this.gpx.set(null); this.needRange.set(false); this.cur.set(0); this.zoom.set(1); this.markers.set([]); }

  protected pick(e: Event) { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void this.load(f); (e.target as HTMLInputElement).value = ''; }
  protected drop(e: DragEvent) { e.preventDefault(); this.over.set(false); const f = e.dataTransfer?.files?.[0]; if (f) void this.load(f); }

  private async load(f: File) {
    const isGpx = /\.gpx$/i.test(f.name), isRtr = /\.rtr$/i.test(f.name);
    // un GPX peut accompagner un enregistrement RTR (et inversement) : on ne les efface pas mutuellement
    const keepGpx = this.gpx(), keepTr = this.tr(), keepMeta = this.rtrMeta(), keepName = this.fileName();
    this.reset(); this.fileName.set(f.name); this.rtrMeta.set(null);
    if (isGpx && keepTr) { this.tr.set(keepTr); this.rtrMeta.set(keepMeta); this.setTrace(keepTr); this.fileName.set(keepName); }
    if (isRtr && keepGpx) this.gpx.set(keepGpx);
    audit('IMPORT', f.name);
    if (MEDIA_IMG.test(f.name) || f.type.startsWith('image/')) { this.imageUrl.set(URL.createObjectURL(f)); return; }
    if (MEDIA_VID.test(f.name) || f.type.startsWith('video/')) { this.videoUrl.set(URL.createObjectURL(f)); return; }
    if (f.size > 60e6) { this.error.set('Fichier trop volumineux (> 60 Mo) pour une lecture dans le navigateur.'); return; }
    if (isGpx) { try { this.gpx.set(parseGpx(await f.text())); this.gpxName.set(f.name); } catch (e) { this.error.set(e instanceof Error ? e.message : 'GPX illisible.'); } return; }
    if (isRtr) {
      const buf = new Uint8Array(await f.arrayBuffer());
      if (isRtrBinary(buf)) {
        try { const r = parseRtr(buf); this.rtrMeta.set(r.meta); this.setTrace(r.trace); this.error.set(''); } catch (e) { this.error.set(e instanceof Error ? e.message : 'RTR illisible.'); }
        return;
      }
      this.pending = new TextDecoder().decode(buf); this.analyse(); return;
    }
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

  private fit(c: HTMLCanvasElement) {
    const dpr = window.devicePixelRatio || 1; const w = c.clientWidth || 600;
    if (!c.dataset['h']) c.dataset['h'] = c.getAttribute('height') || '440';
    const h = Number(c.dataset['h']); c.style.height = h + 'px';
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g, w, h };
  }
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
    this.markers().forEach((i, k) => { g.strokeStyle = '#ffd24a'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(i), T); g.lineTo(X(i), h - B); g.stroke(); g.fillStyle = '#ffd24a'; g.fillText('M' + (k + 1), Math.min(w - 22, X(i) + 3), T + 10); g.beginPath(); g.arc(X(i), Y(t.sweeps[this.cur()][i]), 3.5, 0, 6.3); g.fill(); });
    g.fillStyle = '#8fa6cc';
    const m = this.mark(); if (m) { const i = t.freqs.findIndex((f) => f >= m.f); g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(X(i), T); g.lineTo(X(i), h - B); g.stroke(); }
  }
  private drawWf(c: HTMLCanvasElement) {
    const t = this.tr(); if (!t || !this.wfImg) return; const { g, w, h } = this.fit(c);
    g.fillStyle = '#0b1730'; g.fillRect(0, 0, w, h); g.imageSmoothingEnabled = false;
    const rh = WF_ROW; const vis = Math.floor(h / rh); const cur = this.cur(); const start = Math.max(0, cur - vis + 1);
    const L = 44, R = 8; // même repère horizontal que le spectre : colonnes alignées sur les mêmes fréquences
    for (let k = cur; k >= start; k--) g.drawImage(this.wfImg, 0, k, this.wfImg.width, 1, L, (cur - k) * rh, w - L - R, rh + 0.5);
    g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1; g.strokeRect(L + 0.5, 0.5, w - L - R - 1, rh);
    g.strokeStyle = '#ffd24a'; this.markers().forEach((i) => { const x = L + (i / Math.max(1, t.freqs.length - 1)) * (w - L - R); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); });
    g.fillStyle = '#8fa6cc'; g.font = '10px sans-serif'; g.fillText('récent', 4, 10); g.fillText('ancien', 4, h - 4);
  }
  protected hover(e: MouseEvent) {
    const t = this.tr(); const c = e.target as HTMLCanvasElement; if (!t) return;
    const r = c.getBoundingClientRect(); const L = 44; const R = 8; const x = (e.clientX - r.left - L) / (r.width - L - R);
    const i = Math.min(t.freqs.length - 1, Math.max(0, Math.round(x * (t.freqs.length - 1))));
    this.mark.set({ f: t.freqs[i], c: t.sweeps[this.cur()][i], mx: this.maxHold()[i], band: bandAt(t.freqs[i])?.name ?? '' });
  }
  private idxAt(e: MouseEvent, n: number) { const r = (e.target as HTMLCanvasElement).getBoundingClientRect(); const x = (e.clientX - r.left - 44) / (r.width - 44 - 8); return Math.min(n - 1, Math.max(0, Math.round(x * (n - 1)))); }
  protected addMarker(e: MouseEvent) { const t = this.tr(); if (!t) return; const i = this.idxAt(e, t.freqs.length); this.markers.update((m) => (m.includes(i) ? m : [...m, i].slice(-8))); }
  protected rmMarker(i: number) { this.markers.update((m) => m.filter((x) => x !== i)); }
  protected markPeak() { const t = this.tr(); if (!t) return; const s = t.sweeps[this.cur()]; let b = 0; s.forEach((v, i) => { if (v > s[b]) b = i; }); this.markers.update((m) => (m.includes(b) ? m : [...m, b].slice(-8))); }
  protected clickWf(e: MouseEvent) {
    const t = this.tr(); if (!t) return; const r = (e.target as HTMLCanvasElement).getBoundingClientRect();
    const row = Math.floor((e.clientY - r.top) / WF_ROW); this.cur.set(Math.max(0, Math.min(t.sweeps.length - 1, this.cur() - row)));
  }
  protected exportPng() {
    const w = this.wfCv()?.nativeElement; const s = this.specCv()?.nativeElement; if (!w || !s) return;
    const o = document.createElement('canvas'); o.width = Math.max(w.width, s.width); o.height = w.height + s.height; const g = o.getContext('2d')!; g.fillStyle = '#0b1730'; g.fillRect(0, 0, o.width, o.height); g.drawImage(s, 0, 0); g.drawImage(w, 0, s.height);
    o.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'spectre-waterfall.png'; audit('EXPORT', 'spectre-waterfall.png'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
  }
}
