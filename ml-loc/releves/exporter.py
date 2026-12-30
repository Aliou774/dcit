"""Exporte les poids du réseau en JSON pour l'application (inférence en TypeScript, sans dépendance)."""
import sys, json, datetime, torch
src = sys.argv[1] if len(sys.argv) > 1 else 'modeles/localisation.pt'; out = sys.argv[2] if len(sys.argv) > 2 else 'model-loc.json'
version = sys.argv[3] if len(sys.argv) > 3 else 'v1'; meta = json.loads(sys.argv[4]) if len(sys.argv) > 4 else {}
sd = torch.load(src, map_location='cpu')
r = lambda t: [round(float(v), 5) for v in t.flatten().tolist()]
W = {k: {'s': list(v.shape), 'd': r(v)} for k, v in sd.items()}
json.dump({'version': version, 'date': datetime.date.today().isoformat(), 'meta': meta, 'heads': 4, 'w': W}, open(out, 'w'), separators=(',', ':'))
print(out, round(__import__('os').path.getsize(out) / 1e6, 2), 'Mo')
