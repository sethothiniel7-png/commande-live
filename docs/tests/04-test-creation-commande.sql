-- LiveShop : tests de la creation de commande (fonction create_order).
-- 26 verifications : totaux calcules par la base, stock decremente,
-- variantes, erreurs metier, refus d'appel depuis le navigateur (anon).
--
-- A lancer APRES 03-verification-base.sql (lignes 100 a 104 en OK).
-- A executer EN ENTIER dans l'editeur SQL de Supabase.
--
-- Ce fichier MODIFIE la base pendant le test (boutiques, produits et
-- commandes fictifs, schema liveshop_test), puis ANNULE TOUT, deux fois :
--   1) tout le test est UNE seule instruction (bloc DO) dont la fin
--      annule elle-meme tout ce qu'elle a fait ;
--   2) ce bloc est entoure de BEGIN ... ROLLBACK.
-- Aucune table temporaire et aucun etat garde d'une instruction a l'autre :
-- le resultat ne depend pas de la facon dont l'outil envoie le fichier.
--
-- Resultat attendu : une seule ligne "TOUS LES TESTS PASSENT" avec
-- donnees_de_test_restantes = 0. En cas d'echec : une erreur "ECHEC ..."
-- qui nomme le test, et rien n'est enregistre.
-- Donnees 100 % fictives (Boutique Test, Cliente Test, numeros 07 00 00 00 ..).

BEGIN;

DO $test$
declare
  v_t1 record;  -- resultat de la commande T1
  v_t9 record;  -- resultat de la commande T9
