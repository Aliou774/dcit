"""Réseau de localisation à partir de relevés d'analyseur (position, niveau dBm, fréquence)."""
import numpy as np, torch, torch.nn as nn, math, os, json, sys
MAXN = 24; DIN = 5
class Reseau(nn.Module):
    def __init__(s, din=DIN, d=64, L=3):
        super().__init__(); s.emb = nn.Sequential(nn.Linear(din, d), nn.GELU(), nn.Linear(d, d))
        s.enc = nn.TransformerEncoder(nn.TransformerEncoderLayer(d, 4, 4*d, 0.0, batch_first=True, norm_first=True), L)
        s.pos = nn.Sequential(nn.Linear(d, d), nn.GELU(), nn.Linear(d, 3))
    def forward(s, x, m):
        h = s.enc(s.emb(x), src_key_padding_mask=~m); o = s.pos(h)
        w = o[..., 2].masked_fill(~m, -1e9).softmax(1).unsqueeze(-1); return (o[..., :2] * w).sum(1)
def jetons(pts):
    """pts: liste (x_m, y_m, niveau, freqMHz) → (X[n,5], ref(x,y) m). Référence = relevé le plus fort. Retourne jetons triés par niveau décroissant."""
    p = sorted(pts, key=lambda r: -r[2])[:MAXN]; rx, ry = p[0][0], p[0][1]; mx = p[0][2]
    X = np.array([[(r[0]-rx)/500, (r[1]-ry)/500, (r[2]-mx)/10, (r[2]+80)/20, math.log10(max(r[3], 1)) - 3] for r in p], np.float32)
    return X, (rx, ry)
def lot(evs):
    X = np.zeros((len(evs), MAXN, DIN), np.float32); M = np.zeros((len(evs), MAXN), bool); R = np.zeros((len(evs), 2), np.float32)
    for i, (x, r) in enumerate(evs): k = len(x); X[i, :k] = x; M[i, :k] = True; R[i] = r
    return torch.tensor(X), torch.tensor(M), R
def simuler(n_evt, rng):
    out = []
    for _ in range(n_evt):
        f = 10 ** rng.uniform(math.log10(400), math.log10(3800)); n = rng.uniform(2.0, 4.3); sh = rng.uniform(2.5, 8.0); p0 = rng.uniform(-45, -5)   # niveau à 1 m
        k = int(rng.integers(3, 26)); D = 10 ** rng.uniform(math.log10(40), math.log10(1500)); b = rng.uniform(0, 2*math.pi)
        x, y = D * math.sin(b), D * math.cos(b)   # la source est à l'origine
        h = rng.uniform(0, 2*math.pi); step = rng.uniform(15, 150); pts = []
        for _ in range(k):
            h += rng.normal(0, rng.uniform(0.1, 0.9)); x += step * rng.uniform(.5, 1.5) * math.sin(h); y += step * rng.uniform(.5, 1.5) * math.cos(h)
            d = max(10, math.hypot(x, y)); lv = p0 - 10 * n * math.log10(d) + rng.normal(0, sh) + rng.normal(0, 1.0); lv = round(lv * 2) / 2
            if lv > -110: pts.append((x, y, lv, f))
        if len(pts) < 3: continue
        out.append((pts, (0.0, 0.0)))
    return out
def physique(pts, grid=60):
    """référence : moindres carrés sur grille, n ∈ {2,…,4}, sans connaissance apprise"""
    P = np.array(pts); xs, ys, L = P[:, 0], P[:, 1], P[:, 2]; ext = max(np.hypot(xs - xs.mean(), ys - ys.mean()).max(), 50); m = max(600, 1.6 * ext)
    g = np.linspace(-m, m, grid); best = (1e18, 0, 0)
    GX, GY = np.meshgrid(g + xs.mean(), g + ys.mean())
    for n in (2, 2.5, 3, 3.5, 4):
        d = np.maximum(15, np.hypot(xs[None, None, :] - GX[..., None], ys[None, None, :] - GY[..., None])); z = L[None, None, :] + 10 * n * np.log10(d)
        sse = ((z - z.mean(-1, keepdims=True)) ** 2).sum(-1); i = np.unravel_index(np.argmin(sse), sse.shape)
        if sse[i] < best[0]: best = (sse[i], GX[i], GY[i])
    return best[1], best[2]
