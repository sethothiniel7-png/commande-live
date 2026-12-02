-- LiveShop : verification de l'etat de la base.
-- LECTURE SEULE : cette requete ne modifie rien (un seul SELECT).
-- A executer en entier dans l'editeur SQL de Supabase.
--
-- Resultat attendu : une ligne par verification, toutes en "OK".
--   OK          : conforme aux migrations et correctifs du depot.
--   A CORRIGER  : difference avec le depot (me montrer la ligne).
--   INCONNU     : l'objet a verifier n'existe pas (voir la ligne d'avant).

select
  ordre,
  source,
  verification,
  case
    when ok then 'OK'
    when ok is null then 'INCONNU'
    else 'A CORRIGER'
  end as statut
from (values

  -- ===== 20261113120000_init_liveshop.sql =====
  (1, 'init', 'Les 9 tables de base existent',
    (select count(*) = 9
     from unnest(array['vendors', 'products', 'couriers', 'live_sessions', 'orders',
                       'order_items', 'payments', 'order_events', 'disputes']) as t(nom)
     where to_regclass('public.' || t.nom) is not null)),

  (2, 'init', 'RLS active sur les 9 tables de base',
    (select count(*) = 9 and bool_and(c.relrowsecurity)
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname = any(array['vendors', 'products', 'couriers', 'live_sessions', 'orders',
                                 'order_items', 'payments', 'order_events', 'disputes']))),

  (3, 'init', 'Aucune policy RLS dans le schema public (acces navigateur refuse)',
    not exists (select 1 from pg_policies where schemaname = 'public')),

  (4, 'init', 'Les 3 vues existent',
    to_regclass('public.vendor_reputation') is not null
    and to_regclass('public.courier_cash_exposure') is not null
    and to_regclass('public.live_session_stats') is not null),

  (5, 'init', 'anon/authenticated ne lisent pas les 3 vues',
    not (has_table_privilege('anon', to_regclass('public.vendor_reputation'), 'SELECT')
      or has_table_privilege('authenticated', to_regclass('public.vendor_reputation'), 'SELECT')
      or has_table_privilege('anon', to_regclass('public.courier_cash_exposure'), 'SELECT')
      or has_table_privilege('authenticated', to_regclass('public.courier_cash_exposure'), 'SELECT')
      or has_table_privilege('anon', to_regclass('public.live_session_stats'), 'SELECT')
      or has_table_privilege('authenticated', to_regclass('public.live_session_stats'), 'SELECT'))),

  (6, 'init', 'Les fonctions place_order et confirm_delivery existent',
    to_regprocedure('public.place_order(uuid,text,text,text,text,text,text,text,jsonb)') is not null
    and to_regprocedure('public.confirm_delivery(uuid,text,public.balance_method)') is not null),

  (7, 'init', 'Le serveur peut lire et creer vendors et products (routes API)',
    has_table_privilege('service_role', to_regclass('public.vendors'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.vendors'), 'INSERT')
    and has_table_privilege('service_role', to_regclass('public.products'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.products'), 'INSERT')),

  -- ===== docs/security (correctifs appliques a la main) =====
  (10, 'security', 'place_order bloquee pour anon, authenticated et service_role',
    not (has_function_privilege('anon', to_regprocedure('public.place_order(uuid,text,text,text,text,text,text,text,jsonb)'), 'EXECUTE')
      or has_function_privilege('authenticated', to_regprocedure('public.place_order(uuid,text,text,text,text,text,text,text,jsonb)'), 'EXECUTE')
      or has_function_privilege('service_role', to_regprocedure('public.place_order(uuid,text,text,text,text,text,text,text,jsonb)'), 'EXECUTE'))),

  (11, 'security', 'confirm_delivery bloquee pour anon, authenticated et service_role',
    not (has_function_privilege('anon', to_regprocedure('public.confirm_delivery(uuid,text,public.balance_method)'), 'EXECUTE')
      or has_function_privilege('authenticated', to_regprocedure('public.confirm_delivery(uuid,text,public.balance_method)'), 'EXECUTE')
      or has_function_privilege('service_role', to_regprocedure('public.confirm_delivery(uuid,text,public.balance_method)'), 'EXECUTE'))),

  (12, 'security', 'Aucun TRUNCATE pour anon/authenticated sur les tables public',
    not exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind in ('r', 'p')
        and (has_table_privilege('anon', c.oid, 'TRUNCATE')
          or has_table_privilege('authenticated', c.oid, 'TRUNCATE')))),

  -- ===== 20261113120100_create_delivery_confirmation_links.sql =====
  (20, '0100', 'Table delivery_confirmation_links avec RLS',
    (select c.relrowsecurity from pg_class c
     where c.oid = to_regclass('public.delivery_confirmation_links'))),

  (21, '0100', 'Index : un seul lien ouvert par commande',
    to_regclass('public.delivery_link_one_unclosed_per_order') is not null),

  (22, '0100', 'Aucun droit sur les liens (anon, authenticated, service_role)',
    not (has_table_privilege('anon', to_regclass('public.delivery_confirmation_links'), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_table_privilege('authenticated', to_regclass('public.delivery_confirmation_links'), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_table_privilege('service_role', to_regclass('public.delivery_confirmation_links'), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))),

  -- ===== 20261113120200_payment_confirmed_by_vendor.sql =====
  (30, '0200', 'Colonne payments.confirmed_by_vendor_id',
    exists (select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'payments'
              and column_name = 'confirmed_by_vendor_id')),

  -- ===== 20261113120300_product_images_and_variants.sql =====
  (40, '0300', 'Tables product_images et product_variants avec RLS',
    (select count(*) = 2 and bool_and(c.relrowsecurity) from pg_class c
     where c.oid in (to_regclass('public.product_images'), to_regclass('public.product_variants')))),

  -- ===== 20261113120400 / 0500 =====
  (50, '0400', 'products.condition facultatif (NULL autorise)',
    (select is_nullable = 'YES' from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'condition')),

  (51, '0500', 'Contrainte perishable_requires_expiry retiree',
    not exists (select 1 from pg_constraint
                where conname = 'perishable_requires_expiry'
                  and conrelid = to_regclass('public.products'))),

  -- ===== 20261113120600 / 0700 : droits photos et variantes =====
  (60, '0600', 'Le serveur peut lire et creer product_images',
    has_table_privilege('service_role', to_regclass('public.product_images'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.product_images'), 'INSERT')),

  (61, '0700', 'Le serveur peut lire et creer product_variants',
    has_table_privilege('service_role', to_regclass('public.product_variants'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.product_variants'), 'INSERT')),

  (62, '0300', 'Aucun droit anon/authenticated sur photos et variantes',
    not (has_table_privilege('anon', to_regclass('public.product_images'), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_table_privilege('authenticated', to_regclass('public.product_images'), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_table_privilege('anon', to_regclass('public.product_variants'), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_table_privilege('authenticated', to_regclass('public.product_variants'), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))),

  -- ===== 20261113120800_variant_stock_version.sql =====
  (70, '0800', 'Colonne product_variants.stock_version',
    exists (select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'product_variants'
              and column_name = 'stock_version')),

  (71, '0800', 'Declencheur qui avance stock_version a chaque modification',
    exists (select 1 from pg_trigger
            where tgname = 'product_variants_advance_stock_version'
              and tgrelid = to_regclass('public.product_variants'))),

  (72, '0800', 'Fonction set_product_variant_stock en SECURITY DEFINER',
    (select p.prosecdef from pg_proc p
     where p.oid = to_regprocedure('public.set_product_variant_stock(uuid,uuid,uuid,integer,integer)'))),

  (73, '0800', 'set_product_variant_stock : seul le serveur peut l executer',
    has_function_privilege('service_role', to_regprocedure('public.set_product_variant_stock(uuid,uuid,uuid,integer,integer)'), 'EXECUTE')
    and not has_function_privilege('anon', to_regprocedure('public.set_product_variant_stock(uuid,uuid,uuid,integer,integer)'), 'EXECUTE')
    and not has_function_privilege('authenticated', to_regprocedure('public.set_product_variant_stock(uuid,uuid,uuid,integer,integer)'), 'EXECUTE')),

  (74, '0800', 'advance_variant_stock_version non appelable par anon/authenticated',
    not (has_function_privilege('anon', to_regprocedure('public.advance_variant_stock_version()'), 'EXECUTE')
      or has_function_privilege('authenticated', to_regprocedure('public.advance_variant_stock_version()'), 'EXECUTE'))),

  -- ===== 20261113120900_product_publication.sql =====
  (80, '0900', 'Colonne products.published_at',
    exists (select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'products'
              and column_name = 'published_at')),

  -- ===== 20261201120000_create_order.sql =====
  (100, '1201', 'orders.delivery_otp facultatif (ancien OTP abandonne)',
    (select is_nullable = 'YES' from information_schema.columns
     where table_schema = 'public' and table_name = 'orders' and column_name = 'delivery_otp')),

  (101, '1201', 'Colonnes order_items.variant_id et variant_options',
    (select count(*) = 2 from information_schema.columns
     where table_schema = 'public' and table_name = 'order_items'
       and column_name in ('variant_id', 'variant_options'))),

  (102, '1201', 'Fonction create_order en SECURITY DEFINER',
    (select p.prosecdef from pg_proc p
     where p.oid = to_regprocedure('public.create_order(uuid,text,text,text,text,integer,jsonb)'))),

  (103, '1201', 'create_order : seul le serveur peut l executer',
    has_function_privilege('service_role', to_regprocedure('public.create_order(uuid,text,text,text,text,integer,jsonb)'), 'EXECUTE')
    and not has_function_privilege('anon', to_regprocedure('public.create_order(uuid,text,text,text,text,integer,jsonb)'), 'EXECUTE')
    and not has_function_privilege('authenticated', to_regprocedure('public.create_order(uuid,text,text,text,text,integer,jsonb)'), 'EXECUTE')),

  (104, '1201', 'Le serveur peut lire orders, order_items et order_events',
    has_table_privilege('service_role', to_regclass('public.orders'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.order_items'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.order_events'), 'SELECT')),

  -- ===== 20261202120000_cycle_commande.sql =====
  (110, '1202', 'Les 12 fonctions du cycle de commande existent',
    to_regprocedure('public.confirm_payment(uuid,uuid,public.payment_kind,integer,public.balance_method,text)') is not null
    and to_regprocedure('public.add_courier(uuid,text,text)') is not null
    and to_regprocedure('public.ship_order(uuid,uuid,uuid)') is not null
    and to_regprocedure('public.renew_delivery_link(uuid,uuid)') is not null
    and to_regprocedure('public.latest_delivery_link(uuid,uuid)') is not null
    and to_regprocedure('public.get_receipt_link(text)') is not null
    and to_regprocedure('public.confirm_receipt(text)') is not null
    and to_regprocedure('public.report_receipt_problem(text,text)') is not null
    and to_regprocedure('public.confirm_receipt_by_call(uuid,uuid)') is not null
    and to_regprocedure('public.cancel_order(uuid,uuid,text)') is not null
    and to_regprocedure('public.start_live(uuid)') is not null
    and to_regprocedure('public.end_live(uuid)') is not null),

  (111, '1202', 'Fonctions du cycle : SECURITY DEFINER et search_path vide',
    (select count(*) = 12 from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('confirm_payment','add_courier','ship_order','renew_delivery_link','latest_delivery_link',
                         'get_receipt_link','confirm_receipt','report_receipt_problem','confirm_receipt_by_call',
                         'cancel_order','start_live','end_live')
       and p.prosecdef and p.proconfig @> array['search_path=""']::text[])),

  (112, '1202', 'Fonctions du cycle : ni anon ni authenticated ne peuvent les executer',
    not exists (select 1 from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('confirm_payment','add_courier','ship_order','renew_delivery_link','latest_delivery_link',
                         'get_receipt_link','confirm_receipt','report_receipt_problem','confirm_receipt_by_call',
                         'cancel_order','start_live','end_live')
       and (has_function_privilege('anon', p.oid, 'EXECUTE')
            or has_function_privilege('authenticated', p.oid, 'EXECUTE')
            or not has_function_privilege('service_role', p.oid, 'EXECUTE')))),

  (113, '1202', 'Le serveur lit payments, couriers, live_sessions (lecture seule utile)',
    has_table_privilege('service_role', to_regclass('public.payments'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.couriers'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.live_sessions'), 'SELECT')),

  (114, '1202', 'Liens de reception toujours inaccessibles en direct (seulement via fonctions)',
    not (has_table_privilege('service_role', to_regclass('public.delivery_confirmation_links'), 'SELECT')
      or has_table_privilege('anon', to_regclass('public.delivery_confirmation_links'), 'SELECT')
      or has_table_privilege('authenticated', to_regclass('public.delivery_confirmation_links'), 'SELECT'))),

  -- ===== scripts/create-product-photo-bucket.cjs =====
  (90, 'storage', 'Bucket product-photos existe et est prive',
    exists (select 1 from storage.buckets
            where id = 'product-photos' and public = false))

) as v(ordre, source, verification, ok)
order by ordre;

-- Information complementaire (facultatif, lecture seule) :
-- l'historique de la CLI Supabase existe-t-il ? (true / false)
-- select to_regclass('supabase_migrations.schema_migrations') is not null as historique_cli;
