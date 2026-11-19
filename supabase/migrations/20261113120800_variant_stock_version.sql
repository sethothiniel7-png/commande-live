-- Une version permet de refuser une modification de stock fondee
-- sur des informations devenues anciennes.

do $verification$
begin
  if exists (
    select 1
    from pg_catalog.pg_trigger
    where tgrelid = 'public.product_variants'::regclass
      and not tgisinternal
  ) then
    raise exception 'Un declencheur existe deja sur product_variants : examen necessaire';
  end if;
end;
$verification$;

alter table public.product_variants
  add column stock_version integer not null default 0
  check (stock_version >= 0);

-- Tout UPDATE avance la version, y compris lors des futurs changements
-- de stock par une fonction de commande.
create function public.advance_variant_stock_version()
returns trigger
language plpgsql
set search_path = ''
as $fonction$
begin
  new.stock_version := old.stock_version + 1;
  new.updated_at := pg_catalog.now();
  return new;
end;
$fonction$;

revoke all on function public.advance_variant_stock_version()
  from public, anon, authenticated, service_role;

create trigger product_variants_advance_stock_version
before update on public.product_variants
for each row execute function public.advance_variant_stock_version();

-- Seul le serveur privilegie peut appeler cette fonction.
-- p_vendor_id doit provenir de la session verifiee par le serveur,
-- jamais directement du formulaire.
create function public.set_product_variant_stock(
  p_vendor_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_expected_version integer,
  p_new_stock integer
)
returns table (
  variant_id uuid,
  stock integer,
  stock_version integer
)
language plpgsql
security definer
set search_path = ''
as $fonction$
begin
  if p_vendor_id is null
     or p_product_id is null
     or p_variant_id is null
     or p_expected_version is null
     or p_expected_version < 0
     or p_new_stock is null
     or p_new_stock < 0 then
    raise exception 'Parametres invalides' using errcode = '22023';
  end if;

  return query
  update public.product_variants as variant
  set stock = p_new_stock
  from public.products as product
  join public.vendors as vendor on vendor.id = product.vendor_id
  where variant.id = p_variant_id
    and variant.product_id = p_product_id
    and product.id = variant.product_id
    and product.vendor_id = p_vendor_id
    and vendor.is_active = true
    and variant.stock_version = p_expected_version
  returning variant.id, variant.stock, variant.stock_version;
end;
$fonction$;

revoke all on function public.set_product_variant_stock(uuid, uuid, uuid, integer, integer)
  from public, anon, authenticated, service_role;

grant execute on function public.set_product_variant_stock(uuid, uuid, uuid, integer, integer)
  to service_role;