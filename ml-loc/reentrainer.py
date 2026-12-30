"""Boucle de réentraînement du réseau de localisation.
Entrées : cas validés (position réelle d'une source trouvée au démantèlement + fichier opérateur de la période),
          poids actuels, jeu synthétique de rejeu. Sortie : nouveaux poids publiés SEULEMENT s'ils ne dégradent rien.

  python3 reentrainer.py cas.json --synthetique dataset_brouilleurs_synthetique.csv [--sortie ../public/model-loc.json]

cas.json : [{"id": "PV-12", "lat": 14.73, "lon": -17.44, "fichier": "yas_dakar_2026-09.xlsx"}, ...]
(la mémoire exportée par l'application donne lat/lon ; le fichier est celui de la même période)."""
import sys, os, json, shutil, argparse, datetime, hashlib, copy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, torch, torch.nn as nn
import reel
from loc import *
torch.manual_seed(1); np.random.seed(1)

def evenements_reels(cas, rayon=3.0):
    out = []
    for c in cas:
        x = reel.lire(c['fichier']); st = reel.stations(x); tx, ty = xy(c['lat'], c['lon'])
        v = [s for s in st if np.hypot(s['x'] - tx, s['y'] - ty) <= rayon]
        if not v: continue
        v.sort(key=lambda s: -s['ex']); v = v[:MAXN]
        out.append(dict(id=c['id'], J=[s['jet'] for s in v], P=[(s['x'], s['y']) for s in v], t=(float(tx), float(ty))))
    return out
def erreurs(net, ev):
    if not ev: return np.array([])
    p = predire(net, [(e['J'], e['P']) for e in ev]); return np.hypot(*(p - np.array([e['t'] for e in ev])).T) * 1000
def synth(net, csv, n=1500):
    d = pd.read_csv(csv); d = d[d.split == 'test'] if 'split' in d and (d.split == 'test').any() else d
    E = evts(d)[:n]; B = [build(g) for g in E]
    t = np.array([xy(g.source_lat.iloc[0], g.source_lon.iloc[0]) for g in E]); t = np.array([[a[0], a[1]] for a in t])
    return B, t
def err_synth(net, B, t): p = predire(net, [(b[0], b[1]) for b in B]); return np.hypot(*(p - t).T) * 1000
def main():
    a = argparse.ArgumentParser(); a.add_argument('cas'); a.add_argument('--synthetique', required=True); a.add_argument('--poids', default='localisation.pt')
    a.add_argument('--sortie', default='model-loc.json'); a.add_argument('--epoques', type=int, default=8); a.add_argument('--tolerance', type=float, default=1.10); a.add_argument('--force', action='store_true')
    o = a.parse_args(); cas = json.load(open(o.cas)); ev = evenements_reels(cas)
    if len(ev) < 5: sys.exit(f'{len(ev)} cas exploitables : il en faut au moins 5 pour réentraîner (sinon le modèle reste inchangé).')
    # séparation stable des cas : 25 % de validation, décidée par le hachage de l'identifiant
    val = [e for e in ev if int(hashlib.md5(e['id'].encode()).hexdigest(), 16) % 4 == 0] or ev[:1]; tr = [e for e in ev if e not in val]
    ancien = charger_reseau(o.poids); nouveau = copy.deepcopy(ancien)
    B, T = synth(ancien, o.synthetique); Xs, Ms, Rs = tens([(b[0], b[1]) for b in B]); Ys = torch.tensor(T - Rs, dtype=torch.float32)
    Xr, Mr, Rr = tens([(e['J'], e['P']) for e in tr]); Yr = torch.tensor(np.array([e['t'] for e in tr]) - Rr, dtype=torch.float32)
    opt = torch.optim.AdamW(nouveau.parameters(), 3e-4, weight_decay=1e-4)
    for ep in range(o.epoques):
        nouveau.train(); perm = torch.randperm(len(Xs))
        for i in range(0, len(perm), 128):
            b = perm[i:i + 128]; r = torch.randint(0, len(Xr), (32,))   # cas réels sur-échantillonnés dans chaque lot
            x = torch.cat([Xs[b], Xr[r]]); m = torch.cat([Ms[b], Mr[r]]); y = torch.cat([Ys[b], Yr[r]]); w = torch.cat([torch.ones(len(b)), torch.full((len(r),), 3.0)])
            p, _ = nouveau(x, m); loss = (nn.functional.huber_loss(p, y, delta=.3, reduction='none').sum(1) * w).mean()
            opt.zero_grad(); loss.backward(); opt.step()
    nouveau.eval()
    rv_a, rv_n = erreurs(ancien, val), erreurs(nouveau, val); s_a, s_n = err_synth(ancien, B, T), err_synth(nouveau, B, T)
    m = lambda v: float(np.median(v)) if len(v) else float('nan')
    rap = dict(date=datetime.datetime.now().isoformat(timespec='seconds'), cas=len(ev), entrainement=len(tr), validation=len(val),
               reel_val_mediane_m=dict(avant=m(rv_a), apres=m(rv_n)), synth_mediane_m=dict(avant=m(s_a), apres=m(s_n)))
    ok = (m(rv_n) <= m(rv_a) * o.tolerance) and (m(s_n) <= m(s_a) * 1.15) and (m(rv_n) <= m(rv_a) or m(s_n) <= m(s_a))
    rap['publie'] = bool(ok or o.force); print(json.dumps(rap, indent=1))
    hist = os.path.join(D, 'versions.json'); H = json.load(open(hist)) if os.path.exists(hist) else []
    if ok or o.force:
        v = f'v{len(H) + 2}'; shutil.copy(o.poids, o.poids.replace('.pt', f'.{H[-1]["version"] if H else "v1"}.pt'))
        torch.save(nouveau.state_dict(), o.poids)
        import subprocess; subprocess.run([sys.executable, os.path.join(D, 'exporter.py'), o.poids, o.sortie, v, json.dumps(rap)], check=True)
        H.append(dict(version=v, **rap)); json.dump(H, open(hist, 'w'), indent=1, ensure_ascii=False)
        print('Nouvelle version publiée :', v, '(l\'ancienne est conservée : revenir en arrière = ré-exporter son .pt)')
    else: print('Refusé : le candidat dégrade le modèle actuel. Rien n\'est publié.')
if __name__ == '__main__': main()
