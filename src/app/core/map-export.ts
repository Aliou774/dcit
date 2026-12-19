import { toBlob } from 'html-to-image';
import * as L from 'leaflet';
import { audit } from './audit.service';

const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** À passer aux couches de tuiles pour que la carte puisse être exportée en image. */
export const TUILES_CORS = { crossOrigin: true } as const;

/**
 * Ajoute à une carte Leaflet un bouton « Télécharger la carte (PNG) » : l'image reprend le fond de carte, les couches, la légende
 * (si elle est dans `racine`) et l'attribution ; les boutons de la carte n'y figurent pas.
 */
export function ajouterExportCarte(map: L.Map, nom: string | (() => string), racine?: () => HTMLElement | null): void {
  const Ctl = L.Control.extend({
    onAdd() {
      const bar = L.DomUtil.create('div', 'leaflet-bar map-export');
      const a = L.DomUtil.create('a', '', bar) as HTMLAnchorElement;
      a.href = '#'; a.role = 'button'; a.title = 'Télécharger la carte (PNG)'; a.setAttribute('aria-label', 'Télécharger la carte en image PNG'); a.innerHTML = ICON;
      a.style.cssText = 'display:flex;align-items:center;justify-content:center;width:34px;height:34px;color:#0d2d61';
      L.DomEvent.disableClickPropagation(bar);
      L.DomEvent.on(a, 'click', async (e) => {
        L.DomEvent.preventDefault(e);
        const cible = racine?.() ?? map.getContainer();
        a.style.opacity = '.5'; a.title = 'Export en cours…';
        try {
          const blob = await toBlob(cible, {
            pixelRatio: 2, cacheBust: false, backgroundColor: '#ffffff',
            filter: (n) => !(n instanceof HTMLElement) || !/leaflet-control-(zoom|layers)|map-export/.test(n.className?.toString() ?? ''),
          });
          if (!blob) throw new Error('image vide');
          const nm = (typeof nom === 'function' ? nom() : nom).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').replace(/^carte-(de-|des-|du-)?/, '').slice(0, 60);
          const fichier = `carte-${nm || 'artp'}-${new Date().toISOString().slice(0, 10)}.png`;
          const u = document.createElement('a'); u.href = URL.createObjectURL(blob); u.download = fichier; u.click(); setTimeout(() => URL.revokeObjectURL(u.href), 3000);
          audit('EXPORT', fichier); a.title = 'Télécharger la carte (PNG)';
        } catch { a.title = 'Export impossible : fond de carte non accessible. Réessayez.'; }
        a.style.opacity = '1';
      });
      return bar;
    },
  });
  new Ctl({ position: 'topright' }).addTo(map);
}
