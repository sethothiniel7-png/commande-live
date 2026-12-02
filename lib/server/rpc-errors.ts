import { fail } from '@/lib/server/http';

// Codes metier renvoyes par les fonctions SQL (message de l'exception)
// -> statut HTTP et message en francais. Voir supabase/migrations/.
const known: Record<string, { status: number; message: string }> = {
  PARAMETRES_INVALIDES: { status: 400, message: 'Vérifiez les informations saisies.' },
  COMMANDE_INTROUVABLE: { status: 404, message: 'Commande introuvable.' },
  ETAPE_INVALIDE: { status: 409, message: 'Cette action n’est pas possible à cette étape. Actualisez la commande.' },
  MONTANT_INVALIDE: { status: 400, message: 'Le montant dépasse ce qui reste à payer.' },
  SOLDE_DEJA_ENREGISTRE: { status: 409, message: 'Le solde est déjà enregistré pour cette commande.' },
  LIVREUR_INVALIDE: { status: 400, message: 'Vérifiez le nom et le numéro du livreur.' },
  LIVREUR_EXISTE: { status: 409, message: 'Ce livreur est déjà dans ta liste.' },
  LIVREUR_INTROUVABLE: { status: 404, message: 'Livreur introuvable. Actualisez la liste.' },
  BOUTIQUE_INACTIVE: { status: 403, message: 'Une boutique active est nécessaire.' },
  LIEN_INVALIDE: { status: 404, message: 'Ce lien n’est pas valide.' },
  LIEN_DEJA_UTILISE: { status: 409, message: 'Ce lien a déjà été utilisé.' },
  LIEN_REVOQUE: { status: 410, message: 'Ce lien a été remplacé ou désactivé. Demandez un nouveau lien à la vendeuse.' },
  LIEN_EXPIRE: { status: 410, message: 'Ce lien a expiré. Demandez un nouveau lien à la vendeuse.' },
};

// Erreur Supabase d'un appel rpc -> reponse HTTP.
// Erreur inconnue : on ne sait pas si l'action a eu lieu, on le dit.
export function rpcFailure(error: { message: string }) {
  const entry = Object.hasOwn(known, error.message) ? known[error.message] : undefined;
  if (entry) return fail(entry.message, entry.status, error.message);
  return fail('Résultat incertain. Actualisez avant de réessayer.', 503, 'INTERNAL');
}
