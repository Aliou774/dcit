# ARTP · Contrôle et inspection technique

Application Angular + Firebase. Module livré : **FH** (conformité des faisceaux hertziens).

## Lancer
```bash
npm install          # .npmrc active legacy-peer-deps (nécessaire avec Angular 21)
npm start            # http://localhost:4200
npm run build        # production : dist/artp-controle/browser
```

## Logo ARTP
Déposer le logo officiel dans `public/logo-artp.png`. Il apparaît en haut du menu et en filigrane.
Sans fichier, le sigle texte « ARTP » s'affiche.

## Firebase
1. Créer un projet Firebase ; activer **Authentication** (e-mail / mot de passe), **Firestore** et **Storage**.
2. Copier la config web dans `src/environments/environment.ts`.
3. Créer les comptes utilisateurs dans la console Authentication.
4. Déployer les règles : `firebase deploy --only firestore:rules,storage`.
Tant que `apiKey` est vide, l'application tourne en **mode local** (sans connexion ni historique).

## Structure
```
src/app/core/            connexion, garde, menu, accueil
src/app/features/fh/
  engine/                moteur pur (aucune dépendance Angular) : identifiants, fréquences, comparaison, statistiques
  io/                    lecture Excel, export Excel multi-feuilles
  services/              état du module, stockage Firestore / Storage
  components/ pages/     interface
```
Un futur module (spectre, QoS, homologation) s'ajoute dans `src/app/features/<module>/` avec ses routes.

## Surveillance et détection d'anomalies FH (cahier des charges)

Pages : Tableau de bord, Import des données, Doublons, Contrôle géographique (carte Leaflet / OpenStreetMap),
Commentaires IA, Scores de conformité, Rapport et archives (export Excel, archivage Firebase), Paramètres.

- Moteur : `src/app/features/fh/poc/engine/` (TypeScript pur, sans Angular).
- Les seuils et pondérations se règlent dans « Paramètres » ; ce sont des hypothèses à faire valider par l'ARTP.
- Archives Firebase : collection `fhPocRuns` (règles dans `firestore.rules`, à redéployer : `firebase deploy --only firestore:rules`).
- Les données importées restent en mémoire : un rechargement de la page oblige à réimporter le fichier (ou à rouvrir une archive).

## Détection d'atypies (Isolation Forest)

Un Isolation Forest (Liu et al., 2008), porté en TypeScript (`src/app/features/fh/ai/`), tourne localement dans le navigateur, sans serveur.
- **Conformité base/terrain** : score d'atypie 0-100, priorité (Critique / Élevée / Moyenne / Faible) et motif, dans le tableau et l'export Excel.
- **Surveillance FH** : colonne « Priorité IA », KPI « Liaisons atypiques », section dans la fiche d'une liaison, colonnes dans le rapport Excel.
- Priorité : règles violées **et** atypique → Critique ; règles seules → Élevée ; atypique seul → Moyenne ; sinon Faible.
- Aide à la priorisation : sur de petits lots (< ~100 liaisons) elle peut sur-signaler des valeurs rares ; la validation humaine reste nécessaire. Graine fixe : résultats reproductibles.

## Formats de fichiers acceptés à l'import
Excel (.xlsx, .xlsm, .xls), CSV/TXT (séparateur `;` `,` tabulation détecté, UTF-8 ou Windows-1252), Word (.docx) et PowerPoint (.pptx).
Pour Word et PowerPoint, les liaisons doivent figurer dans un **tableau** (une feuille par tableau ; choix via « Feuille »).

## Cartographie
Fonds de carte : OpenStreetMap (par défaut) et Satellite (Esri), sans clé d'API.

## Firebase (projet `controle-techniquev1`)
La configuration est dans `src/environments/environment.ts`. À faire une seule fois dans la console Firebase :
1. **Authentication** → Méthode de connexion → activer **E-mail/Mot de passe**, puis *Utilisateurs* → ajouter un compte.
2. **Firestore Database** → créer la base, puis publier `firestore.rules` (ou `firebase deploy --only firestore:rules`).
3. **Authentication** → Paramètres → Domaines autorisés : ajouter le domaine d'hébergement (localhost l'est déjà).

