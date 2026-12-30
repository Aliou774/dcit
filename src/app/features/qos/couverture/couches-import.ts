/** Lecture de couches cartographiques importées par l'agent : GeoJSON, Shapefile zippé (.zip) ou .shp seul. */
export interface CoucheLue { nom: string; fc: { type: 'FeatureCollection'; features: { type: 'Feature'; properties: Record<string, unknown> | null; geometry: { type: string } | null }[] }; n: number; geom: string }

const MAX = 60 * 1024 * 1024;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface EntreeZip { base: string; taille: number }
const ZIP_MAX = 700 * 1024 * 1024;

/** Couches (shp + dbf) contenues dans une archive, avec leur taille : permet de n'en charger que quelques-unes. */
export async function listerZip(f: File): Promise<EntreeZip[]> {
  if (f.size > ZIP_MAX) throw new Error('Archive trop volumineuse.');
  const { unzipSync } = await import('fflate'); const t = new Map<string, number>();
  unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (e) => { const m = /^(.*)\.(shp|dbf)$/i.exec(e.name); if (m) t.set(m[1], (t.get(m[1]) ?? 0) + e.originalSize); return false; } });
  return [...t].map(([base, taille]) => ({ base, taille })).sort((a, b) => a.taille - b.taille);
}

/** Charge les couches choisies d'une archive. */
export async function lireSelectionZip(f: File, bases: string[]): Promise<CoucheLue[]> {
  const { unzipSync, zipSync } = await import('fflate'); const bs = bases.map((b) => b.toLowerCase());
  const sel = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (e) => { const m = /^(.*)\.(shp|dbf|prj|cpg)$/i.exec(e.name); return !!m && bs.includes(m[1].toLowerCase()); } });
  const total = Object.values(sel).reduce((a, u) => a + u.length, 0); if (total > MAX) throw new Error('Sélection trop volumineuse (60 Mo maximum).');
  const out: CoucheLue[] = [];
  for (const b of bases) {
    const part = Object.fromEntries(Object.entries(sel).filter(([n]) => n.toLowerCase().startsWith(b.toLowerCase() + '.')));
    const z = zipSync(part); out.push(...(await lireCouche(new File([z as BlobPart], b.split('/').pop() + '.zip'))));
  }
  return out;
}

/** Fichiers .shp / .dbf / .prj sélectionnés ensemble : regroupés par nom. */
export async function lireFichiersShp(fs: File[]): Promise<CoucheLue[]> {
  const { zipSync } = await import('fflate'); const out: CoucheLue[] = [];
  for (const s of fs.filter((x) => /\.shp$/i.test(x.name))) {
    const b = s.name.replace(/\.shp$/i, '').toLowerCase(); const part: Record<string, Uint8Array> = {};
    for (const x of fs) { const m = /^(.*)\.(shp|dbf|prj|cpg)$/i.exec(x.name); if (m && m[1].toLowerCase() === b) part[x.name] = new Uint8Array(await x.arrayBuffer()); }
    out.push(...(await lireCouche(new File([zipSync(part) as BlobPart], b + '.zip'))));
  }
  return out;
}

export async function lireCouche(f: File): Promise<CoucheLue[]> {
  if (f.size > MAX) throw new Error('Fichier trop volumineux (60 Mo maximum).');
  const nom = f.name.replace(/\.[^.]+$/, '');
  const buf = await f.arrayBuffer();
  let brut: unknown;
  if (/\.(geo)?json$/i.test(f.name)) brut = JSON.parse(new TextDecoder().decode(buf));
  else if (/\.(zip|shp)$/i.test(f.name)) { const shp = (await import('shpjs')).default; brut = await shp(buf); }
  else throw new Error('Format non pris en charge : utilisez un GeoJSON, un Shapefile zippé (.zip) ou un fichier .shp.');
  const liste = (Array.isArray(brut) ? brut : [brut]) as { type: string; features?: unknown[]; fileName?: string; geometry?: unknown }[];
  const out: CoucheLue[] = [];
  for (const c of liste) {
    let fc = c as unknown as CoucheLue['fc'];
    if (c.type === 'Feature') fc = { type: 'FeatureCollection', features: [c as never] };
    else if (c.type !== 'FeatureCollection') { fc = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: c as never }] }; }
    const feats = (fc.features ?? []).filter((x) => x.geometry);
    if (!feats.length) continue;
    const g = feats[0].geometry!.type;
    out.push({ nom: liste.length > 1 && c.fileName ? c.fileName : nom, fc: { type: 'FeatureCollection', features: feats }, n: feats.length, geom: /Polygon/.test(g) ? 'Polygones' : /Line/.test(g) ? 'Lignes' : 'Points' });
  }
  if (!out.length) throw new Error('Aucune entité géographique trouvée dans le fichier.');
  return out;
}

/** Contenu d'une fenêtre d'information : propriétés de l'entité, échappées. */
export function proprietesHtml(p: Record<string, unknown> | null | undefined): string {
  const e = Object.entries(p ?? {}).filter(([, v]) => v !== null && v !== '').slice(0, 14);
  return e.length ? `<table class="qpt">${e.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(String(v)).slice(0, 120)}</td></tr>`).join('')}</table>` : '<em>Aucun attribut</em>';
}