begin
  begin  -- sous-bloc annule a la fin (voir l'exception LSOK0 en bas)

    -- ---------- Donnees de test ----------
    insert into auth.users (id) values
      ('aaaaaaaa-0000-4000-8000-000000000001'),
      ('bbbbbbbb-0000-4000-8000-000000000002'),
      ('cccccccc-0000-4000-8000-000000000003');

    insert into public.vendors (id, shop_name, slug, whatsapp_e164, is_active) values
      ('aaaaaaaa-0000-4000-8000-000000000001', 'Boutique Test A', 'test-liveshop-a', '+2250700000001', true),
      ('bbbbbbbb-0000-4000-8000-000000000002', 'Boutique Test B', 'test-liveshop-b', '+2250700000002', true),
      ('cccccccc-0000-4000-8000-000000000003', 'Boutique Test C', 'test-liveshop-c', '+2250700000003', false);

    insert into public.products (id, vendor_id, code, name, price_fcfa, stock, expires_at, is_active) values
      ('11111111-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'ROBE-1', 'Robe wax', 8000, 3, null, false),
      ('11111111-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'PAGNE-2', 'Pagne', 5000, 10, null, false),
      ('11111111-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'MIEL-3', 'Miel', 7500, 5, current_date - 1, true),
      ('11111111-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000001', 'SAC-4', 'Sac', 12000, 1, null, false),
      ('22222222-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'B-1', 'Produit B', 1000, 5, null, true);

    insert into public.product_variants (id, product_id, option_values, stock) values
      ('33333333-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000002', '{"taille":"m"}', 1),
      ('33333333-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002', '{"taille":"l"}', 2);

    -- ---------- Outils de verification ----------
    create schema liveshop_test;
    grant usage on schema liveshop_test to service_role, anon;

    -- Lance une requete qui DOIT echouer avec le message attendu.
    create function liveshop_test.attendre_erreur(nom text, requete text, attendu text)
    returns void language plpgsql as $f$
    begin
      execute requete;
      raise exception 'ECHEC % : aucune erreur, attendu %', nom, attendu;
    exception
      when raise_exception or invalid_parameter_value or numeric_value_out_of_range
           or insufficient_privilege then
        if sqlerrm like attendu || '%' then
          raise notice 'OK   % -> %', nom, sqlerrm;
        else
          raise exception 'ECHEC % : erreur "%", attendu %', nom, sqlerrm, attendu;
        end if;
    end $f$;
    grant execute on function liveshop_test.attendre_erreur(text, text, text) to service_role, anon;

    -- Verifie qu'une condition est vraie.
    create function liveshop_test.verifier(nom text, condition boolean)
    returns void language plpgsql as $f$
    begin
      if condition is not true then
        raise exception 'ECHEC %', nom;
      end if;
      raise notice 'OK   %', nom;
    end $f$;

    -- ---------- T1 : commande normale (produit simple + variante) ----------
    set role service_role;
    select * into strict v_t1 from public.create_order(
      'aaaaaaaa-0000-4000-8000-000000000001', '  Cliente Test ', '+2250700000011', 'Cocody', 'Portail bleu', 2000,
      '[{"product_id":"11111111-0000-4000-8000-000000000001","quantity":2},
        {"product_id":"11111111-0000-4000-8000-000000000002","variant_id":"33333333-0000-4000-8000-000000000002","quantity":1}]');
    reset role;

    perform liveshop_test.verifier('T1 totaux 21000 / 2000 / 19000',
      v_t1.items_total_fcfa = 21000 and v_t1.deposit_fcfa = 2000 and v_t1.balance_due_fcfa = 19000);
    perform liveshop_test.verifier('T1 reference LS-XXXXXX', v_t1.reference ~ '^LS-[0-9A-F]{6}$');
    perform liveshop_test.verifier('T1 commande en attente d acompte, nom nettoye, sans OTP',
      (select o.status = 'en_attente_acompte' and o.customer_name = 'Cliente Test' and o.delivery_otp is null
              and length(o.public_token) = 64
         from public.orders as o where o.id = v_t1.order_id));
    perform liveshop_test.verifier('T1 stock produit simple 3 -> 1',
      (select p.stock = 1 from public.products as p where p.id = '11111111-0000-4000-8000-000000000001'));
    perform liveshop_test.verifier('T1 stock variante L 2 -> 1 et stock_version 0 -> 1',
      (select v.stock = 1 and v.stock_version = 1 from public.product_variants as v
        where v.id = '33333333-0000-4000-8000-000000000002'));
    perform liveshop_test.verifier('T1 stock simple du produit a variantes inchange (10)',
      (select p.stock = 10 from public.products as p where p.id = '11111111-0000-4000-8000-000000000002'));
    perform liveshop_test.verifier('T1 lignes figees (2 lignes, options copiees)',
      (select count(*) = 2
          and bool_or(i.variant_options = '{"taille":"l"}'::jsonb and i.unit_price_fcfa = 5000)
          and bool_or(i.variant_id is null and i.variant_options is null and i.quantity = 2 and i.line_total_fcfa = 16000)
         from public.order_items as i where i.order_id = v_t1.order_id));
    perform liveshop_test.verifier('T1 evenement commande_creee par la vendeuse',
      (select count(*) = 1 and bool_and(e.actor = 'vendeuse' and e.to_status = 'en_attente_acompte'
                                         and jsonb_array_length(e.metadata -> 'lines') = 2)
         from public.order_events as e where e.order_id = v_t1.order_id));

    -- ---------- Erreurs metier (role service_role) ----------
    set role service_role;

    perform liveshop_test.attendre_erreur('T2 stock insuffisant',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000001","quantity":2}]')$q$, 'STOCK_INSUFFISANT');

    perform liveshop_test.attendre_erreur('T3 produit d une autre vendeuse',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"22222222-0000-4000-8000-000000000001","quantity":1}]')$q$, 'PRODUIT_INTROUVABLE');

    perform liveshop_test.attendre_erreur('T4 variante obligatoire',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000002","quantity":1}]')$q$, 'VARIANTE_REQUISE');

    perform liveshop_test.attendre_erreur('T5 variante d un autre produit',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000001","variant_id":"33333333-0000-4000-8000-000000000001","quantity":1}]')$q$, 'VARIANTE_INTROUVABLE');

    perform liveshop_test.attendre_erreur('T6 meme piece sur deux lignes',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000002","variant_id":"33333333-0000-4000-8000-000000000001","quantity":1},
           {"product_id":"11111111-0000-4000-8000-000000000002","variant_id":"33333333-0000-4000-8000-000000000001","quantity":1}]')$q$, 'STOCK_INSUFFISANT');

    perform liveshop_test.attendre_erreur('T7 produit perime',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000003","quantity":1}]')$q$, 'PRODUIT_PERIME');

    perform liveshop_test.attendre_erreur('T8 acompte superieur au total',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,9000,
         '[{"product_id":"11111111-0000-4000-8000-000000000001","quantity":1}]')$q$, 'ACOMPTE_INVALIDE');

    perform liveshop_test.attendre_erreur('T10 boutique inactive',
      $q$select public.create_order('cccccccc-0000-4000-8000-000000000003','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000001","quantity":1}]')$q$, 'BOUTIQUE_INACTIVE');

    perform liveshop_test.attendre_erreur('T11a cle inconnue',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000001","quantity":1,"price_fcfa":1}]')$q$, 'ARTICLES_INVALIDES');
    perform liveshop_test.attendre_erreur('T11b quantite 0',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000001","quantity":0}]')$q$, 'ARTICLES_INVALIDES');
    perform liveshop_test.attendre_erreur('T11c quantite en texte',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000001","quantity":"1"}]')$q$, 'ARTICLES_INVALIDES');
    perform liveshop_test.attendre_erreur('T11d quantite decimale',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000001","quantity":1.5}]')$q$, 'ARTICLES_INVALIDES');
    perform liveshop_test.attendre_erreur('T11e identifiant invalide',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"pas-un-uuid","quantity":1}]')$q$, 'ARTICLES_INVALIDES');
    perform liveshop_test.attendre_erreur('T11f liste vide',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[]')$q$, 'ARTICLES_INVALIDES');
    perform liveshop_test.attendre_erreur('T12 telephone invalide',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','0700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000001","quantity":1}]')$q$, 'CLIENTE_INVALIDE');
    reset role;

    perform liveshop_test.verifier('T2/T8 rien n a bouge apres les erreurs (ROBE-1 = 1, variante M = 1, 1 commande)',
      (select p.stock = 1 from public.products as p where p.id = '11111111-0000-4000-8000-000000000001')
      and (select v.stock = 1 and v.stock_version = 0 from public.product_variants as v
            where v.id = '33333333-0000-4000-8000-000000000001')
      and (select count(*) = 1 from public.orders as o
            where o.vendor_id = 'aaaaaaaa-0000-4000-8000-000000000001'));

    -- ---------- T9 : acompte 0 + produit brouillon ----------
    set role service_role;
    select * into strict v_t9 from public.create_order(
      'aaaaaaaa-0000-4000-8000-000000000001', 'Cliente Neuf', '+2250700000012', 'Yopougon', null, 0,
      '[{"product_id":"11111111-0000-4000-8000-000000000004","quantity":1}]');
    reset role;

    perform liveshop_test.verifier('T9 acompte 0 : en attente, solde = total, produit brouillon accepte',
      (select o.status = 'en_attente_acompte' and o.deposit_fcfa = 0 and o.balance_due_fcfa = 12000
         from public.orders as o where o.id = v_t9.order_id));

    -- ---------- T13 : le navigateur (anon) ne peut pas appeler ----------
    set role anon;
    perform liveshop_test.attendre_erreur('T13 anon refuse',
      $q$select public.create_order('aaaaaaaa-0000-4000-8000-000000000001','Cliente Test','+2250700000011','Cocody',null,0,
         '[{"product_id":"11111111-0000-4000-8000-000000000001","quantity":1}]')$q$, 'permission denied');
    reset role;

    -- Tous les tests sont passes : on annule tout ce que ce sous-bloc a fait.
    raise exception using errcode = 'LSOK0', message = 'Fin des tests : annulation des donnees de test.';
  exception
    when sqlstate 'LSOK0' then
      raise notice 'Tous les tests sont passes. Donnees de test annulees.';
  end;
end
$test$;

ROLLBACK;

-- Apres l'annulation : aucune donnee de test ne doit rester.
select 'TOUS LES TESTS PASSENT' as resultat,
  (select count(*) from public.vendors as v where v.slug like 'test-liveshop-%')
  + (select count(*) from pg_catalog.pg_namespace as n where n.nspname = 'liveshop_test') as donnees_de_test_restantes;
