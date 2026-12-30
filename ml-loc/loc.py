"""Réseau de localisation (poids entraînés), constructeur d'événements réels et affinage par azimuts."""
import numpy as np, pandas as pd, math, os, torch, torch.nn as nn
D = os.path.dirname(os.path.abspath(__file__)); DEG = 111320.0; K0 = math.cos(math.radians(14.7)); MAXN = 14
TOK = ['ex','e1','e2','e3','sinA','cosA','station_hauteur_m','lf','lbw','tdd','n_secteurs','t2G','t3G','t4G','t5G','vurbain','vperiurbain','vrural','plancher_bruit_dbm']
class Reseau(nn.Module):
    def __init__(s, din=21, d=96):
        super().__init__(); s.emb = nn.Sequential(nn.Linear(din, d), nn.GELU(), nn.Linear(d, d))
        s.enc = nn.TransformerEncoder(nn.TransformerEncoderLayer(d, 4, 4*d, 0.05, batch_first=True, norm_first=True), 3)
        s.pos = nn.Sequential(nn.Linear(d, d), nn.GELU(), nn.Linear(d, 3)); s.aff = nn.Linear(d, 1)
    def forward(s, x, m):
        h = s.enc(s.emb(x), src_key_padding_mask=~m); o = s.pos(h)
        w = o[..., 2].masked_fill(~m, -1e9).softmax(1).unsqueeze(-1)
        return (o[..., :2] * w).sum(1), s.aff(h).squeeze(-1)
def charger_reseau(f='localisation.pt'):
    n = Reseau(); n.load_state_dict(torch.load(os.path.join(D, f), map_location='cpu')); return n.eval()
def xy(lat, lon): return (np.asarray(lon) + 17.0) * DEG * K0 / 1000, (np.asarray(lat) - 14.0) * DEG / 1000
def ll(x, y): return 14.0 + np.asarray(y) * 1000 / DEG, -17.0 + np.asarray(x) * 1000 / (DEG * K0)
def jeton(st):
    """st: dict station -> vecteur de TOK (non normalisé) ; normalisation identique à l'entraînement."""
    f = np.array([st[k] for k in TOK], np.float32)
    f[0] /= 10; f[1:4] /= 10; f[6] /= 50; f[7] -= 3; f[8] -= 4; f[18] = (f[18] + 120) / 10
    return f
def tens(events):
    """events: liste de (liste de jetons normalisés, liste (sx,sy) km). Retourne X, M, ref (référence = 1er)."""
    n = len(events); X = np.zeros((n, MAXN, len(TOK)+2), np.float32); M = np.zeros((n, MAXN), bool); R = np.zeros((n, 2), np.float32)
    for i, (J, P) in enumerate(events):
        k = len(J); R[i] = P[0]
        X[i, :k, :len(TOK)] = np.array(J); X[i, :k, -2] = np.array(P)[:, 0] - P[0][0]; X[i, :k, -1] = np.array(P)[:, 1] - P[0][1]; M[i, :k] = True
    return torch.tensor(X), torch.tensor(M), R
def predire(net, events):
    X, M, R = tens(events)
    with torch.no_grad(): p, _ = net(X, M)
    return p.numpy() + R
def affiner(p0, secteurs, rayon=1.5, pas=0.05, sigma=35.0):
    """p0=(x,y) km. secteurs: liste (sx, sy, azimut°, excès dB). Cherche près de p0 le point où les secteurs perturbés
    « regardent » le mieux (écart angulaire), avec rappel vers p0 (a priori du réseau)."""
    S = [s for s in secteurs if s[3] > 0]
    if not S: return p0
    g = np.arange(-rayon, rayon + 1e-9, pas); gx, gy = np.meshgrid(p0[0] + g, p0[1] + g)
    sc = -(((gx - p0[0])**2 + (gy - p0[1])**2) / (2 * 0.9**2))
    for sx, sy, az, ex in S:
        b = (np.degrees(np.arctan2(gx - sx, gy - sy)) + 360) % 360; da = np.abs((b - az + 180) % 360 - 180)
        dd = np.hypot(gx - sx, gy - sy); w = min(ex, 25) / 25
        sc += w * (-(da**2) / (2 * sigma**2)) * (dd > 0.08)
    i = np.unravel_index(np.argmax(sc), sc.shape); return (gx[i], gy[i])


# ---------- événements du jeu synthétique (rejeu) ----------
import pandas as pd
def evts(d):
    out = []
    for eid, g in d.groupby('event_id', sort=False):
        g = g.copy(); g['ex'] = g.hausse_bruit_db.clip(lower=0); g = g.sort_values('ex', ascending=False).head(MAXN); out.append(g)
    return out
def build(g):
    J, P, S = [], [], []
    for _, r in g.iterrows():
        e = [max(0, (r[f'bruit_secteur{k}_dbm'] - r.plancher_bruit_dbm)) if pd.notna(r[f'bruit_secteur{k}_dbm']) else 0 for k in (1,2,3)]
        st = dict(ex=r.ex, e1=e[0], e2=e[1], e3=e[2], sinA=np.sin(np.radians(r.az_secteur_max)), cosA=np.cos(np.radians(r.az_secteur_max)), station_hauteur_m=r.station_hauteur_m,
                  lf=np.log10(r.freq_mhz), lbw=np.log10(r.largeur_canal_khz), tdd=float(r.duplex=='TDD'), n_secteurs=r.n_secteurs, **{'t'+t: float(r.techno==t) for t in ('2G','3G','4G','5G')},
                  vurbain=float(r.env=='urbain'), vperiurbain=float(r.env=='periurbain'), vrural=float(r.env=='rural'), plancher_bruit_dbm=r.plancher_bruit_dbm)
        sx, sy = xy(r.station_lat, r.station_lon); J.append(jeton(st)); P.append((float(sx), float(sy)))
        for k in (1,2,3):
            if pd.notna(r[f'az_secteur{k}']): S.append((float(sx), float(sy), r[f'az_secteur{k}'], e[k-1]))
    return J, P, S
