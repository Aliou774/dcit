# Mise en place de l'envoi d'e-mails (EmailJS)

Deux envois automatiques existent déjà dans le code :
- **plainte enregistrée** : **pas d'envoi automatique** ; le bouton **E-mail** de la liste des plaintes prévient les agents « Agent de contrôle » (envoi manuel) ;
- **PV enregistré concernant les opérateurs** (couverture indoor, data, appels, coupures, autre problème de QoS) → tous les agents « QoS/QoE », avec un ticket de suivi.

Des boutons **E-mail** permettent l'envoi manuel (ou le renvoi) : sur chaque plainte (liste « Plaintes enregistrées ») et sur chaque PV (Registre). Si l'envoi échoue, un lien « brouillon dans ma messagerie » ouvre Outlook avec le message prérempli.

Les destinataires ne sont jamais saisis : ils sont lus dans la collection Firestore `agents` (agents @artp.sn qui se sont connectés au moins une fois et ont choisi leur fonction).

## Démarche

1. Créer un compte sur https://www.emailjs.com (gratuit : 200 e-mails/mois).
2. **Email Services > Add New Service** : choisir *Outlook* (compte Microsoft 365 de l'ARTP, si l'IT l'autorise) ou *Gmail*, puis se connecter. Noter le **Service ID** (`service_xxxxxxx`).
3. **Email Templates > Create New Template** :
   - *To Email* : `{{to_email}}`
   - *Subject* : `{{subject}}`
   - *From Name* : `Plateforme Contrôle technique – ARTP`
   - *Content* : mode **Code Editor**, coller le contenu de `docs/emailjs-modele-qos.html` (modèle PV QoS/QoE).
   - Enregistrer, noter le **Template ID** (`template_xxxxxxx`) → `templateId`.
   - Second modèle (facultatif) pour les plaintes : même démarche avec `docs/emailjs-modele-plainte.html` → `templatePlainteId`. S'il est vide, `templateId` est utilisé.
   - (Facultatif, offre payante) *Attachments* > *Add attachment* > **Variable attachment** : variable `pv_pdf`, nom `pv_pdf_name`, pour joindre le PV en PDF. Sans cela, le message contient le lien vers le PV.
4. **Account > General** : copier la **Public Key**.
5. **Account > Security** : limiter l'usage aux domaines `dcitartp.vercel.app` (et `localhost`).
6. Ouvrir `src/environments/environment.ts` et renseigner :
   ```ts
   emailjs: { serviceId: 'service_xxxxxxx', templateId: 'template_qos', templatePlainteId: 'template_plainte', publicKey: 'xxxxxxxxxxxxxxxx' },
   ```
7. `git add -A`, `git commit`, `git push` : Vercel redéploie.
8. Test : chaque agent concerné se connecte une fois et choisit sa fonction ; enregistrer une plainte de test ; vérifier la réception (et le dossier spam la première fois).

## Variables du modèle
Plainte : `to_email`, `subject`, `message`, `link`, `link_label`, `numero`, `zone`, `agent`.
PV QoS/QoE : les mêmes + `date_pv`, `utilisateur`, `equipements`, `operateurs`, `raisons`, `agents`, `plainte_ref`, `coordonnees` (+ `pv_pdf`, `pv_pdf_name` pour la pièce jointe).
