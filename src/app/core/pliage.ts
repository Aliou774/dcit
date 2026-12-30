const CHEVRON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const HAUTEUR_MIN = 320;

function equiper(carte: HTMLElement): void {
  const titre = carte.firstElementChild;
  if (!(titre instanceof HTMLElement) || !/^H[23]$/.test(titre.tagName)) return;
  if (carte.querySelector('.maplibregl-map, canvas, .ph') || carte.classList.contains('nopl')) return;
  if (carte.offsetHeight < HAUTEUR_MIN) return;
  carte.dataset['pl'] = '1';
  titre.classList.add('pl-t');
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'pl-b'; b.innerHTML = CHEVRON;
  const maj = () => { const ouvert = !carte.classList.contains('plie'); b.setAttribute('aria-expanded', String(ouvert)); b.title = ouvert ? 'Réduire' : 'Ouvrir'; b.setAttribute('aria-label', b.title); };
  const basculer = () => { carte.classList.toggle('plie'); maj(); };
  b.addEventListener('click', (e) => { e.stopPropagation(); basculer(); });
  titre.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('a, input, select, label')) return; basculer(); });
  titre.appendChild(b); maj();
}

/** Ajoute un bouton « Réduire / Ouvrir » sur les panneaux volumineux (titre h2/h3 en tête). */
export function activerPliage(racine: HTMLElement): void {
  let prevu = false;
  const balayer = () => { prevu = false; racine.querySelectorAll<HTMLElement>('.card:not([data-pl])').forEach(equiper); };
  const planifier = () => { if (!prevu) { prevu = true; setTimeout(balayer, 250); } };
  new MutationObserver(planifier).observe(racine, { childList: true, subtree: true });
  planifier();
}
