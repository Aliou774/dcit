#!/usr/bin/env python3
"""Construit public/data/sites-ref.json : référentiel (identifiant, nom, latitude, longitude, opérateur) des sites des opérateurs.
Usage : python3 scripts/build-sites-ref.py <dossier des fichiers Infras Mobile_*.csv et Dakar_Cellules*.xlsx>
Lignes : [id, nom, lat, lon, op] — coordonnées contrôlées (Sénégal), permutations lat/lon corrigées, doublons fusionnés."""
import csv, glob, json, os, re, sys

src = sys.argv[1]
LAT, LON = (12.0, 17.0), (-17.9, -11.2)   # emprise du Sénégal (marge incluse)

def num(v):
    try: return float(str(v).strip().replace(',', '.'))
    except ValueError: return None

def fix(lat, lon):
    if lat is None or lon is None: return None
    for a, b in ((lat, lon), (lon, lat)):
        if LAT[0] <= a <= LAT[1] and LON[0] <= b <= LON[1]: return round(a, 6), round(b, 6)
    if LAT[0] <= lat <= LAT[1] and LON[0] <= -lon <= -LON[0] + 6.7 and -lon <= 17.9:  # signe « ouest » omis
        return round(lat, 6), round(-lon, 6)
    return None

rows, seen, bad = [], {}, 0
def add(sid, name, lat, lon, op):
    global bad
    p = fix(num(lat), num(lon))
    sid, name = (sid or '').strip(), (name or '').strip()
    if not p or not (sid or name): bad += 1; return
    k = (sid.upper() or name.upper())
    if k in seen: return
    seen[k] = 1
    rows.append([sid, name if name != sid else '', p[0], p[1], op])

def csvrows(path):
    with open(path, encoding='utf-8-sig', errors='replace') as f:
        r = csv.reader(f)
        head = next(r)
        for row in r: yield head, row

for path in glob.glob(os.path.join(src, '**', 'Infras Mobile_*.csv'), recursive=True):
    b = os.path.basename(path); op = 'YAS' if 'YAS' in b else 'SONATEL' if 'Sonatel' in b else 'EXPRESSO'
    for head, row in csvrows(path):
        h = [x.strip() for x in head]
        g = lambda n: row[h.index(n)] if n in h and h.index(n) < len(row) else ''
        if op == 'YAS': add(g('ID_Site'), g('Name'), g('Latitude'), g('Longitude'), op)
        elif op == 'SONATEL': add('', g('Name'), g('Latitude'), g('Longitude'), op)
        else: add('', g('Nom du Site'), g('Latitude'), g('Longitude'), op)

try:
    import openpyxl
    for path in glob.glob(os.path.join(src, '**', 'Dakar_Cellules*.xlsx'), recursive=True):
        if os.path.basename(path).startswith('~'): continue
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True); ws = wb.worksheets[1]
        for i, r in enumerate(ws.iter_rows(values_only=True)):
            if i and r[2]: add(str(r[2]), '', r[6], r[5], 'YAS')
except Exception as e:
    print('cellules ignorées :', e)

rows.sort(key=lambda r: (r[4], r[0] or r[1]))
os.makedirs('public/data', exist_ok=True)
with open('public/data/sites-ref.json', 'w', encoding='utf-8') as f:
    json.dump({'v': 1, 'built': '2026-12', 'sites': rows}, f, ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'sites,', bad, 'lignes écartées (coordonnées absentes ou hors Sénégal)')
