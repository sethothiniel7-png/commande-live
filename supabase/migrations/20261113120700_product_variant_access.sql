-- Acces serveur pour lire et creer les variantes.
-- Le role service_role contourne la RLS ; la route verifie la session
-- et la propriete du produit. La modification du stock reste a concevoir.
grant select, insert on table public.product_variants to service_role;