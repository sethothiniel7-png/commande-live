# Variantes de produits

- Un produit peut etre simple ou avoir plusieurs variantes.
- Chaque variante contient de une a trois options libres et un stock distinct.
- Les noms et valeurs sont normalises en minuscules avant enregistrement.
- Une combinaison identique ne peut pas etre creee deux fois pour le meme produit.
- Les variantes utilisent pour l'instant le prix du produit parent.
- La route serveur verifie la session, la boutique active et la propriete du produit.
- Lecture et creation des variantes et modification du stock sont preparees ; suppression et modification des options restent a construire.
- Toute mise a jour augmente stock_version ; une version ancienne est refusee.
- Les parcours ne sont pas encore testes avec des produits reels.
- Si des variantes existent, le futur parcours de commande doit utiliser leur stock,
  jamais le stock simple du produit.
- La commande devra verifier et decrementer ce stock de maniere atomique.
- L'ancienne fonction place_order reste bloquee : ce parcours n'est pas operationnel.