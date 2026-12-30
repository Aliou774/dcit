import { BaseLink, FieldLink } from '../models/fh.models';
import { ColumnMap } from './column-mapper';
import { parseNumbers } from './frequency';
import { baseSiteKey } from './site-id';
import { cellToText, normalizeRegion } from './text-utils';

function at(row: unknown[], index: number): unknown {
  return index >= 0 ? row[index] : null;
}

function isBlankRow(row: unknown[], map: ColumnMap): boolean {
  return !cellToText(at(row, map.siteA)) && !cellToText(at(row, map.siteB));
}

export function parseBaseRows(matrix: unknown[][], map: ColumnMap): BaseLink[] {
  const out: BaseLink[] = [];
  for (let r = map.headerRow + 1; r < matrix.length; r++) {
    const row = matrix[r] ?? [];
    if (isBlankRow(row, map)) continue;
    const siteIdA = cellToText(at(row, map.siteA));
    const siteIdB = cellToText(at(row, map.siteB));
    const comment = cellToText(at(row, map.comment));
    out.push({
      rowNumber: r + 1,
      idLiaison: cellToText(at(row, map.idLiaison)),
      region: normalizeRegion(cellToText(at(row, map.region))),
      siteIdA,
      siteIdB,
      nomA: cellToText(at(row, map.nomA)),
      nomB: cellToText(at(row, map.nomB)),
      txRaw: cellToText(at(row, map.tx)),
      rxRaw: cellToText(at(row, map.rx)),
      lbRaw: cellToText(at(row, map.lb)),
      tx: parseNumbers(at(row, map.tx)),
      rx: parseNumbers(at(row, map.rx)),
      lb: parseNumbers(at(row, map.lb)),
      comment,
      keyA: baseSiteKey(siteIdA),
      keyB: baseSiteKey(siteIdB),
      resiliee: /r[ée]sili/i.test(comment),
    });
  }
  return out;
}

export function parseFieldRows(matrix: unknown[][], map: ColumnMap): FieldLink[] {
  const out: FieldLink[] = [];
  for (let r = map.headerRow + 1; r < matrix.length; r++) {
    const row = matrix[r] ?? [];
    if (isBlankRow(row, map)) continue;
    out.push({
      rowNumber: r + 1,
      region: cellToText(at(row, map.region)),
      siteIdA: cellToText(at(row, map.siteA)),
      siteIdB: cellToText(at(row, map.siteB)),
      nomA: cellToText(at(row, map.nomA)),
      nomB: cellToText(at(row, map.nomB)),
      txRaw: cellToText(at(row, map.tx)),
      rxRaw: cellToText(at(row, map.rx)),
      lbRaw: cellToText(at(row, map.lb)),
      tx: parseNumbers(at(row, map.tx)),
      rx: parseNumbers(at(row, map.rx)),
      lb: parseNumbers(at(row, map.lb)),
      date: cellToText(at(row, map.date)),
      comment: cellToText(at(row, map.comment)),
    });
  }
  return out;
}
