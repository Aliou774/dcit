"""Événements réels à partir du fichier opérateur (cellules perturbées) : construction, localisation, cohérence angulaire."""
import sys; sys.path.insert(0, '.')
from loc import *
import pandas as pd, numpy as np
FICH = 'operateur.xlsx'
PLANCHER = {'U900': -106.0, 'U2100': -106.0}; FREQ = {'U900': 905., 'U2100': 1950.}
def lire(f=FICH):
    x = pd.read_excel(f, sheet_name=0, header=2); x.columns = ['dir','az','tech','site','cell','lat','lon','moy','max','m10','niv','regle','statut']
    x = x.dropna(subset=['lat','lon','az','moy']).copy(); x['x'], x['y'] = xy(x.lat, x.lon); return x
def stations(x):
    """un jeton par (site, techno)"""
    out = []
    for (s, t), g in x.groupby(['site','tech']):
        ex = (g.moy - PLANCHER[t]).clip(lower=0).values; i = int(np.argmax(ex)); az = g.az.values[i]
        o = np.argsort(-ex); e = list(ex[o][:3]) + [0] * 3
        st = dict(ex=ex.max(), e1=e[0], e2=e[1], e3=e[2], sinA=np.sin(np.radians(az)), cosA=np.cos(np.radians(az)), station_hauteur_m=35., lf=np.log10(FREQ[t]), lbw=np.log10(5000.), tdd=0.,
                  n_secteurs=min(3, len(g)), t2G=0., t3G=1., t4G=0., t5G=0., vurbain=1., vperiurbain=0., vrural=0., plancher_bruit_dbm=max(PLANCHER[t], -104.5))
        out.append(dict(site=s, tech=t, x=g.x.mean(), y=g.y.mean(), ex=ex.max(), jet=jeton(st), g=g))
    return out
def evenement(st, seed, rayon=2.5):
    v = [s for s in st if np.hypot(s['x'] - seed['x'], s['y'] - seed['y']) <= rayon]
    v.sort(key=lambda s: -s['ex']); v = ([seed] + [s for s in v if s is not seed])[:MAXN]
    return v
def cohérence(p, cells, tol=45, dmax=3.0):
    """part des cellules (parmi celles à moins de dmax km de p) dont l'azimut pointe à ±tol° vers p"""
    d = np.hypot(cells.x.values - p[0], cells.y.values - p[1]); b = (np.degrees(np.arctan2(p[0] - cells.x.values, p[1] - cells.y.values)) + 360) % 360
    da = np.abs((b - cells.az.values + 180) % 360 - 180); m = d <= dmax
    return (da[m] <= tol).mean() if m.any() else np.nan, m.sum()
def sources(net, x, tol=45, couverture_rayon=1.2):
    st = stations(x); rest = sorted(st, key=lambda s: -s['ex']); res = []; vu = set()
    for seed in rest:
        if (seed['site'], seed['tech']) in vu: continue
        ev = evenement(st, seed); p = predire(net, [([s['jet'] for s in ev], [(s['x'], s['y']) for s in ev])])[0]
        res.append(dict(seed=seed['site'], x=p[0], y=p[1], seed_xy=(seed['x'], seed['y']), n=len(ev)))
        for s in st:   # couvre les stations proches de la source estimée
            if np.hypot(s['x'] - p[0], s['y'] - p[1]) <= couverture_rayon: vu.add((s['site'], s['tech']))
        vu.add((seed['site'], seed['tech']))
    return res
if __name__ == '__main__':
    net = charger_reseau(); x = lire(); S = sources(net, x)
    print('cellules', len(x), 'sources estimées', len(S))
    # cohérence : pour chaque cellule, la source estimée la plus proche de sa direction ; comparaison aux sites seuls
    P = np.array([(s['x'], s['y']) for s in S]); Q = np.array([s['seed_xy'] for s in S])
    rng = np.random.default_rng(0)
    def score(P):
        ok = []
        for _, c in x.iterrows():
            d = np.hypot(P[:, 0] - c.x, P[:, 1] - c.y); b = (np.degrees(np.arctan2(P[:, 0] - c.x, P[:, 1] - c.y)) + 360) % 360
            da = np.abs((b - c.az + 180) % 360 - 180); m = (d <= 3.0) & (d >= 0.1)
            ok.append(np.min(da[m]) if m.any() else np.nan)
        a = np.array(ok); return np.nanmedian(a), np.nanmean(a <= 45), np.nanmean(a <= 30)
    print('réseau  (méd écart °, ≤45°, ≤30°)', score(P))
    print('site le plus bruyant', score(Q))
    Pr = P + rng.normal(0, 1.2, P.shape); print('positions décalées au hasard 1,2 km', score(Pr))
    print('dist source-site graine médiane (m)', np.median(np.hypot(*(P - Q).T)) * 1000)
