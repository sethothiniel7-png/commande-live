-- LiveShop : tests du cycle de commande (migration 20261202120000_cycle_commande.sql).
-- 54 verifications : acompte et solde declares par la vendeuse, livreurs,
-- expedition et lien de reception (jeton, apercu, renouvellement, expiration,
-- usage unique), confirmation par appel, probleme signale (litige),
-- annulation avec remise en stock, sessions de live, droits (anon refuse).
--
-- A lancer APRES 03-verification-base.sql (lignes 110 a 114 en OK) :
-- la migration du cycle de commande doit etre appliquee.
-- A executer EN ENTIER dans l'editeur SQL de Supabase.
--
-- Ce fichier MODIFIE la base pendant le test (boutiques, produits,
-- commandes, paiements, liens et evenements fictifs, schema liveshop_test),
-- puis ANNULE TOUT, deux fois :
--   1) tout le test est UNE seule instruction (bloc DO) dont la fin
--      annule elle-meme tout ce qu'elle a fait ;
--   2) ce bloc est entoure de BEGIN ... ROLLBACK.
-- Aucune table temporaire et aucun etat garde d'une instruction a l'autre :
-- le resultat ne depend pas de la facon dont l'outil envoie le fichier.
--
-- Resultat attendu : une seule ligne "TOUS LES TESTS PASSENT" avec
-- donnees_de_test_restantes = 0. En cas d'echec : une erreur "ECHEC ..."
-- qui nomme le test, et rien n'est enregistre.
-- Donnees 100 % fictives (Boutique Test, Cliente Un..Quatre, Livreur Test,
-- numeros 07 00 00 00 .. et 05 00 00 00 ..).

BEGIN;

DO $test$
declare
  -- Identifiants des commandes, du livreur et jetons des liens de reception.
  v_o1 uuid;
  v_o2 uuid;
  v_o3 uuid;
  v_o4 uuid;
  v_c1 uuid;
  v_t1 text;
  v_t1b text;
  v_t2 text;
  v_t3 text;
