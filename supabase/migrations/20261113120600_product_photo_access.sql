-- Acces serveur necessaire aux routes de photos.
-- Le role service_role contourne la RLS : les routes doivent verifier
-- la session, la boutique active et la propriete du produit.
grant select, insert on table public.product_images to service_role;