-- Applique manuellement sur la base LiveShop.
-- Correctif manuel : ce fichier ne met pas a jour l'historique Supabase.

do $securite$
begin
  revoke execute on function public.confirm_delivery(
    uuid, text, public.balance_method
  ) from service_role;

  if exists (
    select 1
    from (values ('anon'), ('authenticated'), ('service_role'))
      as r(role_name)
    where has_function_privilege(
      r.role_name,
      'public.confirm_delivery(uuid,text,public.balance_method)',
      'EXECUTE'
    )
  ) then
    raise exception 'Un role conserve le droit d executer la fonction';
  end if;
end;
$securite$;