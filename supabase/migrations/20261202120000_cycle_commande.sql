-- LiveShop : cycle de vie d'une commande apres sa creation.
--
-- Ajoute des fonctions serveur (aucune table, aucune colonne) :
--   confirm_payment          la vendeuse declare avoir recu un paiement (acompte ou solde)
--   add_courier              la vendeuse ajoute un livreur a son repertoire
--   ship_order               colis remis au livreur + lien prive de reception (24 h, usage unique)
--   renew_delivery_link      nouveau lien ; l'ancien est revoque dans la meme transaction
--   latest_delivery_link     etat du dernier lien d'une commande (sans le jeton)
--   get_receipt_link         lecture SEULE d'un lien de reception (ouvrir le lien ne confirme rien)
--   confirm_receipt          la cliente confirme la reception avec son lien
--   report_receipt_problem   la cliente signale un probleme avec son lien (litige)
--   confirm_receipt_by_call  secours : la vendeuse enregistre une reception confirmee par appel
--   cancel_order             annulation avant expedition, stock restitue
--   start_live / end_live    session de live (affichage "en live" cote clientes)
--
-- Regles :
--   - SECURITY DEFINER, search_path vide, EXECUTE reserve a service_role.
--   - La vendeuse est toujours identifiee par p_vendor_id (fourni par le serveur
--     depuis la session, jamais par le navigateur) et chaque commande est
--     verrouillee puis controlee : vendor_id = p_vendor_id.
--   - L'historique s'ajoute (order_events), il ne se modifie jamais.
--   - Le jeton du lien n'est jamais stocke : seule son empreinte SHA-256 l'est.
--   - Paiement et reception sont deux faits separes. Une declaration de la
--     vendeuse n'est jamais presentee comme un clic de la cliente.
--   - Verrous toujours dans le meme ordre : commande, puis lien, puis produits,
--     puis variantes.
--
-- Codes d'erreur (message de l'exception) :
--   PARAMETRES_INVALIDES, COMMANDE_INTROUVABLE, ETAPE_INVALIDE, MONTANT_INVALIDE,
--   SOLDE_DEJA_ENREGISTRE, LIVREUR_INVALIDE, LIVREUR_EXISTE, LIVREUR_INTROUVABLE,
--   LIEN_INVALIDE, LIEN_DEJA_UTILISE, LIEN_REVOQUE, LIEN_EXPIRE, BOUTIQUE_INACTIVE.

-- ---------------------------------------------------------------------
-- Paiement confirme par la vendeuse
-- ---------------------------------------------------------------------
create or replace function public.confirm_payment(
  p_vendor_id uuid,
  p_order_id uuid,
  p_kind public.payment_kind,
  p_amount integer,
  p_method public.balance_method,
  p_txn_reference text
)
returns table (r_payment_id uuid, r_status public.order_status)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_confirmed integer;
  v_remaining integer;
  v_txn text := nullif(trim(coalesce(p_txn_reference, '')), '');
  v_payment uuid;
  v_new_status public.order_status;
