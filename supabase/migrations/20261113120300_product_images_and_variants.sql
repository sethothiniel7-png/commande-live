-- Photos et variantes des produits.
-- Les fichiers photo seront stockes separement ; cette table conserve leurs chemins.
-- Les produits sans variantes continueront provisoirement a utiliser products.stock.
-- Le parcours de commande devra utiliser le stock des variantes quand elles existent.
-- Ne pas utiliser l'ancienne fonction place_order pour vendre ces variantes.

do $migration$
begin
  create table public.product_images (
    id uuid primary key default gen_random_uuid(),
    product_id uuid not null references public.products(id) on delete restrict,
    storage_path text not null check (length(trim(storage_path)) between 1 and 512),
    sort_order integer not null check (sort_order >= 0),
    created_at timestamptz not null default now(),

    constraint product_image_path_unique unique (product_id, storage_path),
    constraint product_image_order_unique unique (product_id, sort_order)
  );

  create table public.product_variants (
    id uuid primary key default gen_random_uuid(),
    product_id uuid not null references public.products(id) on delete restrict,

    -- Exemple : {"taille": "M", "couleur": "rouge"}.
    option_values jsonb not null
      check (
        jsonb_typeof(option_values) = 'object'
        and option_values <> '{}'::jsonb
      ),

    stock integer not null default 0 check (stock >= 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    constraint product_variant_options_unique unique (product_id, option_values)
  );

  alter table public.product_images enable row level security;
  alter table public.product_variants enable row level security;

  -- Les acces applicatifs seront accordes seulement lors de leur implementation.
  revoke all on table public.product_images, public.product_variants
    from public, anon, authenticated, service_role;

  if exists (
    select 1
    from (values ('anon'), ('authenticated'), ('service_role'))
      as r(role_name)
    cross join (values ('public.product_images'), ('public.product_variants'))
      as t(table_name)
    cross join (
      values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
             ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')
    ) as p(privilege_name)
    where has_table_privilege(r.role_name, t.table_name, p.privilege_name)
  ) then
    raise exception 'Un droit de table inattendu subsiste';
  end if;
end;
$migration$;