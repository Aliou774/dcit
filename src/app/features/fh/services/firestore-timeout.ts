/**
 * Firestore ne renvoie pas d'erreur quand la base n'existe pas encore ou que le serveur est injoignable :
 * la requête reste en attente. On borne donc l'attente pour afficher un message utile.
 */
export const FIRESTORE_UNREACHABLE =
  'Firestore ne répond pas. Vérifiez que la base « Firestore Database » est créée dans la console Firebase, que les règles (firestore.rules) sont publiées et que la connexion Internet fonctionne.';

export function within<T>(p: Promise<T>, ms = 15000): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(FIRESTORE_UNREACHABLE)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}
