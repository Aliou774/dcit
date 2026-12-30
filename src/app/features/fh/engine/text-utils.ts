/** Retire accents, met en minuscules et ne garde que lettres et chiffres (pour comparer des en-têtes). */
export function normalizeHeader(value: unknown): string {
  return stripAccents(String(value ?? ''))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Valeur de cellule affichable : texte rogné, nombres sans décimales inutiles, dates en JJ/MM/AAAA. */
export function cellToText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const d = String(value.getUTCDate()).padStart(2, '0');
    const m = String(value.getUTCMonth() + 1).padStart(2, '0');
    return `${d}/${m}/${value.getUTCFullYear()}`;
  }
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : String(+value.toFixed(4));
  return String(value).replace(/\s+/g, ' ').trim();
}

/**
 * Nom de région normalisé : majuscules, sans accents, sans espaces superflus et sans numéro final
 * (« LOUGA 2 » et « Louga » désignent la même région).
 */
export function normalizeRegion(value: string): string {
  const s = stripAccents(value).toUpperCase().replace(/\s+/g, ' ').trim();
  return s.replace(/\s+\d+$/, '');
}
