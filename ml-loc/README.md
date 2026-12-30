# Localisation de brouilleurs (ml-loc)

Réseau d'attention (3 couches, 96 dim.) qui estime la position d'une source à partir des sites perturbés (bruit UL, secteurs, azimut, bande).
Poids actuels : `localisation.pt` ; copie pour l'application : `public/model-loc.json` (inférence en TypeScript, `engine/reseau-loc.ts`).

Mesuré sur données synthétiques (zones jamais vues) : erreur médiane 566 m, P90 8,8 km ; sur positions de PV : médiane 132 m.
Les fichiers opérateur ne contiennent pas de position réelle : l'exactitude réelle n'est connue qu'avec des cas validés.

## Réentraîner
1. Exporter la mémoire (page Modèle) : positions réelles des sources trouvées au démantèlement.
2. Écrire `cas.json` : `[{"id":"PV-12","lat":14.73,"lon":-17.44,"fichier":"yas_2026-09.xlsx"}, …]` (fichier opérateur de la même période).
3. `python3 reentrainer.py cas.json --synthetique dataset_brouilleurs_synthetique.csv --sortie ../public/model-loc.json`
   Minimum 5 cas. Le nouveau modèle n'est publié que s'il ne dégrade ni les cas réels de validation ni le jeu synthétique ; l'historique est dans `versions.json`, l'ancien `.pt` est conservé.
4. Commit/push de `public/model-loc.json` : Vercel redéploie.

## Réseau « relevés d'analyseur » (page Lieu signalé) — `releves/`
Entré : relevés (position, niveau dBm, fréquence) ; sortie : position de la source. Poids : `releves/releves.pt` → `public/model-releves.json`.
Synthétique (jeu de test) : médiane 164 m, P90 744 m, contre 187 m / 926 m pour l'ajustement physique seul. Dans l'application, sa position est fusionnée avec l'estimation physique et la mémoire des PV.
Réentraîner : exporter la mémoire (page Modèle), puis `cd releves && python3 reentrainer_releves.py memoire.json --sortie ../../public/model-releves.json` (min. 5 cas, publication conditionnée à la non-régression).
