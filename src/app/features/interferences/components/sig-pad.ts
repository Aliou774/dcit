import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, effect, input, output, signal, viewChild } from '@angular/core';

/** Zone de signature électronique : on signe au doigt, au stylet ou à la souris ; le résultat est un PNG transparent (data-URL). */
@Component({
  selector: 'if-sig-pad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pad" [attr.aria-label]="label()">
      <canvas #cv width="560" height="170" role="img" [attr.aria-label]="'Zone de signature : ' + label()"></canvas>
      <span class="ph">{{ empty() ? 'Signez ici' : '' }}</span>
      <button class="clr" type="button" (click)="clear()" [disabled]="empty()" aria-label="Effacer la signature">Effacer</button>
    </div>
  `,
  styles: `
    .pad { position: relative; border: 1.5px dashed var(--blue-300, #8fb3e6); border-radius: 12px; background: #fff; overflow: hidden; }
    canvas { display: block; width: 100%; height: 110px; touch-action: none; cursor: crosshair; }
    .ph { position: absolute; left: 14px; bottom: 8px; color: var(--ink-faint, #8a97ad); font-size: 12px; pointer-events: none; }
    .clr { position: absolute; right: 8px; top: 8px; border: 1px solid var(--line, #d7e0ee); background: rgba(255,255,255,.92); border-radius: 8px; padding: 3px 10px; font: 600 12px var(--font-body, sans-serif); color: var(--ink-soft, #44546f); cursor: pointer; }
    .clr:disabled { opacity: .4; cursor: default; }
  `,
})
export class SigPad {
  readonly label = input('signature');
  /** Signature existante à afficher (mode modification). */
  readonly value = input('');
  readonly signed = output<string>();
  private readonly cv = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  protected readonly empty = signal(true);
  private ready = false;
  private current = '';

  constructor() {
    effect(() => {
      const v = this.value();
      if (!this.ready || v === this.current) return;
      this.load(v);
    });
    afterNextRender(() => {
      const c = this.cv().nativeElement;
      const g = c.getContext('2d');
      if (!g) return;
      g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0d2d61';
      let down = false, last: [number, number] = [0, 0];
      const pt = (e: PointerEvent): [number, number] => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height]; };
      c.addEventListener('pointerdown', (e) => { down = true; c.setPointerCapture(e.pointerId); last = pt(e); g.beginPath(); g.arc(last[0], last[1], 1.4, 0, 7); g.fillStyle = '#0d2d61'; g.fill(); this.mark(); e.preventDefault(); });
      c.addEventListener('pointermove', (e) => { if (!down) return; const p = pt(e); g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke(); last = p; });
      const up = () => { if (!down) return; down = false; this.current = this.empty() ? '' : c.toDataURL('image/png'); this.signed.emit(this.current); };
      c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
      this.ready = true;
      if (this.value()) this.load(this.value());
    });
  }

  private load(v: string) {
    const c = this.cv().nativeElement;
    const g = c.getContext('2d');
    this.current = v;
    if (!g) return;
    g.clearRect(0, 0, c.width, c.height);
    this.empty.set(!v);
    if (!v) return;
    const img = new Image();
    img.onload = () => g.drawImage(img, 0, 0, c.width, c.height);
    img.src = v;
  }

  private mark() { if (this.empty()) { this.empty.set(false); this.cv().nativeElement.dispatchEvent(new Event('sigmark')); } }

  protected clear() {
    const c = this.cv().nativeElement;
    c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    this.empty.set(true);
    this.current = '';
    this.signed.emit('');
  }
}