begin
  if p_vendor_id is null or p_order_id is null or p_kind is null or p_method is null
     or p_amount is null or p_amount <= 0 then
    raise exception 'PARAMETRES_INVALIDES' using errcode = '22023';
  end if;
  -- Le livreur ne manipule pas d'argent dans le MVP.
  if p_method = 'especes_livreur' then
    raise exception 'PARAMETRES_INVALIDES' using errcode = '22023';
  end if;
  if v_txn is not null and length(v_txn) not between 4 and 64 then
    raise exception 'PARAMETRES_INVALIDES' using errcode = '22023';
  end if;

  select * into v_order from public.orders
   where id = p_order_id and vendor_id = p_vendor_id
   for update;
  if not found then
    raise exception 'COMMANDE_INTROUVABLE' using errcode = 'P0001';
  end if;

  select coalesce(sum(amount_fcfa), 0)::integer into v_confirmed
    from public.payments
   where order_id = p_order_id and confirmed_at is not null;
  v_remaining := v_order.items_total_fcfa - v_confirmed;

  if p_amount > v_remaining then
    raise exception 'MONTANT_INVALIDE' using errcode = 'P0001';
  end if;

  if p_kind = 'acompte' then
    if v_order.status not in ('en_attente_acompte', 'acompte_declare') then
      raise exception 'ETAPE_INVALIDE' using errcode = 'P0001';
    end if;
    v_new_status := 'acompte_confirme';
  else
    if v_order.status not in ('acompte_confirme', 'en_livraison') then
      raise exception 'ETAPE_INVALIDE' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.payments
                where order_id = p_order_id and kind = 'solde' and confirmed_at is not null) then
      raise exception 'SOLDE_DEJA_ENREGISTRE' using errcode = 'P0001';
    end if;
    -- Commande terminee seulement si la remise est confirmee ET tout est paye.
    if v_order.delivered_at is not null and v_confirmed + p_amount >= v_order.items_total_fcfa then
      v_new_status := 'livree_payee';
    else
      v_new_status := v_order.status;
    end if;
  end if;

  insert into public.payments (
    order_id, kind, amount_fcfa, method, txn_reference,
    declared_by, confirmed_at, confirmed_by_vendor_id
  ) values (
    p_order_id, p_kind, p_amount, p_method, v_txn,
    'vendeuse', now(), p_vendor_id
  )
  returning id into v_payment;

  update public.orders
     set status = v_new_status,
         deposit_declared_at = case when p_kind = 'acompte' then coalesce(deposit_declared_at, now()) else deposit_declared_at end,
         deposit_confirmed_at = case when p_kind = 'acompte' then now() else deposit_confirmed_at end,
         updated_at = now()
   where id = p_order_id;

  insert into public.order_events (order_id, actor, event_type, from_status, to_status, metadata)
  values (
    p_order_id, 'vendeuse',
    case when p_kind = 'acompte' then 'acompte_confirme_vendeuse' else 'solde_confirme_vendeuse' end,
    v_order.status, v_new_status,
    jsonb_build_object(
      'montant_recu_fcfa', p_amount,
      'acompte_convenu_fcfa', v_order.deposit_fcfa,
      'methode', p_method,
      'reference_transaction', v_txn,
      'declaration', 'manuelle_vendeuse'
    )
  );

  return query select v_payment, v_new_status;
end;
$$;

