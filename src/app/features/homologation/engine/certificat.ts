/** Numérotation des certificats d'agrément : « 073501/AG/ER », incrémentée à chaque nouvel équipement. */
export const CERT_SUFFIX = '/AG/ER';
const WIDTH = 6;

/** Partie numérique d'un numéro de certificat (null si le format n'est pas « NNNNNN/AG/ER »). */
export function parseCertNumber(s: string): number | null {
  const m = /^\s*(\d{1,9})\s*\/\s*AG\s*\/\s*ER\s*$/i.exec(s ?? '');
  return m ? Number(m[1]) : null;
}

export const formatCertNumber = (n: number) => `${String(n).padStart(WIDTH, '0')}${CERT_SUFFIX}`;

/** Numéro suivant : le plus grand déjà attribué + 1 (ou le point de départ + 1 s'il est plus élevé). */
export function nextCertNumber(existing: (string | undefined)[], seed = 0): string {
  const max = existing.reduce<number>((m, s) => Math.max(m, parseCertNumber(s ?? '') ?? 0), 0);
  return formatCertNumber(Math.max(max, seed) + 1);
}
