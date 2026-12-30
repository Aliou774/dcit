// Transforme un corpus (jsonl) en lignes d'entraînement : une ligne par candidat, étiquetée par la rubrique dont la valeur attendue correspond.
import { readFileSync, writeFileSync } from 'node:fs';
import { candidates, FIELDS, normValue } from '../src/app/features/homologation/ai/local-model';

const [, , inp, out] = process.argv;
const rows: string[] = [];
let nd = 0;
for (const l of readFileSync(inp, 'utf8').split('\n').filter(Boolean)) {
  const d = JSON.parse(l);
  nd++;
  const gold = new Map<string, string>(Object.entries(d.gold as Record<string, string>).map(([k, v]) => [normValue(v), k]));
  for (const c of candidates(d.text)) {
    const f = gold.get(normValue(c.value));
    rows.push(JSON.stringify({ d: d.id, y: f && (FIELDS as readonly string[]).includes(f) ? f : 'NONE', x: c.feats }));
  }
}
writeFileSync(out, rows.join('\n'));
console.log(inp, nd, 'docs', rows.length, 'candidats');
