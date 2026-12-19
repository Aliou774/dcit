#!/usr/bin/env python3
"""Convertit le fichier ANSD (Excel) en public/data/ansd.json, chargé par l'application.
Usage : python3 scripts/build-ansd.py "ANSD_Listes_de_localités_du_Sénégal_v0.xlsx"
Les lignes sans population ou sans coordonnées sont écartées (elles sont comptées dans le rapport)."""
import json, sys
import pandas as pd
src = sys.argv[1]
df = pd.read_excel(src).iloc[:, :15]
n0 = len(df)
for c in ['POPULATION', 'LATITUDE', 'LONGITUDE']:
    df[c] = pd.to_numeric(df[c], errors='coerce')
df = df.dropna(subset=['POPULATION', 'LATITUDE', 'LONGITUDE']).copy()
df['TYPE'] = df['TYPE'].str.upper().str.strip()
for c in ['REGION', 'DEPARTEMENT', 'COMMUNE', 'QUARTIERS/VILLAGES/HAMEAUX']:
    df[c] = df[c].astype(str).str.strip()
regions = sorted(df.REGION.unique())
depts = sorted(set(zip(df.DEPARTEMENT, df.REGION)))
communes = sorted(set(zip(df.COMMUNE, df.DEPARTEMENT, df.REGION)))
ri = {r: i for i, r in enumerate(regions)}
di = {d: i for i, d in enumerate(depts)}
ci = {c: i for i, c in enumerate(communes)}  # clé : (commune, département, région)
types = ['VILLAGE', 'HAMEAU', 'QUARTIER']
out = {
    'v': 1, 'source': 'ANSD — Listes de localités du Sénégal v0', 'n': int(len(df)), 'ecartees': int(n0 - len(df)),
    'regions': regions,
    'depts': [[d, ri[r]] for d, r in depts],
    'communes': [[c, di[(d, r)]] for c, d, r in communes],
    'types': types,
    'nom': df['QUARTIERS/VILLAGES/HAMEAUX'].tolist(),
    'commune': [ci[(c, d, r)] for c, d, r in zip(df.COMMUNE, df.DEPARTEMENT, df.REGION)],
    'type': [types.index(t) if t in types else 0 for t in df.TYPE],
    'urbain': [1 if str(m).lower().startswith('urb') else 0 for m in df['MILIEU DE RESIDENCE']],
    'pop': [int(p) for p in df.POPULATION],
    'lat': [round(float(x), 5) for x in df.LATITUDE],
    'lon': [round(float(x), 5) for x in df.LONGITUDE],
    'sonatel': [int(x) for x in df.SONATEL], 'yas': [int(x) for x in df.YAS], 'expresso': [int(x) for x in df.EXPRESSO],
}
json.dump(out, open('public/data/ansd.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(f"{len(df)} localités écrites, {n0 - len(df)} écartées")
