-- APPLIQUE MANUELLEMENT sur la base LiveShop ; voir historique Git.
-- Correctif manuel, pas une migration Supabase automatique.
-- Si execute avec succes, ce bloc retire durablement TRUNCATE.

do $correction$
declare
  nom_table text;
  nom_role text;
begin
  revoke truncate on table
    public.vendors,
    public.products,
    public.couriers,
    public.live_sessions,
    public.orders,
    public.order_items,
    public.payments,
    public.order_events,
    public.disputes
  from anon, authenticated;

  foreach nom_table in array array[
    'public.vendors',
    'public.products',
    'public.couriers',
    'public.live_sessions',
    'public.orders',
    'public.order_items',
    'public.payments',
    'public.order_events',
    'public.disputes'
  ]
  loop
    foreach nom_role in array array['anon', 'authenticated']
    loop
      if has_table_privilege(nom_role, nom_table, 'TRUNCATE') then
        raise exception 'TRUNCATE encore accorde : % sur %',
          nom_role, nom_table;
      end if;
    end loop;

    if not has_table_privilege('service_role', nom_table, 'TRUNCATE') then
      raise exception 'Droit service_role manquant sur %', nom_table;
    end if;
  end loop;
end;
$correction$;