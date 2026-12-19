import { EquipementRecord, RegistryEntry } from '../models';
import { normalizeHeader } from '../../fh/engine/text-utils';
import { normKey } from './text-utils';

const cell = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** Lit une table des équipements déjà homologués (Excel/CSV/Word/PowerPoint déjà convertis en matrice). */
export function parseRegistry(matrix: unknown[][]): { entries: RegistryEntry[]; error: string } {
  for (let r = 0; r < Math.min(matrix.length, 30); r++) {
    const heads = (matrix[r] ?? []).map((c) => normalizeHeader(c));
    const find = (...res: RegExp[]) => heads.findIndex((h) => res.some((re) => re.test(h)));
    const iModel = find(/^modele/, /^model/, /^type/, /^designation/);
    if (iModel === -1) continue;
    const iBrand = find(/^marque/, /^brand/, /^constructeur/);
    const iRef = find(/^reference/, /^ref/, /^numero/, /^n(?:o|°)?homolog/, /homologation/, /^certificat/, /^decision/);
    const iDate = find(/^date/);
    const iMaker = find(/^fabricant/, /^manufacturer/);
    const entries: RegistryEntry[] = [];
    for (let i = r + 1; i < matrix.length; i++) {
      const row = matrix[i] ?? [];
      const modele = cell(row[iModel]);
      if (!modele) continue;
      entries.push({
        marque: iBrand >= 0 ? cell(row[iBrand]) : '',
        modele,
        reference: iRef >= 0 ? cell(row[iRef]) : '',
        date: iDate >= 0 ? cell(row[iDate]) : '',
        fabricant: iMaker >= 0 ? cell(row[iMaker]) : '',
        key: normKey(modele),
      });
    }
    return { entries, error: entries.length ? '' : 'Aucun équipement trouvé sous l’en-tête.' };
  }
  return { entries: [], error: 'Colonne « Modèle » introuvable : le registre doit contenir au moins les colonnes Marque et Modèle.' };
}

export function registryEntry(marque: string, modele: string, reference: string, date: string): RegistryEntry {
  return { marque, modele, reference, date, fabricant: '', key: normKey(modele) };
}

/** Registre fictif de démonstration. */

/** Un équipement enregistré dans la base sert de référence pour détecter les doublons. */
export function recordEntry(r: EquipementRecord): RegistryEntry {
  const e = registryEntry(r.marque, r.modele, r.numeroAgrement || (/^(?:CE|marquage ce)/i.test(r.certificat) ? '' : r.certificat), (r.savedAtIso ?? '').slice(0, 10));
  e.fabricant = r.constructeur;
  return e;
}
