# Modèle d'extraction ARTP (entraîné localement)

Régression logistique multiclasse sur des candidats « libellé → valeur ». Gratuit, hors-ligne, exécuté dans le navigateur (`public/model-annexe.json`, ~80 Ko).

Reproduire : `python3 gen.py 6000 11 train.jsonl train && python3 gen.py 800 99 test_unseen.jsonl test && python3 gen.py 800 77 test_seen.jsonl train`
puis `npx esbuild ml/featurize.ts --bundle --platform=node --format=cjs --outfile=/tmp/feat.cjs && node /tmp/feat.cjs ml/train.jsonl ml/train.rows` (idem test_*), puis `python3 train.py 3.0`.

Résultats mesurés (corpus synthétique) : 100 % sur libellés vus ; ~84-86 % sur libellés JAMAIS vus à l'entraînement.
Améliorer le modèle = ajouter des libellés/exemples réels dans `gen.py` (LABELS) ou des annexes validées, puis réentraîner.
`noise.txt` : lignes d'un manuel réel servant d'exemples négatifs.
