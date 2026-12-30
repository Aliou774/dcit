import { Directive, ElementRef, inject, input } from '@angular/core';

/**
 * Saisie assistée d'une coordonnée en degrés, minutes, secondes : les symboles ° ' " sont ajoutés automatiquement.
 * Format : 17°27'26" ; décimales avec virgule acceptées sur les minutes et les secondes (17°27,5'26" ou 14°41'46,3").
 * Une valeur décimale (14,7385) ou collée est conservée telle quelle. L'hémisphère (N, S, E, O, W) peut être ajouté.
 */
export function formatDms(raw: string, axis: 'lat' | 'lon'): string {
  const s = raw.trim();
  if (!s) return '';
  if (/^-?\d+[.,]?\d*$/.test(s) && /[.,]/.test(s)) return s.replace('.', ','); // degrés décimaux
  const maxInt = (i: number) => (i === 0 ? (axis === 'lon' ? 3 : 2) : 2);
  const f = [{ int: '', dec: '', inDec: false, closed: false }, { int: '', dec: '', inDec: false, closed: false }, { int: '', dec: '', inDec: false, closed: false }];
  let i = 0, neg = false, hemi = '', done = false;
  for (const ch of s) {
    if (done) { if (/[NSEWO]/i.test(ch) && !hemi) hemi = ch.toUpperCase(); continue; }
    if (/[NSEWO]/i.test(ch)) { hemi = ch.toUpperCase(); done = true; continue; }
    if (ch === '-' && !f[0].int) { neg = true; continue; }
    const c = f[i];
    if (/\d/.test(ch)) {
      if (c.closed) { if (i >= 2) { done = true; continue; } i++; }
      const t = f[i];
      if (t.inDec) t.dec += ch;
      else {
        t.int += ch;
        // la longitude du Sénégal (11 à 18° O) tient sur 2 chiffres : un 3e chiffre n'est attendu que pour 100° et plus
        const lim = i === 0 && axis === 'lon' ? (/^1[0-9]$/.test(t.int) && Number(t.int) <= 18 ? 2 : maxInt(0)) : maxInt(i);
        if (t.int.length >= lim) t.closed = true;
      }
    } else if (ch === ',' || ch === '.') {
      if (c.int) { c.inDec = true; c.closed = false; }
    } else if (/[°'"’′″”“`´\s]/.test(ch)) {
      if (c.int) { c.closed = true; c.inDec = false; }
    }
  }
  const sym = ['°', "'", '"'];
  let out = neg ? '-' : '';
  f.forEach((c, k) => { if (!c.int) return; out += c.int + (c.dec || c.inDec ? ',' + c.dec : '') + (c.closed && !c.inDec ? sym[k] : ''); });
  return out + (hemi ? ' ' + hemi : '');
}

@Directive({ selector: 'input[dms]', host: { inputmode: 'text', autocomplete: 'off' } })
export class DmsInput {
  readonly dms = input<'lat' | 'lon' | ''>('');
  private readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private prev = '';

  constructor() {
    // phase de capture : la valeur est mise en forme avant que le composant ne lise l'événement
    this.el.addEventListener('input', (e) => {
      const v = this.el.value;
      const deleting = (e as InputEvent).inputType?.startsWith('delete') || v.length < this.prev.length;
      const atEnd = this.el.selectionStart === v.length;
      if (!deleting && atEnd && this.dms()) {
        const f = formatDms(v, this.dms() as 'lat' | 'lon');
        if (f !== v) this.el.value = f;
      }
      this.prev = this.el.value;
    }, true);
    // à la sortie du champ, la dernière valeur (décimale) est refermée par son symbole
    this.el.addEventListener('blur', () => {
      const v = this.el.value;
      if (!this.dms() || !v || /^-?\d+[.,]\d*$/.test(v.trim())) return;
      const f = formatDms(v + ' ', this.dms() as 'lat' | 'lon');
      if (f !== v) { this.el.value = f; this.el.dispatchEvent(new Event('input', { bubbles: true })); }
    });
  }
}
