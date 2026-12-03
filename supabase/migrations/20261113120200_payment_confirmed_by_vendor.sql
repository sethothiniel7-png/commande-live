-- Identifie la vendeuse qui confirme un paiement.
-- La verification que la vendeuse possede la commande sera faite
-- par l'operation serveur responsable de la confirmation.

alter table public.payments
  add column confirmed_by_vendor_id uuid
  references public.vendors(id) on delete restrict;