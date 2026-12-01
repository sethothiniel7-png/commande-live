-- LiveShop : creation d'une commande saisie par la vendeuse pendant le live.
-- Remplace l'ancien parcours place_order (bloque, a ne pas reactiver).
--
-- Decisions (2026-12-01) :
--  - la vendeuse saisit la commande ; la cliente n'a pas de compte ;
--  - tous les produits de la vendeuse sont commandables, brouillons compris ;
--  - l'acompte est choisi par commande (0 autorise) ; la commande demarre
--    toujours en "en_attente_acompte", meme a 0 F ;
--  - prix, totaux et stock sont calcules ici, jamais par le navigateur.

-- 1. L'OTP de l'ancien parcours n'est plus utilise : il devient facultatif.
--    La contrainte de format reste valable quand une valeur est presente.
alter table public.orders
  alter column delivery_otp drop not null;

-- 2. Une ligne de commande peut viser une variante. Les options sont copiees
--    (copie figee) : si la variante change demain, la commande ne bouge pas.
alter table public.order_items
  add column variant_id uuid references public.product_variants(id) on delete restrict,
  add column variant_options jsonb,
  add constraint order_item_variant_snapshot check (
    (variant_id is null and variant_options is null)
    or (variant_id is not null and jsonb_typeof(variant_options) = 'object')
  );

create index order_items_variant_idx on public.order_items (variant_id)
  where variant_id is not null;

