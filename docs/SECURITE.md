# Mesures de sécurité de la plateforme (état au 14/12/2026)

## Accès
- Comptes réservés aux adresses `@artp.sn`, e-mail vérifié obligatoire.
- Changement de fonction : demande de l'agent, validée par l'administrateur (jamais automatique).
- Administrateurs : fiches de la collection Firestore `admins`, créées à la main dans la console Firebase.
- Désactivation d'un compte par l'administrateur : coupe immédiatement l'accès aux données (règles Firestore) et déconnecte l'agent en direct.

## Traçabilité
- Journal d'audit rangé par agent (`auditLogs/{uid}` + `auditLogs/{uid}/events`) : connexions, déconnexions, plaintes, PV, homologation, suivi QoS, comparaisons base/terrain, analyses FH, e-mails, fonctions et comptes, ainsi que tous les fichiers téléchargés (PDF, Word, Excel, CSV, images) et importés. Libellés courts, sans contenu des données.
- Horodatage imposé par le serveur, identité de l'auteur vérifiée par les règles, aucune modification ni suppression possible.
- Lecture et export CSV réservés à l'administrateur (menu Administrateur > Gestion des accès > Journal d'audit).

## Dépendances
- `npm audit` : 0 vulnérabilité connue (correctifs appliqués ; `package.json` > `overrides`).
- À refaire régulièrement : `npm audit` puis `npm audit fix`.

## Limites connues (à traiter ensuite)
- Double authentification (MFA) non encore activée.
- Les tentatives de connexion échouées ne sont pas tracées par l'application (voir les journaux de Firebase Authentication).
- Droits d'accès identiques pour toutes les fonctions sur les données partagées.

## Journaux Google Cloud (activités externes, adresse IP)
Le journal de l'application ne voit que ce qui passe par l'application. Pour tracer aussi les accès directs à la base et les tentatives de connexion (avec adresse IP), activer dans Google Cloud (projet `controle-techniquev1`) :
1. IAM et administration > Journaux d'audit > « Cloud Firestore » (service `datastore.googleapis.com`) : cocher « Lecture des données » et « Écriture des données », puis Enregistrer.
2. Authentication > Paramètres > Journalisation de l'activité des utilisateurs (nécessite Identity Platform) : activer.
3. Explorateur de journaux : filtrer `protoPayload.requestMetadata.callerIp` pour l'adresse IP, `protoPayload.authenticationInfo` pour l'identité.
4. Journaux > Stockage des journaux : allonger la durée de conservation (30 jours par défaut) ou créer un « récepteur » vers Cloud Storage pour archiver.
