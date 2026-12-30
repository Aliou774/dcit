"""Entraîne la régression logistique multiclasse sur les lignes featurisées et exporte model-annexe.json."""
import json, sys, datetime, numpy as np
from collections import Counter
from scipy.sparse import csr_matrix
from sklearn.linear_model import LogisticRegression
FIELDS = ['designation','marque','modele','constructeur','paysConstructeur','espacement','modulation','typeAntenne','gainAntenne','puissance','numeroAgrement','dateDemande','demandeur.nom','demandeur.fonction','demandeur.societe','demandeur.adresse','demandeur.email','demandeur.telephone']
CLASSES = ['NONE'] + FIELDS
def load(p):
    return [json.loads(l) for l in open(p) if l.strip()]
def mat(rows, vocab):
    ind, ptr, y = [], [0], []
    for r in rows:
        ind += sorted({vocab[f] for f in r['x'] if f in vocab}); ptr.append(len(ind)); y.append(CLASSES.index(r['y']))
    return csr_matrix((np.ones(len(ind), dtype=np.float32), ind, ptr), shape=(len(rows), len(vocab))), np.array(y)
if __name__ == '__main__':
    tr = load('train.rows'); cnt = Counter(f for r in tr for f in set(r['x']))
    vocab = {f: i for i, f in enumerate(sorted(f for f, c in cnt.items() if c >= 3))}
    X, y = mat(tr, vocab)
    clf = LogisticRegression(C=float(sys.argv[1]) if len(sys.argv) > 1 else 2.0, max_iter=400, solver='saga' if False else 'lbfgs')
    clf.fit(X, y)
    for name in ['test_seen', 'test_unseen']:
        rows = load(name + '.rows'); Xt, yt = mat(rows, vocab)
        p = clf.predict(Xt); pr = clf.predict_proba(Xt)
        docs = {}
        for r, yy, pp, pq in zip(rows, yt, p, pr): docs.setdefault(r['d'], []).append((yy, pp, pq))
        # exactitude par rubrique au niveau document : le candidat le plus probable de la classe est-il le bon ?
        ok = Counter(); tot = Counter(); wrong = Counter()
        for d, items in docs.items():
            for k in range(1, len(CLASSES)):
                gold = [i for i, (yy, _, _) in enumerate(items) if yy == k]
                best = max(range(len(items)), key=lambda i: items[i][2][k])
                if gold:
                    tot[k] += 1
                    ok[k] += items[best][2][k] >= .5 and items[best][0] == k
                elif items[best][2][k] >= .5: wrong[k] += 1
        print(f'--- {name}: rubriques retrouvées {sum(ok.values())}/{sum(tot.values())} = {sum(ok.values())/sum(tot.values()):.3f} ; faux positifs (rubrique absente mais proposée) {sum(wrong.values())}')
        if name == 'test_unseen':
            for k in range(1, len(CLASSES)): print(f'   {CLASSES[k]:22s} {ok[k]}/{tot[k]}  faux+ {wrong[k]}')
    W = clf.coef_; weights = {}
    for f, i in vocab.items():
        e = [[k, round(float(W[k, i]), 3)] for k in range(len(CLASSES)) if k and abs(W[k, i]) >= 0.08]
        if e: weights[f] = e
    model = {'version': 1, 'classes': CLASSES, 'bias': [round(float(b), 3) for b in clf.intercept_], 'weights': weights,
             'trainedOn': {'docs': len({r['d'] for r in tr}), 'rows': len(tr), 'date': datetime.date.today().isoformat()}}
    json.dump(model, open('model-annexe.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    print('features', len(weights))
