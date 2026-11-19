-- La date de peremption peut etre inconnue, meme pour un produit perissable.
-- Si une date est renseignee, le futur parcours de commande devra en tenir compte.
alter table public.products drop constraint perishable_requires_expiry;