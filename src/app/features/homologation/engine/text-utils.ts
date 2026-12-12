export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Forme comparable d'un modèle ou d'une référence : majuscules, sans espaces ni tirets. */
export function normKey(s: string): string {
  return stripAccents(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function normText(s: string): string {
  return stripAccents(s).toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Distance de Levenshtein. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

const MONTHS: Record<string, number> = {
  janvier: 1, janv: 1, jan: 1, january: 1, fevrier: 2, fev: 2, feb: 2, february: 2, mars: 3, mar: 3, march: 3,
  avril: 4, avr: 4, apr: 4, april: 4, mai: 5, may: 5, juin: 6, jun: 6, june: 6, juillet: 7, juil: 7, jul: 7, july: 7,
  aout: 8, aug: 8, august: 8, septembre: 9, sept: 9, sep: 9, september: 9, octobre: 10, oct: 10, october: 10,
  novembre: 11, nov: 11, november: 11, decembre: 12, dec: 12, december: 12,
};

function iso(y: number, m: number, d: number): string | null {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return dt.toISOString().slice(0, 10);
}

/** Toutes les dates d'une ligne, au format ISO (jour en premier pour 12/03/2024). */
export function findDates(line: string): string[] {
  const out: { i: number; v: string }[] = [];
  const text = stripAccents(line);
  let m: RegExpExecArray | null;
  const r1 = /\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})\b/g;
  while ((m = r1.exec(text))) {
    const v = iso(+m[3], +m[2], +m[1]);
    if (v) out.push({ i: m.index, v });
  }
  const r2 = /\b(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})\b/g;
  while ((m = r2.exec(text))) {
    const v = iso(+m[1], +m[2], +m[3]);
    if (v) out.push({ i: m.index, v });
  }
  const r3 = /\b(\d{1,2})(?:er)?\s+([A-Za-z]+)\.?,?\s+(\d{4})\b/g;
  while ((m = r3.exec(text))) {
    const mo = MONTHS[m[2].toLowerCase()];
    const v = mo ? iso(+m[3], mo, +m[1]) : null;
    if (v) out.push({ i: m.index, v });
  }
  const r4 = /\b([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/g;
  while ((m = r4.exec(text))) {
    const mo = MONTHS[m[1].toLowerCase()];
    const v = mo ? iso(+m[3], mo, +m[2]) : null;
    if (v) out.push({ i: m.index, v });
  }
  return out.sort((a, b) => a.i - b.i).map((o) => o.v).filter((v, i, arr) => arr.indexOf(v) === i);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86400000);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function fmtDate(isoDate: string): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}
