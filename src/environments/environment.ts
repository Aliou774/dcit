/**
 * Configuration Firebase.
 * Console Firebase > Paramètres du projet > Vos applications > Application Web > « Config ».
 * Tant que apiKey est vide, l'application tourne en mode local : pas de connexion, pas d'historique cloud.
 */
export const environment = {
  production: false,
  /** Conservation des fichiers Excel importés dans Firebase Storage (exige le forfait Blaze). Les résultats sont enregistrés dans Firestore dans tous les cas. */
  useStorage: false,
  /**
   * Notification par e-mail des démantèlements via EmailJS (https://www.emailjs.com, offre gratuite).
   * templateId = modèle des e-mails QoS/QoE (PV) ; templatePlainteId = modèle des e-mails de plainte (envoi manuel ; à défaut, templateId).
   * Renseigner serviceId, templateId et publicKey (voir README, « Notifications e-mail ») ; laissées vides, l'envoi automatique est désactivé.
   */
  emailjs: { serviceId: 'service_yyhwi7c', templateId: 'template_p5pxt9a', templatePlainteId: 'template_ewfhurh', publicKey: 'NhG0BBa6fwIkFBPfM' },
  /** Exige que l'e-mail @artp.sn soit confirmé par le lien reçu. Si les e-mails Firebase sont bloqués par Outlook, passer à false ET retirer `email_verified` dans firestore.rules. */
  requireVerifiedEmail: true,
  firebase: {
    apiKey: 'AIzaSyBTe_A80JaGA_EuBVACeJc3HsgJf_KST_I',
    authDomain: 'controle-techniquev1.firebaseapp.com',
    projectId: 'controle-techniquev1',
    storageBucket: 'controle-techniquev1.firebasestorage.app',
    messagingSenderId: '95642643443',
    appId: '1:95642643443:web:4adf8be4a1d5bc1285c086',
  },
};

export const firebaseConfigured = environment.firebase.apiKey.trim().length > 0;
