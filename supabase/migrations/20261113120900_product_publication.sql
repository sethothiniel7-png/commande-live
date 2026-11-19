-- La publication doit etre explicitement demandee par la vendeuse.
-- Les produits existants ne sont pas automatiquement publies.
alter table public.products
  add column published_at timestamptz;

comment on column public.products.published_at is
  'Date de publication explicite ; NULL signifie non publie.';