begin
  begin  -- sous-bloc annule a la fin (voir l'exception LSOK0 en bas)

    -- ---------- Donnees ----------
    insert into auth.users (id) values
      ('aaaaaaaa-0000-4000-8000-000000000001'),
      ('bbbbbbbb-0000-4000-8000-000000000002'),
      ('cccccccc-0000-4000-8000-000000000003');
    insert into public.vendors (id, shop_name, slug, whatsapp_e164, city, is_active) values
      ('aaaaaaaa-0000-4000-8000-000000000001', 'Boutique Test A', 'test-liveshop-a', '+2250700000001', 'Abidjan', true),
      ('bbbbbbbb-0000-4000-8000-000000000002', 'Boutique Test B', 'test-liveshop-b', '+2250700000002', 'Abidjan', true),
      ('cccccccc-0000-4000-8000-000000000003', 'Boutique Test C', 'test-liveshop-c', '+2250700000003', 'Abidjan', false);
    insert into public.products (id, vendor_id, code, name, price_fcfa, stock, is_active) values
      ('11111111-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'PAGNE-2', 'Pagne', 5000, 10, true),
      ('11111111-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000001', 'SAC-4', 'Sac', 12000, 5, true);
    insert into public.product_variants (id, product_id, option_values, stock) values
      ('33333333-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000002', '{"taille":"m"}', 5),
      ('33333333-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002', '{"taille":"l"}', 5);
    insert into public.couriers (id, vendor_id, name, phone_e164) values
      ('44444444-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'Livreur de B', '+2250500000002');

    -- ---------- Outils de verification ----------
    create schema liveshop_test;
    grant usage on schema liveshop_test to service_role, anon;

    -- Lance une requete qui DOIT echouer avec le message attendu
    -- ('DROIT' = refus de permission).
    create function liveshop_test.erreur(nom text, requete text, attendu text)
    returns void language plpgsql as $f$
    begin
      begin
        execute requete;
      exception when others then
        if sqlerrm = attendu or (attendu = 'DROIT' and sqlstate = '42501') then
          raise notice 'OK  %', nom;
          return;
        end if;
        raise exception 'ECHEC % : attendu %, recu % (%)', nom, attendu, sqlerrm, sqlstate;
      end;
      raise exception 'ECHEC % : aucune erreur, attendu %', nom, attendu;
    end $f$;
    grant execute on function liveshop_test.erreur(text, text, text) to service_role, anon;

    -- Verifie qu'une condition est vraie.
    create function liveshop_test.ok(nom text, condition boolean)
    returns void language plpgsql as $f$
    begin
      if condition is not true then raise exception 'ECHEC %', nom; end if;
      raise notice 'OK  %', nom;
    end $f$;
    grant execute on function liveshop_test.ok(text, boolean) to service_role;

    -- ---------- 1. anon ne peut rien appeler ----------
    set role anon;
    perform liveshop_test.erreur('anon refuse confirm_payment',
      $q$select public.confirm_payment(gen_random_uuid(), gen_random_uuid(), 'acompte', 1, 'wave', null)$q$, 'DROIT');
    perform liveshop_test.erreur('anon refuse confirm_receipt',
      $q$select public.confirm_receipt(repeat('a', 64))$q$, 'DROIT');
    reset role;

    set role service_role;

    -- Commandes de test (via create_order)
    select c.order_id into strict v_o1 from public.create_order(
      'aaaaaaaa-0000-4000-8000-000000000001', 'Cliente Un', '+2250700000000', 'Yopougon', null, 2000,
      '[{"product_id":"11111111-0000-4000-8000-000000000002","variant_id":"33333333-0000-4000-8000-000000000001","quantity":1}]') as c;
    select c.order_id into strict v_o2 from public.create_order(
      'aaaaaaaa-0000-4000-8000-000000000001', 'Cliente Deux', '+2250700000011', 'Cocody', null, 0,
      '[{"product_id":"11111111-0000-4000-8000-000000000004","quantity":1}]') as c;
    select c.order_id into strict v_o3 from public.create_order(
      'aaaaaaaa-0000-4000-8000-000000000001', 'Cliente Trois', '+2250700000022', 'Marcory', null, 0,
      '[{"product_id":"11111111-0000-4000-8000-000000000004","quantity":1}]') as c;
    select c.order_id into strict v_o4 from public.create_order(
      'aaaaaaaa-0000-4000-8000-000000000001', 'Cliente Quatre', '+2250700000033', 'Treichville', null, 1000,
      '[{"product_id":"11111111-0000-4000-8000-000000000002","variant_id":"33333333-0000-4000-8000-000000000002","quantity":2},{"product_id":"11111111-0000-4000-8000-000000000004","quantity":1}]') as c;

    -- ---------- 2. Paiements ----------
    perform liveshop_test.erreur('autre vendeuse : commande introuvable', format(
      $q$select public.confirm_payment('bbbbbbbb-0000-4000-8000-000000000002', %L, 'acompte', 2000, 'wave', null)$q$,
      v_o1), 'COMMANDE_INTROUVABLE');
    perform liveshop_test.erreur('solde avant acompte refuse', format(
      $q$select public.confirm_payment('aaaaaaaa-0000-4000-8000-000000000001', %L, 'solde', 1000, 'wave', null)$q$,
      v_o1), 'ETAPE_INVALIDE');
    perform liveshop_test.erreur('montant > total refuse', format(
      $q$select public.confirm_payment('aaaaaaaa-0000-4000-8000-000000000001', %L, 'acompte', 6000, 'wave', null)$q$,
      v_o1), 'MONTANT_INVALIDE');
    perform liveshop_test.erreur('especes livreur refuse', format(
      $q$select public.confirm_payment('aaaaaaaa-0000-4000-8000-000000000001', %L, 'acompte', 2000, 'especes_livreur', null)$q$,
      v_o1), 'PARAMETRES_INVALIDES');
    perform liveshop_test.erreur('reference trop courte refusee', format(
      $q$select public.confirm_payment('aaaaaaaa-0000-4000-8000-000000000001', %L, 'acompte', 2000, 'wave', 'ab')$q$,
      v_o1), 'PARAMETRES_INVALIDES');

    perform liveshop_test.ok('acompte 1500 recu (convenu 2000) -> acompte_confirme',
      (select p.r_status from public.confirm_payment('aaaaaaaa-0000-4000-8000-000000000001',
         v_o1, 'acompte', 1500, 'wave', 'T-8XK2Q') as p) = 'acompte_confirme');
    perform liveshop_test.ok('paiement signe vendeuse, montant recu distinct du convenu',
      exists (select 1 from public.payments as p join public.orders as o on o.id = p.order_id
               where o.id = v_o1
                 and p.declared_by = 'vendeuse' and p.amount_fcfa = 1500 and o.deposit_fcfa = 2000
                 and p.confirmed_by_vendor_id = 'aaaaaaaa-0000-4000-8000-000000000001'
                 and p.confirmed_at is not null and o.deposit_confirmed_at is not null));
    perform liveshop_test.ok('evenement acompte_confirme_vendeuse',
      exists (select 1 from public.order_events as e where e.order_id = v_o1
               and e.event_type = 'acompte_confirme_vendeuse' and e.actor = 'vendeuse'
               and e.metadata ->> 'declaration' = 'manuelle_vendeuse'));
    perform liveshop_test.erreur('deuxieme acompte refuse', format(
      $q$select public.confirm_payment('aaaaaaaa-0000-4000-8000-000000000001', %L, 'acompte', 500, 'wave', null)$q$,
      v_o1), 'ETAPE_INVALIDE');

    -- ---------- 3. Livreurs ----------
    perform liveshop_test.erreur('numero livreur invalide',
      $q$select public.add_courier('aaaaaaaa-0000-4000-8000-000000000001', 'Livreur Test', '0700')$q$, 'LIVREUR_INVALIDE');
    v_c1 := public.add_courier('aaaaaaaa-0000-4000-8000-000000000001', 'Livreur Test', '+2250500000001');
    perform liveshop_test.erreur('livreur en double',
      $q$select public.add_courier('aaaaaaaa-0000-4000-8000-000000000001', 'Livreur Test bis', '+2250500000001')$q$, 'LIVREUR_EXISTE');
    perform liveshop_test.erreur('boutique inactive ne peut pas ajouter',
      $q$select public.add_courier('cccccccc-0000-4000-8000-000000000003', 'Livreur Test', '+2250500000009')$q$, 'BOUTIQUE_INACTIVE');

    -- ---------- 4. Expedition et lien ----------
    perform liveshop_test.erreur('livreur d une autre boutique refuse', format(
      $q$select public.ship_order('aaaaaaaa-0000-4000-8000-000000000001', %L, '44444444-0000-4000-8000-000000000002')$q$,
      v_o1), 'LIVREUR_INTROUVABLE');
    perform liveshop_test.erreur('expedition sans acompte confirme refusee', format(
      $q$select public.ship_order('aaaaaaaa-0000-4000-8000-000000000001', %L, %L)$q$,
      v_o4, v_c1), 'ETAPE_INVALIDE');

    select s.r_link_token into strict v_t1
      from public.ship_order('aaaaaaaa-0000-4000-8000-000000000001', v_o1, v_c1) as s;
    perform liveshop_test.ok('jeton de 64 caracteres hexadecimaux', v_t1 ~ '^[0-9a-f]{64}$');
    perform liveshop_test.ok('commande en_livraison avec livreur',
      (select o.status = 'en_livraison' and o.courier_id is not null and o.shipped_at is not null
         from public.orders as o where o.id = v_o1));
    perform liveshop_test.erreur('le serveur ne lit pas la table des liens',
      $q$select count(*) from public.delivery_confirmation_links$q$, 'DROIT');

    perform liveshop_test.ok('apercu du lien : valide, prenom seul, acompte paye',
      (select r.r_state = 'valide' and r.r_customer_first_name = 'Cliente' and r.r_paid_fcfa = 1500
              and r.r_items_total_fcfa = 5000 and jsonb_array_length(r.r_items) = 1
         from public.get_receipt_link(v_t1) as r));
    perform liveshop_test.ok('apercu ne confirme rien',
      (select o.delivered_at is null from public.orders as o where o.id = v_o1));
    perform liveshop_test.ok('jeton mal forme : aucune ligne', not exists (select 1 from public.get_receipt_link('pas-un-jeton')));
    perform liveshop_test.ok('jeton inconnu : aucune ligne', not exists (select 1 from public.get_receipt_link(repeat('ab', 32))));
    perform liveshop_test.ok('etat du lien vu par la vendeuse',
      exists (select 1 from public.latest_delivery_link('aaaaaaaa-0000-4000-8000-000000000001', v_o1) as l
               where l.r_used_at is null and l.r_revoked_at is null));
    perform liveshop_test.ok('etat du lien invisible pour une autre vendeuse',
      not exists (select 1 from public.latest_delivery_link('bbbbbbbb-0000-4000-8000-000000000002', v_o1)));

    select r.r_link_token into strict v_t1b
      from public.renew_delivery_link('aaaaaaaa-0000-4000-8000-000000000001', v_o1) as r;
    perform liveshop_test.ok('ancien lien revoque', (select r.r_state = 'revoque' from public.get_receipt_link(v_t1) as r));
    perform liveshop_test.erreur('confirmer avec l ancien lien refuse', format(
      $q$select public.confirm_receipt(%L)$q$, v_t1), 'LIEN_REVOQUE');

    perform liveshop_test.ok('reception confirmee par la cliente, solde non paye -> reste en_livraison',
      (select r.r_status = 'en_livraison' from public.confirm_receipt(v_t1b) as r));
    perform liveshop_test.ok('evenement acteur client via lien',
      exists (select 1 from public.order_events as e where e.order_id = v_o1
               and e.event_type = 'reception_confirmee_lien' and e.actor = 'client'));
    perform liveshop_test.erreur('lien deja utilise', format(
      $q$select public.confirm_receipt(%L)$q$, v_t1b), 'LIEN_DEJA_UTILISE');

    perform liveshop_test.erreur('solde superieur au reste refuse', format(
      $q$select public.confirm_payment('aaaaaaaa-0000-4000-8000-000000000001', %L, 'solde', 4000, 'wave', null)$q$,
      v_o1), 'MONTANT_INVALIDE');
    perform liveshop_test.ok('solde 3500 -> livree_payee',
      (select p.r_status from public.confirm_payment('aaaaaaaa-0000-4000-8000-000000000001',
         v_o1, 'solde', 3500, 'wave', null) as p) = 'livree_payee');
    perform liveshop_test.erreur('pas de second solde', format(
      $q$select public.confirm_payment('aaaaaaaa-0000-4000-8000-000000000001', %L, 'solde', 1, 'wave', null)$q$,
      v_o1), 'MONTANT_INVALIDE');

    -- ---------- 5. Lien expire + secours par appel (commande sans acompte) ----------
    select s.r_link_token into strict v_t2
      from public.ship_order('aaaaaaaa-0000-4000-8000-000000000001', v_o2, v_c1) as s;
    reset role;
    -- Vieillit le lien de 25 h (seul le proprietaire de la table peut le faire).
    update public.delivery_confirmation_links
       set created_at = now() - interval '25 hours', expires_at = now() - interval '1 hour'
     where order_id = v_o2;
    set role service_role;
    perform liveshop_test.ok('lien expire vu comme expire', (select r.r_state = 'expire' from public.get_receipt_link(v_t2) as r));
    perform liveshop_test.erreur('lien expire refuse', format(
      $q$select public.confirm_receipt(%L)$q$, v_t2), 'LIEN_EXPIRE');
    perform liveshop_test.erreur('autre vendeuse ne confirme pas par appel', format(
      $q$select public.confirm_receipt_by_call('bbbbbbbb-0000-4000-8000-000000000002', %L)$q$,
      v_o2), 'COMMANDE_INTROUVABLE');
    perform liveshop_test.ok('confirmation par appel (non payee) -> en_livraison',
      public.confirm_receipt_by_call('aaaaaaaa-0000-4000-8000-000000000001', v_o2) = 'en_livraison');
    perform liveshop_test.ok('evenement acteur vendeuse via appel',
      exists (select 1 from public.order_events as e where e.order_id = v_o2
               and e.event_type = 'reception_confirmee_appel' and e.actor = 'vendeuse' and e.metadata ->> 'via' = 'appel'));
    perform liveshop_test.erreur('double confirmation par appel refusee', format(
      $q$select public.confirm_receipt_by_call('aaaaaaaa-0000-4000-8000-000000000001', %L)$q$,
      v_o2), 'ETAPE_INVALIDE');

    -- ---------- 6. Probleme signale par la cliente ----------
    select s.r_link_token into strict v_t3
      from public.ship_order('aaaaaaaa-0000-4000-8000-000000000001', v_o3, v_c1) as s;
    perform liveshop_test.erreur('motif trop court refuse', format(
      $q$select public.report_receipt_problem(%L, 'non')$q$, v_t3), 'PARAMETRES_INVALIDES');
    perform liveshop_test.ok('probleme signale', public.report_receipt_problem(v_t3, 'Je n''ai rien reçu') is not null);
    perform liveshop_test.ok('commande en litige avec litige ouvert par la cliente',
      (select o.status = 'litige' and exists (select 1 from public.disputes as d where d.order_id = o.id and d.opened_by = 'client')
         from public.orders as o where o.id = v_o3));
    perform liveshop_test.erreur('lien inutilisable apres signalement', format(
      $q$select public.confirm_receipt(%L)$q$, v_t3), 'LIEN_REVOQUE');

    -- ---------- 7. Annulation ----------
    perform liveshop_test.erreur('motif d annulation trop court', format(
      $q$select public.cancel_order('aaaaaaaa-0000-4000-8000-000000000001', %L, 'x')$q$,
      v_o4), 'PARAMETRES_INVALIDES');
    perform liveshop_test.ok('stock avant annulation (L=3, SAC=2)',
      (select v.stock from public.product_variants as v where v.id = '33333333-0000-4000-8000-000000000002') = 3
      and (select p.stock from public.products as p where p.id = '11111111-0000-4000-8000-000000000004') = 2);
    perform liveshop_test.ok('annulation', public.cancel_order('aaaaaaaa-0000-4000-8000-000000000001',
      v_o4, 'Cliente injoignable') = 'annulee');
    perform liveshop_test.ok('stock rendu (L=5, SAC=3)',
      (select v.stock from public.product_variants as v where v.id = '33333333-0000-4000-8000-000000000002') = 5
      and (select p.stock from public.products as p where p.id = '11111111-0000-4000-8000-000000000004') = 3);
    perform liveshop_test.erreur('annuler deux fois refuse', format(
      $q$select public.cancel_order('aaaaaaaa-0000-4000-8000-000000000001', %L, 'Encore')$q$,
      v_o4), 'ETAPE_INVALIDE');
    perform liveshop_test.erreur('annuler une commande expediee refuse', format(
      $q$select public.cancel_order('aaaaaaaa-0000-4000-8000-000000000001', %L, 'Trop tard')$q$,
      v_o2), 'ETAPE_INVALIDE');

    -- ---------- 8. Sessions de live ----------
    perform liveshop_test.ok('demarrer deux fois renvoie la meme session',
      (select s.r_session_id from public.start_live('aaaaaaaa-0000-4000-8000-000000000001') as s)
      = (select s.r_session_id from public.start_live('aaaaaaaa-0000-4000-8000-000000000001') as s));
    perform liveshop_test.ok('terminer le live', public.end_live('aaaaaaaa-0000-4000-8000-000000000001') = 1);
    perform liveshop_test.ok('terminer sans live en cours', public.end_live('aaaaaaaa-0000-4000-8000-000000000001') = 0);
    perform liveshop_test.erreur('boutique inactive ne demarre pas',
      $q$select public.start_live('cccccccc-0000-4000-8000-000000000003')$q$, 'BOUTIQUE_INACTIVE');

    -- ---------- 9. Historique jamais modifie ----------
    perform liveshop_test.ok('aucun evenement sans auteur',
      not exists (select 1 from public.order_events as e where e.actor is null));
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
