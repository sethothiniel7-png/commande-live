-- Correctif a appliquer manuellement sur la base LiveShop.
-- L'ancienne fonction ne gere pas le stock des variantes.

do $securite$
begin
  revoke execute on function public.place_order(
    uuid, text, text, text, text, text, text, text, jsonb
  ) from service_role;

  if exists (
    select 1
    from (values ('anon'), ('authenticated'), ('service_role'))
      as r(role_name)
    where has_function_privilege(
      r.role_name,
      'public.place_order(uuid,text,text,text,text,text,text,text,jsonb)',
      'EXECUTE'
    )
  ) then
    raise exception 'Un role conserve le droit d executer place_order';
  end if;
end;
$securite$;