-- 3. Fonction de creation, en une seule transaction.
--    p_vendor_id doit provenir de la session verifiee par le serveur,
--    jamais directement du formulaire.
--    p_items : [ { "product_id": "...", "variant_id": "..." | null, "quantity": 2 }, ... ]
--    Erreurs : le message est un code stable (ex. STOCK_INSUFFISANT),
--    le detail donne le code produit concerne quand c'est utile.
create function public.create_order(
  p_vendor_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_delivery_area text,
  p_delivery_note text,
  p_deposit_fcfa integer,
  p_items jsonb
)
returns table (
  order_id uuid,
  reference text,
  items_total_fcfa integer,
  deposit_fcfa integer,
  balance_due_fcfa integer
)
language plpgsql
security definer
set search_path = ''
as $fonction$
declare
  v_item jsonb;
  v_product record;
  v_variant record;
  v_quantity integer;
  v_options jsonb;
  v_stock_after integer;
  v_total bigint := 0;
  v_lines jsonb := '[]'::jsonb;
  v_order_id uuid;
  v_reference text;
  v_attempt integer := 0;
  v_uuid_pattern constant text :=
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  -- Parametres generaux
  if p_vendor_id is null then
    raise exception 'PARAMETRES_INVALIDES' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.vendors
    where id = p_vendor_id and is_active
  ) then
    raise exception 'BOUTIQUE_INACTIVE' using errcode = 'P0001';
  end if;

  if p_customer_name is null
     or length(trim(p_customer_name)) not between 2 and 60
     or p_customer_phone is null
     or p_customer_phone !~ '^\+[1-9][0-9]{7,14}$'
     or p_delivery_area is null
     or length(trim(p_delivery_area)) not between 2 and 100
     or (p_delivery_note is not null and length(p_delivery_note) > 500) then
    raise exception 'CLIENTE_INVALIDE' using errcode = '22023';
  end if;

  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 20 then
    raise exception 'ARTICLES_INVALIDES' using errcode = '22023';
  end if;

  -- Forme de chaque article, avant toute lecture de la base
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) <> 'object'
       or exists (
         select 1 from jsonb_object_keys(v_item) as k(cle)
         where k.cle not in ('product_id', 'variant_id', 'quantity')
       )
       or jsonb_typeof(v_item -> 'product_id') is distinct from 'string'
       or (v_item ->> 'product_id') !~ v_uuid_pattern
       or jsonb_typeof(v_item -> 'quantity') is distinct from 'number'
       or (v_item ->> 'quantity') !~ '^[1-9][0-9]{0,2}$'
       or (
         v_item ? 'variant_id'
         and jsonb_typeof(v_item -> 'variant_id') <> 'null'
         and (
           jsonb_typeof(v_item -> 'variant_id') <> 'string'
           or (v_item ->> 'variant_id') !~ v_uuid_pattern
         )
       ) then
      raise exception 'ARTICLES_INVALIDES' using errcode = '22023';
    end if;
  end loop;

  -- Verrouillage, verification et retrait du stock, ligne par ligne.
  -- Ordre fixe (produit puis variante) : deux commandes simultanees
  -- verrouillent dans le meme ordre et ne se bloquent pas mutuellement.
  -- Le stock est retire aussitot : deux lignes identiques ne peuvent pas
  -- vendre deux fois la meme piece.
  for v_item in
    select value from jsonb_array_elements(p_items)
    order by value ->> 'product_id', coalesce(value ->> 'variant_id', '')
  loop
    v_quantity := (v_item ->> 'quantity')::integer;
    v_options := null;

    select p.id, p.name, p.code, p.price_fcfa, p.stock, p.expires_at
      into v_product
      from public.products as p
     where p.id = (v_item ->> 'product_id')::uuid
       and p.vendor_id = p_vendor_id
     for update;

    if not found then
      raise exception 'PRODUIT_INTROUVABLE' using errcode = 'P0001';
    end if;

    if v_product.expires_at is not null and v_product.expires_at < current_date then
      raise exception 'PRODUIT_PERIME' using errcode = 'P0001', detail = v_product.code;
    end if;

    if (v_item ->> 'variant_id') is not null then
      select v.id, v.stock, v.option_values
        into v_variant
        from public.product_variants as v
       where v.id = (v_item ->> 'variant_id')::uuid
         and v.product_id = v_product.id
       for update;

      if not found then
        raise exception 'VARIANTE_INTROUVABLE' using errcode = 'P0001', detail = v_product.code;
      end if;

      if v_variant.stock < v_quantity then
        raise exception 'STOCK_INSUFFISANT' using errcode = 'P0001', detail = v_product.code;
      end if;

      v_options := v_variant.option_values;

      -- Le declencheur avance stock_version : les ecrans ouverts devront
      -- relire le stock avant de le modifier.
      update public.product_variants
         set stock = stock - v_quantity
       where id = v_variant.id
      returning stock into v_stock_after;
    else
      if exists (
        select 1 from public.product_variants
        where product_id = v_product.id
      ) then
        raise exception 'VARIANTE_REQUISE' using errcode = 'P0001', detail = v_product.code;
      end if;

      if v_product.stock < v_quantity then
        raise exception 'STOCK_INSUFFISANT' using errcode = 'P0001', detail = v_product.code;
      end if;

      update public.products
         set stock = stock - v_quantity,
             updated_at = pg_catalog.now()
       where id = v_product.id
      returning stock into v_stock_after;
    end if;

    v_total := v_total + v_product.price_fcfa::bigint * v_quantity;

    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'variant_id', (v_item ->> 'variant_id')::uuid,
      'variant_options', v_options,
      'product_name', v_product.name,
      'product_code', v_product.code,
      'unit_price_fcfa', v_product.price_fcfa,
      'quantity', v_quantity,
      'stock_after', v_stock_after
    ));
  end loop;

  if v_total > 2147483647 then
    raise exception 'MONTANT_TROP_ELEVE' using errcode = '22003';
  end if;

  if p_deposit_fcfa is null or p_deposit_fcfa < 0 or p_deposit_fcfa > v_total then
    raise exception 'ACOMPTE_INVALIDE' using errcode = '22023';
  end if;

  -- Reference courte et dictable (LS-1A2B3C). En cas de doublon, on retente.
  loop
    v_attempt := v_attempt + 1;
    v_reference := 'LS-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));

    begin
      insert into public.orders (
        vendor_id, reference, public_token,
        customer_name, customer_phone_e164, delivery_area, delivery_note,
        items_total_fcfa, deposit_fcfa, balance_due_fcfa
      ) values (
        p_vendor_id,
        v_reference,
        -- jeton aleatoire de 256 bits pour une future page de suivi
        replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
        trim(p_customer_name),
        p_customer_phone,
        trim(p_delivery_area),
        nullif(trim(p_delivery_note), ''),
        v_total::integer,
        p_deposit_fcfa,
        v_total::integer - p_deposit_fcfa
      )
      returning id into v_order_id;
      exit;
    exception when unique_violation then
      if v_attempt >= 5 then
        raise exception 'REFERENCE_INDISPONIBLE' using errcode = 'P0001';
      end if;
    end;
  end loop;

  insert into public.order_items (
    order_id, product_id, variant_id, variant_options,
    product_name, product_code, unit_price_fcfa, quantity
  )
  select
    v_order_id,
    (line ->> 'product_id')::uuid,
    (line ->> 'variant_id')::uuid,
    nullif(line -> 'variant_options', 'null'::jsonb),
    line ->> 'product_name',
    line ->> 'product_code',
    (line ->> 'unit_price_fcfa')::integer,
    (line ->> 'quantity')::integer
  from jsonb_array_elements(v_lines) as l(line);

  -- Historique : qui, quand, quoi (montants, lignes, stock restant).
  insert into public.order_events (order_id, actor, event_type, to_status, metadata)
  values (
    v_order_id, 'vendeuse', 'commande_creee', 'en_attente_acompte',
    jsonb_build_object(
      'vendor_id', p_vendor_id,
      'items_total_fcfa', v_total,
      'deposit_fcfa', p_deposit_fcfa,
      'balance_due_fcfa', v_total - p_deposit_fcfa,
      'lines', v_lines
    )
  );

  return query
  select v_order_id, v_reference, v_total::integer, p_deposit_fcfa,
         v_total::integer - p_deposit_fcfa;
end;
$fonction$;

-- Seul le serveur privilegie peut creer une commande.
revoke all on function public.create_order(uuid, text, text, text, text, integer, jsonb)
  from public, anon, authenticated, service_role;

grant execute on function public.create_order(uuid, text, text, text, text, integer, jsonb)
  to service_role;

-- Lecture des commandes par les routes serveur (liste, detail).
grant select on table public.orders, public.order_items, public.order_events
  to service_role;

-- Verification immediate des droits.
do $verification$
begin
  if has_function_privilege('anon',
       'public.create_order(uuid,text,text,text,text,integer,jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated',
       'public.create_order(uuid,text,text,text,text,integer,jsonb)', 'EXECUTE') then
    raise exception 'create_order ne doit pas etre appelable depuis le navigateur';
  end if;

  if not has_function_privilege('service_role',
       'public.create_order(uuid,text,text,text,text,integer,jsonb)', 'EXECUTE') then
    raise exception 'Droit service_role manquant sur create_order';
  end if;
end;
$verification$;
