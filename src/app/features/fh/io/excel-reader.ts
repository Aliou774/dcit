import * as XLSX from 'xlsx-js-style';

/** Nombre maximal de colonnes lues : certaines feuilles déclarent des milliers de colonnes vides. */
const MAX_COLUMNS = 60;

/** Noms de feuilles dont les mots indiquent un fichier de mesures terrain. */
const FIELD_HINTS = ['controlee', 'controle', 'terrain', 'mesure'];
const BASE_HINTS = ['base', 'assignation', 'artp', 'feuil'];

export function readSheetNames(data: ArrayBuffer | Uint8Array): string[] {
  const wb = XLSX.read(data, { type: 'array', bookSheets: true });
  return wb.SheetNames;
}

/** Feuille à proposer par défaut, selon le type de fichier attendu. */
export function guessSheet(names: string[], kind: 'base' | 'field'): string {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  const hints = kind === 'field' ? FIELD_HINTS : BASE_HINTS;
  for (const hint of hints) {
    const found = names.find((n) => norm(n).includes(hint));
    if (found) return found;
  }
  return names[0];
}

/** Lit une seule feuille sous forme de matrice (ligne i de la matrice = ligne i+1 d'Excel). */
export function readSheetMatrix(data: ArrayBuffer | Uint8Array, sheetName: string): unknown[][] {
  const wb = XLSX.read(data, {
    type: 'array',
    sheets: sheetName,
    cellDates: true,
    dense: true,
  });
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error(`Feuille « ${sheetName} » introuvable.`);
  const ref = ws['!ref'];
  if (ref) {
    const range = XLSX.utils.decode_range(ref);
    range.e.c = Math.min(range.e.c, range.s.c + MAX_COLUMNS - 1);
    ws['!ref'] = XLSX.utils.encode_range(range);
  }
  return XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });
}