-- ---------------------------------------------------------------------
-- Repertoire des livreurs
-- ---------------------------------------------------------------------
create or replace function public.add_courier(
  p_vendor_id uuid,
  p_name text,
  p_phone text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_id uuid;
begin
  if p_vendor_id is null or length(v_name) not between 2 and 60
     or coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'LIVREUR_INVALIDE' using errcode = '22023';
  end if;
  if not exists (select 1 from public.vendors where id = p_vendor_id and is_active) then
    raise exception 'BOUTIQUE_INACTIVE' using errcode = 'P0001';
  end if;

  begin
    insert into public.couriers (vendor_id, name, phone_e164)
    values (p_vendor_id, v_name, p_phone)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'LIVREUR_EXISTE' using errcode = 'P0001';
  end;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Expedition + lien prive de reception
-- ---------------------------------------------------------------------
create or replace function public.ship_order(
  p_vendor_id uuid,
  p_order_id uuid,
  p_courier_id uuid
)
returns table (r_link_token text, r_expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_courier public.couriers%rowtype;
  v_token text;
  v_expires timestamptz;
begin
  if p_vendor_id is null or p_order_id is null or p_courier_id is null then
    raise exception 'PARAMETRES_INVALIDES' using errcode = '22023';
  end if;

  select * into v_order from public.orders
   where id = p_order_id and vendor_id = p_vendor_id
   for update;
  if not found then
    raise exception 'COMMANDE_INTROUVABLE' using errcode = 'P0001';
  end if;

  -- Acompte confirme, ou commande sans acompte prevu.
  if not (v_order.status = 'acompte_confirme'
          or (v_order.status = 'en_attente_acompte' and v_order.deposit_fcfa = 0)) then
    raise exception 'ETAPE_INVALIDE' using errcode = 'P0001';
  end if;

  select * into v_courier from public.couriers
   where id = p_courier_id and vendor_id = p_vendor_id and is_active;
  if not found then
    raise exception 'LIVREUR_INTROUVABLE' using errcode = 'P0001';
  end if;

  -- 2 UUID v4 = 244 bits aleatoires. Seule l'empreinte est stockee.
  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  update public.delivery_confirmation_links
     set revoked_at = now()
   where order_id = p_order_id and used_at is null and revoked_at is null;

  insert into public.delivery_confirmation_links (order_id, token_hash)
  values (p_order_id, sha256(convert_to(v_token, 'UTF8')))
  returning expires_at into v_expires;

  update public.orders
     set status = 'en_livraison',
         courier_id = v_courier.id,
         shipped_at = now(),
         updated_at = now()
   where id = p_order_id;

  insert into public.order_events (order_id, actor, event_type, from_status, to_status, metadata)
  values (
    p_order_id, 'vendeuse', 'colis_expedie', v_order.status, 'en_livraison',
    jsonb_build_object('livreur', v_courier.name, 'lien_expire_le', v_expires)
  );

  return query select v_token, v_expires;
end;
$$;

create or replace function public.renew_delivery_link(
  p_vendor_id uuid,
  p_order_id uuid
)
returns table (r_link_token text, r_expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_token text;
  v_expires timestamptz;
begin
  select * into v_order from public.orders
   where id = p_order_id and vendor_id = p_vendor_id
   for update;
  if not found then
    raise exception 'COMMANDE_INTROUVABLE' using errcode = 'P0001';
  end if;
  if v_order.status <> 'en_livraison' or v_order.delivered_at is not null then
    raise exception 'ETAPE_INVALIDE' using errcode = 'P0001';
  end if;

  update public.delivery_confirmation_links
     set revoked_at = now()
   where order_id = p_order_id and used_at is null and revoked_at is null;

  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.delivery_confirmation_links (order_id, token_hash)
  values (p_order_id, sha256(convert_to(v_token, 'UTF8')))
  returning expires_at into v_expires;

  insert into public.order_events (order_id, actor, event_type, from_status, to_status, metadata)
  values (p_order_id, 'vendeuse', 'lien_reception_renouvele', v_order.status, v_order.status,
          jsonb_build_object('lien_expire_le', v_expires));

  return query select v_token, v_expires;
end;
$$;

create or replace function public.latest_delivery_link(
  p_vendor_id uuid,
  p_order_id uuid
)
returns table (r_created_at timestamptz, r_expires_at timestamptz, r_used_at timestamptz, r_revoked_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.created_at, l.expires_at, l.used_at, l.revoked_at
    from public.delivery_confirmation_links l
    join public.orders o on o.id = l.order_id
   where l.order_id = p_order_id and o.vendor_id = p_vendor_id
   order by l.created_at desc
   limit 1;
$$;

-- ---------------------------------------------------------------------
-- Cote cliente : lien de reception (aucun compte)
-- ---------------------------------------------------------------------

-- Lecture seule : un apercu (ou un robot de messagerie) ne confirme rien.
create or replace function public.get_receipt_link(p_token text)
returns table (
  r_state text,
  r_reference text,
  r_shop_name text,
  r_customer_first_name text,
  r_items jsonb,
  r_items_total_fcfa integer,
  r_paid_fcfa integer,
  r_expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_link public.delivery_confirmation_links%rowtype;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    return;
  end if;

  select * into v_link from public.delivery_confirmation_links
   where token_hash = sha256(convert_to(p_token, 'UTF8'));
  if not found then
    return;
  end if;

  return query
  select
    case
      when v_link.used_at is not null then 'utilise'
      when v_link.revoked_at is not null then 'revoque'
      when now() >= v_link.expires_at then 'expire'
      else 'valide'
    end,
    o.reference,
    v.shop_name,
    split_part(trim(o.customer_name), ' ', 1),
    coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', i.product_code, 'nom', i.product_name,
               'options', i.variant_options, 'quantite', i.quantity,
               'prix_unitaire_fcfa', i.unit_price_fcfa)
             order by i.product_code)
        from public.order_items i where i.order_id = o.id
    ), '[]'::jsonb),
    o.items_total_fcfa,
    coalesce((select sum(p.amount_fcfa) from public.payments p
               where p.order_id = o.id and p.confirmed_at is not null), 0)::integer,
    v_link.expires_at
  from public.orders o
  join public.vendors v on v.id = o.vendor_id
  where o.id = v_link.order_id;
end;
$$;

create or replace function public.confirm_receipt(p_token text)
returns table (r_reference text, r_status public.order_status)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order public.orders%rowtype;
  v_link public.delivery_confirmation_links%rowtype;
  v_paid integer;
  v_new_status public.order_status;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'LIEN_INVALIDE' using errcode = 'P0001';
  end if;

  select order_id into v_order_id from public.delivery_confirmation_links
   where token_hash = sha256(convert_to(p_token, 'UTF8'));
  if not found then
    raise exception 'LIEN_INVALIDE' using errcode = 'P0001';
  end if;

  -- Meme ordre de verrous que la vendeuse : commande puis lien.
  select * into v_order from public.orders where id = v_order_id for update;
  select * into v_link from public.delivery_confirmation_links
   where token_hash = sha256(convert_to(p_token, 'UTF8'))
   for update;

  if v_link.used_at is not null then
    raise exception 'LIEN_DEJA_UTILISE' using errcode = 'P0001';
  end if;
  if v_link.revoked_at is not null then
    raise exception 'LIEN_REVOQUE' using errcode = 'P0001';
  end if;
  if now() >= v_link.expires_at then
    raise exception 'LIEN_EXPIRE' using errcode = 'P0001';
  end if;
  if v_order.status <> 'en_livraison' or v_order.delivered_at is not null then
    raise exception 'ETAPE_INVALIDE' using errcode = 'P0001';
  end if;

  select coalesce(sum(amount_fcfa), 0)::integer into v_paid
    from public.payments where order_id = v_order.id and confirmed_at is not null;
  v_new_status := case when v_paid >= v_order.items_total_fcfa then 'livree_payee' else 'en_livraison' end;

  update public.delivery_confirmation_links set used_at = now() where id = v_link.id;
  update public.orders
     set delivered_at = now(), status = v_new_status, updated_at = now()
   where id = v_order.id;

  insert into public.order_events (order_id, actor, event_type, from_status, to_status, metadata)
  values (v_order.id, 'client', 'reception_confirmee_lien', v_order.status, v_new_status,
          jsonb_build_object('via', 'lien_prive'));

  return query select v_order.reference, v_new_status;
end;
$$;

create or replace function public.report_receipt_problem(p_token text, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order public.orders%rowtype;
  v_link public.delivery_confirmation_links%rowtype;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'LIEN_INVALIDE' using errcode = 'P0001';
  end if;
  if length(v_reason) not between 5 and 500 then
    raise exception 'PARAMETRES_INVALIDES' using errcode = '22023';
  end if;

  select order_id into v_order_id from public.delivery_confirmation_links
   where token_hash = sha256(convert_to(p_token, 'UTF8'));
  if not found then
    raise exception 'LIEN_INVALIDE' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = v_order_id for update;
  select * into v_link from public.delivery_confirmation_links
   where token_hash = sha256(convert_to(p_token, 'UTF8'))
   for update;

  if v_link.used_at is not null then
    raise exception 'LIEN_DEJA_UTILISE' using errcode = 'P0001';
  end if;
  if v_link.revoked_at is not null then
    raise exception 'LIEN_REVOQUE' using errcode = 'P0001';
  end if;
  if now() >= v_link.expires_at then
    raise exception 'LIEN_EXPIRE' using errcode = 'P0001';
  end if;
  if v_order.status <> 'en_livraison' or v_order.delivered_at is not null then
    raise exception 'ETAPE_INVALIDE' using errcode = 'P0001';
  end if;

  -- Le lien ne peut plus servir a confirmer : la vendeuse doit verifier.
  update public.delivery_confirmation_links set revoked_at = now() where id = v_link.id;
  update public.orders set status = 'litige', updated_at = now() where id = v_order.id;
  insert into public.disputes (order_id, opened_by, reason) values (v_order.id, 'client', v_reason);
  insert into public.order_events (order_id, actor, event_type, from_status, to_status, metadata)
  values (v_order.id, 'client', 'probleme_signale_lien', v_order.status, 'litige',
          jsonb_build_object('motif', v_reason));

  return v_order.reference;
end;
$$;

-- Secours : la cliente a confirme par telephone. Toujours affiche comme
-- une declaration de la vendeuse, jamais comme un clic de la cliente.
create or replace function public.confirm_receipt_by_call(p_vendor_id uuid, p_order_id uuid)
returns public.order_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_paid integer;
  v_new_status public.order_status;
begin
  select * into v_order from public.orders
   where id = p_order_id and vendor_id = p_vendor_id
   for update;
  if not found then
    raise exception 'COMMANDE_INTROUVABLE' using errcode = 'P0001';
  end if;
  if v_order.status <> 'en_livraison' or v_order.delivered_at is not null then
    raise exception 'ETAPE_INVALIDE' using errcode = 'P0001';
  end if;

  update public.delivery_confirmation_links
     set revoked_at = now()
   where order_id = p_order_id and used_at is null and revoked_at is null;

  select coalesce(sum(amount_fcfa), 0)::integer into v_paid
    from public.payments where order_id = p_order_id and confirmed_at is not null;
  v_new_status := case when v_paid >= v_order.items_total_fcfa then 'livree_payee' else 'en_livraison' end;

  update public.orders
     set delivered_at = now(), status = v_new_status, updated_at = now()
   where id = p_order_id;

  insert into public.order_events (order_id, actor, event_type, from_status, to_status, metadata)
  values (p_order_id, 'vendeuse', 'reception_confirmee_appel', v_order.status, v_new_status,
          jsonb_build_object('via', 'appel',
                             'mention', 'Livraison confirmée manuellement par la vendeuse, après appel'));

  return v_new_status;
end;
$$;

-- ---------------------------------------------------------------------
-- Annulation avant expedition : stock restitue
-- ---------------------------------------------------------------------
create or replace function public.cancel_order(p_vendor_id uuid, p_order_id uuid, p_reason text)
returns public.order_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_reason text := trim(coalesce(p_reason, ''));
  v_paid integer;
  v_lines jsonb;
begin
  if length(v_reason) not between 3 and 200 then
    raise exception 'PARAMETRES_INVALIDES' using errcode = '22023';
  end if;

  select * into v_order from public.orders
   where id = p_order_id and vendor_id = p_vendor_id
   for update;
  if not found then
    raise exception 'COMMANDE_INTROUVABLE' using errcode = 'P0001';
  end if;
  if v_order.status not in ('en_attente_acompte', 'acompte_declare', 'acompte_confirme') then
    raise exception 'ETAPE_INVALIDE' using errcode = 'P0001';
  end if;

  -- Verrous dans l'ordre de create_order : produits puis variantes.
  perform 1 from public.products
   where id in (select product_id from public.order_items where order_id = p_order_id)
   order by id for update;
  perform 1 from public.product_variants
   where id in (select variant_id from public.order_items where order_id = p_order_id and variant_id is not null)
   order by id for update;

  update public.product_variants pv
     set stock = pv.stock + q.qty
    from (select variant_id, sum(quantity) as qty from public.order_items
           where order_id = p_order_id and variant_id is not null group by variant_id) q
   where pv.id = q.variant_id;

  update public.products p
     set stock = p.stock + q.qty
    from (select product_id, sum(quantity) as qty from public.order_items
           where order_id = p_order_id and variant_id is null group by product_id) q
   where p.id = q.product_id;

  select coalesce(sum(amount_fcfa), 0)::integer into v_paid
    from public.payments where order_id = p_order_id and confirmed_at is not null;

  select coalesce(jsonb_agg(jsonb_build_object(
           'code', product_code, 'options', variant_options, 'quantite_rendue', quantity)), '[]'::jsonb)
    into v_lines
    from public.order_items where order_id = p_order_id;

  update public.orders
     set status = 'annulee', cancelled_at = now(), cancellation_reason = v_reason, updated_at = now()
   where id = p_order_id;

  insert into public.order_events (order_id, actor, event_type, from_status, to_status, metadata)
  values (p_order_id, 'vendeuse', 'commande_annulee', v_order.status, 'annulee',
          jsonb_build_object('motif', v_reason, 'stock_rendu', v_lines,
                             'paiements_confirmes_fcfa', v_paid));

  return 'annulee';
end;
$$;

-- ---------------------------------------------------------------------
-- Sessions de live
-- ---------------------------------------------------------------------
create or replace function public.start_live(p_vendor_id uuid)
returns table (r_session_id uuid, r_started_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_started timestamptz;
begin
  if not exists (select 1 from public.vendors where id = p_vendor_id and is_active) then
    raise exception 'BOUTIQUE_INACTIVE' using errcode = 'P0001';
  end if;

  select id, started_at into v_id, v_started from public.live_sessions
   where vendor_id = p_vendor_id and status = 'en_cours';
  if found then
    return query select v_id, v_started;
    return;
  end if;

  begin
    insert into public.live_sessions (vendor_id, title)
    values (p_vendor_id, 'Live du ' || to_char(now() at time zone 'Africa/Abidjan', 'DD/MM/YYYY HH24:MI'))
    returning id, started_at into v_id, v_started;
  exception when unique_violation then
    -- Demarrage simultane : on renvoie la session deja ouverte.
    select id, started_at into v_id, v_started from public.live_sessions
     where vendor_id = p_vendor_id and status = 'en_cours';
  end;
  return query select v_id, v_started;
end;
$$;

create or replace function public.end_live(p_vendor_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.live_sessions
     set status = 'terminee',
         ended_at = greatest(clock_timestamp(), started_at + interval '1 second')
   where vendor_id = p_vendor_id and status = 'en_cours';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- Droits : uniquement le role serveur.
-- ---------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.confirm_payment(uuid,uuid,public.payment_kind,integer,public.balance_method,text)',
    'public.add_courier(uuid,text,text)',
    'public.ship_order(uuid,uuid,uuid)',
    'public.renew_delivery_link(uuid,uuid)',
    'public.latest_delivery_link(uuid,uuid)',
    'public.get_receipt_link(text)',
    'public.confirm_receipt(text)',
    'public.report_receipt_problem(text,text)',
    'public.confirm_receipt_by_call(uuid,uuid)',
    'public.cancel_order(uuid,uuid,text)',
    'public.start_live(uuid)',
    'public.end_live(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to service_role', f);
    if has_function_privilege('anon', f, 'EXECUTE')
       or has_function_privilege('authenticated', f, 'EXECUTE')
       or not has_function_privilege('service_role', f, 'EXECUTE') then
      raise exception 'Droits incorrects sur %', f;
    end if;
  end loop;
end;
$$;

-- Lectures faites par les routes serveur (aucune ecriture directe).
grant select on public.payments, public.order_events, public.couriers, public.live_sessions
  to service_role;
