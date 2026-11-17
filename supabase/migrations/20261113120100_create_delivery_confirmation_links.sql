-- LiveShop : stockage des liens de confirmation de remise.
-- Migration de stockage des liens de confirmation de remise.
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