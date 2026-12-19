"""Convertit les listes de sites BTS des opérateurs (CSV) en public/data/bts.json.
Usage : python3 scripts/build-bts.py Expresso.csv Sonatel.csv YAS.csv
Format : {v, sites:[[op, nom, id, lat, lon, region, masqueTechno(2G=1,3G=2,4G=4,5G=8), urbain(1/0/-1)]]}"""
import csv, io, json, sys

OPS = {'expresso': 'Expresso', 'sonatel': 'Orange', 'yas': 'Yas'}
def oui(v): return str(v).strip().upper() in ('OUI', 'OK', 'YES', 'X', '1')

def lire(path):
    op = next(v for k, v in OPS.items() if k in path.lower())
    raw = open(path, encoding='utf-8-sig', errors='replace').read()
    rd = csv.reader(io.StringIO(raw))
    head = [h.strip() for h in next(rd)]
    # fichier Sonatel : colonnes dupliquées après le 5G (séparateur « ; ») -> on coupe à la première colonne '5G...'
    n = next((i for i, h in enumerate(head) if h.startswith('5G')), len(head) - 1) + 1
    head = [h.split(';')[0] for h in head[:n]]
    ix = {h: i for i, h in enumerate(head)}
    nom_i = ix.get('Nom du Site', ix.get('Name'))
    out, bad = [], 0
    for r in rd:
        if len(r) < n - 1: continue
        try: la, lo = float(r[ix['Latitude']].replace(',', '.')), float(r[ix['Longitude']].replace(',', '.'))
        except ValueError: bad += 1; continue
        if not (12 < la < 17 and -18 < lo < -11): bad += 1; continue
        m = sum(b for t, b in (('2G', 1), ('3G', 2), ('4G', 4), ('5G', 8)) if t in ix and oui(r[ix[t]]))
        ty = r[ix['Typologie']].strip().lower() if 'Typologie' in ix else ''
        urb = 1 if ty.startswith('urb') else 0 if ty.startswith('rur') else -1
        out.append([op, r[nom_i].strip(), r[ix['ID_Site']].strip() if 'ID_Site' in ix else '', round(la, 6), round(lo, 6), r[ix['Region']].strip().title(), m, urb])
    print(op, len(out), 'sites,', bad, 'lignes écartées (coordonnées absentes ou hors Sénégal)')
    return out

sites = [s for p in sys.argv[1:] for s in lire(p)]
json.dump({'v': 1, 'built': '2026-09', 'sites': sites}, open('public/data/bts.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(sites), 'sites écrits')
