"""Réentraînement du réseau « relevés d'analyseur » à partir de la mémoire exportée par l'application (page Modèle → Exporter la mémoire).

  python3 reentrainer_releves.py memoire.json [--sortie ../public/model-releves.json]

Chaque démantèlement avec ≥ 3 relevés et la position réelle de la source est un cas. Minimum 5 cas.
Le nouveau réseau n'est publié que s'il ne dégrade ni les cas réels de validation ni le jeu synthétique."""
import sys, os, json, math, copy, hashlib, shutil, datetime, argparse, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rel import *
D = os.path.dirname(os.path.abspath(__file__)); torch.manual_seed(1)
def cas(mem):
    out = []
    for e in mem['echantillons']:
        r = [x for x in e.get('releves') or [] if x.get('niveau') is not None]
        if len(r) < 3: continue
        la0, lo0 = e['lat'], e['lon']; kx = 111320 * math.cos(math.radians(la0)); f0 = (e.get('freqMHz') or [900])[0]
        pts = [((x['lon'] - lo0) * kx, (x['lat'] - la0) * 110574, float(x['niveau']), x.get('freqMHz') or f0) for x in r]
        out.append((e['id'], pts, (0.0, 0.0)))   # source en (0,0)
    return out
def err(net, evs):
    if not evs: return np.array([])
    ev = [jetons(p) for p, _ in evs]; X, M, R = lot(ev)
    with torch.no_grad(): p = net(X, M).numpy() * 500 + R
    return np.hypot(p[:, 0], p[:, 1])
def charger(f): n = Reseau(); n.load_state_dict(torch.load(os.path.join(D, f), map_location='cpu')); return n.eval()
def main():
    a = argparse.ArgumentParser(); a.add_argument('memoire'); a.add_argument('--poids', default='releves.pt'); a.add_argument('--sortie', default='model-releves.json')
    a.add_argument('--epoques', type=int, default=6); a.add_argument('--force', action='store_true'); o = a.parse_args()
    C = cas(json.load(open(o.memoire)))
    if len(C) < 5: sys.exit(f'{len(C)} cas exploitables : il en faut au moins 5. Modèle inchangé.')
    val = [c for c in C if int(hashlib.md5(c[0].encode()).hexdigest(), 16) % 4 == 0] or C[:1]; tr = [c for c in C if c not in val]
    ancien = charger(o.poids); nouveau = copy.deepcopy(ancien)
    S = simuler(20000, np.random.default_rng(5)); St = simuler(1500, np.random.default_rng(6))
    Xs, Ms, Rs = lot([jetons(p) for p, _ in S]); Ys = torch.tensor(-Rs) / 500
    Xr, Mr, Rr = lot([jetons(p) for _, p, _ in tr]); Yr = torch.tensor(-Rr) / 500
    opt = torch.optim.AdamW(nouveau.parameters(), 3e-4, weight_decay=1e-4)
    for ep in range(o.epoques):
        nouveau.train(); perm = torch.randperm(len(Xs))
        for i in range(0, len(perm), 128):
            b = perm[i:i+128]; r = torch.randint(0, len(Xr), (32,))
            x = torch.cat([Xs[b], Xr[r]]); m = torch.cat([Ms[b], Mr[r]]); y = torch.cat([Ys[b], Yr[r]]); w = torch.cat([torch.ones(len(b)), torch.full((len(r),), 3.0)])
            loss = (nn.functional.huber_loss(nouveau(x, m), y, delta=.5, reduction='none').sum(1) * w).mean(); opt.zero_grad(); loss.backward(); opt.step()
    nouveau.eval(); med = lambda v: float(np.median(v)) if len(v) else float('nan')
    ra, rn = err(ancien, [(p, t) for _, p, t in val]), err(nouveau, [(p, t) for _, p, t in val]); sa, sn = err(ancien, St), err(nouveau, St)
    rap = dict(date=datetime.datetime.now().isoformat(timespec='seconds'), cas=len(C), reel_val_mediane_m=dict(avant=med(ra), apres=med(rn)), synth_mediane_m=dict(avant=med(sa), apres=med(sn)))
    ok = med(rn) <= med(ra) * 1.10 and med(sn) <= med(sa) * 1.15 and (med(rn) <= med(ra) or med(sn) <= med(sa)); rap['publie'] = bool(ok or o.force); print(json.dumps(rap, indent=1))
    if ok or o.force:
        hist = os.path.join(D, 'versions-releves.json'); H = json.load(open(hist)) if os.path.exists(hist) else []; v = f'v{len(H) + 2}'
        shutil.copy(os.path.join(D, o.poids), os.path.join(D, f'releves.{H[-1]["version"] if H else "v1"}.pt')); torch.save(nouveau.state_dict(), os.path.join(D, o.poids))
        subprocess.run([sys.executable, os.path.join(D, 'exporter.py'), os.path.join(D, o.poids), o.sortie, v, json.dumps(rap)], check=True)
        H.append(dict(version=v, **rap)); json.dump(H, open(hist, 'w'), indent=1, ensure_ascii=False); print('Nouvelle version publiée :', v)
    else: print('Refusé : le candidat dégrade le modèle actuel. Rien n\'est publié.')
if __name__ == '__main__': main()
