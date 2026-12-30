import { toBlob } from 'html-to-image';
import type { Map as MlMap } from 'maplibre-gl';
import { CtlHtml } from './maplibre';
import { audit } from './audit.service';

const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const attendre = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Attend que la carte ait fini de dessiner (tuiles chargées). */
async function cartePrete(map: MlMap): Promise<void> {
  map.triggerRepaint();
  for (let i = 0; i < 40; i++) { if (map.loaded() && !map.isMoving()) break; await attendre(150); }
  await attendre(250);
}

async function capturer(map: MlMap, cible: HTMLElement): Promise<Blob> {
  await cartePrete(map);
  const w = cible.offsetWidth, h = cible.offsetHeight;
  const base = {
    pixelRatio: Math.max(1, Math.min(2, 7000 / Math.max(w, h, 1))), cacheBust: false, backgroundColor: '#ffffff', skipFonts: true, imagePlaceholder: PIXEL,
    filter: (n: Node) => !(n instanceof HTMLElement) || !/maplibregl-ctrl-group|map-export|cfond/.test(n.className?.toString() ?? ''),
  };
  try {
    for (let essai = 0; essai < 3; essai++) {
      try {
        const b = await toBlob(cible, base);
        if (b && b.size > 3000) return b;
      } catch { /* nouvel essai */ }
      await attendre(400);
    }
    throw new Error('capture impossible');
  } finally { /* rien à restaurer */ }
}

/**
 * Ajoute à une carte Leaflet un bouton « Télécharger la carte (PNG) » : l'image reprend le fond de carte, les couches, la légende
 * (si elle est dans `racine`) et l'attribution ; les boutons de la carte n'y figurent pas.
 */
export function ajouterExportCarte(map: MlMap, nom: string | (() => string), racine?: () => HTMLElement | null): void {
  const bar = document.createElement('div'); bar.className = 'maplibregl-ctrl maplibregl-ctrl-group map-export';
  const a = document.createElement('button'); a.type = 'button';
  a.title = 'Télécharger la carte (PNG)'; a.setAttribute('aria-label', 'Télécharger la carte en image PNG'); a.innerHTML = ICON;
  a.style.cssText = 'display:flex;align-items:center;justify-content:center;width:34px;height:34px;color:#0d2d61';
  bar.appendChild(a);
  a.addEventListener('click', async (e) => {
    e.preventDefault();
    const cible = racine?.() ?? map.getContainer();
    a.style.opacity = '.5'; a.title = 'Export en cours…';
    try {
      const blob = await capturer(map, cible);
      if (!blob) throw new Error('image vide');
      const nm = (typeof nom === 'function' ? nom() : nom).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').replace(/^carte-(de-|des-|du-)?/, '').slice(0, 60);
      const fichier = `carte-${nm || 'artp'}-${new Date().toISOString().slice(0, 10)}.png`;
      const u = document.createElement('a'); u.href = URL.createObjectURL(blob); u.download = fichier; u.style.display = 'none'; document.body.appendChild(u); u.click(); setTimeout(() => { URL.revokeObjectURL(u.href); u.remove(); }, 4000);
      audit('EXPORT', fichier); a.title = 'Télécharger la carte (PNG)';
    } catch { a.title = 'Export impossible : réessayez dans quelques secondes.'; }
    a.style.opacity = '1';
  });
  map.addControl(new CtlHtml(bar), 'top-right');
}
