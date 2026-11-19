# Boutique publique et publication

- Une boutique est accessible par son slug, sans compte cliente.
- Un produit n'est visible que si la boutique et le produit sont actifs,
  que published_at est renseigne et qu'au moins une vraie photo est liee.
- Les anciens produits ne sont pas automatiquement publies.
- La publication doit etre demandee par la vendeuse ; le serveur verifie
  sa session, la propriete du produit et la presence de la photo.
- Les photos restent dans le bucket prive et sont servies par acces temporaires.
- Aucun nombre exact de stock, paiement ou reservation ne doit etre invente.
- Le bouton WhatsApp reste absent tant que son choix par la vendeuse
  n'est pas implemente.
- Les commandes et le choix des variantes restent a construire.
- La colonne seule n'impose pas ces regles : les routes doivent les appliquer.