### Historique vide ou « Chargement… » qui ne finit pas
Cela signifie que Firestore est injoignable : la base n'est pas encore créée dans la console Firebase (Build → Firestore Database → Créer une base), ou les règles ne sont pas publiées. L'application affiche maintenant un message après 20 s au lieu de rester bloquée.

### Firebase Storage (facultatif)
Par défaut (`useStorage: false` dans `environment.ts`) seuls les **résultats** sont enregistrés (Firestore). La conservation des fichiers Excel sources exige Storage, donc le forfait Blaze ; mettre `useStorage: true` après l'avoir activé. Sans Storage activé, les erreurs « CORS / firebasestorage » de la console sont normales et sans effet.

## Module Homologation (POC)

Menu **Homologation** : tableau de bord, import des dossiers, dossiers (annexe technique + fiche de synthèse), registre, paramètres.

- **Import** : un ou plusieurs fichiers à la fois — PDF, Word `.docx`, `.txt`, archives ZIP — sans limite de longueur (un manuel de 76 pages est lu en ~1 s). Les fichiers déposés sont par défaut les documents d'**un même équipement** (case à décocher pour un dossier par fichier) ; un ZIP avec un sous-dossier par équipement crée un dossier par sous-dossier. Le fichier `public/pdf.worker.min.mjs` est nécessaire à la lecture des PDF.
- **Annexe technique extraite** (comme l'annexe d'un certificat d'agrément) : désignation, marque/type, constructeur et pays, bandes de fréquences par technologie (VHF/UHF…), espacement des canaux, type de modulation, type et gain d'antenne, puissance, normes EMC / spectre radioélectrique / santé et sécurité, plus numéro d'agrément, date de demande et demandeur quand une lettre d'agrément est fournie. Chaque valeur indique le document d'origine.
- **Cahier des charges conservé** : 7 champs (marque, modèle, technologie, bandes, puissance, certificat, fabricant), pièces obligatoires, signature (présence), cohérence entre documents, dates, doublons, niveau de risque, fiche de synthèse Word, export Excel.
- **Enregistrer** : sur la fiche d'un dossier, le bouton enregistre l'équipement dans Firestore (collection `homologations`, identifiant = marque + modèle ; un nouvel enregistrement remplace le précédent). La page **Registre** affiche ces équipements, permet de générer le Word de l'annexe et de supprimer. Les équipements enregistrés servent ensuite à détecter les doublons. **Publier `firestore.rules`** (règles `homologations`) dans la console Firebase.
- **Générer le Word** : annexe 01 reconstituée à partir des informations extraites (depuis la fiche d'un dossier ou depuis le registre).
- **Limites** : pas d'OCR (PDF scannés signalés « illisibles ») ; la validité d'une signature n'est pas vérifiée (présence seulement) ; l'extraction repose sur des règles (libellés français/anglais, formes de normes, plages de fréquences), pas sur un modèle de langage : toujours faire valider l'annexe par l'agent.


## Extraction par IA (Homologation, optionnelle)

Paramètres → « Extraction par IA » : activer, saisir la clé API Anthropic, modèle et adresse. À chaque import, le texte des documents
(condensé : début + passages techniques) est envoyé à l'API ; l'outil à schéma JSON `enregistrer_annexe` impose la structure de la réponse.
Chaque valeur recopiée (marque, modèle, constructeur, normes, n° d'agrément, courriel) est revérifiée dans le texte source et écartée si absente
(anti-hallucination). Les annexes déjà enregistrées au registre servent d'exemples. Sans clé, l'extraction par règles reste active.
Attention : les documents quittent l'ARTP ; en production, passer par un serveur relais interne (la clé ne doit pas rester dans le navigateur).
Aucun modèle n'est entraîné : il n'existe pas de jeu de dossiers annotés ; le registre validé pourra en constituer un.

## Rapports Word

Charte commune dans `src/app/core/report/docx-kit.ts` (A4, Calibri 12, logo ARTP, pied de page « ARTP — Direction DCIT » + pagination, valeurs extraites en gras).
Intitulé de la direction : constante `ORG.unit`. Rapports : annexe et fiche de synthèse (Homologation), rapport qualité FH (POC), rapport de conformité FH.


## Modèle d'extraction entraîné (gratuit, sans clé)

`ml/` contient le générateur de corpus, la featurisation, l'entraînement (scikit-learn) et le modèle exporté `public/model-annexe.json`.
À l'import, le modèle complète les rubriques que les règles n'ont pas trouvées (confiance ≥ 0,65, contrôle de forme sur chaque valeur) ;
les valeurs sont étiquetées « Modèle local » et à vérifier. L'agent peut corriger toute valeur (« Corriger les valeurs ») : la correction prime sur tout.
Limites : entraîné sur corpus synthétique + bruit réel ; fiable surtout sur formulaires/certificats à libellés ; les PDF commerciaux et manuels restent le domaine des règles.

## Lecture des dossiers réels (Homologation)

Chaque pièce est lue selon son rôle (`engine/forms.ts`, `engine/classify.ts`) :
- formulaire « Product Identification » à colonnes : seule la colonne « Vos valeurs » est lue (les exemples et explications sont ignorés) ; `n.a.`, `-`, `/` = valeur absente ;
- rubriques « 1. Applicant / 2. Manufacturer / 3. Production site » : si le fabricant est vide, le demandeur est le responsable du produit ;
- lettre de mandat (« Authorize : … ») : la société et l'adresse du mandataire au Sénégal deviennent le demandeur ;
- rapports de test et déclarations de conformité de plusieurs dizaines de pages : seule la page de garde identifie l'équipement (les normes viennent de la déclaration et des couvertures) ;
- priorité des sources : formulaire > certificat/déclaration > fiche technique > rapport de test > autre.
Le modèle entraîné et l'IA optionnelle ne font que compléter ; l'agent peut corriger toute valeur.

## Un import = un dossier

Tous les fichiers déposés en une fois (et le contenu des ZIP, sous-dossiers compris) forment UN dossier d'homologation : l'annexe est la synthèse de toutes les pièces.
Un fichier isolé est traité seul (« Non trouvé » pour ce qu'il ne contient pas, sans reproche de pièces absentes). « Ajouter des documents » complète un dossier déjà importé.
Un équipement dont marque + modèle (ou n° d'agrément) figurent au registre est signalé « Déjà homologué ». Le Word généré s'intitule « Homologation ».

## Module « Traitement des interférences »

Pages (`/interferences/…`) : tableau de bord, **Nouveau PV** (fiche R-CONCONF-dir-FO/04-00), registre, carte, statistiques, prévisions IA, analyse du spectre (waterfall).

- **Enregistrer** : le PV est archivé dans Firestore (`demantelements`), placé sur la carte (point rouge + rayon d'influence) et notifié aux agents. Le PDF se télécharge depuis le registre.
- **Règles Firestore** : publier `firestore.rules` (collections `demantelements` et `agents` ajoutées).
- **Notification e-mail (EmailJS)** : créer un compte EmailJS, un service e-mail et un modèle utilisant les variables `to_email`, `subject`, `message`, `pv_link`, `numero`, `zone`, `agent`, puis renseigner `emailjs: { serviceId, templateId, publicKey }` dans `src/environments/environment.ts`. Sans configuration, un lien `mailto:` pré-rempli est proposé. Les destinataires sont les agents @artp.sn déjà connectés une fois à l'application.
- **Analyse du spectre** : lit les traces CSV/TXT (fréquence ; niveau, une colonne par balayage, ou un balayage par ligne avec plage saisie), images et vidéos. Les formats natifs Anritsu / PR200 seront ajoutés dès réception de fichiers réels.
- **Prévisions** : lissage de Holt, indice de risque par zone, densité KDE ; la fiabilité affichée dépend du nombre de PV.

## Rôles et accès (cahier des correctifs)

À l'inscription, l'agent choisit son rôle ; il est enregistré dans `agents/{uid}.role`.

| Rôle | Accès |
|---|---|
| Agent de contrôle | FH, Interférences (lecture + écriture : plaintes, PV, prévisions, spectre) |
| Agent QoS/QoE | Interférences en lecture, module QoS/QoE (Suivi, Statistiques) |
| Agent Homologation | Homologation |
| Directeur de département | Tous les modules |

## Plaintes, PV et suivi QoS/QoE

1. **Plainte** (`/interferences/plainte`) : opérateur ou structure, localité, adresse, coordonnées, description, compléments. Les agents de contrôle sont prévenus par e-mail (lien vers la plainte).
2. **PV** : « Établir le PV » depuis la plainte préremplit le formulaire ; unités en dBm, équipements « Éteint » uniquement, signatures électroniques (personne concernée + plusieurs agents ARTP), Entrée = nouvelle ligne d'agent. Le PDF reprend tous les signataires.
3. **Suivi** (`/qos/suivi`) : un dossier par PV ; prélèvements terrain, problème persiste / résolu, journal, clôture. Les agents QoS/QoE reçoivent le PV par e-mail.
4. **Statistiques QoS/QoE** : filtres période, localité, agent ; « Raisons d'installation » y a été déplacé.

Nouvelles collections Firestore : `plaintes`, `suivis`, `fhSaisies`. **Publiez `firestore.rules`** après mise à jour.

### E-mails automatiques (EmailJS)

Renseignez `emailjs` dans `src/environments/environment.ts`. Variables du modèle : `to_email`, `subject`, `message`, `link`, `link_label`, `numero`, `zone`, `agent`.
La pièce jointe PDF (`pv_pdf`, `pv_pdf_name`) exige une offre EmailJS payante ; sans elle, le courriel contient le lien vers le PV. Pour éviter le dossier spam : expéditeur sur un domaine authentifié (SPF/DKIM), objet en français sans mots promotionnels. Aucune garantie absolue ; une Cloud Function avec le domaine de l'ARTP est l'alternative la plus fiable.

## FH : saisie directe, carte, bilan

- **Saisie directe** (`/fh/saisie`) : mêmes 21 colonnes que la feuille « FH CONTROLEES » du fichier de référence ; ajout de lignes, enregistrement (collection `fhSaisies`), export Excel.
- **Carte** : les sites sont reliés par leurs Site ID (A → B, flèche de sens) ; un site B sans coordonnées reprend celles d'une ligne où il est site A.
- **Bilan** : « Liaisons totales (base ARTP) », % contrôlées et % restantes.

## Interférences : spectre

Imports `.gpx` (traces) pris en charge. Le format `.rtr` est propriétaire : sans spécification, il n'est pas décodé (exportez en CSV/GPX depuis l'analyseur).

## Référentiel des sites FH (coordonnées du site B manquantes)

Quand le site B d'une liaison n'a pas de coordonnées, l'application les retrouve dans cet ordre :
1. une autre ligne du même import où le site apparaît ;
2. le **référentiel des sites** (`public/data/sites-ref.json` : ~6 000 sites YAS, Sonatel, Expresso avec identifiant/nom, latitude, longitude) ;
3. les **positions mémorisées** (collection Firestore `fhSites`, partagée entre agents) : chaque import enregistre les positions nouvelles ou modifiées du fichier, qui servent aux imports suivants.

La recherche se fait par identifiant (DK1093, LG2502…) puis par nom du site. Les positions hors du Sénégal ou contradictoires (> 500 m d'écart) ne sont jamais mémorisées. La provenance est indiquée dans la fiche de la liaison.

Mettre à jour le référentiel : `python3 scripts/build-sites-ref.py <dossier des fichiers Infras Mobile_*.csv>` puis redéployer. Les identifiants absents de ces fichiers (ex. codes Sonatel FK, DL, LG…) ne peuvent être retrouvés que par apprentissage ou avec un fichier les contenant.
