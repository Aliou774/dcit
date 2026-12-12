import * as XLSX from 'xlsx-js-style';
import { SAISIE_COLS, SaisieRow, emptyRow, isBlank } from './fh-saisie.models';

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Reconnaît une en-tête du fichier de référence (tolérant : accents, ponctuation, unités). */
function keyOf(header: string, seenCommune: number): keyof SaisieRow | null {
  const h = norm(header);
  if (!h) return null;
  if (h === 'n' || h === 'no' || h === 'numero') return null;
  if (h.startsWith('region')) return 'region';
  if (h.startsWith('siteida') || h === 'siteid' || h === 'idsitea') return 'siteIdA';
  if (h.startsWith('siteidb') || h === 'idsiteb') return 'siteIdB';
  if (h.startsWith('nomsite') && /emi|em$/.test(h)) return 'nomA';
  if (h.startsWith('nomsite') && /rec/.test(h)) return 'nomB';
  if (h.startsWith('nomsiteemission') || h === 'nomsiteemission') return 'nomA';
  if (h.startsWith('commune')) return seenCommune === 0 ? 'communeA' : 'communeB';
  if (h.startsWith('longitude')) return 'longitude';
  if (h.startsWith('latitude')) return 'latitude';
  if (h.startsWith('asml')) return 'asml';
  if (h === 'tx' || h.startsWith('txmhz')) return 'tx';
  if (h === 'rx' || h.startsWith('rxmhz')) return 'rx';
  if (h.startsWith('debit')) return 'debit';
  if (h.startsWith('largeurdebande') || h.startsWith('largeurbande')) return 'largeurBande';
  if (h.includes('equipement')) return 'equipement';
  if (h.includes('antenne')) return 'antenne';
  if (h.startsWith('datedu') || h.startsWith('datecontrole') || h === 'date') return 'dateControle';
  if (h.startsWith('supports')) return 'supports';
  if (h.startsWith('technolog')) return 'technologies';
  if (h.startsWith('commentaire')) return 'commentaires';
  return null;
}

function cellText(v: unknown, isDate: boolean): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (isDate && typeof v === 'string') {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v.trim());
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return String(v).trim();
}

/** Lit un fichier Excel déjà saisi (mêmes colonnes que la référence) et renvoie les lignes à compléter dans la plateforme. */
export async function importSaisie(file: File): Promise<{ rows: SaisieRow[]; ignored: string[]; sheet: string }> {
  const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: true });
  const name = wb.SheetNames.find((n) => /fh\s*control/i.test(n)) ?? wb.SheetNames[0];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: false });
  const hi = aoa.findIndex((r) => r.some((c) => /site.?id/i.test(String(c))));
  if (hi < 0) throw new Error('En-têtes introuvables : le fichier doit contenir les colonnes « Site_ID A » et « Site_ID B » du fichier de référence.');
  let communes = 0;
  const map = (aoa[hi] as unknown[]).map((h) => { const k = keyOf(String(h), communes); if (k === 'communeA') communes++; return k; });
  const ignored = (aoa[hi] as unknown[]).map((h, i) => (!map[i] && String(h).trim() && !/^n[°o]?$/i.test(String(h).trim()) ? String(h).trim() : '')).filter(Boolean);
  const rows: SaisieRow[] = [];
  for (const raw of aoa.slice(hi + 1)) {
    const r = emptyRow(rows.length + 1);
    r.equipement = ''; r.antenne = ''; r.dateControle = '';
    (raw as unknown[]).forEach((v, i) => { const k = map[i]; if (k) (r as unknown as Record<string, string>)[k] = cellText(v, k === 'dateControle'); });
    if (!isBlank(r)) rows.push(r);
  }
  if (!rows.length) throw new Error('Aucune liaison trouvée dans ce fichier.');
  void SAISIE_COLS;
  return { rows, ignored, sheet: name };
}
