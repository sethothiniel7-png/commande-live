-- Test temporaire : executer tout le fichier.
BEGIN;
-- LiveShop : stockage des liens de confirmation de remise.
-- BROUILLON : a relire et tester avant toute application sur une base.
-- Cette migration ne confirme aucune livraison et ne remplace pas
-- l'ancienne fonction OTP, qui ne doit pas etre utilisee.
-- Les jetons sont generes par le serveur : ne jamais stocker le jeton brut.

create table public.delivery_confirmation_links (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,

  -- Empreinte SHA-256 (32 octets), pas le jeton envoye a la cliente.
  token_hash bytea not null unique check (octet_length(token_hash) = 32),

  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  used_at timestamptz,
  revoked_at timestamptz,

  constraint delivery_link_expires_after_24_hours
    check (expires_at = created_at + interval '24 hours'),
  constraint delivery_link_usage_time_valid
    check (used_at is null or (used_at >= created_at and used_at < expires_at)),
  constraint delivery_link_revocation_time_valid
    check (revoked_at is null or revoked_at >= created_at),
  constraint delivery_link_not_used_and_revoked
    check (used_at is null or revoked_at is null)
);

-- Un lien expire mais non revoque reste concerne par cet index : pour
-- le remplacer, le serveur devra le revoquer et creer le nouveau dans
-- une seule transaction. Les liens utilises et revoques sont conserves.
create unique index delivery_link_one_unclosed_per_order
  on public.delivery_confirmation_links (order_id)
  where used_at is null and revoked_at is null;

alter table public.delivery_confirmation_links enable row level security;

-- Aucun acces applicatif pour l'instant, y compris pour le role serveur.
-- Un droit serveur minimal et les controles d'autorisation seront definis
-- lors de l'implementation, jamais depuis le navigateur.
revoke all on table public.delivery_confirmation_links
  from public, anon, authenticated, service_role;
-- Retire la cle etrangere uniquement de la nouvelle table de test.
-- La table et cette modification seront annulees par ROLLBACK.
alter table public.delivery_confirmation_links
  drop constraint delivery_confirmation_links_order_id_fkey;

do $tests$
declare
  commande_1 uuid := gen_random_uuid();
  commande_2 uuid := gen_random_uuid();
  lien_1 uuid;
  lien_2 uuid;
  date_creation timestamptz;
  date_expiration timestamptz;
begin
  insert into public.delivery_confirmation_links (order_id, token_hash)
  values (commande_1, decode(repeat('11', 32), 'hex'))
  returning id, created_at, expires_at into lien_1, date_creation, date_expiration;

  if date_expiration - date_creation <> interval '24 hours' then
    raise exception 'Echec : duree par defaut differente de 24 heures';
  end if;

  -- Deux commandes ne peuvent pas avoir la meme empreinte.
  begin
    insert into public.delivery_confirmation_links (order_id, token_hash)
    values (commande_2, decode(repeat('11', 32), 'hex'));
    raise exception 'Echec : empreinte dupliquee acceptee';
  exception when unique_violation then null;
  end;

  -- Une commande ne peut pas avoir deux liens non clos.
  begin
    insert into public.delivery_confirmation_links (order_id, token_hash)
    values (commande_1, decode(repeat('22', 32), 'hex'));
    raise exception 'Echec : deux liens non clos acceptes';
  exception when unique_violation then null;
  end;

  -- Une utilisation a l'expiration ou apres est incoherente.
  begin
    update public.delivery_confirmation_links
      set used_at = date_expiration where id = lien_1;
    raise exception 'Echec : utilisation a expiration acceptee';
  exception when check_violation then null;
  end;

  -- La revocation permet de creer un nouveau lien.
  update public.delivery_confirmation_links
    set revoked_at = date_creation where id = lien_1;
  insert into public.delivery_confirmation_links (order_id, token_hash)
  values (commande_1, decode(repeat('22', 32), 'hex'))
  returning id into lien_2;

  -- Un lien utilise ne peut pas etre marque revoque en meme temps.
  update public.delivery_confirmation_links
    set used_at = created_at where id = lien_2;
  begin
    update public.delivery_confirmation_links
      set revoked_at = created_at where id = lien_2;
    raise exception 'Echec : lien utilise et revoque accepte';
  exception when check_violation then null;
  end;
end;
$tests$;
ROLLBACK;