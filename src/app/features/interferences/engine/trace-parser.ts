/** Lecture générique de traces spectrales exportées en CSV/TXT (lignes numériques). Les formats natifs Anritsu (.spa, .mta) et PR200 attendent des fichiers réels. */
export interface Trace {
  /** Fréquences en MHz (une par point). */
  freqs: number[];
  /** Une ligne par balayage. */
  sweeps: number[][];
  unit: string;
  note: string;
}

const num = (s: string) => { const v = Number(s.trim().replace(/^"|"$/g, '').replace(',', '.')); return s.trim() !== '' && Number.isFinite(v) ? v : NaN; };

export function parseTrace(text: string, startMHz?: number, stopMHz?: number): Trace {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const rows: number[][] = [];
  let unit = 'dBm';
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    if (/dbuv|dbµv|dbμv/i.test(l)) unit = 'dBµV';
    else if (/dbm/i.test(l) && rows.length === 0) unit = 'dBm';
    const sep = l.includes(';') ? ';' : l.includes('\t') ? '\t' : l.includes(',') && (l.includes('.') || !/\s/.test(l.replace(/,\s*/g, ','))) ? ',' : /\s/.test(l) ? 'ws' : ',';
    const parts = sep === 'ws' ? l.split(/\s+/) : l.split(sep);
    const v = parts.map(num);
    if (v.length >= 2 && v.filter((x) => !Number.isNaN(x)).length >= Math.max(2, v.length - 1) && !Number.isNaN(v[0]) ) rows.push(v.map((x) => (Number.isNaN(x) ? -120 : x)));
  }
  if (rows.length < 2) throw new Error('Aucune trace numérique reconnue : le fichier doit contenir des colonnes de nombres (fréquence ; niveau).');

  const width = Math.max(...rows.map((r) => r.length));
  const first = rows.map((r) => r[0]);
  const mono = first.every((v, i) => i === 0 || v > first[i - 1]);
  const toMHz = (a: number[]) => { const mx = Math.max(...a.map(Math.abs)); return mx >= 1e6 ? a.map((x) => x / 1e6) : mx >= 1e5 ? a.map((x) => x / 1e3) : a; };

  // Format « colonnes » : fréquence en première colonne, un balayage par colonne suivante.
  if (mono && first[0] > 0 && Math.max(...first) > 1) {
    const freqs = toMHz(first);
    const sweeps: number[][] = [];
    for (let c = 1; c < width; c++) sweeps.push(rows.map((r) => r[c] ?? -120));
    return { freqs, sweeps, unit, note: `${freqs.length} points, ${sweeps.length} balayage(s), de ${freqs[0].toFixed(3)} à ${freqs[freqs.length - 1].toFixed(3)} MHz.` };
  }
  // Format « lignes » : un balayage par ligne, l'axe de fréquence vient des bornes indiquées.
  const n = Math.min(...rows.map((r) => r.length));
  if (startMHz === undefined || stopMHz === undefined || !(stopMHz > startMHz)) throw new Error('RANGE');
  const freqs = Array.from({ length: n }, (_, i) => startMHz + ((stopMHz - startMHz) * i) / Math.max(1, n - 1));
  return { freqs, sweeps: rows.map((r) => r.slice(0, n)), unit, note: `${rows.length} balayage(s) de ${n} points entre ${startMHz} et ${stopMHz} MHz (bornes saisies).` };
}

/** Gabarit CSV à remplir ou à reproduire depuis l'export de l'analyseur. */
export const TEMPLATE_CSV = 'Frequence_MHz;Balayage_1;Balayage_2;Balayage_3\n900.0;-98.2;-97.5;-60.1\n900.2;-97.9;-96.8;-58.4\n900.4;-98.6;-97.1;-59.9\n900.6;-99.0;-98.3;-97.7\n';
