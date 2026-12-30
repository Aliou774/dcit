import sys; sys.path.insert(0, '.')
from rel import *
import time
torch.manual_seed(0); torch.set_num_threads(2); rng = np.random.default_rng(0)
tr = simuler(60000, rng); va = simuler(3000, np.random.default_rng(1)); te = simuler(3000, np.random.default_rng(2))
def prep(S): 
    ev = [jetons(p) for p, _ in S]; X, M, R = lot(ev); T = torch.tensor(-R, dtype=torch.float32) / 500   # cible : source(0,0) − référence, en 500 m
    return X, M, R, T
Xt, Mt, _, Tt = prep(tr); Xv, Mv, Rv, Tv = prep(va); Xe, Me, Re, Te = prep(te)
net = Reseau(); EP = 25; opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-4); sch = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=EP * math.ceil(len(Xt) / 256)); best, bs = 1e9, None; t0 = time.time()
for ep in range(EP):
    net.train(); perm = torch.randperm(len(Xt))
    for i in range(0, len(perm), 256):
        b = perm[i:i+256]; loss = nn.functional.huber_loss(net(Xt[b], Mt[b]), Tt[b], delta=.5); opt.zero_grad(); loss.backward(); opt.step(); sch.step()
    net.eval()
    with torch.no_grad(): e = (net(Xv, Mv) - Tv).norm(dim=1).median().item() * 500
    if e < best: best, bs = e, {k: v.clone() for k, v in net.state_dict().items()}
    if ep % 5 == 4: print(ep + 1, 'val méd %.0f m' % e, int(time.time() - t0), 's', flush=True)
net.load_state_dict(bs); net.eval(); torch.save(bs, 'releves.pt')
with torch.no_grad(): p = net(Xe, Me)
er = (p - Te).norm(dim=1).numpy() * 500
ph = np.array([math.hypot(*(np.array(physique(te[i][0])) - 0)) for i in range(800)])
print('réseau  méd %.0f  P90 %.0f' % (np.median(er), np.percentile(er, 90))); print('physique (800 évts) méd %.0f  P90 %.0f' % (np.median(ph), np.percentile(ph, 90)))
print('réseau sur les mêmes 800: méd %.0f P90 %.0f' % (np.median(er[:800]), np.percentile(er[:800], 90)))
for lo, hi in ((3, 6), (6, 12), (12, 25)):
    s = np.array([lo <= len(te[i][0]) < hi for i in range(len(te))]); print(f'{lo}-{hi-1} relevés: réseau méd {np.median(er[s]):.0f} m (n={s.sum()})')
