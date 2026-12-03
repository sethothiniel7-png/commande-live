-- Certains produits, comme les plats, n'ont pas d'etat neuf ou occasion.
-- La valeur par defaut existante reste en place pour les anciens parcours.
alter table public.products alter column condition drop not null;